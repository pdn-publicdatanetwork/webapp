"use client";
import { useEffect, useState } from "react";
import { enregistrer, lire } from "@/lib/consentement";

export default function ChoixPublicite() {
  const [choix, setChoix] = useState<boolean | null>(null);
  useEffect(() => { setChoix(lire()?.pub ?? null); }, []);
  function choisir(pub: boolean) {
    enregistrer({ pub, mesure: lire()?.mesure ?? false, date: new Date().toISOString().slice(0, 10) });
    // Un rechargement complet arrête aussi le script déjà chargé lors d'une
    // navigation précédente. La préférence de mesure reste indépendante.
    window.location.reload();
  }
  return (
    <div>
      <p>Publicité : {choix === null ? "aucun choix enregistré" : choix ? "acceptée" : "refusée"}.</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        <button type="button" onClick={() => choisir(true)} disabled={choix === true}>Accepter la publicité</button>
        <button type="button" onClick={() => choisir(false)} disabled={choix === false}>Refuser la publicité</button>
      </div>
    </div>
  );
}
