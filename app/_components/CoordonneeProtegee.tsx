"use client";
// Parcours protégé d'une coordonnée de parlementaire (refonte du 14/12/2026,
// rendu v2 de la maquette). Compte gratuit requis + Cloudflare Turnstile +
// quotas serveur (/api/coordonnees). Deux comportements :
// - courriel : l'adresse est révélée après vérification, « Copier » et
//   « Écrire » sur la même ligne ; elle n'est jamais dans le HTML ni
//   l'hydratation de la page ;
// - téléphone : le numéro n'est jamais envoyé au navigateur, la vérification
//   ouvre la page qui le publie (mode redirection), via un seul bouton.
// v2 : plus de valeur masquée en points, le cadenas et le bouton suffisent ;
// les explications de protection vivent ici (états), pas dans la carte.
//
// v3 : le déverrouillage d'une coordonnée est partagé entre toutes ses
// instances dans la page (carte latérale et onglet Contacts) : une seule
// vérification Turnstile, les autres instances s'alignent dans les limites
// de l'autorisation serveur de 5 minutes (lib/devoilement).
//
// Le widget Turnstile est celui du formulaire de contact (app/(forms)/contact) :
// mêmes composants, même sitekey publique (NEXT_PUBLIC_TURNSTILE_SITEKEY).

import { useEffect, useState } from "react";
import { sessionFirebase } from "@/lib/sessionFirebase";
import { abonnerDevoilement, devoilementActif, publierDevoilement } from "@/lib/devoilement";
import Turnstile, { reinitialiserTurnstile } from "@/app/(forms)/contact/Turnstile";
import BadgeSource from "@/app/_components/BadgeSource";

export type Origine = "institutionnelle" | "dataparl";

export type ContactProtegeProps = {
  id: string;
  type: "email" | "telephone" | "fax" | "formulaire" | "site_web" | "reseau_social";
  libelle: string;
  sourceNom: string | null;
  sourceUrl: string | null;
};

// Icônes homogènes (trait fin, currentColor) : courriel, téléphone, cadenas.
const ICONE = {
  mail: "M3 5h18v14H3Zm0 2 9 6 9-6",
  phone: "M7 3H4a1 1 0 0 0-1 1c0 9 8 17 17 17a1 1 0 0 0 1-1v-3l-5-2-2 2c-3-1-6-4-7-7l2-2-2-5Z",
  lock: "M6 10h12v11H6ZM9 10V7a3 3 0 0 1 6 0v3M12 15v2",
} as const;
const Ic = ({ nom }: { nom: keyof typeof ICONE }) => (
  <svg className="icone-coord" viewBox="0 0 24 24" aria-hidden="true">
    <path d={ICONE[nom]} />
  </svg>
);

export default function CoordonneeProtegee({ contact, origine, compact = false }: {
  contact: ContactProtegeProps;
  origine: Origine;
  compact?: boolean;
}) {
  const [etat, setEtat] = useState<"masque" | "verification" | "devoile">("masque");
  const [connecte, setConnecte] = useState<boolean | null>(null);
  const [valeur, setValeur] = useState<string | null>(null);
  const [urlSource, setUrlSource] = useState<string | null>(null);
  const [copie, setCopie] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const estEmail = contact.type === "email";

  // Déverrouillage partagé (v3) : au montage puis à chaque publication, la
  // coordonnée s'aligne sur l'état des autres instances de la page ; à
  // l'expiration de l'autorisation (5 minutes), la ligne se referme.
  useEffect(() => {
    let expiration: ReturnType<typeof setTimeout> | null = null;
    const aligner = () => {
      if (expiration) clearTimeout(expiration);
      const d = devoilementActif(contact.id);
      if (d) {
        if (d.valeur) setValeur(d.valeur);
        if (d.url) setUrlSource(d.url);
        setEtat("devoile");
        expiration = setTimeout(() => {
          setEtat("masque");
          setValeur(null);
          setUrlSource(null);
        }, Math.max(0, d.expire - Date.now()));
      }
    };
    aligner();
    const desabonner = abonnerDevoilement(contact.id, aligner);
    return () => {
      desabonner();
      if (expiration) clearTimeout(expiration);
    };
  }, [contact.id]);

  const demander = async (jeton?: string) => {
    setErreur(null);
    const s = await sessionFirebase();
    if (!s) {
      setConnecte(false);
      return;
    }
    setConnecte(true);
    const res = await fetch("/api/coordonnees", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${s.it}` },
      body: JSON.stringify({ contact: contact.id, jeton }),
    }).catch(() => null);
    if (!res) {
      setErreur("Le service est momentanément indisponible.");
      return;
    }
    const j = (await res.json().catch(() => null)) as
      | { valeur?: string; url?: string; source_nom?: string; error?: string }
      | null;
    if (res.status === 401) {
      // Deux motifs : session invalide (connexion requise) ou vérification
      // humaine manquante / expirée (premier accès, autorisation de 5 min
      // écoulée).
      if (j?.error === "connexion requise") {
        setConnecte(false);
        return;
      }
      setEtat("verification");
      return;
    }
    if (res.status === 403) {
      setEtat("verification");
      reinitialiserTurnstile();
      setErreur("La vérification n'a pas abouti, renouvelez-la.");
      return;
    }
    if (!res.ok || !j) {
      setErreur(
        res.status === 429
          ? "Quota de consultations atteint (3 par minute, 10 par heure, 30 par jour)."
          : res.status === 503
            ? "La vérification anti-robot est momentanément indisponible."
            : "Cette coordonnée n'est pas disponible actuellement.",
      );
      return;
    }
    if (j.valeur) setValeur(j.valeur);
    if (j.url) setUrlSource(j.url);
    setEtat("devoile");
    publierDevoilement(contact.id, { valeur: j.valeur, url: j.url });
  };

  const copier = async () => {
    if (!valeur) return;
    try {
      await navigator.clipboard.writeText(valeur);
      setCopie(true);
      setTimeout(() => setCopie(false), 2500);
    } catch {
      setCopie(false);
    }
  };

  return (
    <div className={"ligne-coordonnee" + (compact ? " compacte" : "")}>
      <p className="ligne-methode">
        <span className="icone-coord-frame" aria-hidden="true">
          <Ic nom={estEmail ? "mail" : "phone"} />
        </span>
        <span className="texte-coordonnee">
          <strong>
            {contact.libelle}
            {!compact && <> <BadgeSource origine={origine} compact /></>}
          </strong>
          {contact.sourceNom && <small>{contact.sourceNom}</small>}
        </span>
        {etat !== "devoile" && (
          <span className="icone-coord-frame fin" aria-hidden="true">
            <Ic nom="lock" />
          </span>
        )}
      </p>
      {etat === "devoile" && valeur ? (
        <>
          <p className="valeur-devoilee">{valeur}</p>
          <p className="actions-coordonnee deux">
            <button type="button" className="bouton-coordonnee" onClick={copier}>
              {copie ? "Copiée" : "Copier"}
            </button>
            <a className="bouton-coordonnee" href={"mailto:" + valeur}>
              Écrire
            </a>
          </p>
          {contact.sourceUrl && (
            <a className="source-coordonnee" href={contact.sourceUrl} target="_blank" rel="noopener noreferrer">
              Source : {contact.sourceNom || "site d'origine"}
            </a>
          )}
        </>
      ) : etat === "devoile" && urlSource ? (
        <p className="actions-coordonnee">
          <a className="bouton-coordonnee" href={urlSource} target="_blank" rel="noopener noreferrer">
            Consulter le site source ↗
          </a>
        </p>
      ) : etat === "verification" ? (
        <div className="verification-turnstile">
          <Turnstile jetonRecu={(j) => j && demander(j)} />
          <p className="meta">Vérification anti-robot (Cloudflare Turnstile), requise à chaque nouvelle autorisation.</p>
        </div>
      ) : (
        <p className="actions-coordonnee">
          <button type="button" className="bouton-coordonnee" onClick={() => demander()}>
            {estEmail ? "Afficher l'adresse e-mail" : "Consulter le téléphone"}
          </button>
        </p>
      )}
      {connecte === false && (
        <p className="meta connexion-requise">
          Connexion gratuite requise pour protéger les coordonnées.{" "}
          <a href="/connexion">Se connecter</a> ou <a href="/connexion">créer un compte</a>.
        </p>
      )}
      {erreur && <p className="meta erreur-coordonnee">{erreur}</p>}
    </div>
  );
}
