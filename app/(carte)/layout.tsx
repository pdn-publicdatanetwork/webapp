import EnteteSiteRoute from "@/app/_components/EnteteSiteRoute";
import PiedDePageRoute from "@/app/(site)/jobs/_components/FooterJobs";
import RetourHaut from "@/app/_components/RetourHaut";
import EnqueteInvite from "@/app/_components/EnqueteInvite";

// Layout des pages pleine largeur (carte des permanences) : même en-tête et
// pied de page que le reste du site, mais sans la colonne .wrap (880 px) du
// layout (site), pour laisser la carte occuper toute la largeur et la hauteur
// disponibles à l'écran.
export default function CarteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="page">
      <EnteteSiteRoute />
      <main>{children}</main>
      <PiedDePageRoute />
      <RetourHaut />
      <EnqueteInvite />
    </div>
  );
}
