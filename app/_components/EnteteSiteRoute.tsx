"use client";
import { usePathname } from "next/navigation";
import { EnTeteSite } from "./SiteChrome";
import EnTeteJobs from "../(site)/jobs/_components/EnTeteJobs";
import { useHoteJobs } from "./useHoteJobs";
import { useHoteMy } from "./useHoteMy";

// En-tête du site www : l'en-tête Jobs (logo + menu du module) remplace
// l'en-tête standard sur DataParl' Jobs, et l'en-tête de la capsule
// (my.dataparl.fr, « Mon espace ») remplace tout le monde sur my. La
// réécriture du proxy étant transparente (usePathname voit l'URL publique),
// l'hôte est détecté côté client ; les chemins /jobs/… et /capsule servent
// de repli pour les environnements de test.
// Capsule v6 : les pages de l'espace personnel rendent leur propre coque
// (en-tête, menu latéral, pied) ; l'en-tête du site n'a donc rien à faire
// là-bas. La détection par chemin vaut dès le rendu serveur (pas de flash) :
// ces routes ne sont servies que sur my.dataparl.fr.

function espace(chemin: string): boolean {
  return chemin === "/capsule" || chemin.startsWith("/capsule/") ||
    chemin === "/mon-compte" || chemin.startsWith("/mon-compte/") ||
    chemin === "/mon-espace-api" || chemin.startsWith("/mon-espace-api/");
}

export default function EnteteSiteRoute() {
  const chemin = usePathname() ?? "";
  // Les deux hooks sont TOUJOURS appelés avant tout retour anticipé : sinon
  // le basculement vers la capsule (my détecté après hydratation) saute
  // useHoteJobs et React crashe (error #300 « fewer hooks than expected »,
  // page « This page couldn't load » sur my.dataparl.fr).
  const my = useHoteMy() || chemin === "/capsule" || chemin.startsWith("/capsule/");
  const jobs = useHoteJobs() || chemin === "/jobs" || chemin.startsWith("/jobs/");
  if (espace(chemin) || my) return null;
  return jobs ? <EnTeteJobs /> : <EnTeteSite maintenance={chemin === "/maintenance"} />;
}
