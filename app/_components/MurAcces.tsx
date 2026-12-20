"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import {
  appliquer,
  chargerClarity,
  chargerGA4,
  actualiserPublicite,
  enregistrer,
  espaceInterne,
  lire,
  pagePubAutorisee,
} from "@/lib/consentement";
import "./mur-acces.css";

// Bandeau non bloquant. La publicité n'est chargée qu'après le choix
// explicite du visiteur, sur les pages éditoriales autorisées.
export default function MurAcces() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const [mesure, setMesure] = useState(false);

  useEffect(() => {
    actualiserPublicite(false);
    setVisible(false);
    if (espaceInterne()) return;
    let annule = false;
    (async () => {
      try {
        const r = await fetch("/api/parametres-site");
        if (!r.ok) return;
        const p = (await r.json()) as { popup_cookies?: boolean };
        if (annule || p?.popup_cookies === false) return;
      } catch { return; }
      if (annule) return;
      const c = lire();
      if (c) {
        appliquer(c);
        if (c.mesure) {
          chargerGA4();
          chargerClarity();
        }
        actualiserPublicite(true);
        return;
      }
      if (pagePubAutorisee()) {
        setMesure(false);
        setVisible(true);
      }
    })();
    return () => { annule = true; };
  }, [pathname]);

  function valider(m: boolean, pub: boolean) {
    enregistrer({ mesure: m, pub, date: new Date().toISOString().slice(0, 10) });
    if (m) {
      chargerGA4();
      chargerClarity();
    }
    actualiserPublicite(true);
    setVisible(false);
  }

  const gratuit = () => valider(mesure, true);
  const refuser = () => valider(mesure, false);

  if (!visible) return null;

  return (
    <div className="mur" role="dialog" aria-labelledby="mur-titre">
      <div className="mur-tete">
        <p className="meta">Tout dataparl.fr est en accès libre.</p>
        <button className="lien" onClick={refuser}>
          Refuser la publicité
        </button>
      </div>
      <p id="mur-titre" className="titre">Votre accès à DataParl&apos;</p>
      <div className="mur-choix">
        <div className="mur-col">
          <p className="mur-col-titre">Continuer gratuitement, avec publicité</p>
          <p className="mur-col-meta">Gratuit, sans compte</p>
          <p>
            Fiches des élues, élus et collaborateurs, mouvements quotidiens, VigiParl&apos;,
            MixiParl&apos;, alertes e-mail. En échange, <strong>de la publicité sur certaines
            pages</strong> : un bloc par page, jamais en plein écran, jamais de publicité
            politique. C&apos;est elle qui finance l&apos;accès libre au site et l&apos;infrastructure
            qui reconstitue le Parlement chaque jour.
          </p>
          <button onClick={gratuit}>Accepter la publicité et continuer</button>
        </div>
      </div>
      <div className="consentement-options mur-mesure">
        <label>
          <input type="checkbox" checked={mesure} onChange={(e) => setMesure(e.target.checked)} />
          <span><strong>Facultatif</strong>Nous aider à mesurer l&apos;audience du site (statistiques de fréquentation)</span>
        </label>
      </div>
      <div className="mur-engagements">
        <span>Vos données nominatives ne sont jamais revendues</span>
        <span>Vos communications se règlent une par une dans Mon espace</span>
        <span>Les données publiées sur data.gouv.fr restent intégralement libres (ODbL)</span>
      </div>
      <p className="mur-persistance">
        Ce choix vaut aussi pour votre compte, que vous vous connectiez par e-mail, Google ou
        GitHub : il ne vous sera pas redemandé.
      </p>
      <a href="/nos-engagements">Tout voir : nos engagements</a>
    </div>
  );
}
