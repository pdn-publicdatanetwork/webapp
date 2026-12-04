import { NextResponse } from "next/server";
import { createPublicKey, createVerify } from "node:crypto";
import { authAdmin } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Remise de la clé de service Firebase du projet dataparl-ad-wm (console
// espace équipe admin.dataparl.fr + Cloud Function espace-equipe) aux
// workflows du dépôt PRIVÉ pdn-publicdatanetwork/ad-wm. Même architecture
// zéro-secret GitHub que /api/cron/ci-jeton-cloudflare : le workflow prouve
// son identité par jeton OIDC GitHub éphémère (audience « dataparl-ci »),
// cette route valide la signature (JWKS GitHub) et les claims (dépôt ad-wm,
// branche main, workflow « espace-equipe-* » uniquement, aucune
// correspondance par préfixe), puis sert la clé stockée dans ci_secrets.cle
// « firebase_sa_ad_wm ». La validation est dupliquée volontairement pour ne
// pas toucher à la route Cloudflare en production.
// Rotation de la clé : nouvelle valeur dans la ligne SQL, rien d'autre.

const ISSUER = "https://token.actions.githubusercontent.com";
const AUDIENCE = "dataparl-ci";
const REPO = "pdn-publicdatanetwork/ad-wm";
const REF_AUTORISE = "refs/heads/main";
// Liste exacte : seuls les workflows espace équipe du dépôt ad-wm sont
// habilités (sources = rapatriement du bucket, console/fonction = déploiements).
const WORKFLOWS_AUTORISES = [
  "pdn-publicdatanetwork/ad-wm/.github/workflows/sources.yml@refs/heads/main",
  "pdn-publicdatanetwork/ad-wm/.github/workflows/console-deploiement.yml@refs/heads/main",
  "pdn-publicdatanetwork/ad-wm/.github/workflows/fonction-deploiement.yml@refs/heads/main",
];

const b64url = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");

type Jwk = { kid?: unknown; kty?: unknown; n?: unknown; e?: unknown };
let cacheJwks: { cles: Jwk[]; expire: number } | null = null;

type Refus = { ok: false; raison: string; claims: Record<string, unknown> };
type Verdict = Refus | { ok: true; claims: Record<string, unknown> };

async function journaliser(etat: string, raison: string, claims: Record<string, unknown>): Promise<void> {
  try {
    await authAdmin().from("ci_jeton_journal").insert({ etat, raison, claims });
  } catch {
    // jamais bloquant
  }
}

async function clesJwks(): Promise<Jwk[]> {
  if (cacheJwks && cacheJwks.expire > Date.now()) return cacheJwks.cles;
  const r = await fetch(ISSUER + "/.well-known/jwks", { cache: "no-store" });
  if (!r.ok) throw new Error("JWKS GitHub indisponible");
  const corps = (await r.json()) as { keys?: Jwk[] };
  cacheJwks = { cles: corps.keys ?? [], expire: Date.now() + 3600_000 };
  return cacheJwks.cles;
}

function refus(raison: string, charge: Record<string, unknown>): Refus {
  return { ok: false, raison, claims: charge };
}

async function validerJetonsOidc(jetons: string): Promise<Verdict> {
  const parties = jetons.split(".");
  if (parties.length !== 3 || !parties.every(Boolean)) return refus("format", {});
  const vide: Record<string, unknown> = {};
  let entete: { alg?: unknown; kid?: unknown };
  let charge: Record<string, unknown>;
  try {
    entete = JSON.parse(b64url(parties[0]).toString("utf8"));
    charge = JSON.parse(b64url(parties[1]).toString("utf8"));
  } catch {
    return refus("format-json", vide);
  }
  if (entete.alg !== "RS256" || typeof entete.kid !== "string") return refus("entete", charge);
  let cles: Jwk[];
  try {
    cles = await clesJwks();
  } catch {
    return refus("jwks", charge);
  }
  const jwk = cles.find((c) => c.kid === entete.kid && c.kty === "RSA");
  if (!jwk || typeof jwk.n !== "string" || typeof jwk.e !== "string") return refus("cle-inconnue", charge);
  try {
    const cle = createPublicKey({ key: { kty: "RSA", n: jwk.n, e: jwk.e }, format: "jwk" });
    const signatureValide = createVerify("RSA-SHA256")
      .update(parties[0] + "." + parties[1])
      .verify(cle, b64url(parties[2]));
    if (!signatureValide) return refus("signature", charge);
  } catch {
    return refus("signature-erreur", charge);
  }
  const aud = charge.aud;
  const audOk = aud === AUDIENCE || (Array.isArray(aud) && aud.includes(AUDIENCE));
  if (charge.iss !== ISSUER) return refus("iss", charge);
  if (!audOk) return refus("aud", charge);
  if (typeof charge.exp !== "number" || charge.exp < Math.floor(Date.now() / 1000)) return refus("exp", charge);
  if (charge.repository !== REPO) return refus("repository", charge);
  if (charge.ref !== REF_AUTORISE) return refus("ref", charge);
  if (typeof charge.job_workflow_ref !== "string" || !WORKFLOWS_AUTORISES.includes(charge.job_workflow_ref)) return refus("workflow", charge);
  return { ok: true, claims: charge };
}

export async function GET(req: Request) {
  const jetons = req.headers.get("x-oidc") ?? "";
  if (!jetons) {
    return NextResponse.json({ error: "non autorisé", raison: "absent" }, { status: 401 });
  }
  const verdict = await validerJetonsOidc(jetons);
  if (!verdict.ok) {
    await journaliser("refus", verdict.raison, verdict.claims);
    return NextResponse.json({ error: "non autorisé", raison: verdict.raison }, { status: 401 });
  }
  await journaliser("ok", "", verdict.claims);
  const app = new URL(req.url).searchParams.get("app");
  if (app !== "ad-wm") {
    return NextResponse.json({ error: "app inconnu" }, { status: 400 });
  }
  const { data, error } = await authAdmin()
    .from("ci_secrets")
    .select("cle,valeur")
    .in("cle", ["firebase_sa_ad_wm", "supabase_data_service_key"]);
  if (error) {
    await journaliser("secret-indisponible", "ci_secrets: " + error.message, {});
    return NextResponse.json({ error: "secret CI indisponible" }, { status: 503 });
  }
  const parCle = new Map((data ?? []).map((l: { cle: string; valeur: string }) => [l.cle, l.valeur] as const));
  const sa = parCle.get("firebase_sa_ad_wm");
  if (!sa) {
    await journaliser("secret-indisponible", "ligne firebase_sa_ad_wm vide", {});
    return NextResponse.json({ error: "secret CI indisponible" }, { status: 503 });
  }
  try {
    JSON.parse(sa);
  } catch {
    await journaliser("secret-indisponible", "firebase_sa_ad_wm n'est pas un JSON valide", {});
    return NextResponse.json({ error: "secret CI indisponible" }, { status: 503 });
  }
  // Clé service_role du projet Supabase data : requise par le workflow de
  // déploiement (env de la fonction), ignorée par le workflow sources.
  const dataKey = parCle.get("supabase_data_service_key") || null;
  return NextResponse.json({ sa, data_key: dataKey });
}
