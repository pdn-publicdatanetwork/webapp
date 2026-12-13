import "server-only";
import { NextResponse } from "next/server";
import * as OTPAuth from "otpauth";
import { domaineCookie as domaineDeHote } from "./domaine";
import { chiffrer, dechiffrer, signerJeton, verifierJeton } from "./crypto";
import { ADMIN_GITHUB_LOGINS, secret } from "./env";
import {
  activerTotpD1, adminUserD1, auditD1, echecsRecentsD1, nbPasskeysD1, noterTentativeOtpD1, poserTotpD1,
  rattacherAdminD1, reglagesD1, staffD1ParUserId, totpD1,
} from "./adminD1";
import { CLES_MODULES, modulesDe, type Module } from "./permissions";
import { fournisseurs, utilisateur } from "./userAuth";

// Accès à l'administration et à la webmail : trois verrous.
//   1. session DataParl' Auth : porte unique auth.dataparl.fr (Google, GitHub
//      ou lien magique) ou clé d'accès, compte réconcilié dans D1 ;
//   2. compte présent et actif dans "staff" (base D1 dataparl-accounts depuis
//      le 13/12/2026, ancien schéma Postgres du projet Supabase auth
//      supprimé), avec un rôle (admin, editeur, utilisateur). Les admins
//      GitHub historiques (admin_users, ou login listé dans
//      ADMIN_GITHUB_LOGINS) y sont ajoutés comme admins à leur visite ;
//   3. second facteur TOTP ou clé d'accès : une vérification valide ouvre 15
//      minutes d'accès, portées par un cookie HttpOnly signé (HMAC), lié au
//      compte.
// Le cookie seul ne suffit pas : chaque appel doit aussi porter le jeton de
// session en en-tête Authorization, ce qui écarte les requêtes intersites.

export const COOKIE_OTP = "dp-admin-otp";
const DUREE_OTP_S = 15 * 60;
const MAX_ECHECS = 5;

export type Role = "admin" | "editeur" | "utilisateur";
export const ROLES: Role[] = ["admin", "editeur", "utilisateur"];
// "github" : nom affiché dans le journal (historiquement le login GitHub).
export type Admin = { userId: string; github: string; role: Role; email: string; doitChangerMdp: boolean; modules: Module[] };
export type Refus = { ok: false; status: 401 | 403; otp?: "a_enroler" | "requis"; passkey?: boolean; totp?: boolean };
export type AdminCheck = ({ ok: true } & Admin) | Refus;

function loginGithub(user: { identities?: { provider: string; identity_data?: Record<string, unknown> }[] }): string | null {
  const id = (user.identities ?? []).find((i) => i.provider === "github");
  const login = id?.identity_data?.user_name ?? id?.identity_data?.preferred_username;
  return typeof login === "string" ? login : null;
}

// Verrous 1 et 2.
export async function identifierAdmin(req: Request): Promise<({ ok: true } & Admin) | Refus> {
  const user = await utilisateur(req);
  if (!user) return { ok: false, status: 401 };
  const s = await staffD1ParUserId(user.id).catch(() => null);
  if (s) {
    if (!s.actif) return { ok: false, status: 403 };
    let reglages: { module: string; autorise: boolean }[] = [];
    if (s.role !== "admin") {
      try {
        reglages = (await reglagesD1(user.id)).map((r) => ({ module: r.module, autorise: !!r.autorise }));
      } catch {
        return { ok: false, status: 403 }; // sans les réglages, un refus explicite pourrait être ignoré
      }
    }
    return {
      ok: true, userId: user.id, github: s.nom, role: s.role as Role, email: s.email, doitChangerMdp: !!s.doit_changer_mdp,
      modules: modulesDe(s.role as Role, reglages),
    };
  }
  // Administrateurs GitHub historiques : rattachés à l'équipe comme admins.
  if (!fournisseurs(user).includes("github")) return { ok: false, status: 403 };
  const connu = await adminUserD1(user.id).catch(() => null);
  const login = connu ?? loginGithub(user);
  if (connu === null && !(login && ADMIN_GITHUB_LOGINS.includes(login.toLowerCase()))) return { ok: false, status: 403 };
  const a: Admin = { userId: user.id, github: login ?? user.email ?? "admin", role: "admin", email: user.email ?? "", doitChangerMdp: false, modules: [...CLES_MODULES] };
  await rattacherAdminD1(user.id, a.github, a.email, new Date().toISOString()).catch(() => {});
  await audit(a, "staff.ajout_auto", a.github);
  return { ok: true, ...a };
}

function lireCookie(req: Request, nom: string): string | null {
  const c = req.headers.get("cookie") ?? "";
  for (const part of c.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === nom) return decodeURIComponent(v.join("="));
  }
  return null;
}

// Les trois verrous. À appeler en tête de chaque route d'admin ou de webmail.
export async function checkAdmin(req: Request): Promise<AdminCheck> {
  const a = await identifierAdmin(req);
  if (!a.ok) return a;
  // Double authentification exigée des administrateurs seulement (éditeurs et
  // utilisateurs : porte unique déjà vérifiée).
  if (a.role !== "admin") return a;
  if (!verifierJeton(lireCookie(req, COOKIE_OTP), a.userId, secret("ADMIN_OTP_SECRET"))) {
    const [totp, nbCles] = await Promise.all([
      totpD1(a.userId).catch(() => null),
      nbPasskeysD1(a.userId).catch(() => 0),
    ]);
    const totpActif = !!totp?.active;
    const cles = nbCles ?? 0;
    // Une clé d'accès (Touch ID, Face ID) ou un code TOTP : l'un des deux suffit.
    return { ok: false, status: 401, otp: totpActif || cles > 0 ? "requis" : "a_enroler", passkey: cles > 0, totp: totpActif };
  }
  return a;
}

export function refus(r: Refus): NextResponse {
  return NextResponse.json({ error: r.status === 401 ? "non connecté" : "accès refusé", otp: r.otp ?? null }, { status: r.status, headers: { "Cache-Control": "no-store" } });
}

// --- TOTP -------------------------------------------------------------------

function totp(base32: string, label: string): OTPAuth.TOTP {
  return new OTPAuth.TOTP({ issuer: "DataParl' Admin", label, algorithm: "SHA1", digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(base32) });
}

// Crée (ou remplace, tant qu'il n'est pas activé) le secret TOTP d'un admin.
export async function enroler(a: Admin): Promise<{ uri: string; secret: string } | null> {
  const data = await totpD1(a.userId).catch(() => null);
  if (data?.active) return null;
  const s = new OTPAuth.Secret({ size: 20 }).base32;
  await poserTotpD1(a.userId, chiffrer(s, secret("ADMIN_VAULT_KEY")), new Date().toISOString());
  await audit(a, "totp.enrolement");
  return { uri: totp(s, a.github).toString(), secret: s };
}

export async function tropDEchecs(userId: string): Promise<boolean> {
  const depuis = new Date(Date.now() - 15 * 60_000).toISOString();
  return (await echecsRecentsD1(userId, depuis).catch(() => 0)) >= MAX_ECHECS;
}

// Vérifie un code ; active le secret à la première réussite. Un même code
// (même pas de 30 s) ne peut pas servir deux fois.
export async function verifierCode(a: Admin, code: string): Promise<boolean> {
  const data = await totpD1(a.userId).catch(() => null);
  let ok = false;
  if (data && /^\d{6}$/.test(code)) {
    const t = totp(dechiffrer(data.secret_enc, secret("ADMIN_VAULT_KEY")), a.github);
    const delta = t.validate({ token: code, window: 1 });
    if (delta !== null) {
      const pas = t.counter() + delta;
      if (data.dernier_pas === null || pas > Number(data.dernier_pas)) {
        ok = true;
        await activerTotpD1(a.userId, pas, new Date().toISOString());
        if (!data.active) await audit(a, "totp.active");
      }
    }
  }
  await noterTentativeOtpD1(a.userId, ok, new Date().toISOString());
  await audit(a, ok ? "otp.succes" : "otp.echec");
  return ok;
}

function domaineCookie(req: Request): string {
  return domaineDeHote(req.headers.get("host") ?? "");
}

export function poserCookieOtp(res: NextResponse, req: Request, userId: string): void {
  const secure = new URL(req.url).protocol === "https:" || domaineCookie(req) ? "; Secure" : "";
  res.headers.append("Set-Cookie",
    COOKIE_OTP + "=" + encodeURIComponent(signerJeton(userId, secret("ADMIN_OTP_SECRET"), DUREE_OTP_S)) + "; Path=/api; Max-Age=" + DUREE_OTP_S + "; HttpOnly; SameSite=Strict" + secure + domaineCookie(req));
}

export function effacerCookieOtp(res: NextResponse, req: Request): void {
  res.headers.append("Set-Cookie", COOKIE_OTP + "=; Path=/api; Max-Age=0; HttpOnly; SameSite=Strict" + domaineCookie(req));
}

// --- Journal ----------------------------------------------------------------

export async function audit(a: Admin, action: string, cible?: string, details: Record<string, unknown> = {}): Promise<void> {
  await auditD1(a.userId, a.github, action, cible ?? null, details, new Date().toISOString()).catch(() => {});
}
