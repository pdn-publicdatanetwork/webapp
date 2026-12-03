"use client";
import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import CapsuleV6 from "@/app/_components/CapsuleV6";
import { authBrowser, sessionActuelle } from "@/lib/supabaseBrowser";

// Données et confidentialité (v6, page /mon-compte/preferences) : export des
// données et suppression du compte. La suppression demande une confirmation,
// déconnecte, puis redirige vers l'accueil avec ?compte=supprime.

export default function DonneesConfidentialite() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);

  const appel = useCallback(async (url: string, init: RequestInit = {}) => {
    return fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init.headers ?? {}), Authorization: "Bearer " + ((await sessionActuelle())?.access_token ?? "") } });
  }, []);

  useEffect(() => {
    sessionActuelle().then(setSession);
  }, []);

  if (session === undefined) return <CapsuleV6><p className="muted">Chargement…</p></CapsuleV6>;
  if (!session) {
    return (
      <CapsuleV6>
        <h1>Données et <mark>confidentialité</mark></h1>
        <section>
          <p>Connecte-toi pour gérer tes données.</p>
          <a className="cv6-bouton" href="/connexion?suite=/mon-compte/preferences">Se connecter</a>
        </section>
      </CapsuleV6>
    );
  }

  async function exporter() {
    setEnCours(true);
    setMessage(null);
    try {
      const r = await appel("/api/compte/export");
      if (!r.ok) throw new Error();
      const b = (await r.json()) as Record<string, unknown>;
      const blob = new Blob([JSON.stringify(b, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "dataparl-mes-donnees.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMessage({ ok: true, texte: "Export prêt : ton fichier dataparl-mes-donnees.json est téléchargé." });
    } catch {
      setMessage({ ok: false, texte: "L'export a échoué, réessaie." });
    }
    setEnCours(false);
  }

  async function supprimerCompte() {
    if (!window.confirm("Supprimer ton compte DataParl' ? Toutes tes données (alertes, fiche, clé API) seront effacées, sans retour possible.")) return;
    setEnCours(true);
    setMessage(null);
    const r = await appel("/api/compte", { method: "DELETE" });
    if (!r.ok) {
      setEnCours(false);
      setMessage({ ok: false, texte: "La suppression a échoué, réessaie." });
      return;
    }
    await authBrowser().auth.signOut();
    window.location.replace("/?compte=supprime");
  }

  return (
    <CapsuleV6>
      <h1>Données et <mark>confidentialité</mark></h1>
      {message && <p className={message.ok ? "ok" : "erreur"} role="status">{message.texte}</p>}

      <section>
        <h2>Mes données</h2>
        <p>Télécharge toutes les données associées à ton compte (profil, alertes, fiche, clé API) au format JSON.</p>
        <p><button onClick={exporter} disabled={enCours}>Exporter mes données</button></p>
        <p className="muted">Après une suppression de compte, l'export est impossible : pense à le faire avant.</p>
      </section>

      <section>
        <h2>Supprimer mon compte</h2>
        <p>Efface définitivement ton compte et toutes tes données : alertes, fiche, clé API, abonnements. Cette action est irréversible.</p>
        <p><button className="danger" onClick={supprimerCompte} disabled={enCours}>Supprimer mon compte</button></p>
      </section>
    </CapsuleV6>
  );
}
