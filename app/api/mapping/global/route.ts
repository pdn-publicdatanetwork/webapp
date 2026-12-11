import { NextResponse } from "next/server";
import { estDebloque } from "@/lib/deblocage";
import { grapheGlobal, type AffectationGlobale, type CollabGlobal, type ParlementaireGlobal } from "@/lib/mappingGlobal";
import { utilisateur } from "@/lib/userAuth";
import { dataQueryTout } from "@/lib/data";

export const dynamic = "force-dynamic";

// Carte globale du mapping (vue « monde » : collaborateurs reliés à leurs
// élus, et entre eux quand ils ont travaillé simultanément pour le même
// élu). Réservée aux comptes, débloquée par une vidéo publicitaire quand la
// monétisation est active, comme les parcours et réseaux individuels.
// Le graphe est construit côté serveur à partir du référentiel public
// (tables periodes, collaborateurs, parlementaires) : le navigateur ne
// reçoit que nœuds et arêtes, prêts à dessiner.
export async function GET(req: Request) {
  const user = await utilisateur(req);
  if (!user) return NextResponse.json({ error: "connexion requise" }, { status: 401 });
  if (!(await estDebloque(user.id, "mapping:global")).ok) {
    return NextResponse.json({ error: "vidéo à regarder", pub: true, cible: "mapping:global" },
      { status: 402, headers: { "Cache-Control": "private, no-store" } });
  }
  try {
    // Colonnes minimales : le graphe se construit avec le moins de texte
    // possible, les noms restent courts et la réponse légère.
    const [affectations, collabs, parlementaires] = await Promise.all([
      dataQueryTout<AffectationGlobale>("periodes",
        new URLSearchParams({ select: "collab_id,chambre,elu_id,elu_nom,debut,fin,en_cours", order: "chambre.asc,elu_id.asc" })),
      dataQueryTout<CollabGlobal>("collaborateurs",
        new URLSearchParams({ select: "collab_id,slug,prenom,nom", publication_status: "neq.withdrawn", order: "collab_id.asc" })),
      dataQueryTout<ParlementaireGlobal>("parlementaires",
        new URLSearchParams({ select: "chambre,elu_id,slug", order: "chambre.asc,elu_id.asc" })),
    ]);
    const graphe = grapheGlobal(affectations, collabs, parlementaires);
    return NextResponse.json(graphe, { headers: { "Cache-Control": "private, max-age=600" } });
  } catch {
    return NextResponse.json({ error: "données indisponibles" }, { status: 503 });
  }
}
