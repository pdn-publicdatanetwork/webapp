// firebase-admin/auth — shim dp-firebase-admin.
// Surface utilisée par DataParl' : getAuth(app) puis verifyIdToken(token, false),
// generateSignInWithEmailLink(email, actionCodeSettings), getUser(uid),
// createUser({ uid, email, emailVerified }) et createCustomToken(uid) (connexion
// par clé d'accès). Vérification RS256/JWKS en WebCrypto, appels admin via
// l'API REST identitytoolkit (comptes et lien magique), jeton custom signé
// localement avec la clé du compte de service, même contrat que le SDK Node.

import { b64VersBytes, texteClair, verifierRs256, clePubliqueJwk, jwtSigner, maintenant } from "./lowlevel.mjs";
import { jetonAcces, jwksSecuretoken } from "./jetons.mjs";

const SCOPES_AUTH = ["https://www.googleapis.com/auth/cloud-platform", "https://www.googleapis.com/auth/firebase"];
const URL_IDENTITY = "https://identitytoolkit.googleapis.com/v1/projects";

function saDe(app) {
  const c = app?.credential;
  if (!c?.__dpCert || !c.sa) {
    throw new Error("getAuth : app sans credential cert() (compte de service attendu)");
  }
  return c.sa;
}

// Appel admin REST identitytoolkit (Bearer OAuth du compte de service).
async function requeteAdmin(sa, chemin, corps) {
  const bearer = await jetonAcces(sa, SCOPES_AUTH);
  const r = await fetch(`${URL_IDENTITY}/${encodeURIComponent(sa.project_id)}${chemin}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
    body: JSON.stringify(corps),
  });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    throw new Error(`identitytoolkit ${chemin} : ${r.status} ${t.slice(0, 200)}`);
  }
  return r.json().catch(() => ({}));
}

// Compte par uid : accounts:lookup ; même erreur que le SDK Node si absent.
async function chercherCompte(app, uid) {
  const sa = saDe(app);
  const j = await requeteAdmin(sa, "/accounts:lookup", { localId: [uid] });
  const u = (j.users ?? [])[0];
  if (!u || u.localId !== uid) throw new Error("auth/user-not-found");
  return u;
}

async function verifierJetonId(app, jeton, tryIndex = 0) {
  const parties = String(jeton ?? "").split(".");
  if (parties.length !== 3) throw new Error("verifyIdToken : jeton malformé");
  let entete, charge;
  try {
    entete = JSON.parse(texteClair(parties[0]));
    charge = JSON.parse(texteClair(parties[1]));
  } catch {
    throw new Error("verifyIdToken : jeton illisible");
  }
  if (entete?.alg !== "RS256" || !entete?.kid) throw new Error("verifyIdToken : entête inattendue");
  const projectId = app.__dpProjectId;
  if (!projectId) throw new Error("verifyIdToken : projectId inconnu");
  const now = Math.floor(Date.now() / 1000);
  if (typeof charge.exp !== "number" || charge.exp < now) throw new Error("verifyIdToken : jeton expiré");
  if (typeof charge.iat !== "number" || charge.iat > now + 300) throw new Error("verifyIdToken : iat invalide");
  if (charge.aud !== projectId) throw new Error("verifyIdToken : audience invalide");
  if (charge.iss !== `https://securetoken.google.com/${projectId}`) throw new Error("verifyIdToken : émetteur invalide");
  if (!charge.sub) throw new Error("verifyIdToken : sub manquant");
  const cles = await jwksSecuretoken(tryIndex > 0);
  const jwk = cles.get(entete.kid);
  if (!jwk) {
    if (tryIndex === 0) return verifierJetonId(app, jeton, 1);
    throw new Error("verifyIdToken : clé de signature inconnue");
  }
  const data = new TextEncoder().encode(`${parties[0]}.${parties[1]}`);
  const sig = b64VersBytes(parties[2]);
  const ok = await verifierRs256(await clePubliqueJwk(jwk), data, sig);
  if (!ok) throw new Error("verifyIdToken : signature invalide");
  return charge;
}

export function getAuth(app) {
  return {
    async verifyIdToken(jeton, checkRevoked = false) {
      if (checkRevoked) {
        throw new Error("verifyIdToken(checkRevoked=true) non supporté par le shim Workers (toujours appelé avec false par DataParl')");
      }
      return verifierJetonId(app, jeton);
    },

    // Lien de connexion e-mail : POST projects/{projectId}/accounts:sendOobCode,
    // body identique au SDK Node (returnOobLink: true) -> réponse { oobLink }.
    async generateSignInWithEmailLink(email, actionCodeSettings) {
      if (!email) throw new Error("generateSignInWithEmailLink : e-mail requis");
      const sa = saDe(app);
      const corps = {
        requestType: "EMAIL_SIGNIN",
        email,
        returnOobLink: true,
        continueUrl: actionCodeSettings?.url,
        canHandleCodeInApp: Boolean(actionCodeSettings?.handleCodeInApp),
      };
      if (actionCodeSettings?.dynamicLinkDomain) corps.dynamicLinkDomain = actionCodeSettings.dynamicLinkDomain;
      const j = await requeteAdmin(sa, "/accounts:sendOobCode", corps);
      if (!j.oobLink) throw new Error("generateSignInWithEmailLink : réponse sans oobLink");
      return j.oobLink;
    },

    // Compte par uid : même contrat que le SDK Node.
    async getUser(uid) {
      if (!uid) throw new Error("getUser : uid requis");
      return chercherCompte(app, uid);
    },

    // Création d'un compte (uid imposé, uid = uuid Postgres) : accounts:batchCreate,
    // même appel que l'import initial des 84 comptes.
    async createUser(props) {
      const sa = saDe(app);
      const u = { localId: props?.uid };
      if (props?.email) u.email = props.email;
      if (props?.emailVerified) u.emailVerified = true;
      if (!u.localId || !u.email) throw new Error("createUser : uid et email requis");
      await requeteAdmin(sa, "/accounts:batchCreate", { users: [u] });
      return chercherCompte(app, u.localId);
    },

    // Jeton custom (connexion par clé d'accès) : JWT RS256 signé avec la clé
    // du compte de service, même format que le SDK Node, échangé ensuite via
    // accounts:signInWithCustomToken.
    async createCustomToken(uid, claims) {
      if (!uid) throw new Error("createCustomToken : uid requis");
      const sa = saDe(app);
      const iat = maintenant();
      const payload = {
        aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit",
        exp: iat + 3600,
        iat,
        iss: sa.client_email,
        sub: sa.client_email,
        uid,
      };
      if (claims) payload.claims = claims;
      return jwtSigner(sa.private_key, { alg: "RS256", typ: "JWT" }, payload);
    },
  };
}
