import { NextResponse } from "next/server";
import { authAdmin } from "@/lib/supabaseAdmin";
import { utilisateur } from "@/lib/userAuth";

export const dynamic = "force-dynamic";

// Jour au format YYYY-MM-DD, heure de Paris : même convention que la route
// /api/cles, dont les lignes api_usage sont agrégées par jour parisien.
const jourParis = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(d);

// GET ?jours=7|30 : consommation quotidienne cumulée des clés actives du
// compte sur la période, pour le graphique de la rubrique Mon espace API
// (capsule v6). Chaque jour sans ligne compte 0 ; le quota affiché est
// celui de la clé active (une seule clé par compte).
export async function GET(req: Request) {
  const user = await utilisateur(req);
  if (!user) return NextResponse.json({ error: "non connecté" }, { status: 401 });
  const demande = Number(new URL(req.url).searchParams.get("jours"));
  const jours = demande === 30 ? 30 : 7;
  const db = authAdmin();
  const { data: cles } = await db.from("api_keys").select("id, quota_jour").eq("user_id", user.id).is("revoked_at", null).order("created_at");
  if (!cles || cles.length === 0) return NextResponse.json({ quota: 500, jours: [] });
  const quota = Number(cles[0].quota_jour) || 500;
  const fenetre = Array.from({ length: jours }, (_, i) => jourParis(new Date(Date.now() - (jours - 1 - i) * 86400000)));
  const { data: usage } = await db.from("api_usage").select("jour, requetes").in("key_id", cles.map((c) => c.id)).gte("jour", fenetre[0]);
  const parJour = new Map<string, number>();
  (usage ?? []).forEach((u) => { parJour.set(u.jour, (parJour.get(u.jour) ?? 0) + Number(u.requetes)); });
  return NextResponse.json({ quota, jours: fenetre.map((j) => ({ jour: j, requetes: parJour.get(j) ?? 0 })) });
}
