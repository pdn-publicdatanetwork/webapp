import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { dataQuery } from "@/lib/data";

// Lien depuis un mouvement (clé du nom) vers la fiche du collaborateur.
// Un collaborateur retiré de la publication est servi sous son slug anonymisé :
// la clé du nom ne mène jamais à une fiche nominative.
export async function GET(req: Request, { params }: { params: Promise<{ cle: string }> }) {
  const { cle } = await params;
  const id = createHash("md5").update(decodeURIComponent(cle)).digest("hex").slice(0, 8);
  type Ligne = { slug: string; publication_status: string | null; anonymous_slug: string | null };
  const { rows } = await dataQuery<Ligne>("collaborateurs",
    new URLSearchParams({ select: "slug,publication_status,anonymous_slug", collab_id: `eq.${id}` }), 3600)
    .catch(() => ({ rows: [] as Ligne[] }));
  const r = rows[0];
  const cible = r ? (r.publication_status === "withdrawn" && r.anonymous_slug ? r.anonymous_slug : r.slug) : null;
  return NextResponse.redirect(new URL(cible ? `/collab/${cible}` : "/collab", req.url), 307);
}
