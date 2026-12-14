"use client";
// Colonne latérale de la fiche parlementaire (v3) : le contenu suit l'onglet
// actif. Vue d'ensemble, Parcours et Collaborateurs affichent la carte
// « Contacter » ; l'onglet Contacts, qui liste déjà toutes les coordonnées
// dans la colonne principale, affiche la légende des sources et le
// signalement à la place. Les « Repères » restent visibles dans tous les cas.
// Sans JavaScript, les deux variantes restent rendues (empilées), comme les
// panneaux principaux : tout reste visible et lisible.
//
// L'onglet actif vient du fragment d'URL (#contacts) : au montage, à chaque
// hashchange et à chaque clic d'onglet (événement « onglet-fiche » diffusé
// par OngletsFiche, car history.replaceState ne déclenche pas hashchange).

import { useEffect, useState, type ReactNode } from "react";

export default function BarreLateraleFiche({ defaut, contacts }: { defaut: ReactNode; contacts: ReactNode }) {
  const [onglet, setOnglet] = useState<string>("vue");

  useEffect(() => {
    const lire = () => {
      const fragment = window.location.hash.replace(/^#/, "");
      setOnglet(fragment || "vue");
    };
    lire();
    window.addEventListener("hashchange", lire);
    window.addEventListener("onglet-fiche", lire as EventListener);
    return () => {
      window.removeEventListener("hashchange", lire);
      window.removeEventListener("onglet-fiche", lire as EventListener);
    };
  }, []);

  const estContacts = onglet === "contacts";
  return (
    <aside className="col-laterale">
      <div hidden={estContacts}>{defaut}</div>
      <div hidden={!estContacts}>{contacts}</div>
    </aside>
  );
}
