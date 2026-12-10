import { NextResponse } from "next/server";
import { eluDepuisFiche, equipe, mouvementsElu } from "@/lib/elus";
import { parlementaireDepuisId } from "@/lib/referentiel";

export const dynamic = "force-dynamic";

// GET /api/apercu?elu=<slug> : équipe en exercice et derniers mouvements
// d’un parlementaire, pour l’aperçu enrichi du menu plein écran
// (chargé au survol, jamais dans la page). Réutilise les fonctions des
// fiches (lib/elus, lib/referentiel) ; aucune donnée nominative au-delà
// de ce qui est public sur les fiches du site.
export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("elu") ?? "";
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
