"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { sessionActuelle } from "@/lib/supabaseBrowser";
import BasculeTheme from "@/app/_components/BasculeTheme";
import Turnstile, { reinitialiserTurnstile } from "./Turnstile";
import PiecesJointes, { tailleFormatee } from "./PiecesJointes";

// DataForm' contact v5 : formulaire de contact unifié de l'écosystème
// DataParl', servi sur forms.dataparl.fr (www, jobs et api y redirigent),
// détaché du site (groupe (forms)) : ni en-tête, ni recherche, ni pied de
// page du site. Parcours en étapes inspiré de Typeform, rail de progression
// aligné sur Mon espace V6, pièces jointes (5 Mo, bucket privé), compteur
// de caractères, raccourcis clavier (chiffres + Entrée, Ctrl + Entrée dans
// un champ), honeypot anti-spam, Turnstile à l'envoi, suivi drop-off
// (/api/dataform/evenement). Styles : contact.css (classes df5-*, sans
// toucher dataform.css, partagé avec l'enquête). Maquette de référence :
// forms-dataparl-contact-v5.html (Théo, 03/12).

type SiteId = "dataparl" | "jobs" | "api";
type Motif = "question" | "erreur" | "offre" | "api" | "bug" | "phishing" | "rgpd" | "presse" | "legal";
type Etape = "welcome" | "account" | "verify" | "identity" | "sites" | "subject" | "detail" | "message" | "email" | "review" | "success";

const SITES: { id: SiteId; label: string }[] = [
  { id: "dataparl", label: "DataParl'" },
  { id: "jobs", label: "DataParl' Jobs" },
  { id: "api", label: "DataParl' API" },
];

const MOTIFS: { id: Motif; site: SiteId | "all"; titre: string; desc: string }[] = [
  { id: "erreur", site: "dataparl", titre: "Signaler une erreur de donnée", desc: "Une fiche ou une information à corriger" },
  { id: "offre", site: "jobs", titre: "Signaler une offre d'emploi", desc: "Une annonce à corriger ou retirer" },
  { id: "api", site: "api", titre: "API DataParl'", desc: "Clé, licence ou réutilisation des données" },
  { id: "question", site: "all", titre: "Question générale", desc: "Une question sur DataParl'" },
  { id: "bug", site: "all", titre: "Signaler un bug", desc: "Un problème technique" },
  { id: "phishing", site: "all", titre: "Signaler un phishing", desc: "Un message ou site suspect" },
  { id: "rgpd", site: "all", titre: "Demande RGPD", desc: "Vos données et vos droits" },
  { id: "presse", site: "all", titre: "Demande presse", desc: "Une question en tant que média" },
  { id: "legal", site: "all", titre: "Demande légale", desc: "Droits, contenu ou procédure" },
];

const MOTIF_VALIDE: Motif[] = MOTIFS.map((m) => m.id);

const MEDIAS = [
  "Le Monde", "Le Figaro", "AFP", "Reuters", "Franceinfo", "Libération",
  "BFM TV", "France Télévisions", "Médiapart", "Ouest-France", "Sud Ouest",
  "20 Minutes", "Les Échos", "Le Parisien", "Radio France", "Contexte",
];

// Ordre canonique des écrans : la navigation se calcule par position dans
// cet ordre, indépendamment de la liste des étapes actives (une étape peut
// disparaître de la liste en cours de saisie, ex : identité complète).
const ORDRE: Etape[] = ["welcome", "account", "verify", "identity", "sites", "subject", "detail", "message", "email", "review"];

// Groupes du rail latéral (progression par blocs, alignée Mon espace V6).
const GROUPES: { label: string; etapes: Etape[]; d: string; tone: string }[] = [
  { label: "Votre compte", etapes: ["welcome", "account", "verify", "identity"], d: "M20 21v-2a7 7 0 0 0-14 0v2 M17 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0", tone: "" },
  { label: "Votre demande", etapes: ["sites", "subject", "detail"], d: "M4 5h16v12H9l-5 4z M8 9h8 M8 13h5", tone: "blue" },
  { label: "Votre message", etapes: ["message", "email"], d: "M4 5h16v14H4z M4 6l8 7 8-7", tone: "gold" },
  { label: "Vérification", etapes: ["review", "success"], d: "M5 12l4 4L19 6", tone: "" },
];

const PROV_HOST: Record<string, SiteId> = {
  "dataparl.fr": "dataparl",
  "www.dataparl.fr": "dataparl",
  "jobs.dataparl.fr": "jobs",
  "api.dataparl.fr": "api",
};

// Provenance : seuls les hôtes DataParl' sont acceptés pour le retour
// (aucune redirection ouverte possible).
function retourSur(p?: string | null): string {
  try {
    if (p) {
      const u = new URL(p);
      if (u.protocol === "https:" && (u.hostname === "dataparl.fr" || u.hostname.endsWith(".dataparl.fr"))) return u.toString();
    }
  } catch { /* provenance invalide : retour par défaut */ }
  return "https://www.dataparl.fr";
}

function siteDepuisMotif(m: Motif): SiteId | null {
  const x = MOTIFS.find((y) => y.id === m);
  return x && x.site !== "all" ? x.site : null;
}

const emailValideTxt = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

export default function DataForm({
  sujetInitial,
  provenanceInitiale,
  messageInitial,
}: {
  sujetInitial?: string;
  provenanceInitiale?: string;
  messageInitial?: string;
}) {
  const [etape, setEtape] = useState<Etape>("welcome");
  const [compte, setCompte] = useState<"oui" | "non" | null>(null);
  const [verification, setVerification] = useState(false);
  const [sessionTrouvee, setSessionTrouvee] = useState(false);
  const [prenom, setPrenom] = useState("");
  const [nom, setNom] = useState("");
  const [email, setEmail] = useState("");
  const [sites, setSites] = useState<SiteId[]>([]);
  const [motif, setMotif] = useState<Motif | null>(null);
  const [precision, setPrecision] = useState("");
  const [lien, setLien] = useState("");
  const [description, setDescription] = useState("");
  const [details, setDetails] = useState("");
  const [hp, setHp] = useState("");
  const [jeton, setJeton] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreurEnvoi, setErreurEnvoi] = useState("");
  const [erreurEtape, setErreurEtape] = useState("");
  const [fichiers, setFichiers] = useState<File[]>([]);
  const [retour, setRetour] = useState("https://www.dataparl.fr");
  const redirection = useRef<number | null>(null);

  // Provenance (paramètre puis referer), motif pré-sélectionné et détail
  // pré-rempli par les liens existants (?sujet, ?provenance, ?message).
  useEffect(() => {
    const p = provenanceInitiale || (typeof document !== "undefined" ? document.referrer : "") || "";
    setRetour(retourSur(p));
    let sitesInit: SiteId[] = [];
    try {
      if (p) {
        const sid = PROV_HOST[new URL(p).hostname];
        if (sid) sitesInit = [sid];
      }
    } catch { /* pas de provenance exploitable */ }
    const m = sujetInitial && MOTIF_VALIDE.includes(sujetInitial as Motif) ? (sujetInitial as Motif) : null;
    if (m) {
      // Le motif emporte son site (erreur -> DataParl', offre -> Jobs,
      // api -> API) : cohérent avec la liste des motifs filtrée par site.
      const s = siteDepuisMotif(m);
      setMotif(m);
      setSites(s ? [s] : sitesInit);
    } else {
      setSites(sitesInit);
    }
    if (messageInitial) setDetails(messageInitial.slice(0, 5000));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Nettoyage de la redirection automatique si l'utilisateur quitte avant.
  useEffect(() => () => { if (redirection.current) window.clearTimeout(redirection.current); }, []);

  // ── Suivi drop-off : étape vue / quittée (durée) / abandon / terminé ────
  const compteEvenements = useRef(0);
  const etapePrecedente = useRef<Etape | null>(null);
  const entreeEtape = useRef(Date.now());
  const envoyerEvenement = useCallback((evenement: string, e: Etape, dureeMs?: number) => {
    if (compteEvenements.current >= 40) return; // garde-fou client
    compteEvenements.current++;
    try {
      const corps = JSON.stringify({ formulaire: "contact", evenement, etape: e, duree_ms: dureeMs });
      if (document.visibilityState === "hidden" && typeof navigator.sendBeacon === "function") {
        navigator.sendBeacon("/api/dataform/evenement", new Blob([corps], { type: "application/json" }));
      } else {
        void fetch("/api/dataform/evenement", {
          method: "POST", headers: { "content-type": "application/json" }, body: corps, keepalive: true,
        }).catch(() => { /* le suivi ne doit jamais bloquer le parcours */ });
      }
    } catch { /* silencieux */ }
  }, []);

  useEffect(() => {
    const precedente = etapePrecedente.current;
    if (precedente && precedente !== etape) {
      envoyerEvenement("step_exit", precedente, Math.round(Date.now() - entreeEtape.current));
    }
    if (precedente !== etape) {
      envoyerEvenement(etape === "success" ? "parcours_termine" : "step_view", etape);
      etapePrecedente.current = etape;
      entreeEtape.current = Date.now();
    }
  }, [etape, envoyerEvenement]);

  useEffect(() => {
    const partir = () => {
      const p = etapePrecedente.current;
      if (p && p !== "success") envoyerEvenement("page_exit", p, Math.round(Date.now() - entreeEtape.current));
    };
    window.addEventListener("pagehide", partir);
    return () => window.removeEventListener("pagehide", partir);
  }, [envoyerEvenement]);

  // ── Chemin actif et navigation (position dans l'ordre canonique) ──────
  const identiteComplete = prenom.trim().length > 0 && nom.trim().length > 0;

  const chemin = useMemo((): Etape[] => {
    const a: Etape[] = ["welcome", "account"];
    if (compte === "oui") a.push("verify");
    if (!(compte === "oui" && sessionTrouvee && identiteComplete)) a.push("identity");
    a.push("sites", "subject");
    if (motif && motif !== "question") a.push("detail");
    a.push("message");
    if (compte !== "oui") a.push("email");
    a.push("review");
    return a;
  }, [compte, sessionTrouvee, identiteComplete, motif]);

  const position = ORDRE.indexOf(etape);
  const suiteActives = ORDRE.slice(position + 1).filter((e) => chemin.includes(e));
  const index = chemin.includes(etape) ? chemin.indexOf(etape) : chemin.filter((e) => ORDRE.indexOf(e) < position).length;
  const total = chemin.length;

  const suivant = () => { if (suiteActives.length) setEtape(suiteActives[0]); };
  const precedent = () => {
    const avant = ORDRE.slice(0, position).filter((e) => chemin.includes(e));
    if (avant.length) setEtape(avant[avant.length - 1]);
  };

  // ── Validation par étape (message affiché sous la question, comme v5) ──
  const validerEtape = (): string | null => {
    switch (etape) {
      case "account": return compte === null ? "Choisissez une option pour continuer." : null;
      case "identity": return !identiteComplete ? "Indiquez votre prénom et votre nom pour continuer." : null;
      case "sites": return sites.length === 0 ? "Sélectionnez au moins un site." : null;
      case "subject": return !motif ? "Sélectionnez un motif." : null;
      case "detail": return precision.trim().length === 0 ? "Complétez la précision demandée pour continuer." : null;
      case "message": return details.trim().length < 5 ? "Votre message doit contenir au moins 5 caractères." : null;
      case "email": return !emailValideTxt(email) ? "Saisissez une adresse e-mail valide." : null;
      default: return null;
    }
  };

  const avancer = () => {
    if (etape === "verify" && verification) return; // vérification de session en cours
    const err = validerEtape();
    if (err) { setErreurEtape(err); return; }
    setErreurEtape("");
    if (etape === "review") void envoyer();
    else suivant();
  };

  // ── Compte : vérification réelle de la session auth.dataparl.fr ────────
  const continuerSansCompte = () => {
    setCompte("non");
    setSessionTrouvee(false);
    setVerification(false);
    setPrenom("");
    setNom("");
    setEmail("");
    setEtape("identity");
  };

  const choisirCompte = async (avecCompte: boolean) => {
    if (!avecCompte) { continuerSansCompte(); return; }
    setCompte("oui");
    setVerification(true);
    setSessionTrouvee(false);
    setEtape("verify");
    try {
      const s = await sessionActuelle();
      if (s?.user) {
        const md = (s.user.user_metadata ?? {}) as Record<string, unknown>;
        const complet = typeof md.full_name === "string" ? md.full_name : "";
        let p = typeof md.prenom === "string" && md.prenom ? md.prenom : complet.split(" ")[0] || "";
        let n = typeof md.nom === "string" && md.nom ? md.nom : complet.split(" ").slice(1).join(" ");
        let mel = s.user.email ?? "";
        setSessionTrouvee(true);
        // Session sans prénom/nom (comptes importés, connexion Google) : on
        // demande l'identité authentique au serveur (même source que
        // mon-compte) pour ne pas redemander un nom déjà connu.
        if (!p || !n) {
          try {
            const res = await fetch("/api/compte", { headers: { authorization: "Bearer " + s.access_token } });
            if (res.ok) {
              const c = (await res.json()) as { prenom?: string; nom?: string; email?: string };
              p = p || (c.prenom ?? "");
              n = n || (c.nom ?? "");
              mel = mel || (c.email ?? "");
            }
          } catch { /* on utilisera ce qu'on a */ }
        }
        setPrenom(p);
        setNom(n);
        setEmail(mel);
      }
    } catch {
      setSessionTrouvee(false);
    } finally {
      setVerification(false);
    }
  };

  const basculerSite = (id: SiteId) => {
    const nouvelles = sites.includes(id) ? sites.filter((x) => x !== id) : [...sites, id];
    setSites(nouvelles);
    setErreurEtape("");
    // Si le motif choisi est propre à un site désélectionné, on le retire.
    if (motif) {
      const s = siteDepuisMotif(motif);
      if (s && !nouvelles.includes(s)) {
        setMotif(null);
        setPrecision("");
        setLien("");
        setDescription("");
      }
    }
  };

  // ── Envoi (multipart : champs + pièces jointes) ────────────────────────
  const envoyer = async () => {
    if (envoi) return;
    setEnvoi(true);
    setErreurEnvoi("");
    const lignes = ["Sites : " + sites.map((sid) => SITES.find((x) => x.id === sid)?.label ?? sid).join(", ")];
    if (precision.trim()) lignes.push("Précision : " + precision.trim());
    if (lien.trim()) lignes.push("Lien : " + lien.trim());
    if (description.trim()) lignes.push("Complément : " + description.trim());
    const message = (lignes.join("\n") + "\n\n" + details).slice(0, 5000);
    const fd = new FormData();
    fd.append("prenom", prenom.trim());
    fd.append("nom", nom.trim());
    fd.append("email", email.trim());
    fd.append("sujet", motif ?? "question");
    fd.append("message", message);
    fd.append("site", hp); // honeypot
    fd.append("turnstile", jeton ?? "");
    fichiers.forEach((f) => fd.append("pieces", f, f.name));
    try {
      const res = await fetch("/api/contact", { method: "POST", body: fd });
      if (res.ok) {
        setEtape("success");
        // Retour automatique vers la page d'origine (provenance vérifiée).
        redirection.current = window.setTimeout(() => { window.location.href = retour; }, 6000);
        return;
      }
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      setErreurEnvoi(j.error ?? "Envoi impossible, réessayez.");
    } catch {
      setErreurEnvoi("Envoi impossible, réessayez.");
    }
    reinitialiserTurnstile();
    setEnvoi(false);
  };

  // ── Raccourcis clavier : chiffre = option n, Entrée = continuer ────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (envoi || etape === "success" || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      const dansChamp = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT");
      if (!dansChamp && e.key >= "1" && e.key <= "9") {
        const btns = document.querySelectorAll<HTMLButtonElement>(".df5 .df5-choice");
        const b = btns[Number(e.key) - 1];
        if (b) { e.preventDefault(); b.click(); return; }
      }
      if (e.key !== "Enter" || e.repeat || e.shiftKey) return;
      if (t && (t.tagName === "BUTTON" || t.tagName === "A")) return;
      // Depuis un textarea, seul Ctrl + Entrée valide.
      if (dansChamp && t.tagName === "TEXTAREA" && !e.ctrlKey) return;
      e.preventDefault();
      avancer();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ── Petits helpers de rendu ───────────────────────────────────────────
  const champ = (valeur: string, maj: (s: string) => void, idChamp: string, lbl: string, type: string, placeholder: string, max?: number, auto?: string) => (
    <div className="df5-field">
      <label htmlFor={idChamp}>{lbl}</label>
      <input
        id={idChamp}
        type={type}
        placeholder={placeholder}
        value={valeur}
        maxLength={max}
        autoComplete={auto ?? "off"}
        onChange={(e) => maj(e.target.value)}
      />
    </div>
  );

  const choix = (liste: { v: string; t: string; d?: string }[], courante: string | null, surChoix: (v: string) => void) => (
    <div className="df5-choices" role="group">
      {liste.map((o, i) => (
        <button key={o.v} type="button" className={"df5-choice" + (courante === o.v ? " selected" : "")} aria-pressed={courante === o.v} onClick={() => surChoix(o.v)}>
          <span className="df5-num">{i + 1}</span>
          <span className="df5-copy">
            <strong>{o.t}</strong>
            {o.d ? <small>{o.d}</small> : null}
          </span>
          <span className="df5-tick">✓</span>
        </button>
      ))}
    </div>
  );

  // Titres de l'écran de précision (mot-clé surligné, comme la maquette v5).
  const titreDetail: Record<Motif, ReactNode> = {
    erreur: <>Quelle <mark>fiche</mark> est concernée ?</>,
    bug: <>Signalez le <mark>bug</mark></>,
    phishing: <>Signalez le <mark>phishing</mark></>,
    offre: <>Quelle <mark>offre</mark> est concernée ?</>,
    rgpd: <>Quel <mark>droit</mark> voulez-vous exercer ?</>,
    api: <>Quel est votre <mark>sujet API</mark> ?</>,
    presse: <>Quel <mark>média</mark> représentez-vous ?</>,
    legal: <>De quelle <mark>nature</mark> est votre demande ?</>,
    question: <></>,
  };

  // ── Rail latéral ──────────────────────────────────────────────────────
  const rail = (
    <aside className="df5-rail" aria-label="Progression du formulaire">
      <h2 className="df5-rail-h2">Votre demande</h2>
      <div>
        {GROUPES.map((g) => {
          const actif = g.etapes.includes(etape);
          const passe = !actif && g.etapes.some((e) => chemin.includes(e) && ORDRE.indexOf(e) < position);
          const termine = etape === "success";
          return (
            <div key={g.label} className={"df5-railitem" + (actif ? " current" : passe || termine ? " done" : "")} aria-current={actif ? "step" : undefined}>
              <span className={"df5-tile" + (g.tone ? " " + g.tone : "")}>
                <svg viewBox="0 0 24 24" className="df5-icon" aria-hidden="true"><path d={g.d} /></svg>
              </span>
              <span>{g.label}</span>
              <span className="df5-state">{passe || termine ? "✓" : ""}</span>
            </div>
          );
        })}
      </div>
      <div className="df5-railprogress">
        <div className="df5-progresshead">
          <span>{etape === "success" ? "Parcours terminé" : "Progression"}</span>
          <span>{etape === "success" ? "Terminé" : Math.min(index + 1, total) + " / " + total}</span>
        </div>
        <div className="df5-progress"><div className="df5-progressfill" style={{ width: (etape === "success" ? 100 : Math.max(7, (Math.min(index + 1, total) / total) * 100)) + "%" }} /></div>
      </div>
    </aside>
  );

  // ── Écrans ───────────────────────────────────────────────────────────
  const ecran = (): ReactNode => {
    if (etape === "welcome") {
      return (
        <div className="df5-step">
          <h1>Une question, une <mark>correction</mark>, une idée ?</h1>
          <p className="df5-lead">Parlez-nous de votre demande. Nous vous guidons en quelques étapes, simplement.</p>
          <div className="df5-notebox">
            <strong>Environ 2 minutes</strong>
            <p>Votre message sera transmis à l'équipe DataParl'. Nous vous répondons par e-mail.</p>
          </div>
        </div>
      );
    }
    if (etape === "account") {
      return (
        <div className="df5-step">
          <h1>Vous avez déjà un <mark>compte DataParl'</mark> ?</h1>
          <p className="df5-lead">Vous pouvez aussi nous écrire sans vous connecter.</p>
          {choix(
            [{ v: "oui", t: "Oui, j'ai un compte", d: "Utiliser mon identité DataParl'" }, { v: "non", t: "Continuer sans compte", d: "Renseigner mes coordonnées manuellement" }],
            compte,
            (v) => { if (v === "oui") void choisirCompte(true); else continuerSansCompte(); }
          )}
          <p className="df5-helper">Au clavier : 1 ou 2, puis Entrée.</p>
        </div>
      );
    }
    if (etape === "verify") {
      if (verification) {
        return (
          <div className="df5-step">
            <div className="df5-spinner" />
            <h1>Vérification de votre <mark>session</mark></h1>
            <p className="df5-lead">Un instant, nous consultons votre session auth.dataparl.fr...</p>
          </div>
        );
      }
      if (!sessionTrouvee) {
        return (
          <div className="df5-step">
            <h1>Aucune session <mark>active</mark> trouvée</h1>
            <p className="df5-lead">Connectez-vous sur auth.dataparl.fr pour que vos informations soient remplies automatiquement.</p>
            <div className="df5-buttons">
              <a className="df5-btn subtle" href="https://auth.dataparl.fr/?hote=forms.dataparl.fr&amp;suite=%2Fcontact">Se connecter</a>
              <button type="button" className="df5-btn" onClick={continuerSansCompte}>Continuer sans compte</button>
            </div>
          </div>
        );
      }
      return (
        <div className="df5-step">
          <h1>C'est bien <mark>vous</mark> ?</h1>
          <div className="df5-ident">
            <span className="df5-avatar">{(prenom || "?").charAt(0)}</span>
            <span className="df5-meta">
              <b>{prenom} {nom}</b>
              <small>{email}</small>
            </span>
          </div>
          <div className="df5-buttons">
            <button type="button" className="df5-btn" onClick={suivant}>C'est bien moi</button>
            <button type="button" className="df5-btn link" onClick={continuerSansCompte}>Continuer sans compte</button>
          </div>
        </div>
      );
    }
    if (etape === "identity") {
      return (
        <div className="df5-step">
          <h1>Comment vous <mark>appeler</mark> ?</h1>
          <p className="df5-lead">Ces informations nous aident à personnaliser notre réponse.</p>
          <div className="df5-formgrid">
            {champ(prenom, setPrenom, "df5-prenom", "Prénom", "text", "Camille", 80, "given-name")}
            {champ(nom, setNom, "df5-nom", "Nom", "text", "Durand", 80, "family-name")}
          </div>
        </div>
      );
    }
    if (etape === "sites") {
      return (
        <div className="df5-step">
          <h1>{prenom ? prenom + ", pour quel(s) " : "Pour quel(s) "}<mark>site(s)</mark> ?</h1>
          <p className="df5-lead">Sélectionnez le ou les services concernés.</p>
          <div className="df5-choices" role="group">
            {SITES.map((s, i) => (
              <button key={s.id} type="button" className={"df5-choice" + (sites.includes(s.id) ? " selected" : "")} aria-pressed={sites.includes(s.id)} onClick={() => basculerSite(s.id)}>
                <span className="df5-num">{i + 1}</span>
                <span className="df5-copy"><strong>{s.label}</strong></span>
                <span className="df5-tick">✓</span>
              </button>
            ))}
          </div>
          <p className="df5-helper">Vous pouvez sélectionner plusieurs réponses.</p>
        </div>
      );
    }
    if (etape === "subject") {
      const dispo = MOTIFS.filter((m) => m.site === "all" || sites.includes(m.site));
      return (
        <div className="df5-step">
          <h1>Pourquoi êtes-vous <mark>là</mark> ?</h1>
          <p className="df5-lead">Choisissez le motif qui décrit le mieux votre demande.</p>
          {choix(dispo.map((m) => ({ v: m.id, t: m.titre, d: m.desc })), motif, (v) => { setMotif(v as Motif); setErreurEtape(""); })}
        </div>
      );
    }
    if (etape === "detail" && motif) {
      const m = motif;
      let corps: ReactNode = null;
      if (m === "erreur") {
        corps = (
          <>
            {champ(precision, setPrecision, "df5-precision", "Nom de l'élu ou de la structure", "text", "Nom ou structure concernée", 200)}
            {champ(lien, setLien, "df5-lien", "URL de la page (facultatif)", "url", "https://www.dataparl.fr/…", 2000)}
          </>
        );
      } else if (m === "bug" || m === "phishing" || m === "offre") {
        corps = (
          <>
            {champ(precision, setPrecision, "df5-precision", "Lien ou URL concerné", "url", "https://…", 2000)}
            <div className="df5-field">
              <label htmlFor="df5-description">Précision</label>
              <textarea
                id="df5-description"
                maxLength={300}
                className="df5-textarea-basse"
                placeholder="Décrivez brièvement le problème"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <p className="df5-helper">Vous pourrez joindre une capture d'écran à l'étape suivante.</p>
          </>
        );
      } else if (m === "rgpd") {
        corps = (
          <div className="df5-field">
            <label htmlFor="df5-precision">Votre droit</label>
            <select id="df5-precision" value={precision} onChange={(e) => setPrecision(e.target.value)}>
              <option value="">Sélectionnez une option</option>
              <option value="Accès">Accès</option>
              <option value="Rectification">Rectification</option>
              <option value="Effacement et suppression">Effacement / suppression</option>
              <option value="Autre">Autre</option>
            </select>
          </div>
        );
      } else if (m === "api") {
        corps = (
          <div className="df5-field">
            <label htmlFor="df5-precision">Sujet API</label>
            <select id="df5-precision" value={precision} onChange={(e) => setPrecision(e.target.value)}>
              <option value="">Sélectionnez une option</option>
              <option value="Créer ou renouveler une clé API">Créer ou renouveler une clé</option>
              <option value="Licence et réutilisation">Licence et réutilisation</option>
              <option value="Quotas et limites">Quotas et limites</option>
              <option value="Documentation">Documentation</option>
              <option value="Autre">Autre</option>
            </select>
          </div>
        );
      } else if (m === "presse") {
        corps = (
          <>
            <p className="df5-sublabel">Choisissez un média ou renseignez une autre structure.</p>
            <div className="df5-pills" role="group" aria-label="Médias courants">
              {MEDIAS.map((x) => (
                <button key={x} type="button" className={"df5-pill" + (precision === x ? " selected" : "")} onClick={() => setPrecision(x)}>{x}</button>
              ))}
            </div>
            {champ(MEDIAS.includes(precision) ? "" : precision, setPrecision, "df5-precision", "Média ou structure", "text", "Autre média ou organisation", 200)}
          </>
        );
      } else if (m === "legal") {
        corps = (
          <div className="df5-field">
            <label htmlFor="df5-precision">Nature de la demande</label>
            <select id="df5-precision" value={precision} onChange={(e) => setPrecision(e.target.value)}>
              <option value="">Sélectionnez une option</option>
              <option value="Retrait ou correction d'un contenu">Retrait ou correction d'un contenu</option>
              <option value="Données personnelles (RGPD)">Données personnelles (RGPD)</option>
              <option value="Diffamation">Diffamation</option>
              <option value="Droit à l'image">Droit à l'image</option>
              <option value="Propriété intellectuelle">Propriété intellectuelle</option>
              <option value="Mise en demeure ou procédure">Mise en demeure ou procédure</option>
              <option value="Autre">Autre</option>
            </select>
          </div>
        );
      }
      return (
        <div className="df5-step">
          <h1>{titreDetail[m]}</h1>
          <p className="df5-lead">Quelques précisions pour traiter votre demande au mieux.</p>
          {corps}
        </div>
      );
    }
    if (etape === "message") {
      return (
        <div className="df5-step">
          <h1>Détaillez votre <mark>demande</mark></h1>
          <p className="df5-lead">Donnez-nous le contexte nécessaire pour vous répondre au mieux.</p>
          <div className="df5-field">
            <label htmlFor="df5-message">Votre message</label>
            <textarea
              id="df5-message"
              maxLength={5000}
              placeholder="Expliquez-nous votre demande…"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
            />
            <span className="df5-count"><span>{details.length}</span> / 5 000 caractères</span>
          </div>
          <p className="df5-helper">Au moins 5 caractères. Ne communiquez jamais votre mot de passe ou votre clé API.</p>
          <PiecesJointes fichiers={fichiers} maj={setFichiers} />
        </div>
      );
    }
    if (etape === "email") {
      return (
        <div className="df5-step">
          <h1>Sur quel <mark>e-mail</mark> vous répondre ?</h1>
          <p className="df5-lead">Nous utiliserons cette adresse uniquement pour votre demande.</p>
          {champ(email, setEmail, "df5-email", "Adresse e-mail", "email", "vous@exemple.fr", 254, "email")}
          <p className="df5-helper">Un seul usage : vous répondre. Pas de newsletter, pas de spam.</p>
        </div>
      );
    }
    if (etape === "review") {
      const lignesRecap: [string, string][] = [
        ["Nom", (prenom + " " + nom).trim() || "non renseigné"],
        ["E-mail", email || "non renseigné"],
        ["Sites", sites.map((sid) => SITES.find((x) => x.id === sid)?.label ?? sid).join(", ")],
        ["Motif", MOTIFS.find((m) => m.id === motif)?.titre ?? "non renseigné"],
      ];
      if (motif && motif !== "question" && precision.trim()) lignesRecap.push(["Précision", precision.trim()]);
      if (lien.trim()) lignesRecap.push(["Lien", lien.trim()]);
      if (description.trim()) lignesRecap.push(["Complément", description.trim()]);
      lignesRecap.push(["Message", details]);
      if (fichiers.length) lignesRecap.push(["Pièces jointes", fichiers.map((f) => f.name + " (" + tailleFormatee(f.size) + ")").join(", ")]);
      return (
        <div className="df5-step">
          <h1>Vérifiez avant <mark>d'envoyer</mark></h1>
          <p className="df5-lead">Relisez vos informations. Vous pouvez revenir en arrière pour les corriger.</p>
          <div className="df5-summary">
            {lignesRecap.map(([k, v]) => (
              <div className="df5-summaryrow" key={k}>
                <span className="df5-key">{k}</span>
                <span className="df5-val">{v}</span>
              </div>
            ))}
          </div>
          <Turnstile jetonRecu={setJeton} />
          {motif === "rgpd" && (
            <div className="df5-notebox">
              <strong>Demande RGPD</strong>
              <p>Une réponse est due, dans le cadre du RGPD, sous un mois, sous réserve des exceptions prévues.</p>
            </div>
          )}
          <p className="df5-privacy">
            <svg viewBox="0 0 24 24" className="df5-icon" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>
            Vos informations servent uniquement à vous répondre. Pas de newsletter, pas de spam.
          </p>
          {erreurEnvoi && <p className="df5-error" role="alert">{erreurEnvoi}</p>}
        </div>
      );
    }
    // success
    return (
      <div className="df5-step">
        <div className="df5-successmark">✓</div>
        <h1>Message bien <mark>transmis</mark> !</h1>
        <p className="df5-lead">Votre demande a bien été prise en compte par l'équipe DataParl'. Nous vous répondons par e-mail.</p>
        <div className="df5-decouvre">
          <a href="https://www.dataparl.fr">Data<span className="df5-hl-jaune">Parl'</span></a>
          <a href="https://jobs.dataparl.fr">Data<span className="df5-hl-violet">Parl'</span> Jobs</a>
        </div>
        <div className="df5-buttons">
          <a className="df5-btn" href={retour}>Revenir où vous étiez</a>
        </div>
        <p className="df5-helper">Retour automatique vers votre page dans quelques secondes.</p>
      </div>
    );
  };

  // ── Rendu ─────────────────────────────────────────────────────────────
  return (
    <div className="df5">
      {/* Honeypot anti-spam : jamais visible, le serveur rejette s'il est rempli. */}
      <input type="text" name="site" className="df5-hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={hp} onChange={(e) => setHp(e.target.value)} />
      <header className="df5-topbar">
        <div className="df5-topinner">
          <div className="df5-brandwrap">
            <a href="https://www.dataparl.fr" className="df5-brand" aria-label="DataParl', accueil">Data<mark>Parl'</mark></a>
            <span className="df5-byline">Formulaire de contact</span>
          </div>
          <div className="df5-topright">
            <a href="https://www.dataparl.fr">Retour au site <svg viewBox="0 0 24 24" className="df5-icon" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9" /></svg></a>
            <span>DataForm'</span>
            <BasculeTheme />
          </div>
        </div>
      </header>
      <div className="df5-wrap">
        {etape !== "success" ? rail : null}
        <main className="df5-center">
          <div className="df5-app" aria-live="polite">
            {ecran()}
            {erreurEtape && <p className="df5-error" role="alert">{erreurEtape}</p>}
          </div>
          {etape !== "success" && (
            <div className="df5-bottom">
              {etape === "welcome" ? <span /> : (
                <button type="button" className="df5-inlineback" onClick={precedent} aria-label="Étape précédente">
                  <svg viewBox="0 0 24 24" className="df5-icon" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg> Précédent
                </button>
              )}
              <div className="df5-right">
                <span className="df5-shortcut">{etape === "message" ? "Ctrl + Entrée pour continuer" : "Entrée pour continuer"}</span>
                {etape !== "verify" && (
                <button type="button" className="df5-btn" onClick={avancer} disabled={envoi}>
                  {etape === "review" ? (envoi ? "Envoi..." : "Envoyer ma demande") : etape === "welcome" ? "Commencer" : "Continuer"}
                  <svg viewBox="0 0 24 24" className="df5-icon" aria-hidden="true"><path d={etape === "review" ? "m5 12 4 4L19 6" : "M5 12h14m-6-6 6 6-6 6"} /></svg>
                </button>
                )}
              </div>
            </div>
          )}
        </main>
      </div>
      <footer className="df5-footer">
        <div className="df5-footinner">
          <span>© 2026 DataParl' : le Parlement, pièce par pièce.</span>
          <div className="df5-links">
            <a href="https://www.dataparl.fr/informations-legales" target="_blank" rel="noopener">Informations légales</a>
            <a href="https://status.dataparl.fr" target="_blank" rel="noopener">Statut des services</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
