"use client";
// Parcours protégé d'une coordonnée de parlementaire (refonte du 14/12/2026).
// Compte gratuit requis + Cloudflare Turnstile + quotas serveur
// (/api/coordonnees). Deux comportements :
// - courriel : l'adresse est révélée après vérification, avec copier et
//   envoi ; elle n'est jamais dans le HTML ni l'hydratation de la page ;
// - téléphone : le numéro n'est jamais envoyé au navigateur, la vérification
//   ouvre la page qui le publie (mode redirection).
//
// Le widget Turnstile est celui du formulaire de contact (app/(forms)/contact) :
// mêmes composants, même sitekey publique (NEXT_PUBLIC_TURNSTILE_SITEKEY).

import { useState } from "react";
import { sessionFirebase } from "@/lib/sessionFirebase";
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
      <p className="intitule-coordonnee">
        {contact.libelle}{" "}
        <BadgeSource origine={origine} compact />
        {contact.sourceNom && <span className="meta">, {contact.sourceNom}</span>}
      </p>
      {etat === "devoile" && valeur ? (
        <>
          <p className="valeur-devoilee">{valeur}</p>
          <p className="actions-coordonnee">
            <button type="button" className="btn secondaire petit" onClick={copier}>
              {copie ? "Copiée" : "Copier l'adresse"}
            </button>{" "}
            <a className="btn secondaire petit" href={"mailto:" + valeur}>
              Envoyer un e-mail
            </a>
            {contact.sourceUrl && (
              <>
                {" "}
                <a className="source-coordonnee" href={contact.sourceUrl} target="_blank" rel="noopener noreferrer">
                  Source ↗
                </a>
              </>
            )}
          </p>
        </>
      ) : etat === "devoile" && urlSource ? (
        <>
          <p className="meta">La coordonnée reste sur le site qui la publie.</p>
          <p className="actions-coordonnee">
            <a className="btn secondaire petit" href={urlSource} target="_blank" rel="noopener noreferrer">
              Consulter sur le site source ↗
            </a>
          </p>
        </>
      ) : (
        <>
          <p className="valeur-masquee" aria-hidden>
            {estEmail ? "••••••@•••••••" : "•• •• •• •• ••"}
          </p>
          {etat === "verification" ? (
            <div className="verification-turnstile">
              <Turnstile jetonRecu={(j) => j && demander(j)} />
              <p className="meta">Vérification anti-robot (Cloudflare Turnstile), requise à chaque nouvelle autorisation.</p>
            </div>
          ) : (
            <p className="actions-coordonnee">
              <button type="button" className="btn secondaire petit" onClick={() => demander()}>
                {estEmail ? "Afficher l'adresse" : "Accéder à la coordonnée"}
              </button>
            </p>
          )}
        </>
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
