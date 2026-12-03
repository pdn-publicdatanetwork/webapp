"use client";
import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import CapsuleV6 from "@/app/_components/CapsuleV6";
import { sessionActuelle } from "@/lib/supabaseBrowser";

// Achats et abonnements (v6) : réservé à l'équipe pendant la construction.
// Les packs sans publicité arriveront plus tard, avec Stripe ; la page sera
// alors ouverte à tous.

export default function Achats() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [equipe, setEquipe] = useState<boolean | null>(null);

  const appel = useCallback(async (url: string, init: RequestInit = {}) => {
    const s = await sessionActuelle();
    return fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: "Bearer " + (s?.access_token ?? "") } });
  }, []);

  useEffect(() => {
    sessionActuelle().then(setSession);
  }, []);

  useEffect(() => {
    if (!session) return;
    appel("/api/compte").then(async (r) => {
      if (r.ok) {
        const c = (await r.json()) as { equipe?: boolean };
        setEquipe(!!c.equipe);
      } else setEquipe(false);
    });
  }, [session, appel]);

  if (session === undefined || (session && equipe === null)) return <CapsuleV6><p className="muted">Chargement…</p></CapsuleV6>;

  return (
    <CapsuleV6>
      <h1>Achats et <mark>abonnements</mark></h1>
      {equipe ? (
        <section>
          <h2>En préparation</h2>
          <p>
            Des <strong>packs sans publicité</strong> seront bientôt achetables ici, en direct et sans intermédiaire :
            tu choisis ce que tu veux soutenir, sans abonnement forcé.
          </p>
          <ul>
            <li>Paiement en direct par carte (Stripe)</li>
            <li>Sans engagement : tu achètes un pack, pas un abonnement</li>
            <li>Ton choix est respecté : pas de publicité, pas de revente de données</li>
          </ul>
          <p className="muted">Rubrique en cours de construction : rien ne sera facturé sans ton action. Elle sera ouverte à tous quand les paiements seront branchés.</p>
        </section>
      ) : (
        <section>
          <p>Cette rubrique n'est pas encore disponible.</p>
        </section>
      )}
    </CapsuleV6>
  );
}
