"use client";
import { useCallback, useEffect, useState } from "react";
import { startRegistration } from "@simplewebauthn/browser";
import type { Session, UserIdentity } from "@supabase/supabase-js";
import CapsuleV6 from "@/app/_components/CapsuleV6";
import { authBrowser, sessionActuelle } from "@/lib/supabaseBrowser";

// Sécurité et connexion (v6) : méthodes de connexion, adresse email, mot de
// passe, validation en deux étapes (TOTP), clés d'accès et mon activité.
// Chaque action réussie ici signale l'événement à /api/compte/securite/evenement :
// le serveur relit l'état réel du compte puis envoie l'e-mail de notification.

const NOMS: Record<string, string> = { email: "Code par email", google: "Google", google2: "Google (2ᵉ compte)", github: "GitHub", twitter: "X", slack_oidc: "Slack" };
const PROC: Array<"google" | "google2" | "github" | "twitter"> = ["google", "google2", "github", "twitter"];

type Facteur = { id: string; nom: string };

const secondaire = { background: "#f1f3f6", color: "#102044" };

export default function Securite() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [fournisseurs, setFournisseurs] = useState<string[]>([]);
  const [identites, setIdentites] = useState<UserIdentity[]>([]);
  const [emailPrincipal, setEmailPrincipal] = useState("");
  const [nouvelEmail, setNouvelEmail] = useState("");
  const [mdp, setMdp] = useState("");
  const [mdp2, setMdp2] = useState("");
  const [facteurs, setFacteurs] = useState<Facteur[]>([]);
  const [facteurId, setFacteurId] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [cles, setCles] = useState<{ id: string; nom: string; cree_le: string; utilisee_le: string | null }[]>([]);
  const [disponible, setDisponible] = useState(true);
  const [nomCle, setNomCle] = useState("");
  // « Google (2ᵉ compte) » reste masqué tant qu'il n'est pas relié ; le
  // bouton « Ajouter un autre compte Google » le révèle (avec Associer).
  const [autresMethodes, setAutresMethodes] = useState(false);
  // Session GoTrue native dans le navigateur : depuis la bascule vers la porte
  // unique auth.dataparl.fr, la session du site est Firebase (cookie dp-firebase)
  // et les appels directs du navigateur vers GoTrue (2FA, associations OAuth)
  // échouent. On détecte la session native pour ne proposer que ce qui marche.
  const [gotrue, setGoTrue] = useState<boolean | null>(null);

  const appel = useCallback(async (url: string, init: RequestInit = {}) => {
    return fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init.headers ?? {}), Authorization: "Bearer " + ((await sessionActuelle())?.access_token ?? "") } });
  }, []);

  // Signalement silencieux d'un événement de sécurité : la route serveur
  // vérifie l'état réel du compte avant d'envoyer quoi que ce soit.
  const signaler = useCallback((corps: Record<string, unknown>) => {
    appel("/api/compte/securite/evenement", { method: "POST", body: JSON.stringify(corps) }).catch(() => {});
  }, [appel]);

  async function chargerFacteurs() {
    const { data, error } = await authBrowser().auth.mfa.listFactors();
    if (error) return;
    setFacteurs(
      (data?.all ?? [])
        .filter((f) => f.status === "verified")
        .map((f) => ({ id: f.id, nom: f.friendly_name ?? "Application d'authentification" })),
    );
  }

  async function chargerIdentites() {
    const { data } = await authBrowser().auth.getUserIdentities();
    setIdentites(data?.identities ?? []);
  }

  useEffect(() => {
    sessionActuelle().then(setSession);
  }, []);

  useEffect(() => {
    if (!session) return;
    appel("/api/compte").then(async (r) => {
      if (r.ok) {
        const c = (await r.json()) as { fournisseurs: string[]; email: string };
        setFournisseurs(c.fournisseurs);
        setEmailPrincipal(c.email ?? "");
      }
    });
    authBrowser().auth.getSession().then((g) => setGoTrue(!!g.data.session));
    chargerFacteurs();
    chargerIdentites();
    appel("/api/compte/passkeys").then(async (r) => {
      if (!r.ok) return;
      const b = (await r.json()) as { cles: typeof cles; disponible: boolean };
      setCles(b.cles ?? []);
      setDisponible(b.disponible !== false);
    });
  }, [session, appel]);

  // Retour d'association d'une méthode (redirect OAuth avec ?lie=fournisseur) :
  // la méthode vient d'être ajoutée, le serveur le vérifie avant d'informer.
  useEffect(() => {
    if (!session) return;
    const lie = new URLSearchParams(window.location.search).get("lie") ?? "";
    if (!["google", "google2", "github", "twitter"].includes(lie)) return;
    signaler({ type: "methode", fournisseur: lie, ajoute: true });
    chargerIdentites();
    window.history.replaceState(null, "", "/mon-compte/securite");
  }, [session, signaler]);

  if (session === undefined) return <CapsuleV6><p className="muted">Chargement…</p></CapsuleV6>;
  if (!session) {
    return (
      <CapsuleV6>
        <h1>Sécurité et <mark>connexion</mark></h1>
        <section>
          <p>Connecte-toi pour gérer la sécurité de ton compte.</p>
          <a className="cv6-bouton" href="/connexion?suite=/mon-compte/securite">Se connecter</a>
        </section>
      </CapsuleV6>
    );
  }

  async function enregistrerMotDePasse(e: React.FormEvent) {
    e.preventDefault();
    if (mdp.length < 8) return setMessage({ ok: false, texte: "Le mot de passe doit contenir au moins 8 caractères." });
    if (mdp !== mdp2) return setMessage({ ok: false, texte: "Les deux mots de passe ne sont pas identiques." });
    setEnCours(true);
    setMessage(null);
    const r = await appel("/api/compte/mot-de-passe", { method: "PUT", body: JSON.stringify({ motDePasse: mdp }) });
    setEnCours(false);
    if (!r.ok) {
      const b = await r.json().catch(() => ({}));
      return setMessage({ ok: false, texte: (b as { error?: string }).error ?? "Enregistrement impossible, réessaie." });
    }
    setMdp("");
    setMdp2("");
    setMessage({ ok: true, texte: "Mot de passe enregistré. Tu peux maintenant te connecter avec ton adresse et ce mot de passe, en plus du code email." });
  }

  async function changerEmailPrincipal(e: React.FormEvent) {
    e.preventDefault();
    setEnCours(true);
    setMessage(null);
    const r = await appel("/api/compte/email-principal", { method: "PUT", body: JSON.stringify({ email: nouvelEmail }) });
    setEnCours(false);
    const b = (await r.json().catch(() => ({}))) as { error?: string; confirmation?: string };
    if (!r.ok) return setMessage({ ok: false, texte: b.error ?? "Changement impossible, réessaie." });
    const demande = nouvelEmail;
    setNouvelEmail("");
    if (b.confirmation === "nouvelle-adresse") {
      setMessage({ ok: true, texte: "Demande enregistrée. Un e-mail de confirmation t'attend à la nouvelle adresse : suis son lien pour activer le changement." });
    } else {
      setEmailPrincipal(demande);
      setMessage({ ok: true, texte: "Adresse principale changée. Tes alertes et ta newsletter suivent." });
    }
  }

  async function demarrer2fa() {
    setEnCours(true);
    setMessage(null);
    const { data, error } = await authBrowser().auth.mfa.enroll({ factorType: "totp", friendlyName: "DataParl'" });
    setEnCours(false);
    if (error || !data) return setMessage({ ok: false, texte: "Impossible de démarrer l'activation, réessaie." });
    const d = data as unknown as { id: string; totp: { qr_code: string; secret: string } };
    setFacteurId(d.id);
    setQr(d.totp.qr_code);
    setSecret(d.totp.secret);
  }

  async function valider2fa(e: React.FormEvent) {
    e.preventDefault();
    setEnCours(true);
    const sb = authBrowser();
    const { data: ch, error: ech } = await sb.auth.mfa.challenge({ factorId: facteurId });
    let echec = ech;
    let reussi = false;
    if (!echec && ch) {
      const { error: ev } = await sb.auth.mfa.verify({ factorId: facteurId, challengeId: ch.id, code: code.trim() });
      if (!ev) reussi = true;
      else echec = ev;
    }
    setEnCours(false);
    if (reussi) {
      setQr(null);
      setSecret("");
      setCode("");
      setFacteurId("");
      await chargerFacteurs();
      signaler({ type: "2fa" });
      setMessage({ ok: true, texte: "Validation en deux étapes activée." });
    } else {
      setMessage({ ok: false, texte: "Code incorrect ou expiré, réessaie." });
    }
  }

  async function desactiver2fa() {
    if (!window.confirm("Désactiver la validation en deux étapes ?")) return;
    setEnCours(true);
    facteurs.forEach((f) => { authBrowser().auth.mfa.unenroll({ factorId: f.id }); });
    setEnCours(false);
    setFacteurs([]);
    signaler({ type: "2fa" });
    setMessage({ ok: true, texte: "Validation en deux étapes désactivée." });
  }

  async function ajouterCle() {
    if (!window.PublicKeyCredential) return setMessage({ ok: false, texte: "Ton navigateur ne gère pas les clés d'accès." });
    setEnCours(true);
    setMessage(null);
    try {
      const o = await appel("/api/compte/passkeys", { method: "POST", body: JSON.stringify({ action: "options" }) });
      if (!o.ok) throw new Error();
      const { options } = (await o.json()) as { options: Parameters<typeof startRegistration>[0]["optionsJSON"] };
      const reponse = await startRegistration({ optionsJSON: options });
      const r = await appel("/api/compte/passkeys", {
        method: "POST",
        body: JSON.stringify({ action: "enregistrer", nom: nomCle.trim() || "Clé d'accès", reponse }),
      });
      if (!r.ok) throw new Error();
      const rl = await appel("/api/compte/passkeys");
      if (rl.ok) setCles(((await rl.json()) as { cles: typeof cles }).cles ?? []);
      setNomCle("");
      setMessage({ ok: true, texte: "Clé d'accès enregistrée : tu peux maintenant te connecter avec elle." });
    } catch {
      setMessage({ ok: false, texte: "La clé d'accès n'a pas pu être enregistrée. Réessaie." });
    }
    setEnCours(false);
  }

  async function retirerCle(id: string, nom: string) {
    if (!window.confirm("Retirer la clé d'accès " + nom + " ?")) return;
    setEnCours(true);
    await appel("/api/compte/passkeys?id=" + encodeURIComponent(id), { method: "DELETE" });
    setCles((c) => c.filter((x) => x.id !== id));
    setEnCours(false);
  }

  async function associer(provider: "google" | "google2" | "github" | "twitter") {
    // google2 est un fournisseur OAuth custom : absent de l'union Provider de
    // supabase-js (limitation de typage uniquement), le cast retombe sur la
    // surcharge OAuth. À l'exécution, la chaîne est transmise telle quelle.
    const { error } = await authBrowser().auth.linkIdentity({
      provider: provider as "google",
      // Retour sur cette page avec ?lie= : le signalement part au retour,
      // quand la méthode est réellement reliée côté serveur.
      options: { redirectTo: window.location.origin + "/mon-compte/securite?lie=" + provider },
    });
    if (error) {
      const m = error.message ?? "";
      setMessage({
        ok: false,
        texte: /already|exists|linked|conflict/i.test(m)
          ? "Ce compte est déjà relié à un autre compte DataParl'. Supprime d'abord l'autre compte (ou écris-nous via le formulaire de contact) pour pouvoir l'associer ici."
          : /provider|unsupported|not enabled|disabled/i.test(m)
            ? "Ce moyen de connexion n'est pas encore activé sur DataParl', l'équipe travaille dessus."
            : "L'association n'a pas abouti : " + m + ". Réessaie.",
      });
    }
  }

  async function retirer(fournisseur: string) {
    // Les identités du jeton de session peuvent être plus anciennes que
    // l'état réel du compte (session issue de l'échange auth.dataparl.fr) :
    // si l'objet manque, un rafraîchissement le remonte.
    let identite = identites.find((i) => i.provider === fournisseur);
    if (!identite) {
      await authBrowser().auth.refreshSession().catch(() => null);
      const { data } = await authBrowser().auth.getUserIdentities();
      identite = (data?.identities ?? []).find((i) => i.provider === fournisseur);
    }
    if (!identite) return setMessage({ ok: false, texte: "Méthode introuvable : recharge la page et réessaie." });
    if (!window.confirm("Retirer " + (NOMS[fournisseur] ?? fournisseur) + " de tes méthodes de connexion ?")) return;
    const { error } = await authBrowser().auth.unlinkIdentity(identite);
    if (error) return setMessage({ ok: false, texte: "Retrait impossible : garde au moins une méthode de connexion." });
    await chargerIdentites();
    signaler({ type: "methode", fournisseur, ajoute: false });
    setMessage({ ok: true, texte: "Méthode retirée." });
  }

  return (
    <CapsuleV6>
      <h1>Sécurité et <mark>connexion</mark></h1>
      {message && <p className={message.ok ? "ok" : "erreur"} role="status">{message.texte}</p>}

      <section>
        <h2>Adresse email</h2>
        <p>{emailPrincipal} <span className="muted">(adresse principale : connexion et e-mails du compte)</span></p>
        <form onSubmit={changerEmailPrincipal}>
          <label className="field">Nouvelle adresse principale
            <input type="email" required maxLength={320} value={nouvelEmail} onChange={(e) => setNouvelEmail(e.target.value)} autoComplete="email" placeholder="prenom.nom@exemple.fr" />
          </label>
          <p><button type="submit" disabled={enCours}>Changer mon adresse principale</button></p>
        </form>
        <p className="muted">Selon la configuration, un e-mail de confirmation t'attendra à la nouvelle adresse. Tes alertes et ta newsletter suivent le changement.</p>
      </section>

      <section>
        <h2>Méthodes de connexion</h2>
        {fournisseurs.includes("email") && (
          <div className="line"><span>Code par email</span><span className="muted">connecté</span></div>
        )}
        {PROC.map((p) => {
          const identite = identites.find((i) => i.provider === p);
          // Vérité serveur : /api/compte lit les identités réelles du compte,
          // le jeton de session peut être plus ancien (échange auth.dataparl.fr).
          const lie = fournisseurs.includes(p);
          // « Google (2ᵉ compte) » n'apparaît que s'il est déjà relié, ou
          // après un clic sur « Ajouter un autre compte Google » ci-dessous.
          if (p === "google2" && !identite && !lie && !autresMethodes) return null;
          const adresse = identite ? String(identite.identity_data?.email ?? "") : "";
          return (
            <div key={p} className="line">
              <span>{NOMS[p]}</span>
              <span style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <span className="muted">{lie ? "connecté" + (adresse ? " : " + adresse : "") : "non associé"}</span>
                {lie ? (
                  gotrue ? <button className="lien" onClick={() => retirer(p)} disabled={enCours}>Retirer</button> : null
                ) : (
                  gotrue ? <button style={secondaire} onClick={() => associer(p)} disabled={enCours}>Associer</button> : null
                )}
              </span>
            </div>
          );
        })}
        {gotrue && !identites.some((i) => i.provider === "google2") && !autresMethodes && (
          <p><button className="lien" onClick={() => setAutresMethodes(true)}>Ajouter un autre compte Google</button></p>
        )}
        {!gotrue && (
          <p className="muted">Ajouter ou retirer une méthode (Google, GitHub, X) sera possible quand la bascule de l'authentification sera terminée : la porte de connexion du site (auth.dataparl.fr) change et cette rubrique n'est pas encore reliée à la nouvelle. Les méthodes déjà reliées continuent de fonctionner.</p>
        )}
        <p className="muted">Garde toujours au moins une méthode de connexion active.</p>
      </section>

      <section>
        <h2>Mot de passe</h2>
        <form onSubmit={enregistrerMotDePasse}>
          <label className="field">Nouveau mot de passe
            <input type="password" required minLength={8} maxLength={128} value={mdp} onChange={(e) => setMdp(e.target.value)} autoComplete="new-password" />
          </label>
          <label className="field">Confirmation
            <input type="password" required minLength={8} maxLength={128} value={mdp2} onChange={(e) => setMdp2(e.target.value)} autoComplete="new-password" />
          </label>
          <p><button type="submit" disabled={enCours}>Définir ou changer mon mot de passe</button></p>
        </form>
        <p className="muted">Une fois défini, tu pourras aussi te connecter avec ton email et ce mot de passe. Les autres méthodes (Google, GitHub, X) restent disponibles.</p>
      </section>

      <section>
        <h2>Validation en deux étapes</h2>
        {facteurs.length > 0 ? (
          <>
            <p>Activée : une application d'authentification génère un code à 6 chiffres.</p>
            <button className="danger" onClick={desactiver2fa} disabled={enCours}>Désactiver</button>
          </>
        ) : qr ? (
          <form onSubmit={valider2fa}>
            <p>Scanne ce QR code avec ton application d'authentification (Google Authenticator, 1Password, Aegis…), puis saisis le code à 6 chiffres.</p>
            <p>{qr && <img src={qr} alt="QR code de validation en deux étapes" width={180} height={180} />}</p>
            <p className="muted">Code secret si tu ne peux pas scanner : <code>{secret}</code></p>
            <label className="field">Code à 6 chiffres
              <input type="text" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" />
            </label>
            <p><button type="submit" disabled={enCours}>Valider et activer</button></p>
          </form>
        ) : !gotrue ? (
          <p className="muted">Cette fonction arrive : la validation en deux étapes n'est pas encore reliée à la nouvelle porte de connexion du site (auth.dataparl.fr). En attendant, les clés d'accès ci-dessous sécurisent déjà ta connexion.</p>
        ) : (
          <>
            <p>Une application d'authentification (Google Authenticator, 1Password, Aegis…) génère un code à 6 chiffres qui change toutes les minutes.</p>
            <button onClick={demarrer2fa} disabled={enCours}>Activer la validation en deux étapes</button>
          </>
        )}
      </section>

      <section>
        <h2>Clés d'accès et clés de sécurité</h2>
        {disponible ? (
          <>
            <p>Touch ID, Face ID, l'empreinte de ton téléphone ou une clé de sécurité physique : connecte-toi sans mot de passe. La vérification de l'utilisateur est toujours exigée, une clé vaut donc deux facteurs.</p>
            {cles.length > 0 && (
              <div>
                {cles.map((c) => (
                  <div key={c.id} className="line">
                    <span>{c.nom}</span>
                    <button className="lien" onClick={() => retirerCle(c.id, c.nom)} disabled={enCours}>Retirer</button>
                  </div>
                ))}
              </div>
            )}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <label className="field" style={{ margin: "8px 0", maxWidth: 220 }}>Nom (ex. : MacBook)
                <input type="text" maxLength={60} value={nomCle} onChange={(e) => setNomCle(e.target.value)} />
              </label>
              <button onClick={ajouterCle} disabled={enCours}>Ajouter une clé d'accès</button>
            </div>
          </>
        ) : (
          <p className="muted">Les clés d'accès s'enregistrent depuis www.dataparl.fr.</p>
        )}
      </section>

      <section>
        <h2>Mon activité</h2>
        <p>Appareils et adresses IP récemment utilisés sur ton compte.</p>
        <p><a href="/mon-compte/activite">Voir mon activité →</a></p>
      </section>
    </CapsuleV6>
  );
}
