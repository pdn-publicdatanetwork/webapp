// Version des données publiées (P0 n° 7 du programme V5) : surface de
// vérification du registre publications_donnees. Lecture seule, aucune
// donnée personnelle : statuts, dates et comptages des dernières
// publications (collaborateurs, JORF). La clé meta.version_donnees
// (<version>|<horodatage UTC>) est posée à chaque publication réussie par
// les collecteurs (collabs/d1_sync.py, jorf-bot src/publication.js) :
// c'est le signal d'invalidation des caches de lecture. Une ligne
// « en_cours » qui traîne = une synchro interrompue, visible ici.
// Le champ note est volontairement absent (messages d'erreur internes).
import { NextResponse } from "next/server";
import { dataQuery } from "@/lib/data";

export const dynamic = "force-dynamic";

type Publication = {
  version: number;
  run_id: string | null;
  perimetre: string;
  statut: string;
  date_collecte: string;
  date_publication: string | null;
  controles: string;
};

export async function GET() {
  const publications = await dataQuery<Publication>(
    "publications_donnees",
    new URLSearchParams({ order: "version.desc", limit: "10" }),
    60,
  ).catch(() => ({ rows: [] as Publication[], total: null }));
  const meta = await dataQuery<{ cle: string; valeur: string }>(
    "meta",
    new URLSearchParams({ cle: "eq.version_donnees", limit: "1" }),
    60,
  ).catch(() => ({ rows: [] as { cle: string; valeur: string }[], total: null }));
  return NextResponse.json(
    {
      meta_version_donnees: meta.rows[0]?.valeur ?? null,
      publications: publications.rows.map((p) => ({
        version: p.version,
        run_id: p.run_id,
        perimetre: p.perimetre,
        statut: p.statut,
        date_collecte: p.date_collecte,
        date_publication: p.date_publication,
        controles: p.controles,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}