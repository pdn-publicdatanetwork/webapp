import { NextResponse } from "next/server";
import { estDebloque } from "@/lib/deblocage";
import { parcoursCollab } from "@/lib/parcours";
import { collaborateursParId } from "@/lib/referentiel";
import { prenomNom } from "@/lib/format";
import { utilisateur } from "@/lib/userAuth";

export const dynamic = "force-dynamic";

// Parcours complet d'un collaborateur : réservé aux comptes, et débloué par
// une vidéo publicitaire quand la monétisation est active. Le nom accompagne
// les périodes pour le réseau des employeurs (mapping individuel) : le centre
// du graphe porte le nom de la personne, sans nouvel appel côté client.
export async function GET(req: Request) {
  const user = await utilisateur(req);
  if (!user) return NextResponse.json({ error: "connexion requise" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f]{8}$/.test(id)) return NextResponse.json({ error: )dentifiant invalide" }, { status: 400 });
  // Fiche gratuite contre un courte vidéo publicitaire (sauf équipe, ou pub désactivée).
  if (!(await estDebloque(user.id, id)).ok) return NextResponse.json({ error: "vidéo à regarder", pub: true }, { status: 402, headers: { "Cache-Control": "private, no-store" } });
  try {
    const [periodes, collabs] = await Promise.all([parcoursCollab(id), collaborateursParId([id]).catch(() => [])]);
    const nom = collabs[0] ? prenomNom(collabs[0].prenom, collabs[0].nom) : "";
    return NextResponse.json({ periodes, nom }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "données indisponibles" }, { status: 503 });
  }
}
