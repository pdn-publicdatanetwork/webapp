"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import LogoCommission from "@/app/_components/LogoCommission";
import Photo from "@/app/_components/Photo";
import { couleurParti } from "@/lib/couleurs";
import { CHAMBRE_LONG, dateLongue } from "@/lib/format";
import type { LigneCommission } from "./_annuaire";

// Annuaire interactif des commissions : l'onglet de chambre (sans
// rechargement), les filtres par type et thématique, la recherche, le tri,
// les vues cartes et liste et l'export CSV restent côté client ; les
// données sont agrégées et cachées côté serveur (cf. _annuaire.tsx).
// L'état des filtres suit l'adresse (?ch=…&type=…&theme=…&q=…) : une
// recherche ou un filtre donnent une adresse partageable.

const CHAMBRES = ["assemblee", "senat", "europarl"] as const;

const LOGOS: Record<string, string> = {
  assemblee: "/logos/assemblee-nationale.svg",
  senat: "/logos/senat.svg",
  europarl: "/logos/parlement-europeen.svg",
};

const CATEGORIES = {
  all: "Toutes",
  permanente: "Permanentes",
  autreCommission: "Autres commissions",
  enquete: "Enquête et spéciales",
  delegation: "Délégations et offices",
} as const;
type Categorie = keyof typeof CATEGORIES;

const TRIS = {
  ordre: "Ordre institutionnel",
  nom: "Nom (A–Z)",
  effectif: "Effectif décroissant",
  mixite: "Mixité décroissante",
} as const;
type Tri = keyof typeof TRIS;

const norme = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// Onglet de type d'une ligne : les permanentes du référentiel, les
// commissions d'enquête et spéciales, les délégations, offices et missions,
// le reste (organes de type « commission » hors référentiel) avec les
// autres commissions.
const categorieDe = (l: LigneCommission): Categorie => {
  if (l.permanent) return "permanente";
  if (l.type === "commission_enquete" || l.type === "commission_speciale") return "enquete";
  if (l.type === "delegation" || l.type === "office" || l.type === "mission") return "delegation";
  return "autreCommission";
};

// Indice de mixité signé, méthode MixiParl' : 100 % à la parité, signe
// négatif pour une majorité masculine, positif pour une majorité féminine.
// Ici calculé sur les membres de la commission (distinct de la mixité de
// leurs équipes de collaborateurs).
const indiceMixite = (f: number, h: number): string | null => {
  const n = f + h;
  if (!n) return null;
  const v = (200 * Math.min(f, h)) / n;
  const s = f === h ? "" : f > h ? "+" : "−";
  return `${s}${v.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
};

const tauxMixite = (f: number, h: number): number | null =>
  f + h > 0 ? 1 - Math.abs((2 * f) / (f + h) - 1) : null;

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

export default function AnnuaireInteractif({
  lignes, chambreInitiale = "all", dateSynchro,
}: { lignes: LigneCommission[] | null; chambreInitiale?: string; dateSynchro: string }) {
  const [chambre, setChambre] = useState(chambreInitiale);
  const [categorie, setCategorie] = useState<Categorie>("all");
  const [recherche, setRecherche] = useState("");
  const [theme, setTheme] = useState("");
  const [tri, setTri] = useState<Tri>("ordre");
  const [vue, setVue] = useState<"cartes" | "liste">("cartes");

  // L'état suit l'adresse, sans recharger la page.
  useEffect(() => {
    try {
      const p = new URLSearchParams();
      if (chambre !== "all") p.set("ch", chambre);
      if (categorie !== "all") p.set("type", categorie);
      if (theme) p.set("theme", theme);
      if (recherche.trim()) p.set("q", recherche.trim());
      const s = p.toString();
      history.replaceState(null, "", location.pathname + (s ? `?${s}` : ""));
    } catch {
      //Adresse non modifiable (sandbox, test) : sans conséquence.
    }
  }, [chambre, categorie, theme, recherche]);

  const themes = useMemo(
    () => [...new Set((lignes ?? []).map((l) => l.theme).filter((t): t is string => Boolean(t)))]
      .sort((a, b) => a.localeCompare(b, "fr")),
    [lignes]);

  const filtrees = useMemo(() => {
    if (!lignes) return [];
    const q = norme(recherche.trim());
    const out = lignes.filter((l) =>
      (chambre === "all" || l.chambre === chambre)
      && (categorie === "all" || categorieDe(l) === categorie)
      && (!theme || l.theme === theme)
      && (!q || norme([
        l.libelle, l.typeLibelle, l.theme ?? "", l.code,
        l.president?.nom ?? "", l.president?.groupe ?? "", l.president?.groupe_libelle ?? "",
        CHAMBRE_LONG[l.chambre],
      ].join(" ")).includes(q)));
    const parNom = (a: LigneCommission, b: LigneCommission) => a.libelle.localeCompare(b.libelle, "fr");
    out.sort((a, b) => {
      if (tri === "nom") return parNom(a, b);
      if (tri === "effectif") return b.effectif - a.effectif || parNom(a, b);
      if (tri === "mixite") {
        return (tauxMixite(b.femmes, b.hommes) ?? -1) - (tauxMixite(a.femmes, a.hommes) ?? -1) || parNom(a, b);
      }
      return a.ordre - b.ordre;
    });
    return out;
  }, [lignes, chambre, categorie, theme, recherche, tri]);

  const compter = (c: string, cat: Categorie) =>
    (lignes ?? []).filter((l) => (c === "all" || l.chambre === c) && (cat === "all" || categorieDe(l) === cat)).length;

  const reinitialiser = () => {
    setChambre(chambreInitiale);
    setCategorie("all");
    setRecherche("");
    setTheme("");
    setTri("ordre");
  };

  const exporterCsv = () => {
    const tete = ["Chambre", "Commission", "Type", "Thématique", "Présidence", "Groupe du président", "Membres", "Groupes", "Femmes", "Hommes", "Indice de mixité"];
    const cellule = (v: string | number | null) => `"${String(v ?? "").replaceAll('"', '""')}"`;
    const corps = filtrees.map((l) => [
      CHAMBRE_LONG[l.chambre], l.libelle, l.typeLibelle, l.theme ?? "",
      l.president?.nom ?? "", l.president?.groupe ?? "",
      l.effectif, l.groupes, l.femmes, l.hommes, indiceMixite(l.femmes, l.hommes) ?? "",
    ]);
    const csv = [tete, ...corps].map((r) => r.map(cellule).join(";")).join("\r\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "commissions-dataparl.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const titre =
    chambre === "assemblee" ? "Les commissions de l'Assemblée nationale"
    : chambre === "senat" ? "Les commissions du Sénat"
    : chambre === "europarl" ? "Les commissions du Parlement européen"
    : "Les commissions parlementaires";

  const chambresVisibles = chambre === "all" ? [...CHAMBRES] : [chambre];

  return (
    <div className="annuaire-transversal">
      <div className="hero-annuaire">
        <div>
          <h1>{titre}</h1>
          <p className="lead">
            Les commissions des trois chambres : leur composition en cours, leur présidence, leur mixité
            et les équipes de leurs membres. Les chiffres datent de la dernière synchronisation des données.
          </p>
        </div>
        <div className="actions-annuaire">
          <a className="btn btn-jaune" href="/alertes">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 8a6 6 0 0 0-12 0c0 8-3 8-3 10h18c0-2-3-2-3-10" />
              <path d="m10 20a2 2 0 0 0 4 0" />
            </svg>
            Configurer une alerte
          </a>
          <button type="button" className="btn secondaire" onClick={exporterCsv}>
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" />
            </svg>
            CSV
          </button>
        </div>
      </div>

      <div className="insts-annuaire">
        {CHAMBRES.map((c) => {
          const permanentes = compter(c, "permanente");
          const autres = compter(c, "all") - permanentes;
          return (
            <button key={c} type="button" className={"inst-annuaire" + (chambre === c ? " actif" : "")}
              onClick={() => setChambre(chambre === c ? "all" : c)} aria-pressed={chambre === c}>
              <img src={LOGOS[c]} alt="" width="28" height="28" aria-hidden="true" />
              <span>
                <strong>{CHAMBRE_LONG[c]}</strong>
                <small>
                  {pluriel(permanentes, "commission permanente")}
                  {autres > 0 ? ` · +${autres} autres organes` : ""}
                </small>
              </span>
              <span className="num">{permanentes}</span>
            </button>
          );
        })}
      </div>

      <nav className="tabs-annuaire" aria-label="Types de commissions">
        {(Object.keys(CATEGORIES) as Categorie[]).map((k) => (
          <button key={k} type="button" className={categorie === k ? "actif" : ""} onClick={() => setCategorie(k)}>
            {CATEGORIES[k]}
            <span className="compteur-onglet-annuaire"> {compter(chambre, k)}</span>
          </button>
        ))}
      </nav>

      <div className="controls-annuaire">
        <label className="recherche-annuaire">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="m16 16 5 5" />
          </svg>
          <input type="search" placeholder="Rechercher une commission, une présidence…"
            value={recherche} onChange={(e) => setRecherche(e.target.value)}
            aria-label="Rechercher une commission" />
        </label>
        <select value={theme} onChange={(e) => setTheme(e.target.value)} aria-label="Thématique">
          <option value="">Toutes les thématiques</option>
          {themes.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select value={tri} onChange={(e) => setTri(e.target.value as Tri)} aria-label="Tri">
          {(Object.keys(TRIS) as Tri[]).map((k) => <option key={k} value={k}>{TRIS[k]}</option>)}
        </select>
        <div className="vues-membres switch-annuaire">
          <button type="button" aria-pressed={vue === "cartes"} onClick={() => setVue("cartes")}>▦ Cartes</button>
          <button type="button" aria-pressed={vue === "liste"} onClick={() => setVue("liste")}>☰ Liste</button>
        </div>
      </div>

      <div className="resultat-annuaire">
        <span role="status">
          {pluriel(filtrees.length, "commission")} · {chambre === "all" ? "toutes les chambres" : CHAMBRE_LONG[chambre]}
        </span>
        <button type="button" className="reinit" onClick={reinitialiser}>Réinitialiser les filtres</button>
      </div>

      {!lignes ? (
        <p className="erreur">Les compositions sont momentanément indisponibles. Réessaie dans quelques minutes.</p>
      ) : filtrees.length === 0 ? (
        <p className="vide-annuaire">Aucune commission ne correspond à ta recherche.</p>
      ) : chambresVisibles.map((c) => {
        const rows = filtrees.filter((l) => l.chambre === c);
        if (!rows.length) return null;
        return (
          <section key={c} className="section-annuaire">
            {chambre === "all" && (
              <h2>
                {CHAMBRE_LONG[c]}
                <span className="meta compteur-section"> {pluriel(rows.length, "commission")}</span>
              </h2>
            )}
            {vue === "cartes" ? <div className="cartes-annuaire">{rows.map(carte)}</div> : listeTableau(rows)}
          </section>
        );
      })}

      <details className="source-annuaire">
        <summary>Sources et périmètre des données</summary>
        <p>
          Composition en cours des organes suivis par DataParl&apos;{dateSynchro ? ` à la dernière synchronisation des données (${dateLongue(dateSynchro)})` : " à la dernière synchronisation des données"}.
          Les organes clos ne sont pas listés : leurs fiches restent accessibles par lien direct.
          L&apos;indice de mixité, signé, est calculé sur les membres de la commission (méthode MixiParl&apos;) : il est distinct de la mixité de leurs équipes de collaborateurs.
          Les effectifs comptent les parlementaires recensés ; le genre de ceux dont la civilité est inconnue n&apos;est pas estimé.
        </p>
        <p>
          Listes institutionnelles :{" "}
          <a href="https://www.assemblee-nationale.fr/dyn/17/organes/commissions-permanentes" target="_blank" rel="noopener noreferrer">Assemblée nationale</a>
          {" · "}
          <a href="https://www.senat.fr/senateurs/commissions.html" target="_blank" rel="noopener noreferrer">Sénat</a>
          {" · "}
          <a href="https://www.europarl.europa.eu/committees/fr/about/list-of-committees" target="_blank" rel="noopener noreferrer">Parlement européen</a>
        </p>
      </details>
    </div>
  );
}

// Une carte : logo, type, titre, thématique, trois chiffres, présidence et
// lien vers la fiche (la miniature reprend le gabarit de la fiche bureau).
function carte(l: LigneCommission) {
  const ind = indiceMixite(l.femmes, l.hommes);
  const connus = l.femmes + l.hommes;
  const partFemmes = connus > 0 ? Math.round((l.femmes / connus) * 100) : null;
  return (
    <article key={l.href} className="carte-annuaire">
      <div className="tete-carte-annuaire">
        <span className="gauche-tete-carte">
          <LogoCommission chambre={l.chambre} theme={l.theme} taille={34} />
          <span className="tag-carte">{l.typeLibelle}</span>
        </span>
        {l.code && <span className="code-carte">{l.code}</span>}
      </div>
      <h3><Link href={l.href}>{l.libelle}</Link></h3>
      <p className="theme-carte">{l.theme ?? l.typeLibelle}</p>
      <div className="chiffres-carte">
        <div><strong>{l.effectif}</strong><span>Membres</span></div>
        <div><strong>{l.groupes}</strong><span>Groupes</span></div>
        <div><strong>{ind ?? "–"}</strong><span>Indice de mixité</span></div>
      </div>
      <p className="detail-carte">
        <span>
          {connus > 0 ? `${l.femmes} femme${l.femmes > 1 ? "s" : ""} · ${l.hommes} homme${l.hommes > 1 ? "s" : ""}` : "Genre des membres inconnu"}
        </span>
        {partFemmes !== null && <span className="mini-barre" title={`${partFemmes} % de femmes`}><i style={{ width: `${partFemmes}%` }} /></span>}
      </p>
      <div className="presidence-carte">
        {l.president ? (
          <>
            <Photo chambre={l.chambre} slug={l.president.slug} src={l.president.photo} nom={l.president.nom} taille={34} />
            <div className="identite-presidence">
              <small>Présidence</small>
              <strong>{l.president.nom}</strong>
              {l.president.groupe && (
                <span className="badge-groupe-carte" style={{ ["--c" as string]: couleurParti(l.president.groupe) }}
                  title={l.president.groupe_libelle ?? undefined}>
                  <span className="point" /> {l.president.groupe}
                </span>
              )}
            </div>
          </>
        ) : (
          <span className="meta">Présidence non renseignée</span>
        )}
      </div>
      <Link className="voir-carte" href={l.href}>Voir la fiche <span aria-hidden="true">→</span></Link>
    </article>
  );
}

// Vue liste : comparaison rapide des commissions d'une chambre.
function listeTableau(rows: LigneCommission[]) {
  return (
    <div className="table-defilante">
      <table className="stats stats-zebres">
        <thead>
          <tr>
            <th>Commission</th>
            <th>Type</th>
            <th>Présidence</th>
            <th className="num">Membres</th>
            <th className="num">Mixité</th>
            <th className="num">Indice</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((l) => (
            <tr key={l.href}>
              <td><Link href={l.href}>{l.libelle}</Link>{l.code ? ` (${l.code})` : ""}</td>
              <td className="meta">{l.typeLibelle}</td>
              <td>
                {l.president?.nom ?? <span className="meta">–</span>}
                {l.president?.groupe && <span className="meta"> · {l.president.groupe}</span>}
              </td>
              <td className="num">{l.effectif}</td>
              <td className="num">
                {tauxMixite(l.femmes, l.hommes) !== null ? `${Math.round((tauxMixite(l.femmes, l.hommes) ?? 0) * 100)} %` : "–"}
              </td>
              <td className="num">{indiceMixite(l.femmes, l.hommes) ?? "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
