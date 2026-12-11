import { NextResponse } from "next/server";
import type { Resultat } from "@/lib/rechercheSite";
import { authAdmin } from "@/lib/supabaseAdmin";
import { CHAMBRE, prenomNom } from "@/lib/format";
import { PAGES_SITE } from "@/lib/pagesSite";
import { collaborateurDepuisSlug, parlementaireDepuisId } from "@/lib/referentiel";
import { departementsExistants, groupesAvecComptes, partisAvecComptes } from "@/lib/collectifsData";
import { hrefDepartement, hrefGroupe, hrefParti } from "@/lib/collectifs";
import { cheminLogoGroupe } from "@/lib/media";
import { libelleParti } from "@/lib/partisNoms";
import { slugDepartement } from "@/lib/senatorialesClassement";

export const dynamic = "force-dynamic";

// Classement « Les plus consultés » du menu plein écran : cinq pages
// publiques au maximum, bascule 24 heures / 7 jours. Le classement agrège
// comptes connectés et visiteurs anonymes (vue pages_vues_global), robots
// et pages techniques exclus par la fonction SQL tendances_top. Les
// compteurs ne quittent jamais le serveur : seul l'ordre est exposé. Les
// épingles de la rédaction (table tendances_pins) passent en tête mais
// restent indifférenciées : rien ne doit distinguer une page épinglée
// d'une page consultée ; sans
// statistiques exploitables, la sélection de la rédaction prend le relais
// et le client masque la bascule de période.

type Epingle = { chemin: string; libelle: string | null };
type Contexte = {
  pages: typeof PAGES_SITE;
  groupes: Awaited<ReturnType<typeof groupesAvecComptes>>;
  partis: Awaited<ReturnType<typeof partisAvecComptes>>;
  departements: Awaited<ReturnType<typeof departementsExistants>>;
};

const CHAMBRES = [
  { libelle: "Assemblée nationale", href: "/an" },
  { libelle: "Sénat", href: "/senat" },
  { libelle: "Parlement européen", href: "/pe" },
];

// Page d'index très consultée absente du dictionnaire des pages.
const COURTS: Resultat[] = [
  { valeur: "page:/mouvements", libelle: "Mouvements", detail: "Arrivées, départs et transferts", href: "/mouvements", groupe: "Pages" },
];

// Repli quand ni le classement ni les épingles ne donnent rien.
const EDITORIAL: Resultat[] = ["/mouvements/parlement", "/parlementaires", "/collab", "/groupe", "/daily"]
  .map((href) => PAGES_SITE.find((p) => p.href === href))
  .filter((p): p is (typeof PAGES_SITE)[number] => Boolean(p))
  .map((p) => ({ valeur: "page:" + p.href, libelle: p.libelle, detail: p.detail, href: p.href, groupe: "Pages" }));

const propre = (s: string) => s.split("?")[0].replace(/\/+$/, "");

// Épingles de la rédaction (table tendances_pins, gérée directement dans
// Supabase) : elles passent en tête du classement.
async function epingles(): Promise<Epingle[]> {
  try {
    const { data } = await authAdmin().from("tendances_pins").select("chemin,libelle,position").eq("actif", true).order("position");
    return (data ?? []) as Epingle[];
  } catch { return []; }
}

// Classement agrégé (fonction SQL tendances_top : robots et pages
// techniques exclus, comptes connectés et visiteurs anonymes réunis).
async function classement(duree: string): Promise<{ chemin: string }[]> {
  try {
    const { data, error } = await authAdmin().rpc("tendances_top", { p_periode: duree });
    if (error || !Array.isArray(data)) return [];
    return data as { chemin: string }[];
  } catch { return []; }
}

async function chargerContexte(): Promise<Contexte> {
  const [groupes, partis, departements] = await Promise.all([
    groupesAvecComptes().catch(() => []),
    partisAvecComptes().catch(() => []),
    departementsExistants().catch(() => []),
  ]);
  return { pages: PAGES_SITE, groupes, partis, departements };
}

// Traduit un chemin consulté en entrée du moteur de recherche : mêmes
// catégories, mêmes vignettes, mêmes fiches que les résultats de /api/search.
// Les chemins non résolus (fiches gouvernements, pages techniques oubliées)
// sont simplement écartés au profit du suivant.
async function resoudre(chemin: string, contexte: Contexte): Promise<Resultat | null> {
  const c = propre(chemin);
  if (!/^\/[a-z0-9/_-]{1,200}$/i.test(c)) return null;
  const page = contexte.pages.find((p) => propre(p.href) === c);
  if (page) return { valeur: "page:" + page.href, libelle: page.libelle, detail: page.detail, href: page.href, groupe: "Pages" };
  const court = COURTS.find((p) => propre(p.href) === c);
  if (court) return { ...court };
  const chambre = CHAMBRES.find((x) => propre(x.href) === c);
  if (chambre) return { valeur: "chambre:" + chambre.href, libelle: chambre.libelle, detail: "Chambre parlementaire", groupe: "Chambres", href: chambre.href };
  const mElu = c.match(/^\/parlementaires\/([A-Za-z0-9._-]{1,120})$/);
  if (mElu) {
    const f = await parlementaireDepuisId(mElu[1]).catch(() => null);
    if (!f) return null;
    return {
      valeur: "elu:" + f.slug, libelle: prenomNom(f.prenom, f.nom), groupe: "Élus",
      detail: [f.groupe, CHAMBRE[f.chambre], f.actif ? "" : "ancien mandat"].filter(Boolean).join(", "),
      href: "/parlementaires/" + encodeURIComponent(f.slug), chambre: f.chambre, libelleGroupe: f.groupe,
    };
  }
  // Le slug d'un collaborateur peut contenir des underscores
  // (suffixe hexa de dédoublonnage : favrot_jacques_elieb116fb26).
  const mCollab = c.match(/^\/collab\/([0-9a-z_-]{3,120})$/i);
  if (mCollab) {
    const col = await collaborateurDepuisSlug(mCollab[1]).catch(() => null);
    if (!col) return null;
    // Fiche anonymisée : jamais mise en avant dans les tendances.
    if (col.anonyme) return null;
    const chambres = (col.chambres || "").split(" ").filter(Boolean).map((x) => CHAMBRE[x]).join(", ");
    return {
      valeur: "collab:" + col.slug, libelle: prenomNom(col.prenom, col.nom), groupe: "Collaborateurs",
      detail: [col.genre === "F" ? "Collaboratrice" : "Collaborateur", chambres, col.actif ? "en poste" : col.derniere_date ? "jusqu'en " + col.derniere_date.slice(0, 4) : ""].filter(Boolean).join(", "),
      href: "/collab/" + encodeURIComponent(col.slug),
    };
  }
  const mGroupe = c.match(/^\/groupe\/([a-z0-9-]+)$/i);
  if (mGroupe) {
    const g = contexte.groupes.find((x) => { const h = hrefGroupe(x.chambre, x.groupe); return h !== null && propre(h) === c; });
    if (g) return {
      valeur: "groupe:" + g.groupe, libelle: g.groupe + " (" + CHAMBRE[g.chambre] + ")",
      detail: g.groupe_libelle + ", " + g.elus + " élus", groupe: "Groupes politiques",
      href: c + "/", chambre: g.chambre, logo: cheminLogoGroupe(g.chambre, g.groupe) ?? undefined,
    };
  }
  const mParti = c.match(/^\/parti\/([a-z0-9-]+)$/i);
  if (mParti) {
    const p = contexte.partis.find((x) => { const h = hrefParti(x.sigle); return h !== null && propre(h) === c; });
    if (p) return { valeur: "parti:" + p.sigle, libelle: libelleParti(p.sigle), detail: p.total + " élus", groupe: "Partis politiques", href: c + "/" };
  }
  const mDep = c.match(/^\/departement\/([a-z0-9-]+)$/i);
  if (mDep) {
    const d = contexte.departements.find((nom) => { const h = hrefDepartement(nom, slugDepartement); return h !== null && propre(h) === c; });
    if (d) return { valeur: "departement:" + c, libelle: d, detail: "Département", groupe: "Départements", href: c + "/" };
  }
  return null;
}

export async function GET(req: Request) {
  const periode = new URL(req.url).searchParams.get("periode") === "24h" ? "24h" : "7j";
  const duree = periode === "24h" ? "24 hours" : "7 days";
  try {
    const [pins, top, contexte] = await Promise.all([epingles(), classement(duree), chargerContexte()]);
    const vus = new Set<string>();
    const sortie: Resultat[] = [];
    // Épingles de la rédaction en tête, résolues et affichées exactement comme les
    // autres entrées ;
    // un chemin inconnu garde le libellé fourni avec l'épingle.
    for (const p of pins as Epingle[]) {
      if (sortie.length >= 5) break;
      const r = await resoudre(p.chemin, contexte);
      const entree: Resultat | null = r && !vus.has(r.href) ? { ...r }
        : !r && p.libelle && /^\/[a-z0-9/_-]{1,200}$/i.test(propre(p.chemin)) && !vus.has(propre(p.chemin))
          ? { valeur: "page:" + propre(p.chemin), libelle: p.libelle, detail: "Page du site", href: propre(p.chemin), groupe: "Pages" }
          : null;
      if (!entree) continue;
      vus.add(entree.href);
      sortie.push(entree);
    }
    // Puis le classement agrégé, jusqu'à cinq entrées en tout.
    let stats = false;
    for (const ligne of top as { chemin: string }[]) {
      if (sortie.length >= 5) break;
      const r = await resoudre(ligne.chemin, contexte);
      if (!r || vus.has(r.href)) continue;
      vus.add(r.href);
      sortie.push(r);
      stats = true;
    }
    return NextResponse.json(
      { source: stats ? "stats" : "editorial", periode, resultats: sortie.length ? sortie : EDITORIAL },
      { headers: { "Cache-Control": "public, s-maxage=600" } },
    );
  } catch {
    return NextResponse.json({ source: "editorial", periode, resultats: [] }, { status: 503 });
  }
}
