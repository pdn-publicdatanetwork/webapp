import type { Metadata } from "next";
import ConnexionCle from "./ConnexionCle";

export const metadata: Metadata = {
  title: "Connexion par clé d'accès",
  robots: { index: false, follow: false },
};

// Page servie sur www (la porte unique ne détourne que /connexion) : la porte
// auth.dataparl.fr envoie ici pour la connexion par clé d'accès.
export default function Page() {
  return <ConnexionCle />;
}
