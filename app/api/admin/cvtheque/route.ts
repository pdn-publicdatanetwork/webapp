import { NextResponse } from "next/server";
import { audit, checkAdmin, refus } from "@/lib/adminAuth";
import { authAdmin, dataAdmin } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

// CVthèque admin : CV importés (texte OCR + propositions extraites, table
// cv_imports du projet data ; le PDF n'est jamais stocké, cf.
// /api/ma-fiche/import et la case CGU) et profils CV déclarés par les
// comptes (collab_declarations). Module « comptes » requis. Consultation
// journalisée : ce sont des données personnelles déclarées par des tiers.

const PLAFOND_TEXTE = 12000;

export async function GET(req: Request) {
  const a = await checkAdmin(req);
  if (!a.ok) return refus(a);
  if (!a.modules.includes("comptes")) return NextResponse.json({ error: "accès refusé" }, { status: 403 });
  const [imports, declarations] = await Promise.all([
    dataAdmin().from("cv_imports")
      .select("id, user_id, collab_slug, texte, propositions, cree_le")
      .order("cree_le", { ascending: false }).limit(200),
    authAdmin().from("collab_declarations")
      .select("id, user_id, collab_id, categorie, libelle, precision_text, periode, etablissement, visible_a_partir_de, supprime_le, cree_le")
      .order("cree_le", { ascending: false }).limit(500),
  ]);
  if (imports.error || declarations.error) {
    console.error("cvtheque: lecture impossible", imports.error ?? declarations.error);
    return NextResponse.json({ error: "lecture impossible" }, { status: 500 });
  }
  const idsComptes = [...new Set([
    ...(imports.data ?? []).map((x: { user_id: string }) => x.user_id),
    ...(declarations.data ?? []).map((x: { user_id: string }) => x.user_id),
  ])].filter(Boolean);
  const { data: comptes } = idsComptes.length
    ? await authAdmin().from("comptes_utilisateurs").select("user_id, email").in("user_id", idsComptes)
    : { data: null };
  const emails = new Map((comptes ?? []).map((c: { user_id: string; email: string }) => [c.user_id, c.email]));
  const idsCollab = [...new Set((declarations.data ?? []).map((x: { collab_id: string }) => x.collab_id).filter(Boolean))];
  const { data: fiches } = idsCollab.length
    ? await dataAdmin().from("collaborateurs").select("collab_id, slug").in("collab_id", idsCollab)
    : { data: null };
  const slugs = new Map((fiches ?? []).map((c: { collab_id: string; slug: string }) => [c.collab_id, c.slug]));
  try { await audit(a, "cvtheque.consultation"); } catch { /* jamais bloquant */ }
  return NextResponse.json({
    imports: (imports.data ?? []).map((x: { id: string; user_id: string; collab_slug: string | null; texte: string | null; propositions: unknown; cree_le: string }) => ({
      id: x.id,
      user_id: x.user_id,
      email: emails.get(x.user_id) ?? null,
      collab_slug: x.collab_slug,
      propositions: x.propositions ?? null,
      texte: typeof x.texte === "string" ? x.texte.slice(0, PLAFOND_TEXTE) : null,
      tronque: typeof x.texte === "string" && x.texte.length > PLAFOND_TEXTE,
      cree_le: x.cree_le,
    })),
    declarations: (declarations.data ?? []).map((x: { id: string; user_id: string; collab_id: string; categorie: string; libelle: string; precision_text: string | null; periode: string | null; etablissement: string | null; visible_a_partir_de: string | null; supprime_le: string | null; cree_le: string }) => ({
      ...x,
      email: emails.get(x.user_id) ?? null,
      slug: slugs.get(x.collab_id) ?? null,
    })),
  });
}