"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent as ClavierReact, MouseEvent as SourisReact, ReactNode } from "react";
import { cheminLogoGroupe, cheminPhoto } from "@/lib/media";
import { hrefGroupe, slugCollectif } from "@/lib/collectifs";
import { sessionFirebase } from "@/lib/sessionFirebase";
import "./menu-showcase.css";

// Menu plein écran « Hover Showcase » : catalogue Explorer et Outils à
// gauche, recherche transversale, panneau d'aperçu sticky à droite. Design
// figé depuis la maquette dataparl-hover-showcase-fiches.html. La recherche
// s'appuie sur le moteur existant (/api/search) : les résultats arrivent
// groupés par catégorie (champ « groupe »), les catégories vides ne
// s'affichent pas, effacer rétablit le catalogue.

type Icone = "activite" | "gens" | "edifice" | "drapeau" | "carte" | "graph" | "grille" | "reseau" | "journal" | "cloche" | "serviette";

type Produit = { nom: string; desc: string; href: string; icone: Icone; marque?: "vigi" | "mixi" | "jobs" };

const EXPLORER: Produit[] = [
  { nom: "Mouvements", desc: "Arrivées, départs et transferts", href: "/mouvements", icone: "activite" },
  { nom: "Collaborateurs", desc: "Profils et parcours professionnels", href: "/collab", icone: "gens" },
  { nom: "Parlementaires", desc: "Élus, mandats et équipes", href: "/parlementaires", icone: "edifice" },
  { nom: "Groupes parlementaires", desc: "Composition des groupes", href: "/groupe", icone: "gens" },
  { nom: "Partis politiques", desc: "Les formations politiques", href: "/parti", icone: "drapeau" },
  { nom: "Départements", desc: "Les élus par territoire", href: "/departement", icone: "carte" },
  { nom: "Gouvernement", desc: "Ministres et cabinets", href: "/gouv", icone: "edifice" },
  { nom: "Sénatoriales 2026", desc: "Le renouvellement du Sénat", href: "/senatoriales2026", icone: "graph" },
];

const OUTILS: Produit[] = [
  { nom: "VigiParl'", desc: "Le renouvellement des équipes", href: "/vigiparl", icone: "graph", marque: "vigi" },
  { nom: "MixiParl'", desc: "La mixité des équipes", href: "/mixiparl", icone: "graph", marque: "mixi" },
  { nom: "Trombinoscope", desc: "Les visages du Parlement", href: "/collab/an/trombinoscope", icone: "grille" },
  { nom: "Réseau des collaborateurs", desc: "Les liens entre les parcours", href: "/mapping", icone: "reseau" },
  { nom: "Carte des permanences parlementaires", desc: "Localiser les permanences des élus", href: "/parlementaires/map", icone: "carte" },
  { nom: "DataParl' Daily", desc: "L'essentiel des mouvements", href: "/daily", icone: "journal" },
  { nom: "Alertes", desc: "Votre veille personnalisée", href: "/alertes", icone: "cloche" },
  { nom: "DataParl' Jobs", desc: "Les offres d'emploi parlementaires", href: "https://jobs.dataparl.fr/", icone: "serviette", marque: "jobs" },
];

// Catégories du moteur (lib/rechercheSite.ts) et libellés d'affichage.
const CATEGORIES: ReadonlyArray<[cle: string, libelle: string]> = [
  ["Élus", "Parlementaires"],
  ["Collaborateurs", "Collaborateurs"],
  ["Groupes politiques", "Groupes parlementaires"],
  ["Partis politiques", "Partis politiques"],
  ["Départements", "Départements"],
  ["Circonscriptions", "Circonscriptions"],
  ["Chambres", "Chambres"],
  ["Pages", "Pages et produits"],
];
const MAX_PAR_CATEGORIE = 5;

const NOM_CHAMBRE_LONG: Record<string, string> = { assemblee: "Assemblée nationale", senat: "Sénat", europarl: "Parlement européen" };
const LOGO_CHAMBRE: Record<string, string> = {
  "Assemblée nationale": "/logos/assemblee-nationale.svg",
  "Sénat": "/logos/senat.svg",
  "Parlement européen": "/logos/parlement-europeen.svg",
};
// Wordmarks des produits dans les résultats de recherche (catégorie Pages).
const MARQUES_PAGES: Record<string, "vigi" | "mixi" | "jobs"> = {
  "VigiParl'": "vigi",
  "MixiParl'": "mixi",
  "DataParl' Jobs": "jobs",
};
const ICONE_CATEGORIE: Record<string, Icone> = {
  "Élus": "gens",
  "Collaborateurs": "gens",
  "Groupes politiques": "gens",
  "Partis politiques": "drapeau",
  "Départements": "carte",
  "Circonscriptions": "carte",
  "Chambres": "edifice",
  "Pages": "journal",
};

const traits = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, viewBox: "0 0 24 24" };
const ICONES: Record<Icone, ReactNode> = {
  activite: <svg {...traits}><path d="M2 12h5l3-7 4 14 3-7h5" /></svg>,
  gens: <svg {...traits}><circle cx="9" cy="8" r="3" /><path d="M3 20v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5" /></svg>,
  edifice: <svg {...traits}><path d="m2 8 10-5 10 5M4 10h16M6 11v8m6-8v8m6-8v8M2 21h20" /></svg>,
  drapeau: <svg {...traits}><path d="M5 22V3h14l-3 5 3 5H5" /></svg>,
  carte: <svg {...traits}><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3ZM9 3v15m6-12v15" /></svg>,
  graph: <svg {...traits}><path d="M3 3v18h18M7 16v-4m5 4V7m5 9V4" /></svg>,
  grille: <svg {...traits}><rect height="7" width="7" x="3" y="3" /><rect height="7" width="7" x="14" y="3" /><rect height="7" width="7" x="3" y="14" /><rect height="7" width="7" x="14" y="14" /></svg>,
  reseau: <svg {...traits}><circle cx="12" cy="4" r="3" /><circle cx="4" cy="19" r="3" /><circle cx="20" cy="19" r="3" /><path d="m10 7-5 9m9-9 5 9M7 19h10" /></svg>,
  journal: <svg {...traits}><rect height="18" rx="2" width="16" x="4" y="3" /><path d="M8 7h8M8 11h8M8 15h5" /></svg>,
  cloche: <svg {...traits}><path d="M5 17h14l-2-4V9a5 5 0 0 0-10 0v4ZM10 21h4" /></svg>,
  serviette: <svg {...traits}><rect height="14" rx="2" width="18" x="3" y="7" /><path d="M8 7V3h8v4M3 13h18" /></svg>,
};

// Miroir du type Resultat de lib/rechercheSite.ts (module serveur).
type Resultat = { valeur: string; libelle: string; detail?: string; href: string; groupe: string; chambre?: string; libelleGroupe?: string; logo?: string; };
type Apercu = { type: "produit"; produit: Produit; colonne: string } | { type: "resultat"; resultat: Resultat } | { type: "tendances" };

export default function MenuShowcase({ ouvert, versRecherche, onFermer, outil }: { ouvert: boolean; versRecherche: boolean; onFermer: () => void; outil?: string }) {
  const [saisie, setSaisie] = useState("");
  const [resultats, setResultats] = useState<Resultat[]>([]);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(false);
  const [relance, setRelance] = useState(0);
  const [apercu, setApercu] = useState<Apercu | null>(null);
  const [tendances, setTendances] = useState<{ source: string; resultats: Resultat[] } | null>(null);
  const [periodeTendances, setPeriodeTendances] = useState<"24h" | "7j">("7j");
  // L'Assistant en pleine page : pas d'onglets, la barre de recherche pilote
  // tout (aucun résultat → proposition de demander à l'Assistant, entrée
  // compacte dans le panneau d'aperçu). La conversation survit aux
  // allers-retours.
  const [mode, setMode] = useState<"menu" | "assistant">("menu");
  const [messagesAssistant, setMessagesAssistant] = useState<MessageAssistant[]>([]);
  const [questionAssistant, setQuestionAssistant] = useState("");
  const [assistantEnCours, setAssistantEnCours] = useState(false);
  const [assistantErreur, setAssistantErreur] = useState(false);
  const [assistantQuota, setAssistantQuota] = useState(false);
  const [assistantConnecte, setAssistantConnecte] = useState<boolean | null>(null);
  const [historiqueAssistant, setHistoriqueAssistant] = useState<EntreeHistorique[]>([]);
  const [historiqueRestant, setHistoriqueRestant] = useState<number | null>(null);
  const [historiqueQuota, setHistoriqueQuota] = useState<number | null>(null);
  const [initialesCompte, setInitialesCompte] = useState<string | null>(null);
  const [votesAssistant, setVotesAssistant] = useState<Record<number, "utile" | "inutile">>({});
  const [copieAssistant, setCopieAssistant] = useState<number | null>(null);
  const [precedents, setPrecedents] = useState<Resultat[]>([]);
  const [tactile, setTactile] = useState(false);
  const champ = useRef<HTMLInputElement>(null);
  const premiereCarte = useRef<HTMLAnchorElement>(null);
  const zoneResultats = useRef<HTMLDivElement>(null);
  const survol = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requete = useRef<AbortController | null>(null);
  const vigi = useRef<HTMLAnchorElement>(null);
  const mixi = useRef<HTMLAnchorElement>(null);
  const retour = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dernier = useRef<Apercu | null>(null);

  const enRecherche = saisie.trim().length >= 2;
  dernier.current = apercu;

  // Écran tactile : premier contact sur un résultat = aperçu, second contact
  // ou bouton explicite = navigation.
  useEffect(() => { setTactile(window.matchMedia("(hover: none)").matches); }, []);

  // « Les plus consultés » : classement agrégé servi par /api/tendances
  // (robots et pages techniques exclus côté serveur, aucun compteur
  // renvoyé). Rechargé quand la période change.
  useEffect(() => {
    if (!ouvert) return;
    let vivant = true;
    fetch("/api/tendances?periode=" + periodeTendances)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { source?: string; resultats?: Resultat[] } | null) => {
        if (vivant && d && Array.isArray(d.resultats)) setTendances({ source: d.source ?? "stats", resultats: d.resultats });
      })
      .catch(() => { });
  }, [ouvert, periodeTendances]);

  // Fermeture : remise à zéro, effacer rétablit Explorer et Outils.
  useEffect(() => {
    if (ouvert) return;
    setSaisie(""); setResultats([]); setEnCours(false); setErreur(false); setApercu(null);
    setPrecedents([]);
    setMode("menu");
    setMessagesAssistant([]); setQuestionAssistant(""); setAssistantEnCours(false); setAssistantErreur(false); setAssistantQuota(false);
    dernier.current = null;
    annulerRetour();
  }, [ouvert]);

  // Arrière-plan verrouillé : scroll bloqué, contenu derrière inerte.
  useEffect(() => {
    if (!ouvert) return;
    document.body.classList.add("menu-ouvert");
    const arrierePlan = Array.from(document.querySelectorAll<HTMLElement>("main, footer"));
    arrierePlan.forEach((el) => { el.inert = true; });
    return () => {
      document.body.classList.remove("menu-ouvert");
      arrierePlan.forEach((el) => { el.inert = false; });
    };
  }, [ouvert]);

  // À l'ouverture : curseur dans la recherche (déclencheur, « / ») ou sur la
  // première carte du catalogue (hamburger).
  useEffect(() => {
    if (!ouvert) return;
    const t = setTimeout(() => { (versRecherche ? champ.current : premiereCarte.current)?.focus({ preventScroll: true }); }, 0);
    return () => clearTimeout(t);
  }, [ouvert, versRecherche]);

  // Échap referme le menu.
  useEffect(() => {
    if (!ouvert) return;
    const surTouche = (e: KeyboardEvent) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", surTouche);
    return () => window.removeEventListener("keydown", surTouche);
  }, [ouvert, onFermer]);

  // Recherche : moteur existant, saisie temporisée 200 ms, requêtes
  // obsolètes annulées, réponses hors ordre ignorées.
  useEffect(() => {
    if (!ouvert) return;
    const q = saisie.trim();
    if (q.length < 2) { requete.current?.abort(); setEnCours(false); setErreur(false); return; }
    const minuteur = setTimeout(() => {
      requete.current?.abort();
      const controle = new AbortController();
      requete.current = controle;
      setEnCours(true);
      sessionFirebase().then((s) => fetch("/api/search?q=" + encodeURIComponent(q) + "&limit=30", { signal: controle.signal, headers: s?.it ? { Authorization: "Bearer " + s.it } : undefined }))
        .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
        .then((d: { resultats?: Resultat[] }) => {
          if (controle.signal.aborted) return;
          const res = d.resultats ?? [];
          setResultats(outil
            ? res.map((x) => (x.href.startsWith("/parlementaires/") ? { ...x, href: "/" + outil + "/" + x.href.slice("/parlementaires/".length) } : x))
            : res);
          setErreur(false);
          setEnCours(false);
        })
        .catch(() => { if (!controle.signal.aborted) { setErreur(true); setEnCours(false); } });
    }, 200);
    return () => { clearTimeout(minuteur); };
  }, [saisie, relance, ouvert, outil]);

  // Dépliage « Voir tous les résultats » : une catégorie peut dépasser les
  // cinq lignes initiales ; la réponse du moteur en contient jusqu'à 30.
  const [depliees, setDepliees] = useState<string[]>([]);
  useEffect(() => { setDepliees([]); }, [resultats]);

  // Groupement par catégorie : seules les catégories renseignées s'affichent,
  // dans l'ordre de pertinence de la réponse (le moteur place les
  // correspondances exactes en tête : « sénat » ouvre sur la chambre
  // avant tout homonyme).
  const sections = useMemo(() => {
    const ordre: string[] = [];
    const vues = new Set<string>();
    for (const r of resultats) if (!vues.has(r.groupe)) { vues.add(r.groupe); ordre.push(r.groupe); }
    return ordre.map((cle) => ({
      cle,
      libelle: CATEGORIES.find(([c]) => c === cle)?.[1] ?? cle,
      lignes: resultats.filter((r) => r.groupe === cle),
    }));
  }, [resultats]);

  // Premier résultat aperçu par défaut ; catalogue hors recherche.
  useEffect(() => {
    if (!ouvert) return;
    if (enRecherche) setApercu(resultats.length ? { type: "resultat", resultat: resultats[0] } : null);
    else setApercu(tendances ? { type: "tendances" } : { type: "produit", produit: EXPLORER[0], colonne: "Explorer" });
  }, [resultats, enRecherche, ouvert, tendances]);

  // VigiParl' / MixiParl' : depuis une fiche de parlementaire, les cartes
  // pointent sur l'élu courant (même règle que l'ancien menu).
  useEffect(() => {
    if (!ouvert) return;
    const m = window.location.pathname.match(/^\/parlementaires\/([^/]+?)(?:\/bio|\/historique)?$/);
    if (!m) return;
    if (vigi.current) vigi.current.href = "/vigiparl/" + m[1];
    if (mixi.current) mixi.current.href = "/mixiparl/" + m[1];
  }, [ouvert]);

  function viser(a: Apercu) {
    if (survol.current) clearTimeout(survol.current);
    annulerRetour();
    survol.current = setTimeout(() => montrer(a), 180);
  }
  // Fin de survol : retour différé au classement « Les plus consultés »,
  // annulé par un nouveau survol ou en entrant dans le panneau.
  function quitter() {
    if (survol.current) { clearTimeout(survol.current); survol.current = null; }
    if (enRecherche || !tendances) return;
    annulerRetour();
    retour.current = setTimeout(() => setApercu({ type: "tendances" }), 800);
  }
  function viserSansDelai(a: Apercu) {
    if (survol.current) { clearTimeout(survol.current); survol.current = null; }
    annulerRetour();
    montrer(a);
  }
  function annulerRetour() { if (retour.current) { clearTimeout(retour.current); retour.current = null; } }

  // Navigation croisée : afficher une fiche empile celle qui était affichée
  // juste avant (dix au maximum) ; « Retour » remonte la pile d’une fiche.
  function montrer(a: Apercu) {
    const precedent = dernier.current;
    if (a.type === "resultat" && precedent?.type === "resultat" && precedent.resultat.valeur !== a.resultat.valeur) {
      setPrecedents((pile) => [...pile.slice(-9), precedent.resultat]);
    }
    dernier.current = a;
    setApercu(a);
  }
  function retourFiche() {
    const fiche = precedents[precedents.length - 1];
    if (!fiche) return;
    setPrecedents(precedents.slice(0, -1));
    dernier.current = { type: "resultat", resultat: fiche };
    setApercu({ type: "resultat", resultat: fiche });
  }

  function dejaVise(a: Apercu) {
    if (!apercu || apercu.type !== a.type) return false;
    if (apercu.type === "produit" && a.type === "produit") return apercu.produit === a.produit;
    if (apercu.type === "resultat" && a.type === "resultat") return apercu.resultat === a.resultat;
    return false;
  }

  // Session lue à l'ouverture : le DataParl' Assistant est réservé aux
  // comptes connectés (cookie dp-firebase).
  useEffect(() => {
    if (!ouvert) return;
    let vivant = true;
    sessionFirebase()
      .then((s) => { if (vivant) setAssistantConnecte(!!s); })
      .catch(() => { if (vivant) setAssistantConnecte(false); });
    return () => { vivant = false; };
  }, [ouvert]);

  // Assistant ouvert : curseur dans le champ de question.
  useEffect(() => {
    if (!ouvert || mode !== "assistant") return;
    const t = setTimeout(() => { document.querySelector<HTMLTextAreaElement>(".assistant-page textarea")?.focus({ preventScroll: true }); }, 0);
    return () => clearTimeout(t);
  }, [ouvert, mode]);

  function basculerAssistant() {
    // La question déjà saisie dans la recherche classique est transmise à
    // l'Assistant (sans la retirer du champ de recherche).
    setMode("assistant");
    if (!questionAssistant.trim() && saisie.trim()) setQuestionAssistant(saisie.trim());
  }

  // Historique des questions du compte (barre latérale de l'Assistant) et
  // quota restant, chargés en best effort : à chaque entrée chez l'Assistant,
  // puis après chaque réponse reçue (la question vient d'être journalisée).
  function chargerHistorique() {
    sessionFirebase().then((s) => fetch("/api/assistant", { headers: s?.it ? { Authorization: "Bearer " + s.it } : undefined }))
      .then((r) => (r.ok ? r.json() : { historique: [] }))
      .then((d: { historique?: EntreeHistorique[]; restant?: number | null; quota?: number | null; initiales?: string | null }) => {
        setHistoriqueAssistant(Array.isArray(d.historique) ? d.historique.slice(0, 20) : []);
        setHistoriqueRestant(typeof d.restant === "number" ? d.restant : null);
        setHistoriqueQuota(typeof d.quota === "number" ? d.quota : null);
        setInitialesCompte(typeof d.initiales === "string" && d.initiales ? d.initiales : null);
      })
      .catch(() => { /* historique best effort */ });
  }

  useEffect(() => {
    if (mode !== "assistant" || assistantConnecte === false) return;
    chargerHistorique();
  }, [mode, assistantConnecte]);

  // Appel au modèle partagé entre l'envoi d'une question et la régénération
  // de la dernière réponse : à l'arrivée, la conversation affichée devient
  // les messages envoyés suivis de la réponse reçue (la régénération remplace
  // l'ancienne réponse sans dupliquer la question). En cas d'échec, la
  // question saisie revient dans le champ (envoi uniquement).
  function appelerAssistant(envoyes: MessageAssistant[], session: { it?: string | null }, questionRevivee?: string) {
    setAssistantErreur(false);
    setAssistantQuota(false);
    setAssistantEnCours(true);
    fetch("/api/assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(session.it ? { Authorization: "Bearer " + session.it } : {}) },
      body: JSON.stringify({ messages: envoyes }),
    })
      .then((r) => { if (r.status === 401) { setAssistantConnecte(false); throw new Error(); } if (r.status === 429) { setAssistantQuota(true); throw new Error(); } if (!r.ok) throw new Error(); return r.json(); })
      .then((d: { reponse?: string; sources?: { libelle: string; href: string }[]; fiche?: FicheMessage; chronologie?: EvenementMessage[]; orientation?: OrientationMessage }) => {
        const reponse: MessageAssistant = { role: "assistant", content: d.reponse ?? "", sources: Array.isArray(d.sources) ? d.sources.slice(0, 4) : [], fiche: d.fiche, chronologie: Array.isArray(d.chronologie) ? d.chronologie.slice(0, 8) : undefined, orientation: d.orientation };
        setMessagesAssistant([...envoyes, reponse]);
        setAssistantEnCours(false);
        chargerHistorique();
      })
      .catch(() => {
        setAssistantEnCours(false);
        setAssistantErreur(true);
        if (questionRevivee !== undefined) {
          setMessagesAssistant((m) => m.slice(0, -1));
          setQuestionAssistant(questionRevivee);
        }
      });
  }

  async function envoyerAssistant(e: FormEvent) {
    e.preventDefault();
    const q = questionAssistant.trim();
    if (!q || assistantEnCours) return;
    const session = await sessionFirebase();
    if (!session) { setAssistantConnecte(false); return; }
    const demande: MessageAssistant = { role: "user", content: q };
    const envoyes: MessageAssistant[] = [...messagesAssistant, demande].slice(-10);
    setQuestionAssistant("");
    setMessagesAssistant(envoyes);
    appelerAssistant(envoyes, session, q);
  }

  // Régénérer la dernière réponse : la question précédente est renvoyée telle
  // quelle, l'ancienne réponse est remplacée à l'arrivée de la nouvelle.
  async function regenererAssistant() {
    if (assistantEnCours || messagesAssistant.length < 2) return;
    if (messagesAssistant[messagesAssistant.length - 1].role !== "assistant") return;
    const session = await sessionFirebase();
    if (!session) { setAssistantConnecte(false); return; }
    appelerAssistant(messagesAssistant.slice(0, -1).slice(-10), session);
  }

  // Retour d'usage sur une réponse (utile / inutile) : enregistré côté serveur
  // sur la question correspondante, best effort.
  async function voterAssistant(index: number, avis: "utile" | "inutile", question: string) {
    setVotesAssistant((v) => ({ ...v, [index]: avis }));
    const session = await sessionFirebase();
    if (!session) return;
    fetch("/api/assistant/vote", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(session.it ? { Authorization: "Bearer " + session.it } : {}) },
      body: JSON.stringify({ vote: avis, question }),
    }).catch(() => { /* retour d'usage best effort */ });
  }

  // Copier une réponse dans le presse-papiers, avec un retour « Copié »
  // éphémère sous la réponse.
  function copierReponse(index: number, texte: string) {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(texte)
      .then(() => {
        setCopieAssistant(index);
        setTimeout(() => { setCopieAssistant((c) => (c === index ? null : c)); }, 2000);
      })
      .catch(() => { /* presse-papiers indisponible */ });
  }

  function recommencerAssistant() {
    setMessagesAssistant([]);
    setQuestionAssistant("");
    setAssistantErreur(false);
    setAssistantQuota(false);
  }

  function effacer() { setSaisie(""); champ.current?.focus(); }

  function soumettre(e: FormEvent) {
    e.preventDefault();
    const premier = zoneResultats.current?.querySelector<HTMLAnchorElement>("a.resultat");
    if (premier) window.location.assign(premier.href);
  }

  function clavierChamp(e: ClavierReact<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      zoneResultats.current?.querySelector<HTMLAnchorElement>("a.resultat")?.focus();
    }
  }

  function clavierRangee(e: ClavierReact, cible: HTMLAnchorElement) {
    const toutes = zoneResultats.current ? Array.from(zoneResultats.current.querySelectorAll<HTMLAnchorElement>("a.resultat")) : [];
    const i = toutes.indexOf(cible);
    if (e.key === "ArrowDown") { e.preventDefault(); toutes[Math.min(i + 1, toutes.length - 1)]?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); if (i <= 0) champ.current?.focus(); else toutes[i - 1]?.focus(); }
  }

  function clicResultat(e: SourisReact, a: Apercu) {
    if (!tactile || dejaVise(a)) return;
    e.preventDefault();
    quitter();
    montrer(a);
    document.querySelector(".apercu")?.scrollIntoView({ block: "nearest" });
  }

  if (!ouvert) return null;
  const nombre = resultats.length;
  const annonce = enCours ? "Recherche en cours" : enRecherche ? (erreur ? "La recherche n'a pas abouti" : nombre ? nombre + " résultat" + (nombre > 1 ? "s" : "") : "Aucun résultat") : "";

  return (
    <div id="menu-showcase" className="menu-showcase" role="dialog" aria-modal="true" aria-label="Menu et recherche DataParl'">
      <p className="sr-only" role="status">{annonce}</p>
      <div className="inner">
        {mode === "assistant" && (
          <VueAssistant messages={messagesAssistant} question={questionAssistant} setQuestion={setQuestionAssistant} enCours={assistantEnCours} erreur={assistantErreur} quota={assistantQuota} connecte={assistantConnecte} envoyer={envoyerAssistant} recommencer={recommencerAssistant} historique={historiqueAssistant} restant={historiqueRestant} total={historiqueQuota} initiales={initialesCompte} votes={votesAssistant} copie={copieAssistant} regenerer={regenererAssistant} voter={voterAssistant} copier={copierReponse} />
        )}
        {mode !== "assistant" && (<>
        <form className="menu-recherche" role="search" onSubmit={soumettre}>
          <svg aria-hidden="true" fill="none" height="19" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24" width="19"><circle cx="10" cy="10" r="6" /><path d="m15 15 6 6" /></svg>
          <input ref={champ} type="search" aria-label="Rechercher sur DataParl'" placeholder="Rechercher sur DataParl'…" autoComplete="off" value={saisie}
            onChange={(e) => setSaisie(e.target.value)} onKeyDown={clavierChamp} />
          {saisie && <button type="button" className="effacer" aria-label="Effacer la recherche" onClick={effacer}>×</button>}
          <span className="touche-entree" aria-hidden="true">↵</span>
        </form>
        <div className="menu-layout">
          <div className="menu-colonnes">
            {enRecherche ? (
              <div className={"resultats-menu" + (enCours ? " en-charge" : "")} ref={zoneResultats} aria-busy={enCours}>
                {sections.map((s) => (
                  <section key={s.cle} aria-label={s.libelle}>
                    <h3 className="titre-categorie">{s.libelle} ({s.lignes.length})</h3>
                    <div className="liste-outils">
                      {s.lignes.slice(0, depliees.includes(s.cle) ? s.lignes.length : MAX_PAR_CATEGORIE).map((r) => {
                        const marque: "vigi" | "mixi" | "jobs" | undefined = MARQUES_PAGES[r.libelle];
                        return (
                          <a key={r.valeur} className={"carte-outil resultat" + (marque ? " marque" : "")} href={r.href} aria-label={r.libelle}
                            onMouseEnter={() => viser({ type: "resultat", resultat: r })}
                            onMouseLeave={quitter}
                            onFocus={() => viserSansDelai({ type: "resultat", resultat: r })}
                            onKeyDown={(e) => clavierRangee(e, e.currentTarget)}
                            onClick={(e) => clicResultat(e, { type: "resultat", resultat: r })}>
                            {marque ? (
                              <>
                                <Marque marque={marque} />
                                <span className="texte-outil">{r.detail && <small>{r.detail}</small>}</span>
                              </>
                            ) : (
                              <>
                                <VignetteResultat resultat={r} />
                                <span className="texte-outil"><strong>{r.libelle}</strong>{r.detail && <small>{r.detail}</small>}</span>
                              </>
                            )}
                          </a>
                        );
                      })}
                    </div>
                    {s.lignes.length > MAX_PAR_CATEGORIE && !depliees.includes(s.cle) && (
                      <button type="button" className="voir-tous" onClick={() => setDepliees((d) => [...d, s.cle])}>Voir tous les résultats ({s.lignes.length})</button>
                    )}
                  </section>
                ))}
                {!enCours && !erreur && nombre === 0 && (
                  <>
                    <p className="menu-vide">Aucun résultat pour cette recherche.</p>
                    <button type="button" className="assistant-entree-vide" onClick={basculerAssistant}>
                      <img alt="" aria-hidden="true" src="/media/logos/assistant/sigma.svg" />
                      <span>Demander à DataParl&apos; Assistant</span>
                    </button>
                  </>
                )}
                {erreur && <p className="menu-erreur">La recherche n&apos;a pas abouti. <button type="button" onClick={() => setRelance((n) => n + 1)}>Réessayer</button></p>}
              </div>
            ) : (
              <div className="catalogue">
                <section aria-label="Explorer">
                  <h2>Explorer</h2>
                  <div className="liste-outils">
                    {EXPLORER.map((p, i) => (
                      <a key={p.nom} ref={i === 0 ? premiereCarte : undefined} className="carte-outil" href={p.href} aria-label={p.nom}
                        onMouseEnter={() => viser({ type: "produit", produit: p, colonne: "Explorer" })}
                        onMouseLeave={quitter}
                        onFocus={() => viserSansDelai({ type: "produit", produit: p, colonne: "Explorer" })}>
                        <span className="icone-outil" aria-hidden="true">{ICONES[p.icone]}</span>
                        <span className="texte-outil"><strong>{p.nom}</strong><small>{p.desc}</small></span>
                      </a>
                    ))}
                  </div>
                </section>
                <section aria-label="Outils">
                  <h2>Outils</h2>
                  <div className="liste-outils">
                    {OUTILS.map((p) => (
                      <a key={p.nom} ref={p.marque === "vigi" ? vigi : p.marque === "mixi" ? mixi : undefined} className={"carte-outil" + (p.marque ? " marque" : "")} href={p.href} aria-label={p.nom}
                        onMouseEnter={() => viser({ type: "produit", produit: p, colonne: "Outils" })}
                        onMouseLeave={quitter}
                        onFocus={() => viserSansDelai({ type: "produit", produit: p, colonne: "Outils" })}>
                        {p.marque ? (
                          <>
                            <Marque marque={p.marque} />
                            <span className="texte-outil"><small>{p.desc}</small></span>
                          </>
                        ) : (
                          <>
                            <span className="icone-outil" aria-hidden="true">{ICONES[p.icone]}</span>
                            <span className="texte-outil"><strong>{p.nom}</strong><small>{p.desc}</small></span>
                          </>
                        )}
                      </a>
                    ))}
                  </div>
                </section>
              </div>
            )}
          </div>
          {apercu && (
            <aside className="apercu" aria-label="Aperçu" onMouseEnter={annulerRetour}>
              <EntreeAssistant connecte={assistantConnecte} surOuvrir={basculerAssistant} />
              {apercu.type === "resultat" && precedents.length > 0 && (
                <button type="button" className="retour-apercu" onClick={retourFiche}>← Retour à la fiche précédente</button>
              )}
              <PanneauApercu apercu={apercu} tendances={tendances} periode={periodeTendances} choisirPeriode={setPeriodeTendances} viser={viser} quitter={quitter} viserSansDelai={viserSansDelai} />
            </aside>
          )}
        </div>
        </>)}
      </div>
    </div>
  );
}

// Assistant conversationnel (DataParl' Assistant) : interface pleine page du
// mode « assistant » du menu (l'état de conversation vit dans MenuShowcase et
// survit aux changements de mode). La question part uniquement au clic sur le
// bouton d'envoi : jamais d'appel au modèle sur simple frappe, la recherche
// classique ne dépend jamais du modèle. La conversation vit le temps
// d'ouverture du menu (remise à zéro à la fermeture).
// Rendu inline des fragments de réponse : gras **…** et liens [texte](adresse),
// le reste en texte brut (liste blanche, tout autre Markdown est ignoré).
function renduInlineAssistant(texte: string, cle: string): ReactNode[] {
  const morceaux: ReactNode[] = [];
  const motif = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let dernier = 0;
  let n = 0;
  let m = motif.exec(texte);
  while (m) {
    if (m.index > dernier) morceaux.push(texte.slice(dernier, m.index));
    if (m[1]) morceaux.push(<strong key={cle + n}>{m[1]}</strong>);
    else if (m[2] && m[3]) {
      let href = m[3];
      if (!/^(https?:\/\/|mailto:|\/|#)/i.test(href)) {
        // Domaine nu (dataparl.fr, www.dataparl.fr/vigi...) : https ajouté ;
        // tout autre schéma est neutralisé, le libellé reste affiché.
        href = /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#][^\s)]*)?$/i.test(href) ? "https://" + href : "";
      }
      morceaux.push(href ? <a key={cle + n} href={href}>{m[2]}</a> : m[2]);
    }
    dernier = m.index + m[0].length;
    n++;
    m = motif.exec(texte);
  }
  if (dernier < texte.length) morceaux.push(texte.slice(dernier));
  return morceaux;
}

// Rendu en blocs des réponses du modèle : paragraphes espacés, listes à puces
// et listes numérotées. Le Markdown parasite (titres « ### », séparateurs
// « --- ») est nettoyé ; gras et liens restent la seule mise en forme inline.
function renduBlocsAssistant(texte: string, cle: string): ReactNode[] {
  const nettoyage = texte
    .replace(/(^|\n)[ \t]{0,3}#{1,6}[ \t]+/g, "$1")
    .replace(/(^|\n)[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*(?=\n|$)/g, "");
  const blocs: ReactNode[] = [];
  let type: "ul" | "ol" | null = null;
  let items: ReactNode[] = [];
  let para: ReactNode[] = [];
  let n = 0;
  const finListe = () => {
    if (type === null) return;
    blocs.push(type === "ul" ? <ul key={cle + "l" + n}>{items}</ul> : <ol key={cle + "l" + n}>{items}</ol>);
    n++;
    type = null;
    items = [];
  };
  const finPara = () => {
    if (para.length === 0) return;
    blocs.push(<p key={cle + "p" + n}>{para}</p>);
    n++;
    para = [];
  };
  for (const ligne of nettoyage.split("\n")) {
    const puce = ligne.match(/^[ \t]*(?:[-*•])[ \t]+(.+)$/);
    const numero = ligne.match(/^[ \t]*\d+[.)][ \t]+(.+)$/);
    if (puce || numero) {
      finPara();
      const nouveau = puce ? "ul" : "ol";
      if (type !== nouveau) { finListe(); type = nouveau; }
      items.push(<li key={items.length}>{renduInlineAssistant((puce ?? numero)![1], cle + "i" + n + "-" + items.length)}</li>);
      continue;
    }
    finListe();
    if (!ligne.trim()) { finPara(); continue; }
    if (para.length > 0) para.push(" ");
    para.push(...renduInlineAssistant(ligne, cle + "i" + n + "-" + para.length));
  }
  finListe();
  finPara();
  return blocs;
}

// Entrée compacte de l'Assistant en tête du panneau d'aperçu : un clic sur
// « Poser une question… » ouvre l'interface pleine page (la conversation vit
// dans MenuShowcase, rien n'est perdu).
function EntreeAssistant({ connecte, surOuvrir }: { connecte: boolean | null; surOuvrir: () => void }) {
  return (
    <div className="assistant-entree-bloc">
      <p className="sur-titre assistant-titre">
        <img alt="" src="/media/logos/assistant/sigma.svg" />
        DataParl&apos; Assistant
      </p>
      <p className="assistant-intro">Posez votre question, même difficile : l&apos;Assistant interroge les données de DataParl&apos;.</p>
      {connecte === false ? (
        <a className="assistant-connexion" href="/mon-compte">Me connecter pour interroger l&apos;Assistant</a>
      ) : (
        <button type="button" className="assistant-entree" onClick={surOuvrir}>Poser une question…</button>
      )}
    </div>
  );
}

type FicheMessage = { nom: string; chambre: string; groupe?: string | null; slug?: string | null; lien: string };
type EvenementMessage = { date: string; type: string; collaborateur: string; fonction?: string | null };
type OrientationMessage = { libelle: string; href: string };
type EntreeHistorique = { question: string; reponse: string; cree_le: string };
type MessageAssistant = { role: "user" | "assistant"; content: string; sources?: { libelle: string; href: string }[]; fiche?: FicheMessage; chronologie?: EvenementMessage[]; orientation?: OrientationMessage };

// Icônes monochromes 16 px de la barre d'actions sous les réponses.
const ICONE_COPIER = <svg aria-hidden="true" fill="none" height="16" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="16"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></svg>;
const ICONE_UTILE = <svg aria-hidden="true" fill="none" height="16" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="16"><path d="M7 10v12" /><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" /></svg>;
const ICONE_INUTILE = <svg aria-hidden="true" fill="none" height="16" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="16"><g transform="rotate(180 12 12)"><path d="M7 10v12" /><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" /></g></svg>;
const ICONE_REGENERER = <svg aria-hidden="true" fill="none" height="16" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="16"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M3 21v-5h5" /></svg>;
const ICONE_UTILISATEUR = <svg aria-hidden="true" fill="none" height="18" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="18"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>;
function VueAssistant({ messages, question, setQuestion, enCours, erreur, quota, connecte, envoyer, recommencer, historique, restant, total, initiales, votes, copie, regenerer, voter, copier }: {
  messages: MessageAssistant[];
  question: string;
  setQuestion: (q: string) => void;
  enCours: boolean;
  erreur: boolean;
  quota: boolean;
  connecte: boolean | null;
  envoyer: (e: FormEvent) => void;
  recommencer: () => void;
  historique: EntreeHistorique[];
  restant: number | null;
  total: number | null;
  initiales: string | null;
  votes: Record<number, "utile" | "inutile">;
  copie: number | null;
  regenerer: () => void;
  voter: (index: number, avis: "utile" | "inutile", question: string) => void;
  copier: (index: number, texte: string) => void;
}) {
  const ANNEAU = 2 * Math.PI * 9;
  const ratio = typeof restant === "number" && typeof total === "number" && total > 0 ? Math.max(0, Math.min(1, restant / total)) : null;
  const champ = useRef<HTMLTextAreaElement>(null);
  // Champ multiligne : la hauteur suit le texte saisi (jusqu'à 5 lignes).
  useEffect(() => {
    const t = champ.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = Math.min(t.scrollHeight, 140) + "px";
  }, [question]);
  return (
    <div className="assistant-page">
      <aside className="assistant-rail">
        <div className="assistant-rail-marque">
          <img alt="" aria-hidden="true" src="/media/logos/assistant/sigma.svg" />
          <strong>DataParl&apos; Assistant</strong>
        </div>
        <button type="button" className="assistant-rail-nouveau" onClick={recommencer}>Nouvelle discussion</button>
        {ratio !== null && typeof restant === "number" && typeof total === "number" && (
          <p className="assistant-quota" title={restant + " question" + (restant > 1 ? "s" : "") + " restante" + (restant > 1 ? "s" : "") + " aujourd'hui sur " + total}>
            <svg className="assistant-anneau" aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
              <circle cx="12" cy="12" r="9" fill="none" stroke="var(--line)" strokeWidth="2.5" />
              <circle cx="12" cy="12" r="9" fill="none" stroke={restant === 0 ? "#b3b8bf" : restant <= 5 ? "#f0a52e" : "var(--jaune)"} strokeWidth="2.5" strokeLinecap="round" strokeDasharray={ANNEAU.toFixed(2)} strokeDashoffset={(ANNEAU * (1 - ratio)).toFixed(2)} />
            </svg>
            <span><strong>{restant}</strong>/{total} questions</span>
          </p>
        )}
        <nav className="assistant-historique" aria-label="Historique de vos questions">
          <p>Vos dernières questions</p>
          {historique.length === 0 ? (
            <span className="assistant-historique-vide">Vos questions apparaîtront ici.</span>
          ) : (
            historique.map((h, i) => (
              <button key={i} type="button" onClick={() => setQuestion(h.question)}>{h.question}</button>
            ))
          )}
        </nav>
      </aside>
      <div className="assistant-colonne">
      {messages.length === 0 ? (
        <>
          <img alt="" aria-hidden="true" className="assistant-logo" src="/media/logos/assistant/sigma.svg" />
          <h2 className="assistant-grand-titre">Explorez les coulisses du Parlement.</h2>
          <p className="assistant-sous-titre">Parlementaires, collaborateurs, équipes : posez votre question, la réponse s&apos;appuie sur les données de DataParl&apos;.</p>
        </>
      ) : (
        <div className="assistant-fil" role="log" aria-live="polite">
          {messages.map((m, i) => {
            if (m.role === "user") {
              return (
                <div key={i} className="assistant-echange assistant-question">
                  <div className="assistant-bulle-utilisateur">{m.content}</div>
                  <span className="assistant-avatar-utilisateur" aria-hidden="true">{initiales ?? ICONE_UTILISATEUR}</span>
                </div>
              );
            }
            const questionAsso = i > 0 && messages[i - 1].role === "user" ? messages[i - 1].content : "";
            return (
              <div key={i} className="assistant-echange assistant-reponse">
                <span className="assistant-avatar"><img alt="" aria-hidden="true" src="/media/logos/assistant/sigma.svg" /></span>
                <div className="assistant-corps">
                  <strong className="assistant-nom">DataParl&apos; Assistant</strong>
                  <div className="assistant-bulle">
                    {m.fiche && (
                      <a className="assistant-fiche" href={m.fiche.lien}>
                        {m.fiche.slug ? <PhotoElu chambre={m.fiche.chambre} slug={m.fiche.slug} nom={m.fiche.nom} classe="photo-fiche" /> : <span className="photo-fiche photo-secours" aria-hidden="true">{ICONES.gens}</span>}
                        <span className="assistant-fiche-texte">
                          <strong>{m.fiche.nom}</strong>
                          <small>{m.fiche.chambre === "assemblee" ? "Assemblée nationale" : m.fiche.chambre === "senat" ? "Sénat" : "Parlement européen"}{m.fiche.groupe ? ", " + m.fiche.groupe : ""}</small>
                          <small>Voir la fiche</small>
                        </span>
                      </a>
                    )}
                    <div className="assistant-texte">{renduBlocsAssistant(m.content, "a" + i)}</div>
                    {m.chronologie && m.chronologie.length > 0 && (
                      <ul className="assistant-chronologie">
                        {m.chronologie.map((e, j) => (
                          <li key={j}><span className="date">{e.date}</span><span className="type">{e.type}</span><span>{e.collaborateur}{e.fonction ? ", " + e.fonction : ""}</span></li>
                        ))}
                      </ul>
                    )}
                    {m.sources && m.sources.length > 0 && (
                      <span className="assistant-sources">
                        {m.sources.map((s) => (
                          <a key={s.href} href={s.href}>{s.libelle}</a>
                        ))}
                      </span>
                    )}
                    {m.orientation && (
                      <a className="assistant-orientation" href={m.orientation.href}>{m.orientation.libelle}</a>
                    )}
                  </div>
                  <div className="assistant-actions">
                    <button type="button" onClick={() => copier(i, m.content)} title="Copier la réponse" aria-label="Copier la réponse">
                      {ICONE_COPIER}{copie === i ? <span className="assistant-copie">Copié</span> : null}
                    </button>
                    <button type="button" onClick={() => voter(i, "utile", questionAsso)} title="Réponse utile" aria-label="Réponse utile" aria-pressed={votes[i] === "utile"} disabled={!!votes[i]}>
                      {ICONE_UTILE}
                    </button>
                    <button type="button" onClick={() => voter(i, "inutile", questionAsso)} title="Réponse non utile" aria-label="Réponse non utile" aria-pressed={votes[i] === "inutile"} disabled={!!votes[i]}>
                      {ICONE_INUTILE}
                    </button>
                    {i === messages.length - 1 && !enCours && (
                      <button type="button" onClick={regenerer} title="Régénérer la réponse" aria-label="Régénérer la réponse">
                        {ICONE_REGENERER}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          {enCours && (
            <div className="assistant-echange assistant-reponse">
              <span className="assistant-avatar"><img alt="" aria-hidden="true" src="/media/logos/assistant/sigma.svg" /></span>
              <div className="assistant-corps">
                <strong className="assistant-nom">DataParl&apos; Assistant</strong>
                <div className="assistant-bulle assistant-bulle-attente" role="status">Recherche dans les données DataParl&apos;…</div>
              </div>
            </div>
          )}
        </div>
      )}
      {erreur && <p className="assistant-etat" role="status">L&apos;assistant n&apos;a pas répondu, réessayez.</p>}
      {quota && <p className="assistant-etat" role="status">Quota de questions atteint pour aujourd&apos;hui, réessayez plus tard.</p>}
      {connecte === false ? (
        <a className="assistant-connexion" href="/mon-compte">Me connecter pour interroger l&apos;Assistant</a>
      ) : (
        <>
          <span className="assistant-perimetre"><i aria-hidden="true" />Réponses sourcées</span>
          <form className="assistant-formulaire" onSubmit={envoyer}>
            <textarea ref={champ} rows={1} aria-label="Question à DataParl' Assistant" placeholder="Posez votre question sur le Parlement…" autoComplete="off" maxLength={2000} value={question} disabled={quota} onChange={(e) => setQuestion(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
            <button type="submit" aria-label="Envoyer la question" disabled={enCours || quota || !question.trim()}>
              <svg aria-hidden="true" fill="none" height="20" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="20"><path d="M12 19V5" /><path d="m5 12 7-7 7 7" /></svg>
            </button>
          </form>
          <p className="assistant-avertissement">DataParl&apos; Assistant peut commettre des erreurs. Vérifiez les informations importantes à partir des sources.</p>
        </>
      )}
      {messages.length === 0 && connecte !== false && (
        <div className="assistant-idees">
          <p className="sur-titre">Quelques idées pour commencer</p>
          <ul>
            <li><button type="button" onClick={() => setQuestion("Retrouver les collaborateurs d'un parlementaire")}>Retrouver les collaborateurs d&apos;un parlementaire</button></li>
            <li><button type="button" onClick={() => setQuestion("Explorer les mouvements de la semaine")}>Explorer les mouvements de la semaine</button></li>
            <li><button type="button" onClick={() => setQuestion("Comparer la mixité des équipes parlementaires")}>Comparer la mixité des équipes parlementaires</button></li>
          </ul>
        </div>
      )}
      {messages.length > 0 && !enCours && (
        <button type="button" className="assistant-nouveau" onClick={recommencer}>Nouvelle recherche</button>
      )}
      </div>
    </div>
  );
}
function Marque({ marque, grande = false }: { marque: "vigi" | "mixi" | "jobs"; grande?: boolean }) {
  return (
    <span className={"wordmark wordmark-" + marque + (grande ? " wordmark-grand" : "")}>
      {marque === "jobs" ? "Data" : marque === "vigi" ? "Vigi" : "Mixi"}
      <span className="bloc-parl">Parl&apos;</span>
      {marque === "jobs" && <span className="suffixe-jobs">Jobs</span>}
    </span>
  );
}

function PhotoElu({ chambre, slug, nom, classe }: { chambre?: string; slug: string; nom: string; classe: string }) {
  const [echec, setEchec] = useState(false);
  const adresse = chambre && slug ? cheminPhoto(chambre, slug, classe.includes("photo-vignette") ? 96 : 200) : null;
  if (!adresse || echec) return <span className={classe + " photo-secours"} aria-hidden="true">{ICONES.gens}</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={classe} src={adresse} alt={"Photo officielle de " + nom} loading="lazy" onError={() => setEchec(true)} />
  );
}

function VignetteResultat({ resultat }: { resultat: Resultat }) {
  if (resultat.groupe === "Élus" && resultat.chambre && resultat.valeur.startsWith("elu:"))
    return <PhotoElu chambre={resultat.chambre} slug={resultat.valeur.slice(4)} nom={resultat.libelle} classe="vignette photo-vignette" />;
  if (resultat.groupe === "Circonscriptions" && resultat.chambre && resultat.valeur.startsWith("circo:"))
    return <PhotoElu chambre={resultat.chambre} slug={resultat.valeur.slice(6)} nom={resultat.libelle} classe="vignette photo-vignette" />;
  if (resultat.groupe === "Chambres" && LOGO_CHAMBRE[resultat.libelle])
    return (
      <span className="vignette chambre">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LOGO_CHAMBRE[resultat.libelle]} alt="" loading="lazy" />
      </span>
    );
  if (resultat.logo)
    return <VignetteLogo logo={resultat.logo} icone={ICONE_CATEGORIE[resultat.groupe] ?? "journal"} />;
  return <span className="vignette" aria-hidden="true">{ICONES[ICONE_CATEGORIE[resultat.groupe] ?? "journal"]}</span>;
}

// Vignette logo avec repli : un fichier manquant (logo de parti pas encore
// déposé, contour absent) retombe sur le pictogramme de la catégorie.
function VignetteLogo({ logo, icone }: { logo: string; icone: Icone }) {
  const [echec, setEchec] = useState(false);
  if (echec) return <span className="vignette" aria-hidden="true">{ICONES[icone]}</span>;
  return (
    <span className="vignette logo">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logo} alt="" loading="lazy" onError={() => setEchec(true)} />
    </span>
  );
}

function VisuelLogo({ logo, icone }: { logo?: string; icone: Icone }) {
  const [echec, setEchec] = useState(false);
  if (!logo || echec) return <div className="visuel" aria-hidden="true">{ICONES[icone]}</div>;
  return (
    <div className="visuel visuel-blanc">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logo} alt="" loading="lazy" onError={() => setEchec(true)} />
    </div>
  );
}

// Aperçu enrichi d’un parlementaire : équipe en exercice et derniers
// mouvements, chargés à la demande (route /api/apercu) et mis en cache
// pour la durée de la visite. Le panneau reste immédiat, ces données
// arrivent ensuite.
type ApercuElu = { actif: boolean; equipe: { cle: string; prenom: string; nom: string; fonction: string }[]; mouvements: { date: string; type: string; collab: string }[] };
const cacheApercuElu = new Map<string, Promise<ApercuElu | null>>();
function apercuElu(slug: string) {
  if (!cacheApercuElu.has(slug)) {
    cacheApercuElu.set(slug, fetch("/api/apercu?elu=" + encodeURIComponent(slug)).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  }
  return cacheApercuElu.get(slug)!;
}

function EquipeElu({ slug }: { slug: string }) {
  const [donnees, setDonnees] = useState<ApercuElu | null | undefined>();
  useEffect(() => {
    let vivant = true;
    setDonnees(undefined);
    apercuElu(slug).then((d) => { if (vivant) setDonnees(d); });
    return () => { vivant = false; };
  }, [slug]);
  if (donnees === undefined) return <p className="zone-charge">Chargement en cours…</p>;
  if (!donnees || (!donnees.equipe.length && !donnees.mouvements.length)) return null;
  const libelle: Record<string, string> = { arrivee: "Arrivée", depart: "Départ", transfert: "Transfert" };
  return (
    <>
      {donnees.equipe.length > 0 && (
        <>
          <h4>Équipe en exercice ({donnees.equipe.length})</h4>
          <ul className="equipe-apercu">
            {donnees.equipe.map((c) => (
              <li key={c.cle}>
                <a href={"/collab/k/" + encodeURIComponent(c.cle)}>{c.prenom} {c.nom}</a>
                <small>{c.fonction}</small>
              </li>
            ))}
          </ul>
        </>
      )}
      {donnees.mouvements.length > 0 && (
        <>
          <h4>Derniers mouvements</h4>
          <ul className="mouvements-apercu">
            {donnees.mouvements.map((m, i) => (
              <li key={i}>
                <span><em>{libelle[m.type] ?? m.type}</em> {m.collab}</span>
                <small>{new Date(m.date).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</small>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

// Aperçu enrichi d'un collaborateur : employeur en exercice (portrait,
// fonction, date d'arrivée) et rattachements précédents, chargés à la
// demande (route /api/apercu?collab=) et mis en cache pour la durée de la
// visite, comme l'équipe d'un parlementaire.
type ApercuCollab = { actif: boolean; employeur: { nom: string; chambre: string; fonction: string; debut: string; slug: string | null } | null; rattachements: { nom: string; chambre: string; fonction: string; debut: string; fin: string }[] };
const cacheApercuCollab = new Map<string, Promise<ApercuCollab | null>>();
function apercuCollab(slug: string) {
  if (!cacheApercuCollab.has(slug)) {
    cacheApercuCollab.set(slug, fetch("/api/apercu?collab=" + encodeURIComponent(slug)).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  }
  return cacheApercuCollab.get(slug)!;
}

function ParcoursCollab({ slug, viserFiche }: { slug: string; viserFiche: (a: Apercu) => void }) {
  const [donnees, setDonnees] = useState<ApercuCollab | null | undefined>();
  useEffect(() => {
    let vivant = true;
    setDonnees(undefined);
    apercuCollab(slug).then((d) => { if (vivant) setDonnees(d); });
    return () => { vivant = false; };
  }, [slug]);
  if (donnees === undefined) return <p className="zone-charge">Chargement en cours…</p>;
  if (!donnees) return null;
  const date = (s: string) => new Date(s).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  const employeur = donnees.employeur;
  return (
    <>
      {employeur && (
        <>
          <h4>Employeur en exercice</h4>
          <div className="tete-entite employeur-apercu">
            {employeur.slug && employeur.chambre
              ? <PhotoElu chambre={employeur.chambre} slug={employeur.slug} nom={employeur.nom} classe="photo-identite" />
              : <span className="vignette" aria-hidden="true">{ICONES.gens}</span>}
            <div className="identite-entite">
              {employeur.slug && employeur.chambre ? (
                <button type="button" className="lien-apercu" onClick={() => viserFiche({ type: "resultat", resultat: { valeur: "elu:" + employeur.slug, libelle: employeur.nom, groupe: "Élus", href: "/parlementaires/" + employeur.slug, chambre: employeur.chambre } })}><strong>{employeur.nom}</strong></button>
              ) : (
                <strong>{employeur.nom}</strong>
              )}
              <small>{employeur.fonction}</small>
              {employeur.debut && <small>Depuis {date(employeur.debut)}</small>}
            </div>
          </div>
        </>
      )}
      {donnees.rattachements.length > 0 && (
        <>
          <h4>Rattachements précédents</h4>
          <ul className="mouvements-apercu parcours-apercu">
            {donnees.rattachements.map((p, i) => (
              <li key={i}>
                <span><em>{p.fonction}</em> {p.nom}</span>
                <small>{date(p.debut)} → {p.fin ? date(p.fin) : "en cours"}</small>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

// « Les plus consultés » : cinq pages au maximum, aucun compteur affiché,
// seul l'ordre l'est. Les épingles de la rédaction passent en tête, indifférenciées du classement ; sans
// statistiques exploitables, la sélection de la rédaction remplace le
// classement et la bascule de période disparaît.
function PanneauTendances({ donnees, periode, choisir, viser, quitter, viserSansDelai }: {
  donnees: { source: string; resultats: Resultat[] } | null;
  periode: "24h" | "7j";
  choisir: (p: "24h" | "7j") => void;
  viser: (a: Apercu) => void;
  quitter: () => void;
  viserSansDelai: (a: Apercu) => void;
}) {
  if (!donnees) return <p className="zone-charge">Chargement en cours…</p>;
  if (!donnees.resultats.length) return null;
  const stats = donnees.source === "stats";
  return (
    <>
      <div className="tendances-entete">
      <p className="sur-titre tendances-titre">
        <svg aria-hidden="true" fill="none" height="13" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24" width="13"><path d="M3 17l6-6 4 4 8-8" /><path d="M14 7h7v7" /></svg>
        Les plus consultés
      </p>
      {stats && (
        <div className="tendances-bascule" role="group" aria-label="Période du classement">
          <button type="button" aria-pressed={periode === "24h"} className={periode === "24h" ? "actif" : undefined} onClick={() => choisir("24h")}>24 heures</button>
          <button type="button" aria-pressed={periode === "7j"} className={periode === "7j" ? "actif" : undefined} onClick={() => choisir("7j")}>7 jours</button>
        </div>
      )}
      </div>
      {!stats && <p className="tendances-note">Sélection de la rédaction.</p>}
      <ul className="tendances-liste">
        {donnees.resultats.map((r) => (
          <li key={r.valeur}>
            <a className="tendances-entree" href={r.href}
              onMouseEnter={() => viser({ type: "resultat", resultat: r })}
              onMouseLeave={quitter}
              onFocus={() => viserSansDelai({ type: "resultat", resultat: r })}>
              <VignetteResultat resultat={r} />
              <span className="texte-entree">
                <strong>{r.libelle}</strong>
                {r.detail && <small>{r.detail}</small>}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}

function PanneauApercu({ apercu, tendances, periode, choisirPeriode, viser, quitter, viserSansDelai }: {
  apercu: Apercu;
  tendances: { source: string; resultats: Resultat[] } | null;
  periode: "24h" | "7j";
  choisirPeriode: (p: "24h" | "7j") => void;
  viser: (a: Apercu) => void;
  quitter: () => void;
  viserSansDelai: (a: Apercu) => void;
}) {
  if (apercu.type === "tendances") return <PanneauTendances donnees={tendances} periode={periode} choisir={choisirPeriode} viser={viser} quitter={quitter} viserSansDelai={viserSansDelai} />;
  if (apercu.type === "produit") {
    const p = apercu.produit;
    return (
      <>
        <p className="sur-titre">{apercu.colonne}</p>
        {p.marque ? <div className="visuel"><Marque marque={p.marque} grande /></div> : <div className="visuel" aria-hidden="true">{ICONES[p.icone]}</div>}
        {!p.marque && <h3>{p.nom}</h3>}
        <p>{p.desc}</p>
        <a className="cta-apercu" href={p.href}>{p.href.startsWith("http") ? "Ouvrir" : "Accéder"}<span aria-hidden="true"> →</span></a>
      </>
    );
  }
  const r = apercu.resultat;
  const cta = (texte: string) => <a className="cta-apercu" href={r.href}>{texte}<span aria-hidden="true"> →</span></a>;
  const chambre = r.chambre ? NOM_CHAMBRE_LONG[r.chambre] ?? r.chambre : null;
  if (r.groupe === "Élus") {
    const adresseGroupe = r.libelleGroupe && r.chambre ? hrefGroupe(r.chambre, r.libelleGroupe) : null;
    return (
      <>
        <p className="sur-titre">Parlementaire</p>
        <div className="tete-entite">
          <PhotoElu chambre={r.chambre} slug={r.valeur.startsWith("elu:") ? r.valeur.slice(4) : ""} nom={r.libelle} classe="photo-identite" />
          <div className="identite-entite">
            <h3>{r.libelle}</h3>
            {r.libelleGroupe && (adresseGroupe
              ? <button type="button" className="groupe-elu lien-apercu" onClick={() => viserSansDelai({ type: "resultat", resultat: { valeur: "groupe:" + slugCollectif(r.libelleGroupe ?? ""), libelle: r.libelleGroupe ?? "", groupe: "Groupes politiques", href: adresseGroupe, chambre: r.chambre, logo: (r.chambre ? cheminLogoGroupe(r.chambre, r.libelleGroupe ?? "") : null) ?? undefined } })}>{r.libelleGroupe}</button>
              : <p className="groupe-elu">{r.libelleGroupe}</p>)}
            {chambre && <p>{chambre}</p>}
          </div>
        </div>
        <dl className="details-apercu">
          {r.libelleGroupe && <><dt>Groupe parlementaire</dt><dd>{r.libelleGroupe}</dd></>}
          {chambre && <><dt>Chambre</dt><dd>{chambre}</dd></>}
          {r.detail?.includes("ancien mandat") && <><dt>Mandat</dt><dd>Mandat clos (plus en exercice)</dd></>}
        </dl>
        {r.valeur.startsWith("elu:") && <EquipeElu slug={r.valeur.slice(4)} />}
        {cta("Consulter la fiche")}
      </>
    );
  }
  if (r.groupe === "Collaborateurs") {
    return (
      <>
        <p className="sur-titre">Collaborateur parlementaire</p>
        <div className="visuel" aria-hidden="true">{ICONES.gens}</div>
        <h3>{r.libelle}</h3>
        {r.detail && <p>{r.detail}</p>}
        {r.valeur.startsWith("collab:") && <ParcoursCollab slug={r.valeur.slice(7)} viserFiche={viserSansDelai} />}
        {cta("Consulter la fiche")}
      </>
    );
  }
  if (r.groupe === "Groupes politiques") {
    return (
      <>
        <p className="sur-titre">Groupe parlementaire</p>
        {r.logo ? (
          <div className="visuel visuel-blanc">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={r.logo} alt="" loading="lazy" />
          </div>
        ) : (
          <div className="visuel" aria-hidden="true">{ICONES.gens}</div>
        )}
        <h3>{r.libelle}</h3>
        {r.detail && <p>{r.detail}</p>}
        {cta("Voir les élus du groupe")}
      </>
    );
  }
  if (r.groupe === "Partis politiques") {
    return (
      <>
        <p className="sur-titre">Parti politique</p>
        <VisuelLogo logo={r.logo} icone="drapeau" />
        <h3>{r.libelle}</h3>
        {r.detail && <p>{r.detail}</p>}
        <p>Ses élus et leurs équipes, dans toutes les chambres.</p>
        {cta("Voir les élus du parti")}
      </>
    );
  }
  if (r.groupe === "Circonscriptions") {
    return (
      <>
        <p className="sur-titre">Circonscription législative</p>
        <div className="tete-entite">
          <PhotoElu chambre={r.chambre} slug={r.valeur.startsWith("circo:") ? r.valeur.slice(6) : ""} nom={r.libelle} classe="photo-identite" />
          <div className="identite-entite">
            <h3>{r.libelle}</h3>
            {r.detail && <p>{r.detail}</p>}
            {chambre && <p>{chambre}</p>}
          </div>
        </div>
        {cta("Consulter la fiche")}
      </>
    );
  }
  if (r.groupe === "Départements") {
    return (
      <>
        <p className="sur-titre">Département</p>
        <VisuelLogo logo={r.logo} icone="carte" />
        <h3>{r.libelle}</h3>
        <p>Ses députés, sénateurs et députés européens, avec leurs équipes.</p>
        {cta("Voir les élus du département")}
      </>
    );
  }
  if (r.groupe === "Chambres") {
    const logo: string | undefined = LOGO_CHAMBRE[r.libelle];
    return (
      <>
        <p className="sur-titre">Chambre parlementaire</p>
        <div className="tete-entite">
          <div className="logo-identite">
            {logo ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logo} alt="" loading="lazy" />
              </>
            ) : (
              <span aria-hidden="true">{ICONES.edifice}</span>
            )}
          </div>
          <div className="identite-entite">
            <h3>{r.libelle}</h3>
            <p>Élus, groupes et collaborateurs de la chambre.</p>
          </div>
        </div>
        {cta("Explorer la chambre")}
      </>
    );
  }
  const marquePage: "vigi" | "mixi" | "jobs" | undefined = MARQUES_PAGES[r.libelle];
  if (marquePage) {
    return (
      <>
        <p className="sur-titre">Outils</p>
        <div className="visuel"><Marque marque={marquePage} grande /></div>
        {r.detail && <p>{r.detail}</p>}
        {cta(r.href.startsWith("http") ? "Ouvrir" : "Accéder")}
      </>
    );
  }
  return (
    <>
      <p className="sur-titre">Page DataParl'</p>
      <div className="visuel" aria-hidden="true">{ICONES.journal}</div>
      <h3>{r.libelle}</h3>
      {r.detail && <p>{r.detail}</p>}
      {cta("Ouvrir")}
    </>
  );
}
