"use client";
import { useEffect, useState } from "react";
import { startAuthentication } from "@simplewebauthn/browser";
import { sessionActuelle } from "@/lib/supabaseBrowser";
import { enregistrerSession } from "@/lib/sessionFirebase";

// Connexion par clé d'accès, reliée à la porte unique : la porte
// auth.dataparl.fr envoie ici (?hote=&suite=), la clé est vérifiée par
// /api/compte/passkeys/connexion, qui ouvre une session Firebase (cookie
// dp-firebase sur .dataparl.fr, valable pour tous les sous-domaines), puis
// on rejoint l'hôte et la destination d'origine.

type SessionMintee = {
  rt: string;
  it: string;
  exp: number;
  email: string;
  uuid: string;
  prenom?: string;
  nom?: string;
  f: string[];
};

function parametres(): { hote: string; suite: string } {
  const p = new URLSearchParams(window.location.search);
  const suiteBrute = p.get("suite") ?? "";
  const suite = suiteBrute.startsWith("/") && !suiteBrute.startsWith("//") && !suiteBrute.includes("\\") ? suiteBrute : "/mon-compte";
  return { hote: (p.get("hote") ?? "").toLowerCase(), suite };
}

// Retour après connexion : l'hôte d'origine s'il est un sous-domaine
// dataparl.fr, sinon la destination relative (www redirige /mon-compte vers
// l'espace my).
function retour(): string {
  const { hote, suite } = parametres();
  if (/^[a-z0-9-]+\.dataparl\.fr$/.test(hote)) return `https://${hote}${suite}`;
  return suite;
}

export default function ConnexionCle() {
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState("");
  const [porte, setPorte] = useState("https://auth.dataparl.fr/");

  useEffect(() => {
    // Lien retour vers la porte, avec l'hôte et la destination courants.
    const { suite } = parametres();
    setPorte(`https://auth.dataparl.fr/?hote=${encodeURIComponent(window.location.hostname)}&suite=${encodeURIComponent(suite)}`);
    // Déjà connecté (cookie de session .dataparl.fr) : on file droit à
    // l'espace, comme les autres portes.
    sessionActuelle().then((s) => {
      if (s) window.location.replace(retour());
    });
  }, []);

  async function utiliserCle() {
    if (enCours) return;
    setEnCours(true);
    setMessage("");
    try {
      const r1 = await fetch("/api/compte/passkeys/connexion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "options" }),
      });
      if (!r1.ok) throw new Error();
      const { options } = (await r1.json()) as { options: Parameters<typeof startAuthentication>[0]["optionsJSON"] };
      const reponse = await startAuthentication({ optionsJSON: options });
      const r2 = await fetch("/api/compte/passkeys/connexion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reponse }),
      });
      const j2 = (await r2.json()) as { ok?: boolean; session?: SessionMintee; error?: string };
      if (!r2.ok || !j2.ok || !j2.session) throw new Error(j2.error ?? "");
      enregistrerSession(j2.session);
      window.location.replace(retour());
    } catch {
      setEnCours(false);
      setMessage("La clé d'accès n'a pas pu être utilisée. Si tu n'en as pas encore ajouté une, choisis un autre moyen de connexion.");
    }
  }

  return (
    <div className="auth">
      <div className="marque">Data<span className="surligne">Parl&apos;</span> <span className="auth-mot">Auth</span></div>
      <p className="lead" style={{ margin: "8px auto 0" }}>Connexion par clé d'accès</p>

      <div className="card">
        <p className="meta" style={{ margin: "0 0 14px", textAlign: "left" }}>
          Ta clé d'accès désigne ton compte : Touch ID, Face ID, empreinte ou code de l'appareil, sans mot de passe.
        </p>
        <button className="fournisseur" onClick={utiliserCle} disabled={enCours}>
          Utiliser ma clé d'accès
        </button>
        <p className="meta" style={{ marginTop: 14 }}>
          <a href={porte}>← Autres moyens de connexion</a>
        </p>
        {message && <p className="erreur">{message}</p>}
      </div>
    </div>
  );
}
