import type { Metadata } from "next";
import CapsuleV6 from "@/app/_components/CapsuleV6";
import GestionCles from "@/app/(apisite)/espace-api/GestionCles";

export const metadata: Metadata = { title: "Mon espace API", robots: { index: false, follow: false } };

// Mon espace API (v6) : la coque du centre de compte autour de la gestion
// des clés existante, relookée dans la même charte.

export default function MonEspaceApi() {
  return (
    <CapsuleV6>
      <h1>Mon espace <mark>API</mark></h1>
      <GestionCles />
    </CapsuleV6>
  );
}
