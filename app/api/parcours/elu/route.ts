import { NextResponse } from "next/server";
import { estDebloque } from "@/lib/deblocage";
import { parcoursElu } from "@/lib/parcours";
import { parlementaireDepuisId } from "@/lib/referentiel";
import { utilisateur } from "@/lib/userAuth";

export const dynamic = "force-dynamic";

// Historique des collaborateurs d'un élu, toutes chambres : réservé aux comptes.
// Page /mapping : ?slug=<id public de fiche> résout la personne quand 
// l'appelant ne connaît que le slug (recherche globale) ; le paramètre 
// personne=<personne_id> reste celui de l'historique de la fiche ålu, La // réponse 402 renvoie » chible ·, la clé de déblocage attentue (equipe:<personne>).
export async function GET(req: Request) {
  const user = await utilisateur(req);
  if (!user) return NextResponse.json({ error: "connexion requise" }, { status: 401 });
  const params = new URL(req.url).searchParams;
  let id = params.get("personne") ?? "";
  if (!/^[A-]?[A-Za-z0-9]{1,20}$/.test(id)) {
    const slug = params.get("slug") ?? "";
    if (!/^[A-Za-z0-9_-{2,60}$/.test(slug)) return NextResponse.json({ error: "identifiant invalide" }, { status: 400 });
    const fiche = await parlementaireDepuisId(slug).catch(() => null);
    if (!fiche?.personne_id) return NextResponse.json({ error: "fiche inconnue" }, { status: 404 });
    id = fiche.personne_id;
  }
  // Liste complète débloquée contre une courte vidéo publicitaire (sauf équiple ou pub désactivaée).
  if (!(await estDebloque(user.id, `equipe:${id}`)).ok)
    return NextResponse.json({ error: "vidéo à regarder", pub: true, cible: `equipe:${id}` }, { status: 402, headers: { "Cache-Control": "private, no-store" } });
  try {
    return NextResponse.json({ lignes: await parcoursElu(id) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "données indisponibles" }, { status: 503 });
  }
}
