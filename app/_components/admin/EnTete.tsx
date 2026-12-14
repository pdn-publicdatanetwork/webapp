"use client";
import { useAdmin, type Role } from "./Porte";
import { lien } from "./liens";
import { deconnexion } from "@/lib/supabaseBrowser";

export const LIBELLE_ROLE: Record<Role, string> = { admin: "Administrateur", editeur: "Éditeur", utilisateur: "Utilisateur" };

// En-tête de la webmail uniquement. L'ancien espace d'administration de la
// webapp (sections Contenu, Presse, Utilisateurs…, pages app/(admin)/admin,
// routes /api/admin d'édition) a été supprimé le 14/12/2026 (P2 administration
// unique) : l'administration de référence est la console de l'espace équipe
// (admin.dataparl.fr, Firebase). Restent ici l'identité, le rôle, le
// verrouillage et la déconnexion, plus un lien de retour au site public.
export default function EnTete({ espace }: { espace: "webmail" }) {
  const { nom, email, role, verrouiller } = useAdmin();
  return (
    <header className="site admin">
      <div className="wrap large">
        <a className="logo" href={lien(espace, "/")}>Data<span className="surligne">Parl&apos;</span> <span className="espace">Webmail</span></a>
        <div className="qui">
          <span className={`badge-role ${role}`}>{LIBELLE_ROLE[role]}</span>
          <span className="qui-nom"><strong>{nom}</strong><span className="meta">{email}</span></span>
          <button className="lien" onClick={verrouiller}>Verrouiller</button>
          <button className="lien" onClick={async () => { await deconnexion(); window.location.href = lien(espace, "/connexion"); }}>Déconnexion</button>
        </div>
      </div>
      <nav className="wrap large onglets-admin">
        <a href="https://www.dataparl.fr/">← Site DataParl&apos;</a>
      </nav>
    </header>
  );
}
