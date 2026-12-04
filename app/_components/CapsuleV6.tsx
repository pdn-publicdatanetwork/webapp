"use client";
import { useEffect, useState, type ReactNode, type SVGProps } from "react";
import { usePathname } from "next/navigation";
import { sessionActuelle, deconnexion as fermerSession } from "@/lib/supabaseBrowser";
import BasculeTheme from "./BasculeTheme";

// Coque « Mon espace » v6 de la capsule my.dataparl.fr : en-tête, menu
// latéral, pied de page et feuille de style, rendus par chaque page de
// l'espace personnel. Ces routes ne sont servies que sur my.dataparl.fr (le
// proxy renvoie tout www vers my) ; les pages de consentement, aussi servies
// sur mail.dataparl.fr, ne l'affichent que côté my (détection serveur).
// Charte v6 : encre #102044, bleu #164dff, surligneur #ffd43b. Toutes les
// classes sont préfixées cv6 ou ciblées sous .cv6 : aucun style du site
// public n'est touché.
// Mode nuit : la coque consomme des variables sémantiques définies sur .cv6
// et basculées par le moteur de thème du site (classes .dark/.light sur
// <html> posées par le script inline de app/layout.tsx, réglage système par
// défaut, choix mémorisé dans localStorage). Le mode sombre reprend la
// déclinaison marine profonde du logo : fond #090f20, surfaces #10192b,
// jaune doré #ffbf1b, texte marine sur les cartouches jaunes dans les deux
// modes. Les variables de la charte (--ink, --card, --line…) sont aussi
// redéfinies dans le scope .cv6 : les composants partagés rendus dans la
// coque (module ma-fiche, autocomplétion, graphique API) suivent ainsi la
// même palette au lieu du thème du site public.

type Etat = { connecte: boolean; email: string; prenom: string };

// Icônes du menu latéral : trait fin, glyphes de la maquette v6.
function IconeNav({ nom }: { nom: string }) {
  const p: SVGProps<SVGSVGElement> = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
  if (nom === "accueil") return (<svg {...p}><path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2z" /></svg>);
  if (nom === "personne") return (<svg {...p}><circle cx="12" cy="8" r="3" /><path d="M5 20v-1a7 7 0 0 1 14 0v1" /></svg>);
  if (nom === "cadenas") return (<svg {...p}><rect x="5" y="10" width="14" height="11" rx="3" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" /></svg>);
  if (nom === "enveloppe") return (<svg {...p}><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m4 7 8 6 8-6" /></svg>);
  if (nom === "cloche") return (<svg {...p}><path d="M18 8a6 6 0 0 0-12 0c0 6-3 7-3 9h18c0-2-3-3-3-9M10 21h4" /></svg>);
  if (nom === "fiche") return (<svg {...p}><rect x="3" y="5" width="18" height="14" rx="3" /><circle cx="8" cy="10" r="2" /><path d="M5 16a3 3 0 0 1 6 0m3-6h4m-4 4h4" /></svg>);
  if (nom === "code") return (<svg {...p}><path d="m8 7-5 5 5 5m8-10 5 5-5 5m-3-13-2 16" /></svg>);
  if (nom === "bouclier") return (<svg {...p}><path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6z" /><path d="m8.5 12 2.5 2.5 4.5-5" /></svg>);
  return (<svg {...p}><circle cx="12" cy="12" r="9" /><path d="M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3h.01" /></svg>);
}

function LienNav({ href, icone, teinte, nom, actif }: { href: string; icone: string; teinte: string; nom: string; actif: boolean }) {
  return (
    <a href={href} className={actif ? "active" : undefined} aria-current={actif ? "page" : undefined}>
      <span className={"cv6-icone" + (teinte ? " " + teinte : "")} aria-hidden="true"><IconeNav nom={icone} /></span>
      {nom}
    </a>
  );
}

export default function CapsuleV6({ children }: { children: ReactNode }) {
  const chemin = usePathname() ?? "";
  const [etat, setEtat] = useState<Etat | null>(null);
  const [ouvert, setOuvert] = useState(false);

  // Session (pour l'avatar et la sortie) : silencieux en cas d'échec, la
  // coque reste utilisable hors connexion.
  useEffect(() => {
    let vivant = true;
    (async () => {
      const s = await sessionActuelle().catch(() => null);
      if (!vivant) return;
      if (!s) { setEtat({ connecte: false, email: "", prenom: "" }); return; }
      let email = ""; let prenom = "";
      try {
        const r = await fetch("/api/compte", { headers: { Authorization: "Bearer " + s.access_token } });
        if (r.ok) { const d = await r.json(); email = d.email ?? ""; prenom = d.prenom ?? ""; }
      } catch { /* silencieux */ }
      if (vivant) setEtat({ connecte: true, email, prenom });
    })();
    return () => { vivant = false; };
  }, []);

  // Le lien actif se détecte par chemin (les adresses courtes et canoniques
  // désignent la même page selon l'hôte : les deux familles sont couvertes).
  const actif = (actifs: string[]) =>
    actifs.some((a) => chemin === a || (a !== "/" && chemin.startsWith(a + "/")));
  const accueil = chemin === "/" || chemin === "/capsule";
  const initiale = etat ? ((etat.prenom || etat.email || "D")[0] || "D").toUpperCase() : "";

  return (
    <div className="cv6">
      <style>{`.cv6 { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; color: var(--cv6-encre); background: var(--cv6-fond); width: 100vw; margin-left: calc(50% - 50vw); margin-right: calc(50% - 50vw); -webkit-font-smoothing: antialiased; }
body:has(.cv6) { overflow-x: clip; background: #fff; }
html.dark:has(.cv6) body { background: #090f20; }
@media (prefers-color-scheme: dark) { html:not(.light):has(.cv6) body { background: #090f20; } }
.cv6 {
  --cv6-fond: #ffffff; --cv6-entete: rgba(255,255,255,.94); --cv6-surface: #ffffff; --cv6-surface-2: #f6f7f9; --cv6-champ: #f8f9fa;
  --cv6-encre: #102044; --cv6-titre: #102044; --cv6-encre-2: #596579; --cv6-encre-3: #657083; --cv6-encre-4: #788395;
  --cv6-bord: #e4e7ec; --cv6-bord-champ: #ccd4df; --cv6-bord-depot: #b9c3d2;
  --cv6-jaune: #ffd43b; --cv6-jaune-pale: #ffedab; --cv6-nav-actif: #102044;
  --cv6-icone: #e8ecf2; --cv6-encre-icone: #253b5b; --cv6-bleu: #164dff; --cv6-bleu-pale: #e5edfc; --cv6-bleu-encre: #2453a5; --cv6-bleu-pale-2: #edf2fc;
  --cv6-dore-pale: #f8e9b5; --cv6-dore-encre: #795600;
  --cv6-hov: #e9ecf0; --cv6-hov-doux: #f8f9fb; --cv6-hov-2: #eef0f3;
  --cv6-bouton-fond: #102044; --cv6-bouton-encre: #ffffff; --cv6-bouton-hov: #1a3067;
  --cv6-danger: #a32323; --cv6-danger-hov: #8f1d1d; --cv6-menu-mobile: #f5f7f9;
}
html.dark .cv6 {
  --cv6-fond: #090f20; --cv6-entete: rgba(9,15,32,.94); --cv6-surface: #10192b; --cv6-surface-2: #0c1425; --cv6-champ: #0c1425;
  --cv6-encre: #f5f5f5; --cv6-titre: #ffffff; --cv6-encre-2: #a3aec2; --cv6-encre-3: #8d99b3; --cv6-encre-4: #6d7a95;
  --cv6-bord: #28344a; --cv6-bord-champ: #3a4a68; --cv6-bord-depot: #4a5a7a;
  --cv6-jaune: #ffbf1b; --cv6-jaune-pale: #302a19; --cv6-nav-actif: #ffbf1b;
  --cv6-icone: #1c2a42; --cv6-encre-icone: #c7d2e8; --cv6-bleu: #91aaff; --cv6-bleu-pale: #14254d; --cv6-bleu-encre: #91aaff; --cv6-bleu-pale-2: #16244a;
  --cv6-dore-pale: #33290f; --cv6-dore-encre: #ffbf1b;
  --cv6-hov: #1a2742; --cv6-hov-doux: #141d33; --cv6-hov-2: #16223a;
  --cv6-bouton-fond: #f5f5f5; --cv6-bouton-encre: #0d1526; --cv6-bouton-hov: #ffffff;
  --cv6-danger: #d64545; --cv6-danger-hov: #e05a5a; --cv6-menu-mobile: #10192b;
  --ink: #f5f5f5; --muted: #a3aec2; --line: #28344a; --card: #10192b; --card-elevated: #1c2a42; --bg: #0c1425;
  --bleu: #91aaff; --corail: #ff7a80; --alerte: #ff6b7d; --arrivee: #6fbf95; --sur-corail: #090f20; --jaune: #ffbf1b;
}
@media (prefers-color-scheme: dark) {
  :root:not(.light) .cv6 {
    --cv6-fond: #090f20; --cv6-entete: rgba(9,15,32,.94); --cv6-surface: #10192b; --cv6-surface-2: #0c1425; --cv6-champ: #0c1425;
    --cv6-encre: #f5f5f5; --cv6-titre: #ffffff; --cv6-encre-2: #a3aec2; --cv6-encre-3: #8d99b3; --cv6-encre-4: #6d7a95;
    --cv6-bord: #28344a; --cv6-bord-champ: #3a4a68; --cv6-bord-depot: #4a5a7a;
    --cv6-jaune: #ffbf1b; --cv6-jaune-pale: #302a19; --cv6-nav-actif: #ffbf1b;
    --cv6-icone: #1c2a42; --cv6-encre-icone: #c7d2e8; --cv6-bleu: #91aaff; --cv6-bleu-pale: #14254d; --cv6-bleu-encre: #91aaff; --cv6-bleu-pale-2: #16244a;
    --cv6-dore-pale: #33290f; --cv6-dore-encre: #ffbf1b;
    --cv6-hov: #1a2742; --cv6-hov-doux: #141d33; --cv6-hov-2: #16223a;
    --cv6-bouton-fond: #f5f5f5; --cv6-bouton-encre: #0d1526; --cv6-bouton-hov: #ffffff;
    --cv6-danger: #d64545; --cv6-danger-hov: #e05a5a; --cv6-menu-mobile: #10192b;
    --ink: #f5f5f5; --muted: #a3aec2; --line: #28344a; --card: #10192b; --card-elevated: #1c2a42; --bg: #0c1425;
    --bleu: #91aaff; --corail: #ff7a80; --alerte: #ff6b7d; --arrivee: #6fbf95; --sur-corail: #090f20; --jaune: #ffbf1b;
  }
}
.cv6 a { color: var(--cv6-bleu); text-decoration: none; }
.cv6 a:hover { text-decoration: underline; }
.cv6 mark { background: var(--cv6-jaune); color: #102044; padding: 0 4px; }
.cv6 .muted { color: var(--cv6-encre-2); }
.cv6 h1 { font: 700 38px/1.25 Georgia, "Times New Roman", serif; letter-spacing: -.8px; margin: 6px 0 12px; color: var(--cv6-titre); }
.cv6 h2 { font: 650 17px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; letter-spacing: -.2px; margin: 0 0 18px; color: var(--cv6-titre); }
.cv6 h3 { font-size: 14px; margin-top: 24px; color: var(--cv6-titre); }
.cv6 h4 { color: var(--cv6-titre); }
.cv6 .intro { margin-bottom: 26px; }
.cv6 section { background: var(--cv6-surface); border: 1px solid var(--cv6-bord); border-radius: 12px; padding: 24px; margin: 22px 0; }
.cv6 dl { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,2fr); gap: 14px; margin: 24px 0; }
.cv6 dt { color: var(--cv6-encre-2); }
.cv6 dd { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
.cv6 .field { display: block; margin: 16px 0; font-weight: 600; }
.cv6 .field input { display: block; width: 100%; margin-top: 7px; border: 1px solid var(--cv6-bord-champ); border-radius: 8px; padding: 11px; font: inherit; font-weight: 400; color: inherit; background: var(--cv6-champ); transition: border-color .15s, background .15s; }
.cv6 .field input:focus { background: var(--cv6-surface); border-color: var(--cv6-bleu); outline: none; }
.cv6 .check { display: flex; gap: 10px; align-items: flex-start; margin: 15px 0; min-height: 44px; font-weight: 400; }
.cv6 .check small { display: block; color: var(--cv6-encre-2); font-size: 13px; margin-top: 2px; }
.cv6 input[type=checkbox], .cv6 input[type=radio] { accent-color: var(--cv6-bleu); width: 18px; height: 18px; margin: 0; flex-shrink: 0; margin-top: 2px; }
.cv6 button { background: var(--cv6-bouton-fond); color: var(--cv6-bouton-encre); border: 0; border-radius: 8px; padding: 10px 16px; font: inherit; cursor: pointer; transition: background .16s, transform .12s; }
.cv6 button:hover { background: var(--cv6-bouton-hov); }
.cv6 button:active { transform: scale(.98); }
.cv6 button.danger { background: var(--cv6-danger); }
.cv6 button.danger:hover { background: var(--cv6-danger-hov); }
.cv6 button.lien { background: transparent; color: var(--cv6-bleu); padding: 4px 0; }
.cv6 button.lien:hover { background: transparent; text-decoration: underline; }
.cv6 .cv6-bouton { display: inline-block; background: var(--cv6-bouton-fond); color: var(--cv6-bouton-encre); border-radius: 8px; padding: 10px 16px; font: inherit; }
.cv6 .cv6-bouton:hover { background: var(--cv6-bouton-hov); text-decoration: none; }
.cv6 .line { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--cv6-bord); flex-wrap: wrap; }
.cv6 .item { display: flex; align-items: center; gap: 15px; padding: 16px 0; border-top: 1px solid var(--cv6-bord); color: inherit; }
.cv6 .item:hover { background: var(--cv6-hov-doux); text-decoration: none; }
.cv6 .item b { margin-left: auto; font-size: 24px; font-weight: 400; color: var(--cv6-encre-4); }
.cv6 .item small { display: block; color: var(--cv6-encre-2); font-size: 13px; margin-top: 2px; }
.cv6 details { margin: 18px 0; padding: 12px 0; border-top: 1px solid var(--cv6-bord); }
.cv6 summary { cursor: pointer; }
.cv6 .expanded-panel { margin: 22px 0; padding: 18px 0 4px; border-top: 1px solid var(--cv6-bord); }
.cv6 .expanded-panel h3 { margin: 0 0 10px; font-size: 15px; }
.cv6-entete { background: var(--cv6-entete); backdrop-filter: blur(16px); border-bottom: 1px solid var(--cv6-bord); }
.cv6-entete > div { max-width: 1200px; min-height: 64px; margin: auto; padding: 0 24px; display: flex; align-items: center; gap: 22px; }
.cv6-brand { font: 700 24px Georgia, "Times New Roman", serif; color: var(--cv6-titre); }
.cv6 a.cv6-brand { color: var(--cv6-titre); }
.cv6-brand:hover { text-decoration: none; }
.cv6-externe { margin-left: auto; display: flex; gap: 24px; }
.cv6-externe a { color: inherit; }
.cv6-avatar { border-radius: 50%; background: var(--cv6-bouton-fond); color: var(--cv6-bouton-encre); width: 40px; height: 40px; display: grid; place-items: center; flex-shrink: 0; font-weight: 600; text-decoration: none; }
.cv6 a.cv6-avatar { color: var(--cv6-bouton-encre); }
.cv6-avatar:hover { text-decoration: none; }
.cv6 .bascule-theme { display: inline-flex; align-items: center; justify-content: center; width: 38px; height: 38px; margin: 0; padding: 0; border-radius: 999px; border: 1px solid var(--cv6-bord); background: var(--cv6-surface); color: var(--cv6-encre); cursor: pointer; font-size: 1.05rem; line-height: 1; flex: 0 0 auto; transition: background-color .3s ease, border-color .3s ease, color .3s ease; }
.cv6 .bascule-theme:hover, .cv6 .bascule-theme:focus-visible { border-color: var(--cv6-bleu); color: var(--cv6-bleu); background: var(--cv6-hov); outline: none; }
.cv6-layout { max-width: 1200px; margin: auto; display: grid; grid-template-columns: 258px minmax(0,1fr); gap: 54px; padding: 32px 24px 64px; min-height: 80vh; }
.cv6-aside { background: var(--cv6-surface-2); border: 1px solid var(--cv6-bord); border-radius: 14px; padding: 14px; align-self: start; position: sticky; top: 24px; }
.cv6-nav { display: flex; flex-direction: column; }
.cv6-nav h4 { margin: 24px 10px 8px; font-size: 13px; font-weight: 500; line-height: 1.5; text-transform: none; letter-spacing: normal; color: var(--cv6-encre-3); }
.cv6-nav a { display: flex; gap: 11px; align-items: center; color: inherit; padding: 11px 10px; font-size: 14px; border-radius: 8px; min-height: 44px; text-decoration: none; transition: background .16s ease; }
.cv6-nav a:hover { background: var(--cv6-hov); text-decoration: none; }
.cv6-nav a.active { background: var(--cv6-jaune-pale); color: var(--cv6-nav-actif); font-weight: 650; }
.cv6-icone { display: grid; place-items: center; width: 30px; height: 30px; flex: 0 0 30px; border-radius: 8px; background: var(--cv6-icone); color: var(--cv6-encre-icone); transition: transform .16s ease; }
.cv6-icone.bleu { background: var(--cv6-bleu-pale); color: var(--cv6-bleu-encre); }
.cv6-icone.dore { background: var(--cv6-dore-pale); color: var(--cv6-dore-encre); }
.cv6-nav a.active .cv6-icone { background: var(--cv6-jaune); color: #102044; }
.cv6-nav a:hover .cv6-icone { transform: translateY(-1px); }
.cv6-icone svg { width: 19px; height: 19px; }
.cv6-nav-bas { border-top: 1px solid var(--cv6-bord); margin-top: 24px; padding-top: 10px; }
.cv6-fleche-ext { margin-left: auto; color: var(--cv6-encre-3); }
.cv6-menu-mobile { display: none; width: 100%; margin-bottom: 8px; text-align: left; }
.cv6-main { max-width: 740px; padding: 8px 0; }
.cv6 .profil-carte { display: flex; align-items: center; gap: 18px; padding: 24px; background: var(--cv6-surface-2); border: 1px solid var(--cv6-bord); border-radius: 14px; color: inherit; text-decoration: none; margin: 0 0 18px; transition: background .18s ease, transform .18s ease; }
.cv6 .profil-carte:hover { background: var(--cv6-hov-2); text-decoration: none; }
.cv6 .profil-carte:active { transform: scale(.99); }
.cv6 .profil-carte .cv6-avatar { width: 58px; height: 58px; font-size: 24px; }
.cv6 .profil-copy { min-width: 0; flex: 1; }
.cv6 .profil-copy strong { display: block; font-size: 17px; overflow-wrap: anywhere; }
.cv6 .profil-copy small { display: block; color: var(--cv6-encre-3); margin-top: 4px; }
.cv6 .chevron, .cv6 .statut-ligne > a { font-size: 27px; color: var(--cv6-encre-4); font-weight: 400; text-decoration: none; }
.cv6 .statut-ligne > a { padding: 5px 12px; border-radius: 8px; line-height: 1; }
.cv6 .statut-ligne > a:hover { background: var(--cv6-hov); }
.cv6 .titre-vue { margin-left: 3px; }
.cv6 section.statut-liste { padding: 0 20px; background: var(--cv6-surface-2); border: 0; border-radius: 12px; }
.cv6 .statut-ligne { padding: 16px 0; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
.cv6 .statut-ligne + .statut-ligne { border-top: 1px solid var(--cv6-bord); }
.cv6 .statut-ligne strong { font-weight: 550; }
.cv6 .statut-ligne p { font-size: 13px; margin: 2px 0 0; color: var(--cv6-encre-2); }
.cv6 .upload-zone { position: relative; display: flex; align-items: center; gap: 14px; padding: 20px; border: 1px dashed var(--cv6-bord-depot); border-radius: 12px; background: var(--cv6-champ); cursor: pointer; transition: background .18s, border-color .18s; margin-top: 8px; }
.cv6 .upload-zone:hover, .cv6 .upload-zone.drag, .cv6 .upload-zone:focus-within { background: var(--cv6-bleu-pale-2); border-color: var(--cv6-bleu); }
.cv6 .upload-zone input[type=file] { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; margin: 0; padding: 0; }
.cv6 .upload-icone { display: grid; place-items: center; width: 42px; height: 42px; flex-shrink: 0; background: var(--cv6-bleu-pale); color: var(--cv6-bleu-encre); border-radius: 11px; }
.cv6 .upload-icone svg { width: 23px; height: 23px; }
.cv6 .upload-copy { display: grid; gap: 4px; min-width: 0; }
.cv6 .upload-copy strong { font-size: 14px; color: var(--cv6-bleu); overflow-wrap: anywhere; font-weight: 600; }
.cv6 .upload-copy small { font-size: 12px; color: var(--cv6-encre-3); }
.cv6 svg.usage-chart { display: block; width: 100%; height: auto; margin-top: 16px; }
.cv6 svg.usage-chart line { stroke: var(--cv6-bord); }
.cv6 svg.usage-chart text { fill: var(--cv6-encre-2); }
.cv6 svg.usage-chart rect { fill: var(--cv6-bleu); }
.cv6 .usage-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
.cv6 .usage-head h3 { margin: 0; }
.cv6 .usage-head select { width: auto; margin: 0; font: inherit; font-size: 13px; padding: 8px; border: 1px solid var(--cv6-bord-champ); border-radius: 8px; background: var(--cv6-champ); color: inherit; }
.cv6 .usage-summary { font-size: 25px; font-weight: 650; margin: 16px 0 2px; }
.cv6 .usage-legend { display: flex; gap: 16px; flex-wrap: wrap; font-size: 12px; color: var(--cv6-encre-3); margin-top: 8px; }
.cv6 .usage-legend span::before { content: ""; display: inline-block; width: 10px; height: 10px; border-radius: 3px; background: var(--cv6-bleu); margin-right: 6px; }
.cv6 .puces { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0; }
.cv6 .puce { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border: 1px solid var(--cv6-bord-champ); border-radius: 20px; background: var(--cv6-surface-2); font-size: .85rem; }
.cv6 .puce button { all: unset; cursor: pointer; color: var(--cv6-encre-2); padding: 0 2px; }
.cv6 .puce button:hover { color: var(--cv6-danger); }
.cv6-pied { border-top: 1px solid var(--cv6-bord); background: var(--cv6-fond); padding: 24px; text-align: center; color: var(--cv6-encre-2); font-size: 13px; }
.cv6-pied a, .cv6-pied button { margin: 0 10px; color: var(--cv6-encre-2); }
.cv6-pied button { all: unset; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
@media (max-width: 900px) { .cv6-layout { gap: 26px; grid-template-columns: 230px minmax(0,1fr); } }
@media (max-width: 760px) {
  .cv6-entete > div { gap: 12px; padding: 10px 18px; flex-wrap: wrap; min-height: 56px; }
  .cv6-brand { font-size: 21px; }
  .cv6-entete strong { font-size: 14px; }
  .cv6-entete .cv6-avatar { width: 36px; height: 36px; margin-left: auto; }
  .cv6-entete .cv6-bouton { margin-left: auto; }
  .cv6-externe { display: none; }
  .cv6-layout { display: block; padding: 18px 18px 40px; }
  .cv6-aside { position: static; background: transparent; border: 0; padding: 0; }
  .cv6 button.cv6-menu-mobile { display: block; background: var(--cv6-menu-mobile); color: var(--cv6-encre); border: 1px solid var(--cv6-bord); margin-bottom: 14px; }
  .cv6-nav { display: none; }
  .cv6-nav.open { display: flex; background: var(--cv6-surface-2); border-radius: 12px; padding: 12px; }
  .cv6-main { padding: 0; }
  .cv6 h1 { font-size: 30px; }
  .cv6 .profil-carte { padding: 18px; gap: 12px; }
  .cv6 .profil-carte .cv6-avatar { width: 44px; height: 44px; font-size: 18px; }
  .cv6 .profil-copy strong { font-size: 14px; }
  .cv6 section { padding: 18px; }
  .cv6 section.statut-liste { padding: 0 16px; }
  .cv6 dl { grid-template-columns: 1fr; gap: 5px 14px; }
  .cv6 dd { margin-bottom: 12px; }
}
@media (prefers-reduced-motion: reduce) {
  .cv6, .cv6 *, .cv6 *::before, .cv6 *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; }
}`}</style>
      <header className="cv6-entete">
        <div>
          <a className="cv6-brand" href="/" aria-label="DataParl', Mon espace : accueil">Data<mark>Parl&apos;</mark></a>
          <strong>Mon espace</strong>
          <nav className="cv6-externe" aria-label="Les sites DataParl'">
            <a href="https://www.dataparl.fr">dataparl.fr ↗</a>
            <a href="https://jobs.dataparl.fr">DataParl&apos; Jobs ↗</a>
          </nav>
          <BasculeTheme />
          {etat && etat.connecte ? (
            <a className="cv6-avatar" href="/profil" aria-label="Mon profil">{initiale}</a>
          ) : accueil ? null : (
            <a className="cv6-bouton" href="/connexion?suite=/">Se connecter</a>
          )}
        </div>
      </header>
      <div className="cv6-layout">
        <aside className="cv6-aside">
          <button type="button" className="cv6-menu-mobile" aria-expanded={ouvert} aria-controls="cv6-navigation" onClick={() => setOuvert(!ouvert)}>
            ☰ Navigation du compte
          </button>
          <nav id="cv6-navigation" className={"cv6-nav" + (ouvert ? " open" : "")} aria-label="Navigation du compte">
            <LienNav href="/" icone="accueil" teinte="" nom="Vue d'ensemble" actif={actif(["/", "/capsule"])} />
            <h4>Compte</h4>
            <LienNav href="/profil" icone="personne" teinte="bleu" nom="Informations personnelles" actif={actif(["/profil", "/mon-compte/informations", "/mon-compte/achats"])} />
            <LienNav href="/securite" icone="cadenas" teinte="" nom="Sécurité et connexion" actif={actif(["/securite", "/mon-compte/securite", "/mon-compte/activite"])} />
            <LienNav href="/communications" icone="enveloppe" teinte="bleu" nom="Communications" actif={actif(["/communications", "/mon-compte/communications"])} />
            <h4>Services DataParl&apos;</h4>
            <LienNav href="/alertes" icone="cloche" teinte="dore" nom="Mes alertes" actif={actif(["/alertes", "/mon-compte/alertes"])} />
            <LienNav href="/fiche" icone="fiche" teinte="" nom="Ma fiche collaborateur" actif={actif(["/fiche", "/mon-compte/ma-fiche", "/mon-compte/associer-fiche"])} />
            <LienNav href="/api" icone="code" teinte="bleu" nom="Mon espace API" actif={actif(["/api", "/mon-espace-api"])} />
            <h4>Confidentialité</h4>
            <LienNav href="/donnees" icone="bouclier" teinte="" nom="Données et confidentialité" actif={actif(["/donnees", "/mon-compte/preferences", "/preferences", "/desinscription"])} />
            <div className="cv6-nav-bas">
              <a href="https://www.dataparl.fr/contact">
                <span className="cv6-icone" aria-hidden="true"><IconeNav nom="aide" /></span>
                Aide et contact <span className="cv6-fleche-ext">↗</span>
              </a>
            </div>
          </nav>
        </aside>
        <main className="cv6-main">{children}</main>
      </div>
      <footer className="cv6-pied">
        <span>DataParl&apos; : Mon espace</span>
        <a href="/donnees">Données et confidentialité</a>
        {etat && etat.connecte && (
          <button type="button" onClick={async () => { await fermerSession(); window.location.replace("/"); }}>Se déconnecter</button>
        )}
      </footer>
    </div>
  );
}
