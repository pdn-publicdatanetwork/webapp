import { NextResponse } from "next/server";
import { eluDepuisFiche, equipe, mouvementsElu } from "@/lib/elus";
import { collaborateurDepuisSlug, parlementaireDepuisElu, parlementaireDepuisId, periodesCollab } from "@/lib/referentiel";
import { prenomNom } from "@/lib/format";

export const dynamic = "force-dynamic";

// GET /api/apercu : aperçus enrichis du menu plein écran (chargés au
// survol, jamais dans la page). ?elu=<slug> : équipe en exercice et
// derniers mouvements d’un parlementaire ; ?collab=<slug> : employeur en
// exercice et rattachements précédents d’un collaborateur
// (chargé au survol, jamais dans la page). Réutilise les fonctions des
// fiches (lib/elus, lib/referentiel) ; aucune donnée nominative au-delà
// de ce qui est public sur les fiches du site.
// Employeur en exercice et rattachements précédents d’un collaborateur.
async function apercuCollab(slug: string): Promise<Response> {
  if (!/^[A-Za-z0-9._-]{1,120}$/.test(slug)) return NextResponse.json({ erreur: "requete_invalide" }, { status: 400 });
  try {
    const col = await collaborateurDepuisSlug(slug);
    if (!col) return NextResponse.json({ actif: false, employeur: null, rattachements: [] }, { status: 404 });
    const periodes = await periodesCollab(col.collab_id);
    const actuelle = periodes.find((p) => p.en_cours) ?? null;
    let employeur: { nom: string; chambre: string; fonction: string; debut: string; slug: string | null } | null = null;
    if (actuelle) {
      const fiche = await parlementaireDepuisElu(actuelle.chambre, actuelle.elu_id, actuelle.elu_cle).catch(() => null);
      employeur = {
        nom: fiche ? prenomNom(fiche.prenom, fiche.nom) : actuelle.elu_nom,
        chambre: actuelle.chambre,
        fonction: actuelle.fonction || "Collaborateur",
        debut: actuelle.debut,
        slug: fiche?.slug ?? null,
      };
    }
    return NextResponse.json({
      actif: col.actif,
      employeur,
      rattachements: periodes.filter((p) => !p.en_cours).slice(0, 4).map((p) => ({
        nom: p.elu_nom, chambre: p.chambre, fonction: p.fonction || "Collaborateur", debut: p.debut, fin: p.fin,
      })),
    }, { headers: { "Cache-Control": "public, s-maxage=600" } });
  } catch {
    return NextResponse.json({ actif: false, employeur: null, rattachements: [] }, { status: 503 });
  }
}

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const collab = params.get("collab");
  if (collab) return apercuCollab(collab);
  const slug = params.get("elu") ?? "";
  if (!/^[A-Za-z0-9._-]{1,120}$/.test(slug)) return NextResponse.json({ erreur: "requete_invalide" }, { status: 400 });
  try {
    const fiche = await parlementaireDepuisId(slug);
    if (!fiche) return NextResponse.json({ actif: false, equipe: [], mouvements: [] }, { status: 404 });
    const elu = eluDepuisFiche(fiche);
    const [membres, mouvements] = await Promise.all([
      fiche.actif ? equipe(elu).catch(() => []) : [],
      mouvementsElu(elu, 5).catch(() => []),
    ]);
    return NextResponse.json({
      actif: fiche.actif,
      equipe: membres.map((m) => ({ cle: m.collab_cle, prenom: m.collab_prenom, nom: m.collab_nom, fonction: m.fonction || "Collaborateur" })),
      mouvements: mouvements.map((m) => ({ date: m.date_event, type: m.type, collab: m.collab_prenom + " " + m.collab_nom })),
    }, { headers: { "Cache-Control": "public, s-maxage=600" } });
  } catch {
    return NextResponse.json({ actif: false, equipe: [], mouvements: [] }, { status: 503 });
  }
}
