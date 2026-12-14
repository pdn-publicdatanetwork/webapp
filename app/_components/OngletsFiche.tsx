"use client";
// Onglets de la fiche parlementaire (refonte du 14/12/2026) : Vue d'ensemble,
// Parcours, Collaborateurs, Contacts, et des pages apparentées (page
// commission : Vue d'ensemble, Membres, Historique, Collaborateurs,
// Travaux) via la prop `onglets`. Les panneaux sont rendus par le serveur
// (données publiques uniquement) et repliés côté client après le montage :
// sans JavaScript, tout reste visible et lisible.
//
// L'onglet actif se mémorise dans le fragment d'URL (#contacts) : un lien
// direct vers une section ouvre le bon onglet, sans nouvelle requête.

import { useEffect, useState, type ReactNode } from "react";

export const ONGLETS_FICHE = [
  { id: "vue", libelle: "Vue d'ensemble" },
  { id: "parcours", libelle: "Parcours" },
  { id: "collaborateurs", libelle: "Collaborateurs" },
  { id: "contacts", libelle: "Contacts" },
] as const;

export type Onglet = { id: string; libelle: ReactNode };

export default function OngletsFiche({
  panneaux,
  onglets = ONGLETS_FICHE,
}: {
  panneaux: Record<string, ReactNode>;
  onglets?: readonly Onglet[];
}) {
  const [actif, setActif] = useState(0);
  const [monte, setMonte] = useState(false);

  useEffect(() => {
    const fragment = window.location.hash.replace(/^#/, "");
    const i = onglets.findIndex((o) => o.id === fragment);
    if (i >= 0) setActif(i);
    setMonte(true);
    // Liens internes vers un onglet (#parcours, #contacts) : le fragment
    // bascule l'onglet actif et amène la section à l'écran.
    const surHash = () => {
      const f = window.location.hash.replace(/^#/, "");
      const j = onglets.findIndex((o) => o.id === f);
      if (j >= 0) {
        setActif(j);
        document.getElementById(f)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    };
    window.addEventListener("hashchange", surHash);
    return () => window.removeEventListener("hashchange", surHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <nav className="onglets-fiche" aria-label="Sections de la fiche">
        {onglets.map((o, i) => (
          <button
            key={o.id}
            type="button"
            className={monte && i === actif ? "actif" : ""}
            aria-current={monte && i === actif ? "true" : undefined}
            onClick={() => {
              setActif(i);
              window.history.replaceState(null, "", `#${o.id}`);
              // La colonne latérale suit l'onglet actif (BarreLateraleFiche) :
              // replaceState ne déclenche pas hashchange, d'où l'événement.
              window.dispatchEvent(new CustomEvent("onglet-fiche", { detail: o.id }));
            }}
          >
            {o.libelle}
          </button>
        ))}
      </nav>
      {onglets.map((o, i) => (
        <section key={o.id} id={o.id} hidden={monte && i !== actif} className="panneau-onglet">
          {panneaux[o.id]}
        </section>
      ))}
    </>
  );
}
