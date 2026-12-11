import { avecAdmin, EDITION, erreur } from "@/lib/adminRoute";
import { dataAdmin } from "@/lib/supabaseAdmin";
import { DATA_SUPABASE_URL, secret } from "@/lib/env";

// Plateforme de dépôt de fichiers de l'équipe, deux familles de destinations
// (recette du 12/12/2026). « bucket » : comportement historique, les fichiers
// partent dans le bucket public Supabase « assets » et sont servis par
// media.dataparl.fr/assets/… (types en liste blanche, jamais HTML ni SVG
// exécutable). « partis », « departements » et « libre » : fichiers du site
// (SVG uniquement, 1 Mo max), enregistrés avec leur contenu en base64 dans
// la table depots_fichiers, en attente d'intégration dans le dépôt git du
// site (public/media/logos/…). L'API ne touche jamais au git : l'intégration
// se fait côté éditeur, dépôt par dépôt.

export const dynamic = "force-dynamic";

const BUCKET = "assets";

// Types servis au public depuis media.dataparl.fr : liste blanche uniquement.
// Le Content-Type annoncé par le client ne doit jamais être repris tel quel :
// un HTML ou un SVG déposé par un compte d'équipe s'exécuterait depuis un
// sous-domaine du site (audit du 26/11). Tout le reste part en octet-stream.
const TYPES_SERVIS = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif", "application/pdf"]);

// Dossiers du dépôt git pour les destinations nommées des fichiers du site.
const CIBLES: Record<string, string> = {
  partis: "public/media/logos/partis",
  departements: "public/media/logos/departements",
};
const TAILLE_MAX_SITE = 1_000_000;
// Un SVG du site est servi depuis dataparl.fr : jamais de script, d'URL
// javascript: ni de gestionnaire d'événement (attribut on…).
const INTERDIT = /<script|javascript:|on[a-z]+\s*=/i;

const api = (p: string) => DATA_SUPABASE_URL + "/storage/v1" + p;
const tete = (json: boolean) => {
  const c = secret("DATA_SUPABASE_SERVICE_ROLE_KEY");
  const h: Record<string, string> = { apikey: c, Authorization: "Bearer " + c };
  if (json) h["Content-Type"] = "application/json";
  return h;
};

// Le bucket est créé au premier usage s'il manque (public, même nom des deux côtés).
async function assurerBucket() {
  const r = await fetch(api("/bucket/" + BUCKET), { headers: tete(false) });
  if (r.ok) return;
  const c = await fetch(api("/bucket"), {
    method: "POST", headers: tete(true),
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: true }),
  }).catch(() => null);
  if (!c || !c.ok) {
    throw new Error("bucket « " + BUCKET + " » introuvable et impossible à créer : créer un bucket public « assets » dans le projet Supabase");
  }
}

// Chemin sûr : lettres, chiffres, tirets, points, « / », jamais « .. » ni
// slash initial, slashs doublés ou finaux ignorés.
function safe(p: string): string | null {
  if (!p || p.startsWith("/") || p.includes("..") || !/^[a-zA-Z0-9._/-]+$/.test(p)) return null;
  return p.split("/").filter(Boolean).join("/");
}

// Nom de fichier du site : minuscules, sans diacritique, séparateurs en
// tirets, extension .svg conservée (rn.svg, hauts-de-seine.svg).
function slugSvg(nom: string): string | null {
  if (!nom.toLowerCase().endsWith(".svg")) return null;
  const base = nom.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const corps = base.slice(0, -4).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return corps ? corps + ".svg" : null;
}

// Base64 sans dépendance : par morceaux, btoa n'accepte pas les longues chaînes.
function enBase64(octets: Uint8Array): string {
  let s = "";
  for (let i = 0; i < octets.length; i += 4096) {
    s += String.fromCharCode(...Array.from(octets.subarray(i, i + 4096)));
  }
  return btoa(s);
}

export async function GET(req: Request) {
  return avecAdmin(req, async () => {
    const prefix = safe(new URL(req.url).searchParams.get("prefix") ?? "") ?? "";
    const r = await fetch(api("/object/list/" + BUCKET), {
      method: "POST", headers: tete(true),
      body: JSON.stringify({ limit: 500, offset: 0, prefix, sortBy: { column: "name", order: "asc" } }),
    });
    if (!r.ok) throw new Error("liste impossible : " + (await r.text()).slice(0, 200));
    const brut = (await r.json()) as { name: string; id: string | null; updated_at: string | null; metadata?: { size?: number } | null }[];
    const entrees = brut
      .filter((e) => e.id) // les dossiers n'ont pas d'id : fichiers seulement
      .map((e) => ({
        chemin: prefix ? prefix + "/" + e.name : e.name,
        taille: e.metadata?.size ?? null,
        maj: e.updated_at,
      }));
    // Dépôts de fichiers du site (en attente d'intégration au dépôt git).
    const { data: depots, error: errDepots } = await dataAdmin()
      .from("depots_fichiers")
      .select("id,destination,nom,chemin,taille,etat,cree_le")
      .order("cree_le", { ascending: false })
      .limit(200);
    if (errDepots) throw new Error("dépôts du site indisponibles : " + errDepots.message);
    return { entrees, depots: depots ?? [] };
  }, EDITION);
}

export async function POST(req: Request) {
  return avecAdmin(req, async () => {
    const form = await req.formData();
    const destination = String(form.get("destination") ?? "bucket");
    const fichiers = form.getAll("fichiers").filter((f): f is File => f instanceof File);
    if (!fichiers.length) throw new Error("aucun fichier reçu");
    if (fichiers.reduce((n, f) => n + f.size, 0) > 25_000_000) throw new Error("trop volumineux : 25 Mo max par dépôt");

    if (destination !== "bucket") {
      if (destination !== "partis" && destination !== "departements" && destination !== "libre") {
        throw new Error("destination inconnue");
      }
      let cible: string;
      if (destination === "partis" || destination === "departements") cible = CIBLES[destination];
      else {
        const libre = safe(String(form.get("dossier") ?? "").trim());
        if (!libre || !libre.startsWith("public/")) throw new Error("dossier libre : chemin attendu sous public/");
        cible = libre;
      }
      const deposes: { nom: string; chemin: string }[] = [];
      for (const f of fichiers) {
        if (f.size > TAILLE_MAX_SITE) throw new Error(f.name + " : 1 Mo max par fichier du site");
        const slug = slugSvg(f.name);
        if (!slug) throw new Error(f.name + " : seuls des fichiers .svg sont acceptés pour le site");
        const octets = new Uint8Array(await f.arrayBuffer());
        const texte = new TextDecoder().decode(octets);
        if (!texte.includes("<svg")) throw new Error(f.name + " : contenu SVG non reconnu");
        if (INTERDIT.test(texte)) throw new Error(f.name + " : script ou attribut d'événement interdit dans un SVG du site");
        const chemin = cible + "/" + slug;
        const { error: errInsert } = await dataAdmin().from("depots_fichiers").insert({
          destination,
          nom: f.name,
          chemin,
          mime: "image/svg+xml",
          taille: f.size,
          contenu: enBase64(octets),
        });
        if (errInsert) throw new Error("enregistrement de " + f.name + " impossible : " + errInsert.message);
        deposes.push({ nom: f.name, chemin });
      }
      return { deposes };
    }

    // Destination « bucket » : comportement historique, inchangé.
    const dossier = safe(String(form.get("dossier") ?? "").trim()) || "logos";
    await assurerBucket();
    const deposes: { nom: string; media: string; supabase: string }[] = [];
    for (const f of fichiers) {
      const nom = safe(f.name);
      if (!nom) throw new Error("nom de fichier refusé : " + f.name);
      const typeAnnonce = (f.type || "").split(";")[0].trim().toLowerCase();
      const typeServi = TYPES_SERVIS.has(typeAnnonce) ? typeAnnonce : "application/octet-stream";
      const chemin = dossier + "/" + nom;
      const r = await fetch(api("/object/" + BUCKET + "/" + chemin), {
        method: "POST",
        headers: { ...tete(false), "Content-Type": typeServi, "x-upsert": "true" },
        body: await f.arrayBuffer(),
      });
      if (!r.ok) throw new Error("dépôt de " + f.name + " échoué : " + (await r.text()).slice(0, 200));
      deposes.push({
        nom: f.name,
        media: "https://media.dataparl.fr/assets/" + chemin,
        supabase: DATA_SUPABASE_URL + "/storage/v1/object/public/" + BUCKET + "/" + chemin,
      });
    }
    return { deposes };
  }, EDITION);
}

export async function DELETE(req: Request) {
  return avecAdmin(req, async () => {
    const corps = (await req.json().catch(() => ({}))) as { chemin?: string; depot?: number };
    // Annulation d'un dépôt de fichier du site (avant intégration au git).
    if (typeof corps.depot === "number") {
      const { error: errSup } = await dataAdmin().from("depots_fichiers").delete().eq("id", corps.depot);
      if (errSup) throw new Error("annulation impossible : " + errSup.message);
      return { ok: true };
    }
    const p = safe(corps.chemin ?? "");
    if (!p) return erreur(400, "chemin invalide");
    const r = await fetch(api("/object/" + BUCKET + "/" + p), { method: "DELETE", headers: tete(false) });
    if (!r.ok) throw new Error("suppression impossible : " + (await r.text()).slice(0, 200));
    return { ok: true };
  }, EDITION);
}
