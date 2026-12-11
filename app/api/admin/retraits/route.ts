import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/adminAuth";
import { avecAdmin, corps, erreur } from "@/lib/adminRoute";
import { prochainSlugAnonyme } from "@/lib/publicationCollab";
import { dataAdmin } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

// Retraits de publication (RGPD, art. 17 et demandes d'anonymisation) :
// pilotage, depuis l'admin, de la couche de publication (migration
// collaborateurs_retrait_publication). La fiche reste servie (parcours,
// statistiques) sous un slug anonymisé, l'ancienne URL redirige, tout ce
// qui est nominatif disparaît au rendu (lib/publicationCollab). Réservé
// aux administrateurs : la double authentification est exigée par
// avecAdmin, chaque action passe par le journal d'audit.

// Purge immédiate des caches qui pourraient encore servir l'identité :
// lectures dataQuery (unstable_cache, étiquettes « dp-<table> ») et pages
// ISR concernées (annuaire, fiches, fiches des élus de l'équipe, sitemap).
async function purgerCaches(collabId: string, ancienSlug: string, slugAnonyme: string) {
  for (const t of ["dp-collaborateurs", "dp-mouvements", "dp-affectations", "dp-periodes"]) revalidateTag(t);
  revalidatePath("/collab");
  revalidatePath(`/collab/${ancienSlug}`);
  revalidatePath(`/collab/${slugAnonyme}`);
  revalidatePath("/sitemap-collaborateurs.xml");
  const { data: elus } = await dataAdmin().from("periodes").select("elu_id").eq("collab_id", collabId).limit(50);
  for (const e of new Set((elus ?? []).map((p) => p.elu_id))) revalidatePath(`/parlementaires/${e}`);
}

export async function GET(req: Request) {
  return avecAdmin(req, async () => {
    const db = dataAdmin();
    // Sans « q » : la liste des retraits enregistrés. Avec « q » : la
    // recherche d'un collaborateur à retirer (prénom, nom, ou les deux).
    const q = (new URL(req.url).searchParams.get("q") ?? "").trim().toLowerCase().replace(/[(),*%]/g, " ").replace(/\s+/g, " ");
    if (q) {
      if (q.length < 2) return { resultats: [] };
      const { data, error } = await db.from("collaborateurs")
        .select("collab_id,collab_cle,prenom,nom,slug,chambres,actif,derniere_date,publication_status,anonymous_slug")
        .or(`collab_cle.ilike.%${q}%,slug.ilike.%${q}%`)
        .order("actif", { ascending: false })
        .order("derniere_date", { ascending: false })
        .limit(12);
      if (error) throw error;
      return { resultats: data };
    }
    const { data, error } = await db.from("collaborateurs")
      .select("collab_id,collab_cle,prenom,nom,slug,chambres,actif,anonymous_slug,publication_status,withdrawal_reason,withdrawal_requested_by,withdrawal_requested_at,withdrawal_processed_at,prevent_republication")
      .eq("publication_status", "withdrawn")
      .order("withdrawal_processed_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    return { retraits: data };
  }, ["admin"]);
}

const Retrait = z.object({
  collab_id: z.string().regex(/^[0-9a-f]{8}$/),
  motif: z.string().trim().max(500).optional(),
  // Demande formelle de la personne concernée : la réactivation est
  // ensuite bloquée (prevent_republication). Décochée pour un retrait
  // de test ou une erreur de manipulation : réversible.
  demande_formelle: z.boolean().default(true),
});

export async function POST(req: Request) {
  return avecAdmin(req, async (a) => {
    const p = Retrait.safeParse(await corps(req));
    if (!p.success) return erreur(400, "requête invalide");
    const db = dataAdmin();
    const { data: c } = await db.from("collaborateurs")
      .select("collab_id,slug,publication_status")
      .eq("collab_id", p.data.collab_id)
      .maybeSingle();
    if (!c) return erreur(404, "collaborateur introuvable");
    if (c.publication_status === "withdrawn") return erreur(409, "publication déjà retirée");
    const maintenant = new Date().toISOString();
    const maj = {
      publication_status: "withdrawn" as const,
      is_anonymized: true,
      withdrawal_requested_by: "admin",
      withdrawal_reason: p.data.motif || "privacy_request",
      withdrawal_requested_at: maintenant,
      withdrawal_processed_at: maintenant,
      prevent_republication: p.data.demande_formelle,
    };
    // Slug anonyme : le prochain numéro libre. L'index unique de la base
    // protège d'une course entre deux retraits simultanés : on relit et
    // on retente (au plus trois fois) si le candidat est déjà pris.
    let slugAnonyme = "";
    let dernier: unknown = null;
    for (let essai = 0; essai < 3 && !slugAnonyme; essai++) {
      const { data: pris, error: ePris } = await db.from("collaborateurs").select("anonymous_slug").not("anonymous_slug", "is", null).limit(1000);
      if (ePris) throw ePris;
      const candidat = prochainSlugAnonyme((pris ?? []).map((r) => r.anonymous_slug));
      const { error } = await db.from("collaborateurs").update({ ...maj, anonymous_slug: candidat }).eq("collab_id", p.data.collab_id);
      if (!error) { slugAnonyme = candidat; break; }
      dernier = error;
      if (error.code !== "23505") break;
    }
    if (!slugAnonyme) throw dernier instanceof Error ? dernier : new Error("impossible d'attribuer un slug anonyme");
    await purgerCaches(p.data.collab_id, c.slug, slugAnonyme);
    await audit(a, "retrait.ajout", p.data.collab_id, { ancien_slug: c.slug, anonymous_slug: slugAnonyme, prevent_republication: p.data.demande_formelle });
    return { ok: true, ancien_slug: c.slug, anonymous_slug: slugAnonyme };
  }, ["admin"]);
}

const Retablir = z.object({ collab_id: z.string().regex(/^[0-9a-f]{8}$/) });

export async function DELETE(req: Request) {
  return avecAdmin(req, async (a) => {
    const p = Retablir.safeParse(await corps(req));
    if (!p.success) return erreur(400, "requête invalide");
    const db = dataAdmin();
    const { data: c } = await db.from("collaborateurs")
      .select("collab_id,slug,publication_status,prevent_republication")
      .eq("collab_id", p.data.collab_id)
      .maybeSingle();
    if (!c) return erreur(404, "collaborateur introuvable");
    if (c.publication_status !== "withdrawn") return erreur(409, "publication non retirée");
    if (c.prevent_republication) return erreur(403, "retrait formel (RGPD) : la réactivation doit rester une décision explicite, hors admin");
    const { error } = await db.from("collaborateurs").update({
      publication_status: "published" as const,
      is_anonymized: false,
      anonymous_slug: null,
      withdrawal_reason: null,
      withdrawal_requested_by: null,
      withdrawal_requested_at: null,
      withdrawal_processed_at: null,
    }).eq("collab_id", p.data.collab_id);
    if (error) throw error;
    await purgerCaches(p.data.collab_id, c.slug, c.slug);
    await audit(a, "retrait.annulation", p.data.collab_id);
    return { ok: true };
  }, ["admin"]);
}
