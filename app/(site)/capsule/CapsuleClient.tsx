"use client";
import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import CapsuleV6 from "@/app/_components/CapsuleV6";
import { sessionActuelle } from "@/lib/supabaseBrowser";

// Accueil de la capsule my.dataparl.fr (v6) : « Vue d'ensemble ». Carte de
// profil (avatar, adresse, date de création) puis « À propos de ton compte »
// avec les lignes de statut réelles (/api/compte) ; chaque ligne mène à sa
// rubrique. Hors session : une invitation à se connecter.

type Compte = { email: string; prenom: string; nom: string; cree_le: string; fournisseurs: string[]; alertes: { actives: boolean; chambres: string[] } };
const CHAMBRES: { v: string; l: string }[] = [
  { v: "assemblee", l: "Assemblée nationale" },
  { v: "senat", l: "Sénat" },
  { v: "europarl", l: "Parlement européen" },
];
const METHODES: Record<string, string> = { email: "code par email", google: "Google", google2: "Google (2ᵉ compte)", github: "GitHub", twitter: "X", slack_oidc: "Slack" };

export default function CapsuleClient() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [compte, setCompte] = useState<Compte | null>(null);

  const appel = useCallback(async (url: string) => {
    const s = await sessionActuelle();
    return fetch(url, { headers: { Authorization: "Bearer " + (s?.access_token ?? "") } });
  }, []);

  useEffect(() => { sessionActuelle().then(setSession); }, []);
  useEffect(() => {
    if (!session) return;
    appel("/api/compte").then(async (r) => { if (r.ok) setCompte(await r.json()); });
  }, [session, appel]);

  if (session === undefined) return <CapsuleV6><p className="muted">Chargement…</p></CapsuleV6>;
  if (!session) {
    return (
      <CapsuleV6>
        <h1>Mon <mark>espace</mark></h1>
        <p className="intro">Bienvenue dans ton espace personnel DataParl&apos;.</p>
        <section>
          <p>Ton compte, ta clé API et tes outils Jobs, au même endroit.</p>
          <p><a className="cv6-bouton" href="/connexion?suite=/">Se connecter</a></p>
          <p className="muted">Par email (lien magique), Google ou GitHub, depuis la porte de connexion.</p>
        </section>
      </CapsuleV6>
    );
  }
  if (!compte) return <CapsuleV6><p className="muted">Chargement…</p></CapsuleV6>;

  const fmt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  const initiale = ((compte.prenom || compte.email || "D")[0] || "D").toUpperCase();
  const methodes = (compte.fournisseurs ?? []).map((f) => METHODES[f] ?? f).join(", ");
  const chambres = (compte.alertes.chambres ?? []).map((c) => CHAMBRES.find((x) => x.v === c)?.l ?? c).join(", ");

  return (
    <CapsuleV6>
      <h1>Mon <mark>espace</mark></h1>
      <p className="intro">Bienvenue dans ton espace personnel DataParl&apos;.</p>
      <a className="profil-carte" href="/profil">
        <span className="cv6-avatar" aria-hidden="true">{initiale}</span>
        <span className="profil-copy">
          <strong>{compte.email || "Ton compte"}</strong>
          <small>{"Compte créé le " + (compte.cree_le ? fmt.format(new Date(compte.cree_le)) : "")}</small>
        </span>
        <span className="chevron" aria-hidden="true">›</span>
      </a>
      <h2 className="titre-vue">À propos de ton compte</h2>
      <section className="statut-liste">
        <div className="statut-ligne">
          <div>
            <strong>Connexion</strong>
            <p>{methodes ? "Connecté avec " + methodes : "Code par email"}</p>
          </div>
          <a href="/securite" aria-label="Gérer la connexion">›</a>
        </div>
        <div className="statut-ligne">
          <div>
            <strong>Alertes parlementaires</strong>
            <p>{compte.alertes.actives && chambres ? chambres : "Aucune alerte configurée"}</p>
          </div>
          <a href="/alertes" aria-label="Configurer les alertes">›</a>
        </div>
      </section>
    </CapsuleV6>
  );
}
