"use client";
import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import CapsuleV6 from "@/app/_components/CapsuleV6";
import { sessionActuelle } from "@/lib/supabaseBrowser";

// Informations personnelles (v6) : prénom et nom du compte. Les comptes
// créés avec Google ne peuvent pas les modifier ici : ils viennent du
// compte Google, qui reste la source de vérité.

type Compte = { email: string; prenom: string; nom: string; cree_le: string; fournisseurs: string[] };

export default function Informations() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [compte, setCompte] = useState<Compte | null>(null);
  const [prenom, setPrenom] = useState("");
  const [nom, setNom] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [enCours, setEnCours] = useState(false);

  const appel = useCallback(async (url: string, init: RequestInit = {}) => {
    return fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init.headers ?? {}), Authorization: "Bearer " + ((await sessionActuelle())?.access_token ?? "") } });
  }, []);

  useEffect(() => {
    sessionActuelle().then(setSession);
  }, []);

  useEffect(() => {
    if (!session) return;
    appel("/api/compte").then(async (r) => {
      if (!r.ok) return setMessage({ ok: false, texte: "Impossible de charger tes informations." });
      const c: Compte = await r.json();
      setCompte(c);
      setPrenom(c.prenom);
      setNom(c.nom);
    });
  }, [session, appel]);

  if (session === undefined) return <CapsuleV6><p className="muted">Chargement…</p></CapsuleV6>;
  if (!session) {
    return (
      <CapsuleV6>
        <h1>Informations <mark>personnelles</mark></h1>
        <section>
          <p>Connecte-toi pour gérer tes informations.</p>
          <a className="cv6-bouton" href="/connexion?suite=/mon-compte/informations">Se connecter</a>
        </section>
      </CapsuleV6>
    );
  }
  if (!compte) return <CapsuleV6><p className="muted">{message?.texte ?? "Chargement…"}</p></CapsuleV6>;

  const googleSeul = compte.fournisseurs.length === 1 && compte.fournisseurs[0] === "google";
  const fmt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });

  async function enregistrer(e: React.FormEvent) {
    e.preventDefault();
    setEnCours(true);
    setMessage(null);
    const r = await appel("/api/compte/profil", { method: "PUT", body: JSON.stringify({ prenom, nom }) });
    setEnCours(false);
    if (!r.ok) {
      const b = await r.json().catch(() => ({}));
      return setMessage({ ok: false, texte: (b as { error?: string }).error ?? "Enregistrement impossible, réessaie." });
    }
    setCompte({ ...compte!, prenom: prenom.trim(), nom: nom.trim().toUpperCase() });
    setMessage({ ok: true, texte: "C'est enregistré." });
  }

  return (
    <CapsuleV6>
      <h1>Informations <mark>personnelles</mark></h1>
      <p className="muted">Les informations associées à ton compte DataParl&apos;.</p>
      {message && <p className={message.ok ? "ok" : "erreur"} role="status">{message.texte}</p>}
      <section>
        <h2>Mon identité</h2>
        <dl>
          <dt>Adresse email</dt>
          <dd>{compte.email}</dd>
          <dt>Prénom</dt>
          <dd>{compte.prenom || "Non renseigné"}</dd>
          <dt>Nom</dt>
          <dd>{compte.nom || "Non renseigné"}</dd>
          <dt>Compte créé le</dt>
          <dd>{fmt.format(new Date(compte.cree_le))}</dd>
        </dl>
        <p className="muted">Ton adresse email ne peut pas être modifiée ici : écris-nous via le <a href="https://www.dataparl.fr/contact">formulaire de contact</a> si besoin.</p>
        {googleSeul ? (
          <>
            <p>Ton prénom et ton nom viennent de ton compte Google : ils ne sont pas modifiables ici.</p>
            <p><a href="/securite">Gérer mon adresse email →</a></p>
          </>
        ) : (
          <form onSubmit={enregistrer}>
            <label className="field">Prénom
              <input type="text" required maxLength={60} value={prenom} onChange={(e) => setPrenom(e.target.value)} autoComplete="given-name" />
            </label>
            <label className="field">NOM
              <input type="text" required maxLength={60} value={nom} onChange={(e) => setNom(e.target.value)} autoComplete="family-name" style={{ textTransform: "uppercase" }} />
            </label>
            <p><button type="submit" disabled={enCours}>Enregistrer</button></p>
          </form>
        )}
      </section>
    </CapsuleV6>
  );
}
