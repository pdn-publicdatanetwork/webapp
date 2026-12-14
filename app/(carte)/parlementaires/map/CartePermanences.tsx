"use client";

// Carte des permanences parlementaires (/parlementaires/map) : Leaflet +
// OpenStreetMap, regroupement Leaflet.markercluster, recherche avec
// suggestions, filtres, liste synchronisée et popup ancré au marqueur.
// Reprend la maquette V7 ; la logique pure vit dans lib/cartePermanences.ts
// (testée), ce composant gère le rendu, la carte et les interactions.

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent as KEvent } from "react";
import "leaflet/dist/leaflet.css";
// markercluster 2.0 : MarkerCluster.css a disparu (animations via la Web
// Animations API), MarkerCluster.Default.css reste la seule feuille utile.
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import "./carte-permanences.css";

import { PERMANENCES, type Permanence } from "@/lib/permanences.ts";
import {
  CHAMBRE_COURT, CHAMBRES, norm, rang, correspond, departement, nomDepartement,
  dansZone, distanceKm, villesPopulaires, territoiresPresents,
  type ChambrePermanence, type GroupeElu,
} from "@/lib/cartePermanences.ts";
import { cheminPhoto } from "@/lib/media.ts";
import { nomCompletParti } from "@/lib/partisNoms.ts";

// Régions pour le classement de la combobox département (découpage INSEE).
const REGIONS: [string, string[]][] = [
  ["Auvergne-Rhône-Alpes", ["01", "03", "07", "15", "26", "38", "42", "43", "63", "69", "73", "74"]],
  ["Bourgogne-Franche-Comté", ["21", "25", "39", "58", "70", "71", "89", "90"]],
  ["Bretagne", ["22", "29", "35", "56"]],
  ["Centre-Val de Loire", ["18", "28", "36", "37", "41", "45"]],
  ["Corse", ["2A", "2B"]],
  ["Grand Est", ["08", "10", "51", "52", "54", "55", "57", "67", "68", "88"]],
  ["Hauts-de-France", ["02", "59", "60", "62", "80"]],
  ["Île-de-France", ["75", "77", "78", "91", "92", "93", "94", "95"]],
  ["Normandie", ["14", "27", "50", "61", "76"]],
  ["Nouvelle-Aquitaine", ["16", "17", "19", "23", "24", "33", "40", "47", "64", "79", "86", "87"]],
  ["Occitanie", ["09", "11", "12", "30", "31", "32", "34", "46", "48", "65", "66", "81", "82"]],
  ["Pays de la Loire", ["44", "49", "53", "72", "85"]],
  ["Provence-Alpes-Côte d'Azur", ["04", "05", "06", "13", "83", "84"]],
  ["Outre-mer", ["971", "972", "973", "974", "975", "976"]],
];

type Tri = "pertinence" | "elu" | "ville" | "distance";

const METRO: [number, number][] = [[41.2, -5.5], [51.2, 9.8]]; // métropole, Corse comprise
const TUILES_URL = process.env.NEXT_PUBLIC_TUILES_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>';
const HISTOIRE_CLE = "dp-map-history";

const esc = (s: string): string =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

const initiales = (nom: string) => nom.split(/\s+/).filter(Boolean).map((m) => m[0]).slice(0, 2).join("").toUpperCase();

const groupeAffiche = (g: string) => (g ? nomCompletParti(g) : "Groupe non renseigné");


type OptionFacette = { value: string; label: string; count: number };
const cleGroupe = (p: Permanence) => p.c + "|" + p.g;
function regionPermanence(p: Permanence): string {
  const d = departement(p);
  return REGIONS.find(([, codes]) => d && codes.includes(d))?.[0] ?? "Région non renseignée";
}
function optionsFacette(tous: Permanence[], disponibles: Permanence[], cle: (p: Permanence) => string, label: (p: Permanence) => string): OptionFacette[] {
  const options = new Map<string, OptionFacette>();
  for (const p of tous) { const value = cle(p); if (!options.has(value)) options.set(value, { value, label: label(p), count: 0 }); }
  for (const p of disponibles) { const o = options.get(cle(p)); if (o) o.count++; }
  return [...options.values()].sort((a, b) => a.label.localeCompare(b.label, "fr", { numeric: true }));
}

function Facette({ titre, options, selection, onChange }: { titre: string; options: OptionFacette[]; selection: string[]; onChange: (v: string[]) => void }) {
  const [recherche, setRecherche] = useState("");
  const visibles = options.filter((o) => norm(o.label + " " + o.value).includes(norm(recherche)));
  return (
    <details className="facet">
      <summary>{titre}<span>{selection.length || "Tous"} <span aria-hidden="true">⌄</span></span></summary>
      <div className="facet-panel">
        <input type="search" aria-label={"Rechercher : " + titre} placeholder="Rechercher…" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
        <div className="facet-options">
          {visibles.map((o) => <label key={o.value}><input type="checkbox" checked={selection.includes(o.value)} disabled={o.count === 0 && !selection.includes(o.value)} onChange={(e) => onChange(e.target.checked ? [...selection, o.value] : selection.filter((v) => v !== o.value))} /><span>{o.label}</span><small>{o.count}</small></label>)}
          {!visibles.length && <p>Aucun résultat</p>}
        </div>
        {!!selection.length && <button className="reset" onClick={() => onChange([])}>Effacer cette sélection</button>}
      </div>
    </details>
  );
}

export default function CartePermanences({ maj }: { maj: string | null }) {
  const points = PERMANENCES.points;

  // Identifiant stable de chaque permanence : slug de l'élu + rang dans ses
  // adresses (sert au partage d'URL ?p=…, indépendant des filtres actifs).
  const ids = useMemo(() => {
    const m = new Map<Permanence, string>();
    const compte = new Map<string, number>();
    for (const p of points) {
      const i = compte.get(p.s) ?? 0;
      compte.set(p.s, i + 1);
      m.set(p, p.s + "#" + i);
    }
    return m;
  }, [points]);

  const [q, setQ] = useState("");
  const [chambres, setChambres] = useState<Set<ChambrePermanence>>(
    () => new Set(CHAMBRES.filter((c) => points.some((p) => p.c === c))),
  );
  const [deps, setDeps] = useState<string[]>([]);
  const [regions, setRegions] = useState<string[]>([]);
  const [groupes, setGroupes] = useState<string[]>([]);
  const [zone, setZone] = useState("all");
  const [tri, setTri] = useState<Tri>("pertinence");
  const [selection, setSelection] = useState<string | null>(null);
  const [pos, setPos] = useState<{ lat: number; lon: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [modeMobile, setModeMobile] = useState<"carte" | "liste">("carte");
  const [filtresOuverts, setFiltresOuverts] = useState(false);
  const [tuilesErreur, setTuilesErreur] = useState(false);
  const [hint, setHint] = useState(true);
  const [pleinEcranActif, setPleinEcranActif] = useState(false);
  const [rebuild, setRebuild] = useState(0);
  const [pret, setPret] = useState(false); // Leaflet initialisé

  const [suggestionsOuvertes, setSuggestionsOuvertes] = useState(false);
  const [indexSuggestion, setIndexSuggestion] = useState(-1);

  const mapElRef = useRef<HTMLDivElement>(null);
  const mapboxRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLElement>(null);
  const carteRef = useRef<{ L: typeof import("leaflet"); map: import("leaflet").Map; cluster: any; marqueurs: Map<string, any>; tuiles: any; clusterClass: any } | null>(null);
  const origineFocusRef = useRef<"liste" | "marqueur" | null>(null);
  const selectionRef = useRef<string | null>(null);
  useEffect(() => { selectionRef.current = selection; }, [selection]);

  const territoires = useMemo(() => territoiresPresents(points), [points]);

  // ---------------------------------------------------------------------------
  // Filtrage (recherche insensible aux accents, filtres et zone)
  // ---------------------------------------------------------------------------

  const enZone = useMemo(() => zone === "all" ? points : points.filter((p) => dansZone(p, zone)), [points, zone]);
  const qDiffere = useDeferredValue(q);

  // Correspondance étendue : la recherche par nom complet du groupe
  // (« Rassemblement National ») doit aussi trouver les élus au sigle « RN ».
  const matche = useCallback((p: Permanence, nq: string) => {
    if (!nq) return true;
    return correspond(p, nq) || rang(groupeAffiche(p.g), nq) < 99 || nq.split(" ").every((t) => norm([p.n, p.v, p.a, p.cp ?? "", groupeAffiche(p.g), p.g, regionPermanence(p), departement(p) ?? "", nomDepartement(departement(p) ?? "")].join(" ")).includes(t));
  }, []);

  const correspondances = useMemo(() => enZone.filter((p) => matche(p, norm(qDiffere))), [enZone, qDiffere, matche]);
  const filtrer = useCallback((p: Permanence, sauf?: "dep" | "region" | "groupe" | "chambre") =>
    (sauf === "dep" || !deps.length || deps.includes(departement(p) ?? "inconnu")) &&
    (sauf === "region" || !regions.length || regions.includes(regionPermanence(p))) &&
    (sauf === "groupe" || !groupes.length || groupes.includes(cleGroupe(p))) &&
    (sauf === "chambre" || chambres.has(p.c)), [deps, regions, groupes, chambres]);
  const resultats = useMemo(() => correspondances.filter((p) => filtrer(p)), [correspondances, filtrer]);

  const compteurs = useMemo(() => {
    const c: Record<string, number> = {};
    for (const p of correspondances.filter((p) => filtrer(p, "chambre"))) c[p.c] = (c[p.c] ?? 0) + 1;
    return c;
  }, [correspondances, filtrer]);
  const facettes = useMemo(() => ({
    dep: optionsFacette(points, correspondances.filter((p) => filtrer(p, "dep")), (p) => departement(p) ?? "inconnu", (p) => departement(p) ? departement(p) + " — " + nomDepartement(departement(p)!) : "Département non renseigné"),
    region: optionsFacette(points, correspondances.filter((p) => filtrer(p, "region")), regionPermanence, regionPermanence),
    groupe: optionsFacette(points, correspondances.filter((p) => filtrer(p, "groupe")), cleGroupe, (p) => groupeAffiche(p.g) + " (" + CHAMBRE_COURT[p.c] + ")"),
  }), [points, correspondances, filtrer]);
  const nombreFiltres = deps.length + regions.length + groupes.length + (zone !== "all" ? 1 : 0) + (CHAMBRES.filter((c) => points.some((p) => p.c === c)).length !== chambres.size ? 1 : 0);

  // Plus proche permanence quand la géolocalisation est active
  const idPlusProche = useMemo(() => {
    if (!pos || resultats.length === 0) return null;
    return ids.get(resultats.reduce((a, b) => (distanceKm(a, pos) <= distanceKm(b, pos) ? a : b))) ?? null;
  }, [pos, resultats, ids]);

  const groupesResultats = useMemo(() => {
    const parSlug = new Map<string, GroupeElu>();
    for (const p of resultats) {
      let g = parSlug.get(p.s);
      if (!g) { g = { slug: p.s, nom: p.n, chambre: p.c, groupe: p.g, permanences: [] }; parSlug.set(p.s, g); }
      g.permanences.push(p);
    }
    const liste = [...parSlug.values()];
    const nq = norm(q);
    if (tri === "pertinence" && nq) {
      const score = (g: GroupeElu) => Math.min(rang(g.nom, nq), ...g.permanences.map((p) => Math.min(rang(p.v, nq), rang(p.cp ?? "", nq), rang(p.a, nq), rang(groupeAffiche(p.g), nq)) + 6));
      liste.sort((a, b) => score(a) - score(b) || a.nom.localeCompare(b.nom, "fr"));
    }
    else if (tri === "pertinence") liste.sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
    else if (tri === "elu") liste.sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
    else if (tri === "ville") liste.sort((a, b) => a.permanences[0].v.localeCompare(b.permanences[0].v, "fr"));
    else if (tri === "distance" && pos) {
      for (const g of liste) g.permanences.sort((a, b) => distanceKm(a, pos) - distanceKm(b, pos));
      liste.sort((a, b) => distanceKm(a.permanences[0], pos) - distanceKm(b.permanences[0], pos));
    }
    return liste;
  }, [resultats, tri, q, pos]);

  // ---------------------------------------------------------------------------
  // Suggestions de recherche : parlementaires, villes, départements, groupes
  // ---------------------------------------------------------------------------

  // Départements présents dans les données, groupés par région (combobox).
  const depsParRegion = useCallback(() => {
    const presents = new Set<string>();
    for (const p of points) {
      const d = departement(p);
      if (d) presents.add(d);
    }
    const groupes: { region: string; deps: { code: string; nom: string }[] }[] = [];
    for (const [region, codes] of REGIONS) {
      const deps = codes.filter((c) => presents.has(c)).map((code) => ({ code, nom: nomDepartement(code) }));
      if (deps.length) groupes.push({ region, deps });
    }
    return groupes.flatMap((g) => g.deps.map((d) => ({ ...d, region: g.region })));
  }, [points]);

  const suggestions = useMemo(() => {
    const nq = norm(q);
    const out: { categorie: string; libelle: string; valeur: string }[] = [];
    const classe = (rows: Permanence[], champ: (p: Permanence) => string, detail?: (p: Permanence) => string) =>
      rows
        .map((p) => ({ p, score: rang(champ(p), nq) }))
        .filter((x) => x.score < 99)
        .sort((a, b) => a.score - b.score || champ(a.p).localeCompare(champ(b.p), "fr"))
        .slice(0, 6)
        .map(({ p }) => ({ libelle: champ(p) + (detail && detail(p) ? ", " + detail(p) : ""), valeur: champ(p) }));
    if (nq) {
      const vus = new Set<string>();
      const elus: Permanence[] = [];
      for (const p of enZone) { if (!vus.has("n" + p.n)) { vus.add("n" + p.n); elus.push(p); } }
      for (const s of classe(elus, (p) => p.n, (p) => p.v)) out.push({ categorie: "Parlementaires", ...s });
      const villes: Permanence[] = [];
      for (const p of enZone) { if (!vus.has("v" + p.v)) { vus.add("v" + p.v); villes.push(p); } }
      for (const s of classe(villes, (p) => p.v, (p) => { const d = departement(p); return d ? nomDepartement(d) : ""; })) out.push({ categorie: "Villes", ...s });
      for (const g of depsParRegion()) {
        if (rang(nomDepartement(g.code) + " " + g.code, nq) < 99) out.push({ categorie: "Départements", libelle: g.code + ", " + g.nom, valeur: g.code });
      }
      const groupes: Permanence[] = [];
      for (const p of enZone) { if (!vus.has("g" + p.g) && rang(groupeAffiche(p.g) + " " + p.g, nq) < 99) { vus.add("g" + p.g); groupes.push(p); } }
      for (const p of groupes.slice(0, 6)) out.push({ categorie: "Groupes parlementaires", libelle: groupeAffiche(p.g) + " (" + p.g + ")", valeur: p.g });
      for (const [region] of REGIONS) if (rang(region, nq) < 99) out.push({ categorie: "Régions", libelle: region, valeur: region });
    } else {
      let recentes: string[] = [];
      try { recentes = JSON.parse(sessionStorage.getItem(HISTOIRE_CLE) ?? "[]").filter((x: unknown) => typeof x === "string").slice(0, 5); } catch {}
      for (const r of recentes) out.push({ categorie: "Recherches récentes", libelle: r, valeur: r });
      for (const v of villesPopulaires(enZone, 4)) out.push({ categorie: "Villes", libelle: v, valeur: v });
    }
    return out.slice(0, 18);
  }, [q, enZone, depsParRegion]);

  // Recherche appliquée : si les résultats sont tous hors du territoire
  // affiché, propose le recentrage en changeant de zone automatiquement.
  const appliquerRecherche = useCallback((valeur: string, memoriser: boolean) => {
    setQ(valeur);
    setSuggestionsOuvertes(false);
    setIndexSuggestion(-1);
    if (memoriser && valeur.trim()) {
      try {
        const ancien: string[] = JSON.parse(sessionStorage.getItem(HISTOIRE_CLE) ?? "[]").filter((x: unknown) => typeof x === "string");
        const recentes = [valeur.trim(), ...ancien.filter((x) => norm(x) !== norm(valeur.trim()))].slice(0, 5);
        sessionStorage.setItem(HISTOIRE_CLE, JSON.stringify(recentes));
      } catch {}
    }
  }, []);

  // ---------------------------------------------------------------------------
  // Sélection d'une permanence : recentrage, marqueur actif, popup ancré
  // ---------------------------------------------------------------------------

  const choisir = useCallback((id: string, origine: "liste" | "marqueur") => {
    origineFocusRef.current = origine;
    setSelection(id);
    setModeMobile("carte");
  }, []);

  const fermerSelection = useCallback(() => {
    setSelection(null);
    const origine = origineFocusRef.current;
    const id = selection;
    origineFocusRef.current = null;
    requestAnimationFrame(() => {
      if (!id) return;
      if (origine === "liste") {
        workspaceRef.current?.querySelector<HTMLButtonElement>(`[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
      } else {
        const el = carteRef.current?.marqueurs.get(id)?.getElement?.();
        (el as HTMLElement | undefined)?.focus?.({ preventScroll: true });
      }
    });
  }, [selection]);

  // ---------------------------------------------------------------------------
  // URL partageable : q, ch, dep, zone et p (replaceState, aucune entrée
  // d'historique à chaque frappe)
  // ---------------------------------------------------------------------------

  const toutes = useMemo(() => CHAMBRES.filter((c) => points.some((p) => p.c === c)), [points]);
  useEffect(() => {
    if (!pret) return;
    try {
      const u = new URL(window.location.href);
      for (const k of ["q", "ch", "dep", "region", "groupe", "zone", "p"]) u.searchParams.delete(k);
      if (q.trim()) u.searchParams.set("q", q.trim());
      deps.forEach((v) => u.searchParams.append("dep", v));
      regions.forEach((v) => u.searchParams.append("region", v));
      groupes.forEach((v) => u.searchParams.append("groupe", v));
      if (chambres.size !== toutes.length) u.searchParams.set("ch", [...chambres].join(","));
      if (zone !== "all") u.searchParams.set("zone", zone);
      if (selection) u.searchParams.set("p", selection);
      window.history.replaceState(null, "", u.href);
    } catch {}
  }, [q, deps, regions, groupes, chambres, zone, selection, pret, toutes]);

  // Restauration à l'ouverture d'un lien partagé (après hydratation).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("q")) setQ(params.get("q") ?? "");
    setDeps([...new Set(params.getAll("dep"))]);
    setRegions([...new Set(params.getAll("region"))]);
    setGroupes([...new Set(params.getAll("groupe"))]);
    if (params.has("ch")) {
      const c = (params.get("ch") ?? "").split(",").filter((x) => (CHAMBRES as string[]).includes(x));
      setChambres(new Set(c as ChambrePermanence[]));
    }
    const z = params.get("zone");
    if (z && (z === "metro" || territoires.some((t) => t.code === z))) setZone(z);
    if (params.has("p")) setSelection(params.get("p"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------------------------------------------------------------------
  // Leaflet : initialisation côté client (import dynamique, pas de SSR)
  // ---------------------------------------------------------------------------

  useEffect(() => {
    let annule = false;
    (async () => {
      const mod = await import("leaflet");
      // markercluster 2.0 est un module ES à exports nommés : il n'enrichit
      // plus l'objet Leaflet, la classe MarkerClusterGroup voyage à part.
      const { MarkerClusterGroup } = await import("leaflet.markercluster");
      // Turbopack : le namespace renvoyé par import() est une capture des
      // clés de l'objet Leaflet (CommonJS). L'objet réel reste exposé sous
      // « default » : on l'utilise en priorité, avec repli sur le namespace.
      const L = (mod as unknown as { default?: typeof import("leaflet") }).default ?? mod;
      if (annule || !mapElRef.current) return;
      const carte = L.map(mapElRef.current, { zoomControl: false, minZoom: 2, maxZoom: 19, scrollWheelZoom: true });
      carte.attributionControl.setPrefix(false);
      const tuiles = L.tileLayer(TUILES_URL, { attribution: ATTRIBUTION, maxZoom: 19, crossOrigin: true });
      tuiles.on("tileerror", () => setTuilesErreur(true));
      tuiles.on("tileload", () => setTuilesErreur(false));
      tuiles.addTo(carte);
      carte.fitBounds(L.latLngBounds(METRO), { padding: [18, 18], maxZoom: 7 });
      carte.on("dragstart", () => setHint(false));
      carte.on("zoomend", () => {
        const c = carteRef.current;
        if (!c) return;
        const avec = c.map.getZoom() >= 12;
        for (const m of c.marqueurs.values()) {
          const o = m.options as { initiales?: string; senat?: boolean; actif?: boolean };
          m.setIcon(icone(L, !!o.senat, o.initiales ?? "", avec, !!o.actif));
        }
      });
      carteRef.current = { L, map: carte, cluster: null, marqueurs: new Map(), tuiles, clusterClass: MarkerClusterGroup };
      setPret(true);
    })().catch((err) => {
      // Sans cela, un échec d'initialisation serait silencieux : la carte
      // resterait grise sans aucune erreur (promesse rejettée non suivie).
      console.error("Initialisation de la carte impossible :", err);
    });
    return () => { annule = true; carteRef.current?.map?.remove(); carteRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cluster (recréé quand le mode densité change)
  useEffect(() => {
    const c = carteRef.current;
    if (!pret || !c) return;
    const { L, map } = c;
    if (c.cluster) { map.removeLayer(c.cluster); c.cluster = null; }
    // Filet de sécurité : si la classe n'est pas disponible (interop du
    // bundler), les marqueurs s'affichent sans regroupement plutôt que de
    // casser la page.
    let cluster: import("leaflet").LayerGroup;
    if (typeof c.clusterClass === "function") {
      cluster = new c.clusterClass({
        maxClusterRadius: (zoom: number) => zoom < 8 ? 68 : 48,
        disableClusteringAtZoom: 15,
        showCoverageOnHover: false,
        spiderfyOnMaxZoom: true,
        iconCreateFunction: (g: any) => {
          const enfants: any[] = g.getAllChildMarkers();
          const s = enfants.some((m) => m.options.senat);
          const a = enfants.some((m) => !m.options.senat);
          return L.divIcon({
            html: `<span>${enfants.length}</span>`,
            className: "dp-cluster" + (s && a ? " mix" : s ? " s" : ""),
            iconSize: [44, 44], iconAnchor: [22, 22],
          });
        },
      });
    } else {
      console.error("Leaflet.markercluster : classe introuvable, affichage sans regroupement.");
      cluster = L.layerGroup();
    }
    c.marqueurs.clear();
    c.cluster = cluster;
    map.addLayer(cluster);
    setRebuild((n) => n + 1);
  }, [pret]);

  // Marqueurs : reconstruits quand le filtrage change
  useEffect(() => {
    const c = carteRef.current;
    if (!pret || !c?.cluster) return;
    const { L, cluster, marqueurs } = c;
    const voulus = new Set(resultats.map((p) => ids.get(p)!));
    for (const [id, m] of marqueurs) {
      if (!voulus.has(id)) { cluster.removeLayer(m); marqueurs.delete(id); }
    }
    for (const p of resultats) {
      const id = ids.get(p)!;
      if (marqueurs.has(id)) continue;
      const m = L.marker([p.lat, p.lon], {
        icon: icone(L, p.c === "senat", initiales(p.n), c.map.getZoom() >= 12, false),
        title: p.n + ", " + CHAMBRE_COURT[p.c],
        alt: "Permanence de " + p.n + ", " + p.v,
        keyboard: true,
        id, initiales: initiales(p.n), senat: p.c === "senat", actif: false,
      } as any);
      m.bindPopup(popupHtml(p, id), { className: "popup-permanence", closeButton: true, maxWidth: 300, autoPanPadding: [12, 12] });
      m.on("click", () => choisir(id, "marqueur"));
      // Fermeture du popup (croix Leaflet) : on désélectionne et le focus
      // revient au marqueur à l'origine de l'ouverture.
      m.on("popupclose", () => {
        if (selectionRef.current === id) {
          setSelection(null);
          const el = m.getElement?.();
          (el as HTMLElement | undefined)?.focus?.({ preventScroll: true });
          origineFocusRef.current = null;
        }
      });
      marqueurs.set(id, m);
      cluster.addLayer(m);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultats, rebuild, pret, choisir, ids]);

  // Cadrage quand la zone change (métropole ou territoire ultramarin)
  useEffect(() => {
    const c = carteRef.current;
    if (!pret || !c) return;
    const pts = zone === "metro" || zone === "all"
      ? METRO
      : points.filter((p) => dansZone(p, zone)).map((p) => [p.lat, p.lon] as [number, number]);
    c.map.fitBounds(c.L.latLngBounds(pts), { padding: [18, 18], maxZoom: zone === "metro" || zone === "all" ? 7 : 10 });
    setHint(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zone, pret]);

  // Cadrer les résultats quand une recherche ou un filtre est appliqué.
  useEffect(() => {
    const c = carteRef.current;
    if (!pret || !c || !resultats.length || selectionRef.current) return;
    if (!qDiffere.trim() && !deps.length && !regions.length && !groupes.length && chambres.size === toutes.length) return;
    c.map.fitBounds(c.L.latLngBounds(resultats.map((p) => [p.lat, p.lon] as [number, number])), { padding: [40, 40], maxZoom: 12, animate: false });
  }, [pret, resultats, qDiffere, deps, regions, groupes, chambres, toutes.length]);

  // Ne jamais conserver une fiche sélectionnée qui ne fait plus partie des résultats.
  useEffect(() => {
    if (selection && !resultats.some((p) => ids.get(p) === selection)) setSelection(null);
  }, [selection, resultats, ids]);

  // Sélection : mise en évidence + recentrage doux + popup (Échap referme)
  useEffect(() => {
    const c = carteRef.current;
    if (!pret || !c) return;
    for (const [id, m] of c.marqueurs) {
      const o = m.options as { initiales?: string; senat?: boolean };
      const actif = id === selection;
      if ((m.options as any).actif !== actif) {
        (m.options as any).actif = actif;
        m.setIcon(icone(c.L, !!o.senat, o.initiales ?? "", c.map.getZoom() >= 12, actif));
      }
    }
    if (selection) {
      const m = c.marqueurs.get(selection);
      if (m) {
        c.map.invalidateSize();
        const ouvrir = () => { if (selectionRef.current === selection) m.openPopup(); };
        if (typeof c.cluster?.zoomToShowLayer === "function") {
          c.cluster.zoomToShowLayer(m, ouvrir);
        } else {
          c.map.setView(m.getLatLng(), Math.max(13, c.map.getZoom()), { animate: false });
          ouvrir();
        }
      }
    } else {
      c.map.closePopup();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection, pret, resultats]);

  // Hauteur de l'espace de travail + invalidateSize au redimensionnement
  const mesurer = useCallback(() => {
    const w = workspaceRef.current;
    if (!w) return;
    const haut = w.getBoundingClientRect().top + window.scrollY;
    w.style.setProperty("--workspace-height", Math.max(230, window.innerHeight - haut - 12) + "px");
  }, []);
  useEffect(() => {
    mesurer();
    window.addEventListener("resize", mesurer);
    const ro = new ResizeObserver(() => { carteRef.current?.map?.invalidateSize(); mesurer(); });
    if (mapboxRef.current) ro.observe(mapboxRef.current);
    return () => { window.removeEventListener("resize", mesurer); ro.disconnect(); };
  }, [mesurer]);
  useEffect(() => { mesurer(); }, [modeMobile, filtresOuverts, mesurer]);

  // Échap : ferme le popup et rend le focus, quitte le plein écran de repli
  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (mapboxRef.current?.classList.contains("plein-ecran-repli")) { pleinEcran(false); return; }
      if (selection) { e.preventDefault(); fermerSelection(); }
      else carteRef.current?.map?.closePopup();
    };
    document.addEventListener("keydown", surTouche);
    return () => document.removeEventListener("keydown", surTouche);
  }, [selection, fermerSelection]);

  // ---------------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------------

  function reinitialiser() {
    setQ(""); setDeps([]); setRegions([]); setGroupes([]); setTri("pertinence"); setPos(null); setNotice("");
    setChambres(new Set(CHAMBRES.filter((c) => points.some((p) => p.c === c))));
    setSelection(null); setZone("all");
  }

  function autourDeMoi() {
    if (!points.length) return;
    if (!navigator.geolocation) { setNotice("La géolocalisation n'est pas disponible dans ce navigateur."); return; }
    setNotice("Recherche de votre position…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const position = { lat: p.coords.latitude, lon: p.coords.longitude };
        setPos(position);
        setTri("distance");
        setNotice("Distances indicatives, à vol d'oiseau.");
        if (!resultats.length) return;
        const plusProche = resultats.reduce((a, b) => (distanceKm(a, position) <= distanceKm(b, position) ? a : b));
        choisir(ids.get(plusProche)!, "liste");
      },
      () => setNotice("Position indisponible ou refusée. Recherchez une ville ou un département."),
      { timeout: 8000, maximumAge: 60000 },
    );
  }

  function pleinEcran(entrer: boolean) {
    const b = mapboxRef.current;
    if (!b) return;
    if (!entrer) {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      b.classList.remove("plein-ecran-repli");
      setPleinEcranActif(false);
    } else if (b.requestFullscreen) {
      b.requestFullscreen().then(() => setPleinEcranActif(true)).catch(() => { b.classList.add("plein-ecran-repli"); setPleinEcranActif(true); });
    } else {
      b.classList.add("plein-ecran-repli");
      setPleinEcranActif(true);
    }
  }

  useEffect(() => {
    const suivre = () => {
      setPleinEcranActif(document.fullscreenElement === mapboxRef.current || !!mapboxRef.current?.classList.contains("plein-ecran-repli"));
      requestAnimationFrame(() => carteRef.current?.map?.invalidateSize());
    };
    document.addEventListener("fullscreenchange", suivre);
    return () => document.removeEventListener("fullscreenchange", suivre);
  }, []);

  // ---------------------------------------------------------------------------
  // Clavier : combobox de recherche et navigation dans la liste
  // ---------------------------------------------------------------------------

  function surToucheRecherche(e: KEvent<HTMLInputElement>) {
    if (e.key === "Escape" && suggestionsOuvertes) { e.stopPropagation(); e.preventDefault(); setSuggestionsOuvertes(false); setIndexSuggestion(-1); return; }
    if (["ArrowDown", "ArrowUp"].includes(e.key) && suggestionsOuvertes && suggestions.length) {
      e.preventDefault();
      const n = e.key === "ArrowDown" ? (indexSuggestion + 1) % suggestions.length : (indexSuggestion - 1 + suggestions.length) % suggestions.length;
      setIndexSuggestion(n);
      document.getElementById("suggestion-" + n)?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (suggestionsOuvertes && indexSuggestion >= 0 && suggestions[indexSuggestion]) appliquerRecherche(suggestions[indexSuggestion].valeur, true);
      else appliquerRecherche((e.target as HTMLInputElement).value, true);
    }
  }

  function surToucheListe(e: KEvent<HTMLDivElement>) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const boutons = [...(e.currentTarget.querySelectorAll<HTMLButtonElement>("[data-id]") ?? [])];
    if (!boutons.length) return;
    e.preventDefault();
    const i = boutons.indexOf(document.activeElement as HTMLButtonElement);
    const n = e.key === "Home" ? 0 : e.key === "End" ? boutons.length - 1 : Math.max(0, Math.min(boutons.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)));
    boutons[n].focus();
  }

  // ---------------------------------------------------------------------------
  // Rendu
  // ---------------------------------------------------------------------------

  const villesVides = useMemo(() => villesPopulaires(enZone, 4), [enZone]);

  return (
    <section
      ref={workspaceRef}
      className={"cp-app workspace" + (modeMobile === "liste" ? " mobile-list" : " mobile-map") + (filtresOuverts ? " filtres-ouverts" : "")}
      aria-label="Recherche de permanences"
    >
      <aside className="sidebar">
        <div className="searchblock">
          <h2>Trouver une permanence</h2>
          <div className="searchrow">
            <label className="search">
              <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
              <input
                type="search" placeholder="Élu, ville, code postal…" aria-label="Rechercher un élu, une ville, une adresse, un département ou un groupe"
                role="combobox" aria-autocomplete="list" aria-expanded={suggestionsOuvertes} aria-controls="suggestions" aria-activedescendant={suggestionsOuvertes && indexSuggestion >= 0 ? "suggestion-" + indexSuggestion : undefined}
                autoComplete="off" value={q}
                onChange={(e) => { setQ(e.target.value); setSuggestionsOuvertes(true); setIndexSuggestion(-1); }}
                onFocus={() => { setSuggestionsOuvertes(true); setIndexSuggestion(-1); }}
                onKeyDown={surToucheRecherche}
                onBlur={() => setTimeout(() => setSuggestionsOuvertes(false), 120)}
              />
              {q && <button className="clear" aria-label="Effacer la recherche" onClick={() => appliquerRecherche("", false)}>×</button>}
            </label>
            <button className="near" aria-label="Autour de moi" title="Autour de moi" onClick={autourDeMoi}>
              <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3" /></svg>
            </button>
          </div>
          {suggestionsOuvertes && suggestions.length > 0 && (
            <div className="suggestions" role="listbox" id="suggestions">
              {suggestions.map((s, i) => (
                <div key={i}>
                  {(i === 0 || suggestions[i - 1].categorie !== s.categorie) && <div className="suggesthead" role="presentation">{s.categorie}</div>}
                  <div className="suggestoption" id={"suggestion-" + i} role="option" aria-selected={i === indexSuggestion}
                    onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setIndexSuggestion(i)}
                    onClick={() => appliquerRecherche(s.valeur, true)}>{s.libelle}</div>
                </div>
              ))}
            </div>
          )}
          <button className="filtertoggle" aria-expanded={filtresOuverts} aria-controls="filtres" onClick={() => setFiltresOuverts(!filtresOuverts)}>
            <span>Filtres{nombreFiltres > 0 ? " (" + nombreFiltres + ")" : ""}</span>
            <span aria-hidden="true">⌄</span>
          </button>
          <div className="filters" id="filtres">
            <div className="fieldhead">
              <span>Chambre parlementaire</span>
              <button className="reset" onClick={reinitialiser}>Réinitialiser</button>
            </div>
            <div className="chips">
              {CHAMBRES.map((c) => {
                const total = compteurs[c] ?? 0;
                const jamais = !points.some((p) => p.c === c);
                return (
                  <button
                    key={c} className={"chip" + (c === "senat" ? " s" : "") + (c === "europarl" ? " e" : "")}
                    aria-pressed={chambres.has(c)} disabled={jamais}
                    title={jamais ? "Aucune permanence recensée pour cette chambre" : undefined}
                    onClick={() => setChambres((s) => {
                      const n = new Set(s);
                      if (n.has(c)) n.delete(c); else n.add(c);
                      return n;
                    })}
                  >
                    <span className="dot" aria-hidden="true" />
                    {c === "assemblee" ? "Députés" : c === "senat" ? "Sénateurs" : "Eurodéputés"}
                    <span className="num">{total}</span>
                  </button>
                );
              })}
            </div>
            <div className="facet-grid">
              <Facette titre="Départements" options={facettes.dep} selection={deps} onChange={setDeps} />
              <Facette titre="Régions" options={facettes.region} selection={regions} onChange={setRegions} />
              <Facette titre="Groupes parlementaires" options={facettes.groupe} selection={groupes} onChange={setGroupes} />
            </div>
            {(deps.length + regions.length + groupes.length > 0) && <div className="filtres-actifs">
              {([{values:deps,set:setDeps,options:facettes.dep},{values:regions,set:setRegions,options:facettes.region},{values:groupes,set:setGroupes,options:facettes.groupe}]).map(({values,set,options},index) => values.map((value) => <button key={index + ":" + value} onClick={() => set(values.filter((x) => x !== value))} aria-label={"Retirer " + (options.find((o) => o.value === value)?.label ?? value)}>{options.find((o) => o.value === value)?.label ?? value} ×</button>))}
            </div>}
          </div>
        </div>
        <div className="mobiletoggle" role="group" aria-label="Affichage mobile">
          <button aria-pressed={modeMobile === "carte"} onClick={() => setModeMobile("carte")}>Carte</button>
          <button aria-pressed={modeMobile === "liste"} onClick={() => setModeMobile("liste")}>Liste ({resultats.length})</button>
        </div>
        <div className="reshead">
          <div className="rescount"><strong aria-live="polite">{resultats.length} permanence{resultats.length > 1 ? "s" : ""}</strong><small>{groupesResultats.length} élu{groupesResultats.length > 1 ? "s" : ""}</small></div>
          <select aria-label="Trier les résultats" value={tri}
            onChange={(e) => {
              const v = e.target.value as Tri;
              if (v === "distance" && !pos) { setNotice("Activez « Autour de moi » pour trier par distance."); return; }
              setTri(v);
            }}>
            <option value="pertinence">Pertinence</option>
            <option value="elu">Élu A-Z</option>
            <option value="ville">Ville A-Z</option>
            <option value="distance">Distance</option>
          </select>
        </div>
        <p className="notice" role="status">{notice}</p>
        <div className="results" onKeyDown={surToucheListe}>
          {groupesResultats.length === 0 ? (
            <div className="empty">
              <strong>Aucune permanence trouvée</strong>
              <p>Modifiez votre recherche ou explorez une autre ville.</p>
              <div className="emptycities">
                {villesVides.map((v) => <button key={v} onClick={() => { reinitialiser(); appliquerRecherche(v, true); }}>{v}</button>)}
              </div>
              <button className="empty-near" onClick={() => { reinitialiser(); autourDeMoi(); }}>Autour de moi</button>
              <button className="empty-reset" onClick={reinitialiser}>Réinitialiser les filtres</button>
            </div>
          ) : (
            groupesResultats.map((g) => (
              <Resultat key={g.slug} groupe={g} ids={ids} pos={pos} selection={selection} plusProche={idPlusProche} onChoisir={choisir} />
            ))
          )}
        </div>
        <p className="footnote">
          Adresses des permanences collectées sur les sites de l&apos;Assemblée nationale et du Sénat, géocodées via la Base Adresse Nationale (Géoplateforme).
          {maj ? " Dernière mise à jour : " + maj + "." : ""}
        </p>
      </aside>
      <div className="mapbox" ref={mapboxRef}>
        <div ref={mapElRef} className="carte" role="region" aria-label="Carte interactive des permanences" />
        {tuilesErreur && (
          <div className="maperror">
            Le fond OpenStreetMap n&apos;a pas pu être chargé.{" "}
            <button onClick={() => {
              const c = carteRef.current;
              if (!c) return;
              c.map.removeLayer(c.tuiles);
              c.tuiles.addTo(c.map);
              setTuilesErreur(false);
            }}>Réessayer</button>{" "}
            <a href="https://www.openstreetmap.org/" target="_blank" rel="noopener">Ouvrir OpenStreetMap</a>. La liste des permanences reste disponible.
          </div>
        )}
        <div className="maptop">
          <select className="territory" aria-label="Territoire affiché" value={zone} onChange={(e) => { setZone(e.target.value); setSelection(null); }}>
            <option value="all">France entière</option>
            <option value="metro">France métropolitaine</option>
            {territoires.map((t) => <option key={t.code} value={t.code}>{t.nom}</option>)}
          </select>
        </div>
        {hint && <div className="maphint">Glissez pour déplacer la carte</div>}
        <div className="maptools">
          <div>
            <button aria-label="Zoom avant" title="Zoom avant" onClick={() => carteRef.current?.map?.zoomIn()}>+</button>
            <button aria-label="Zoom arrière" title="Zoom arrière" onClick={() => carteRef.current?.map?.zoomOut()}>−</button>
          </div>
          <button
            aria-label="Vue initiale" title="Vue initiale"
            onClick={() => {
              const c = carteRef.current;
              if (!c) return;
              setSelection(null);
              const pts = zone === "metro" || zone === "all" ? METRO : points.filter((p) => dansZone(p, zone)).map((p) => [p.lat, p.lon] as [number, number]);
              c.map.fitBounds(c.L.latLngBounds(pts), { padding: [18, 18], maxZoom: zone === "metro" || zone === "all" ? 7 : 10 });
              setHint(true);
            }}
          >
            <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9a9 9 0 1 1 2 9M3 3v6h6" /></svg>
          </button>
          <button
            aria-label={pleinEcranActif ? "Quitter le plein écran" : "Plein écran"}
            title={pleinEcranActif ? "Quitter le plein écran" : "Plein écran"}
            aria-pressed={pleinEcranActif}
            onClick={() => pleinEcran(!pleinEcranActif)}
          >
            <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5" /></svg>
          </button>
        </div>
        <button className="floatlist" onClick={() => setModeMobile("liste")} aria-label={"Voir la liste, " + resultats.length + " résultats"}>
          Liste <span>{resultats.length}</span>
        </button>

        <div className="legend">
          <span><i className="dot" aria-hidden="true" />Députés</span>
          <span><i className="dot s" aria-hidden="true" />Sénateurs</span>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Un résultat : un élu, une ou plusieurs permanences sélectionnables
// ---------------------------------------------------------------------------

function Resultat({ groupe, ids, pos, selection, plusProche, onChoisir }: {
  groupe: GroupeElu;
  ids: Map<Permanence, string>;
  pos: { lat: number; lon: number } | null;
  selection: string | null;
  plusProche: string | null;
  onChoisir: (id: string, origine: "liste" | "marqueur") => void;
}) {
  const photo = cheminPhoto(groupe.chambre, groupe.slug, 96);
  return (
    <article className="result">
      <span className="avatar" aria-hidden="true">
        {photo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt="" width={44} height={44} loading="lazy"
            onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
        )}
        <b>{initiales(groupe.nom)}</b>
      </span>
      <div className="resulttext">
        <strong>{groupe.nom}</strong>
        <small className="resultpolitics">{CHAMBRE_COURT[groupe.chambre]}, {groupeAffiche(groupe.groupe)}</small>
        {groupe.permanences.map((p) => {
          const id = ids.get(p)!;
          const d = departement(p);
          const km = pos ? Math.round(distanceKm(p, pos)) : null;
          return (
            <button key={id} className="permbtn" data-id={id} aria-pressed={selection === id}
              onClick={() => onChoisir(id, "liste")}>
              <span className="resultplace">{p.v}{d ? " (" + d + ")" : ""}</span>
              <span className="resultaddress">{p.a || "Adresse non renseignée"}{p.cp ? ", " + p.cp : ""}</span>
              {km !== null && (
                <span className="distanceinfo">
                  {id === plusProche && <span className="nearest">Plus proche</span>}
                  {km} km à vol d&apos;oiseau
                </span>
              )}
            </button>
          );
        })}
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Marqueurs et popup (HTML ancré par Leaflet au marqueur sélectionné)
// ---------------------------------------------------------------------------

function icone(L: typeof import("leaflet"), senat: boolean, initialesTxt: string, avecInitiales: boolean, actif: boolean) {
  return L.divIcon({
    html: avecInitiales ? `<span class="pin-init">${esc(initialesTxt)}</span>` : "<span></span>",
    className: "dp-pin" + (senat ? " s" : "") + (actif ? " active" : ""),
    iconSize: [48, 48], iconAnchor: [24, 24],
  });
}

function popupHtml(p: Permanence, id: string): string {
  const d = departement(p);
  const photo = cheminPhoto(p.c, p.s, 96);
  const signaler = "/contact?sujet=erreur&message=" + encodeURIComponent(
    `Signalement depuis la carte des permanences : ${p.n}, permanence « ${p.a}, ${p.cp ?? ""} ${p.v} » (référence ${id}).`,
  );
  const init = esc(initiales(p.n));
  return `
    <div class="pp-photo">
      <span class="pp-vignette">${photo ? `<img src="${esc(photo)}" alt="Photo officielle de ${esc(p.n)}" width="56" height="56" loading="lazy" onerror="this.style.display='none'">` : ""}<b>${init}</b></span>
      <div>
        <div class="tag"><i class="dot${p.c === "senat" ? " s" : ""}"></i>${esc(CHAMBRE_COURT[p.c])}</div>
        <h3>${esc(p.n)}</h3>
      </div>
    </div>
    <div class="pp-groupe">${esc(groupeAffiche(p.g))}</div>
    <div class="addressline">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>
      <div>
        <strong>Permanence parlementaire</strong>
        <p class="street">${esc(p.a)}</p>
        <p class="locality">${esc(p.cp ? p.cp + " " : "")}${esc(p.v)}${d ? ", " + esc(nomDepartement(d)) : ""}</p>
      </div>
    </div>
    <p class="pp-horaires">Horaires non renseignés. Vérifiez les modalités d’accueil avant votre déplacement.</p>
    <div class="actions">
      <a class="primary" href="/parlementaires/${esc(p.s)}">Consulter la fiche de l’élu</a>
      <a href="https://www.openstreetmap.org/directions?to=${p.lat}%2C${p.lon}" target="_blank" rel="noopener">Itinéraire, OpenStreetMap</a>

    </div>
    <a class="signaler" href="${esc(signaler)}">Signaler une erreur</a>
  `.replace(/[\s\n]+</g, "<");
}
