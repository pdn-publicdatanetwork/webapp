"use client";
import { useCallback, useEffect, useRef } from "react";

// Suivi drop-off des formulaires DataForm' (contact, enquête) : étape vue,
// étape quittée (avec sa durée), abandon de page, parcours terminé. Client
// uniquement, best-effort absolu : un échec du suivi ne bloque jamais le
// parcours. Budget client de 40 événements : la limite serveur (100/h par
// hash d'IP, /api/dataform/evenement) reste hors d'atteinte d'un usage
// normal. Aucune donnée personnelle : le nom de l'étape et la durée.

export type FormulaireSuivi = "contact" | "enquete";
export type EvenementSuivi = "step_view" | "step_exit" | "page_exit" | "parcours_termine";

function envoyer(formulaire: FormulaireSuivi, evenement: EvenementSuivi, etape: string, dureeMs?: number): void {
  try {
    const corps = JSON.stringify({ formulaire, evenement, etape, duree_ms: dureeMs });
    if (document.visibilityState === "hidden" && typeof navigator.sendBeacon === "function") {
      navigator.sendBeacon("/api/dataform/evenement", new Blob([corps], { type: "application/json" }));
    } else {
      void fetch("/api/dataform/evenement", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: corps,
        keepalive: true,
      }).catch(() => { /* le suivi ne doit jamais bloquer le parcours */ });
    }
  } catch { /* silencieux */ }
}

// Trace le parcours du formulaire courant : chaque changement d'étape émet
// step_exit (étape précédente, avec sa durée) puis step_view (nouvelle) ;
// quand termine passe à vrai, la fin émet parcours_termine au lieu de
// step_view ; pagehide émet page_exit tant que le parcours n'est pas fini.
export function useSuiviDataform(formulaire: FormulaireSuivi, etape: string, termine: boolean): void {
  const compte = useRef(0);
  const precedente = useRef<string | null>(null);
  const entree = useRef(Date.now());
  const termineRef = useRef(termine);
  termineRef.current = termine;

  const peutEnvoyer = useCallback(() => {
    if (compte.current >= 40) return false; // garde-fou client
    compte.current++;
    return true;
  }, []);

  useEffect(() => {
    const p = precedente.current;
    if (p && p !== etape && peutEnvoyer()) envoyer(formulaire, "step_exit", p, Math.round(Date.now() - entree.current));
    if (p !== etape && peutEnvoyer()) {
      envoyer(formulaire, termine ? "parcours_termine" : "step_view", etape);
      precedente.current = etape;
      entree.current = Date.now();
    }
  }, [etape, termine, formulaire, peutEnvoyer]);

  useEffect(() => {
    const partir = () => {
      const p = precedente.current;
      if (p && !termineRef.current && peutEnvoyer()) envoyer(formulaire, "page_exit", p, Math.round(Date.now() - entree.current));
    };
    window.addEventListener("pagehide", partir);
    return () => window.removeEventListener("pagehide", partir);
  }, [formulaire, peutEnvoyer]);
}
