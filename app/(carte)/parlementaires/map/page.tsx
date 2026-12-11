import type { Metadata } from "next";
import CartePermanences from "./CartePermanences";
import { PERMANENCES } from "@/lib/permanences.ts";

export const metadata: Metadata = {
  title: "Carte des permanences parlementaires en France",
  description:
    "Localisez les permanences des députés et sénateurs en France. Recherchez un parlementaire, une ville ou un département et retrouvez ses coordonnées professionnelles.",
  alternates: { canonical: "/parlementaires/map" },
};
export const revalidate = 86400;

export default function CartePermanencesPage() {
  return (
    <div className="carte-page">
      <h1>Carte des permanences parlementaires</h1>
      <p className="lead">Retrouvez les permanences des parlementaires sur l&apos;ensemble du territoire.</p>
      <CartePermanences maj={PERMANENCES.maj} />
    </div>
  );
}
