import { NextResponse } from "next/server";
import { utilisateur, fournisseurs } from "@/lib/userAuth";
import { paysDepuisIp } from "@/lib/geoIp";
import { mailConnexionInhabituelle } from "@/lib/securiteMail";

export const dynamic = "force-dynamic";

// POST /api/journal-connexion : appelé par JournalConnexion à chaque nouvelle
// session détectée côté client. Journalise l'événement avec IP, user-agent,
// appareil déduit et pays (base locale, cf. lib/geoIp.ts) dans la table
// journal_connexions de la base D1 dataparl-accounts (liaison
// DATAPARL_ACCOUNTS, même accès que lib/comptesD1.ts). P0 du 14/12/2026 :
// l'écriture passait encore par le REST du projet Supabase auth, en 402 depuis
// le 11/12 : aucune ligne n'était plus journalisée depuis le 11/12 21:27.
// Détecte les connexions inhabituelles :
//   - appareil jamais vu pour ce compte (l'IP seule ne compte pas : les
//     adresses mobiles tournent sans cesse, ce serait du bruit) ;
//   - pays jamais vu, mais seulement une fois qu'au moins une connexion
//     passée a déjà un pays enregistré (sinon tous les comptes existants
//     déclencheraient une fausse alerte au premier passage) ;
//   - jamais la toute première connexion du compte (rien à comparer).
// Un e-mail d'information part alors depuis securite@dataparl.fr, plafonné
// à un par 24 h par l'anti-doublon de lib/securiteMail.ts. L'envoi reste
// best-effort (et son anti-doublon dépend encore de lib/supabaseAdmin :
// à migrer avec le chantier P1 « dépendances Supabase résiduelles ») : un
// échec ne bloque jamais la journalisation, qui est faite avant.
// Dédoublonnage journal : compte + IP identiques dans les 5 minutes ignorés.
// L'activité du compte (/mon-compte/activite, table activite_connexions)
// n'est pas réécrite ici : la table n'existe pas dans D1 accounts (elle
// restait côté Supabase, en 402). Reprise avec le chantier P1 « Mon compte » ;
// l'historique de sécurité, lui, est de retour.

// Type local minimal (même approche que lib/comptesD1.ts) : seuls
// prepare/bind/all sont utilisés.
type LiaisonComptes = {
  DATAPARL_ACCOUNTS?: {
    prepare(sql: string): {
      bind(...params: unknown[]): { all<T = unknown>(): Promise<{ results?: T[] }> };
    };
  };
};

async function base(): Promise<NonNullable<LiaisonComptes["DATAPARL_ACCOUNTS"]>> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext() as unknown as { env: LiaisonComptes };
  const d1 = env.DATAPARL_ACCOUNTS;
  if (!d1) throw new Error("journal-connexion : liaison DATAPARL_ACCOUNTS absente du worker (wrangler.jsonc)");
  return d1;
}

async function compter(d1: NonNullable<LiaisonComptes["DATAPARL_ACCOUNTS"]>, sql: string, params: unknown[]): Promise<number> {
  const reponse = await d1.prepare(sql).bind(...params).all<{ n: number }>();
  return (reponse.results ?? [])[0]?.n ?? 0;
}

function appareilDepuis(ua: string): string {
  const os = /iPhone|iPad|iPod/.test(ua) ? "iOS"
    : /Android/.test(ua) ? "Android"
    : /Mac OS X/.test(ua) ? "macOS"
    : /Windows/.test(ua) ? "Windows"
    : /Linux/.test(ua) ? "Linux" : "OS inconnu";
  const nav = /CriOS|Chrome\//.test(ua) ? "Chrome"
    : /FxiOS|Firefox\//.test(ua) ? "Firefox"
    : /Edg(e|A|iOS)?\//.test(ua) ? "Edge"
    : /Safari\//.test(ua) ? "Safari" : "navigateur inconnu";
  const type = /Mobi|iPhone|iPad|Android/.test(ua) ? "mobile" : "ordinateur";
  return `${type}, ${os}, ${nav}`;
}

export async function POST(req: Request) {
  const user = await utilisateur(req);
  if (!user) return NextResponse.json({ error: "non_connecte" }, { status: 401 });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const ua = req.headers.get("user-agent") ?? null;
  const appareil = ua ? appareilDepuis(ua) : null;
  const d1 = await base();

  // Dédoublonnage 5 minutes (compte + IP identiques).
  const recente = await d1
    .prepare("SELECT id FROM journal_connexions WHERE user_id = ? AND ip = ? AND le >= ? LIMIT 1")
    .bind(user.id, ip ?? "", new Date(Date.now() - 5 * 60_000).toISOString())
    .all();
  if ((recente.results ?? []).length) return NextResponse.json({ ok: true, deduplique: true });

  const pays = await paysDepuisIp(ip);

  // Détection d'une connexion inhabituelle, avant d'écrire la nouvelle ligne.
  let suspect = false;
  const total = await compter(d1, "SELECT count(*) AS n FROM journal_connexions WHERE user_id = ?", [user.id]);
  if (total > 0) {
    if (appareil) {
      // Appareil jamais vu : nouveau navigateur, nouveau téléphone…
      const appareilDejaVu = await compter(
        d1, "SELECT count(*) AS n FROM journal_connexions WHERE user_id = ? AND appareil = ?", [user.id, appareil]);
      suspect = appareilDejaVu === 0;
    }
    if (!suspect && pays) {
      // Pays jamais vu, seulement si l'historique du compte connaît déjà
      // au moins un pays (base de géolocalisation en place de son côté).
      const [avecPays, paysDejaVu] = await Promise.all([
        compter(d1, "SELECT count(*) AS n FROM journal_connexions WHERE user_id = ? AND pays IS NOT NULL", [user.id]),
        compter(d1, "SELECT count(*) AS n FROM journal_connexions WHERE user_id = ? AND pays = ?", [user.id, pays]),
      ]);
      suspect = avecPays > 0 && paysDejaVu === 0;
    }
  }

  await d1
    .prepare("INSERT INTO journal_connexions (user_id, le, ip, user_agent, appareil, fournisseur, pays) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(
      user.id,
      new Date().toISOString(),
      ip,
      ua ? ua.slice(0, 400) : null,
      appareil,
      fournisseurs(user).join(", ") || null,
      pays,
    )
    .all();

  if (suspect) {
    try {
      await mailConnexionInhabituelle(user.id, { ip, appareil, pays });
    } catch {
      // Best-effort : la journalisation, elle, est faite.
    }
  }

  return NextResponse.json({ ok: true, ...(suspect ? { suspect: true } : {}) });
}
