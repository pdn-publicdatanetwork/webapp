import { NextResponse } from "next/server";
import { dataQuery, groupesDe, referentiel } from "@/lib/data";

export const revalidate = 3600;

// Liste publique des élus suivis, des groupes et des commissions
// parlementaires en exercice (chambre, sigle, libellé) : alimente les
// filtres et la sélection personnalisée des alertes.
export async function GET() {
  try {
    const elus = await referentiel();
    const p = new URLSearchParams({
      select: "chambre,sigle,libelle",
      type: "in.(commission,commission_enquete,commission_speciale,mission,delegation,office)",
      fin: "eq.",
      order: "chambre.asc,sigle.asc",
      limit: "5000",
    });
    const { rows } = await dataQuery<{ chambre: string; sigle: string; libelle: string }>("appartenances", p, 3600);
    const vus = new Set<string>();
    const commissions: { chambre: string; sigle: string; libelle: string }[] = [];
    for (const r of rows) {
      const cle = r.chambre + "|" + r.sigle;
      if (vus.has(cle)) continue;
      vus.add(cle);
      commissions.push({ chambre: r.chambre, sigle: r.sigle, libelle: r.libelle });
    }
    return NextResponse.json({ elus, groupes: groupesDe(elus), commissions }, { headers: { "Cache-Control": "public, s-maxage=3600" } });
  } catch {
    return NextResponse.json({ error: "données indisponibles" }, { status: 503 });
  }
}
