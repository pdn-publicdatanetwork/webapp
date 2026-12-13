import { getCloudflareContext } from "@opennextjs/cloudflare";
import { analyserFichier, CHAMBRE_DE_CODE, CREDIT, sourceAutorisee } from "@/lib/media";
import { DATA_SUPABASE_URL } from "@/lib/env";
import { parlementaireDepuisId, personne, type Parlementaire } from "@/lib/referentiel";

// Photo officielle d'un élu, servie par DataParl' :
// /media/<chambre>/<id>_<credit>_<taille>.png (media.dataparl.fr/<chambre>/…).
// L'image vient du site de l'institution (AN, Sénat, PE) ; le crédit est
// dans le nom et l'en-tête, le fichier se garde donc un an en cache.
// NOTE 22/11/2026 — migrations Cloudflare Workers : sharp (module
// natif) ne peut pas tourner dans un Worker ; le recadrage serveur a donc
// été retiré et l'image officielle est servie telle quelle (déjà carrée pour
// les trois institutions). URLs, crédits et en-têtes inchangés. L'option
// fetch redirect:"error" (Vercel) fait échouer tout fetch dans workerd : retirée.
export const dynamic = "force-dynamic";

const absente = () => new Response("Photo introuvable", { status: 404, headers: { "Cache-Control": "public, s-maxage=3600" } });

// Réponse commune à toutes les sources (R2 comme fetch).
const servir = (octets: ArrayBuffer, type: string, nom: string, credit: string) => new Response(octets, {
  headers: {
    "Content-Disposition": `inline; filename="${nom}"`,
    "Content-Type": type, "Cache-Control": "public, max-age=31536000, immutable", "Vary": "Accept",
    "X-Credit": encodeURIComponent(credit), "Access-Control-Allow-Origin": "*", "X-Robots-Tag": "noarchive",
  },
});

// Parlement européen : le site officiel répond par un défi AWS WAF (HTTP 202)
// aux IP datacenter — on ne peut donc pas y lire mepphoto à la volée.
// Le workflow « Suivi Parlement européen » collecte chaque photo chaque
// matin depuis un runner à IP résidentielle et la téléverse dans le bucket
// R2 « media-europarl » (bascule du 13/12/2026 : fin du Storage Supabase,
// dont le REST est en 402 depuis le 11/12). La liaison MEDIA_EUROPARL du
// worker lit le bucket en premier ; l'ancienne URL publique Supabase reste
// en candidat transitoire le temps de la recette, l'URL officielle en
// dernier (si un jour le WAF est retiré).
type LiaisonR2 = { get(cle: string): Promise<{ body: ReadableStream; size: number; httpMetadata?: { contentType?: string } } | null> };

const idEuroparl = (photoUrl: string): string | null => /mepphoto\/(\d+)\.jpg/.exec(photoUrl)?.[1] ?? null;

const cacheEuroparl = (id: string): string =>
  `${DATA_SUPABASE_URL.replace(/\/$/, "")}/storage/v1/object/public/media-europarl/${id}.jpg`;

// Lecture du bucket via la liaison R2 du worker. Hors Workers (build, tests),
// getCloudflareContext jette : le candidat est simplement absent.
async function photoR2(id: string): Promise<{ octets: ArrayBuffer; type: string } | null> {
  try {
    const { env } = getCloudflareContext() as unknown as { env: { MEDIA_EUROPARL?: LiaisonR2 } };
    const liaison = env.MEDIA_EUROPARL;
    if (!liaison) return null;
    const objet = await liaison.get(`${id}.jpg`);
    if (!objet || objet.size <= 0 || objet.size > 8_000_000) return null;
    return { octets: await new Response(objet.body).arrayBuffer(), type: objet.httpMetadata?.contentType ?? "image/jpeg" };
  } catch {
    return null;
  }
}

export async function GET(_req: Request, { params }: { params: Promise<{ chambre: string; fichier: string }> }) {
  const { chambre: code, fichier } = await params;
  const f = analyserFichier(decodeURIComponent(fichier));
  const chambre = CHAMBRE_DE_CODE[code];
  if (!f || !chambre || f.credit !== code) return absente();
  const elu = await parlementaireDepuisId(f.id).catch(() => null);
  if (!elu) return absente();
  // Un ancien député devenu sénateur (ex. Daubresse) a sa fiche active au Sénat :
  // l'URL /media/an/… doit pourtant servir sa photo AN historique. On cherche
  // donc la fiche de la chambre demandée chez la même personne, pas seulement
  // la fiche active.
  let cible: Parlementaire | null = elu;
  if (elu.chambre !== chambre) {
    const { fiches } = await personne(elu.personne_id).catch(() => ({ fiches: [] as Parlementaire[] }));
    cible = fiches.find((x) => x.chambre === chambre) ?? null;
  }
  if (!cible || !cible.photo_url || !sourceAutorisee(cible.photo_url)) return absente();
  const nom = `${f.id}_${f.credit}_${f.taille}.png`;
  const credit = `Photo : ${CREDIT[code]}`;
  // AN : les photos portent un segment « /carre/ » que le site a supprimé
  // pour les anciennes législatures (12e–15e : 404) ; sans le segment, la
  // même photo existe sur toutes les législatures : on l'essaie en repli.
  const candidates =
    chambre === "europarl"
      ? [cible.photo_url]
      : cible.photo_url.includes("/carre/")
        ? [cible.photo_url, cible.photo_url.replace("/carre/", "/")]
        : [cible.photo_url];
  if (chambre === "europarl") {
    const id = idEuroparl(cible.photo_url);
    const r2 = id ? await photoR2(id) : null;
    if (r2) return servir(r2.octets, r2.type, nom, credit);
    // Cache Supabase transitoire (cf. commentaire plus haut) avant l'URL
    // officielle : si le R2 du matin n'est pas encore là à l'instant t.
    if (id) candidates.unshift(cacheEuroparl(id));
  }
  for (const source of candidates) {
    try {
      const r = await fetch(source, { headers: { "User-Agent": "DataParl (https://www.dataparl.fr)" }, signal: AbortSignal.timeout(8000) });
      const type = r.headers.get("content-type") ?? "";
      if (!r.ok || !type.startsWith("image/")) continue;
      const octets = await r.arrayBuffer();
      if (octets.byteLength === 0 || octets.byteLength > 8_000_000) continue;
      return servir(octets, type, nom, credit);
    } catch { /* on essaie la variante suivante */ }
  }
  return absente();
}
