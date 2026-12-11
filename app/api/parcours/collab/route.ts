import { NextResponse } from "next/server";
import { estDebloque } from "@/lib/deblocage";
import { parcoursCollab } from "@/lib/parcours";
import { collaborateurDepuisSlug, collaborateursParId } from "@/lib/referentiel";
import { prenomNom } from "@/lib/format";
import { NOM_ANONYMISE } from "@/lib/publicationCollab";
import { utilisateur } from "@/lib/userAuth";

export const dynamic = "force-dynamic";

// Parcours complet d'un collaborateur : réservé aux comptes, et débloqué par
// une vidéo publicitaire quand la monétisation est active. Le nom accompagne
// les périodes pour le réseau des employeurs (mapping individuel) : le centre
// du graphe porte le nom de la personne, sans nouveau appel côté client.
// Page /mapping : ?slug=<slug public> résout la fiche quand l'appelant ne
// connaît que le slug (recherche globale) ; le paramètre id=<collab_id> reste
// celui de la fiche collaborateur. La réponse 402 renvoie « cible », la clé
// de déblocage attendue par la vidéo publicitaire.
export async function GET(req: Request) {
  const user = await utilisateur(req);
  if (!user) return NextResponse.json({ error: "connexion requise" }, { status: 401 });
  const params = new URL(req.url).searchParams;
  let id = params.get("id") ?? "";
  if (!/^[0-9a-f]{8}$/.test(id)) {
    const slug = params.get("slug") ?? "";
    if (!/^[A-Za-z0-9-]{2,80}$/.test(slug)) return NextResponse.json({ error: "identifiant invalide" }, { status: 400 });
    const c = await collaborateurDepuisSlug(slug).catch(() => null);
    if (!c?.collab_id) return NextResponse.json({ error: "fiche inconnue" }, { status: 404 });
    id = c.collab_id;
  }
  // Fiche gratuite contre une courte vidéo publicitaire (sauf équipe ou pub désactivée).
  if (!(await estDebloque(user.id, id)).ok) return NextResponse.json({ error: "vidéo à regarder", pub: true, cible: id }, { status: 402, headers: { "Cache-Control": "private, no-store" } });
  try {
    const [periodes, collabs] = await Promise.all([parcoursCollab(id), collaborateursParId([id]).catch(() => [])]);
    const nom = collabs[0] ? (collabs[0].anonyme ? NOM_ANONYMISE : prenomNom(collabs[0].prenom, collabs[0].nom)) : "";
    return NextResponse.json({ periodes, nom }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "données indisponibles" }, { status: 503 });
  }
}
