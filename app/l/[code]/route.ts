import { NextResponse } from "next/server";
import { appareilDe, CODE } from "@/lib/liens";
import { journaliserClic, lienParCode } from "@/lib/liensD1";

export const dynamic = "force-dynamic";

// Échappement minimal pour les attributs HTML de la carte Open Graph.
function echap(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

// Aperçu social (crawlers uniquement) pour les liens tracés dotés d'une image OG
// (colonne og_image de la table liens) : carte Open Graph statique, JAMAIS de 302
// pour un crawler (règle anti-erreur LinkedIn, cf. app/lk/route.ts), pas de log
// de clic pour un robot. og:url porte l'URL du lien de campagne (pas la
// destination) ; le lien visible mène, lui, à la destination. Vary: User-Agent
// sépare explicitement le cache robots du cache visiteurs. Sans og_image, le
// comportement des liens existants est strictement inchangé.
function apercuSocial(o: {
  titre: string;
  description: string;
  image: string;
  url: string;
  destination: string;
  imageAlt?: string;
  largeur?: number;
  hauteur?: number;
}): NextResponse {
  const html = [
    "<!DOCTYPE html><html lang=\"fr\"><head><meta charset=\"utf-8\">",
    "<meta name=\"robots\" content=\"noindex\">",
    "<title>" + echap(o.titre) + "</title>",
    "<meta property=\"og:site_name\" content=\"DataParl'\">",
    "<meta property=\"og:title\" content=\"" + echap(o.titre) + "\">",
    "<meta property=\"og:description\" content=\"" + echap(o.description) + "\">",
    "<meta property=\"og:type\" content=\"website\">",
    "<meta property=\"og:url\" content=\"" + echap(o.url) + "\">",
    "<meta property=\"og:image\" content=\"" + echap(o.image) + "\">",
    ...(o.imageAlt ? ["<meta property=\"og:image:alt\" content=\"" + echap(o.imageAlt) + "\">"] : []),
    ...(o.largeur ? ["<meta property=\"og:image:width\" content=\"" + o.largeur + "\">"] : []),
    ...(o.hauteur ? ["<meta property=\"og:image:height\" content=\"" + o.hauteur + "\">"] : []),
    "<meta name=\"twitter:card\" content=\"summary_large_image\">",
    "<meta name=\"twitter:image\" content=\"" + echap(o.image) + "\">",
    ...(o.imageAlt ? ["<meta name=\"twitter:image:alt\" content=\"" + echap(o.imageAlt) + "\">"] : []),
    "</head><body>",
    "<p><a href=\"" + echap(o.destination) + "\">" + echap(o.titre) + " →</a></p>",
    "</body></html>",
  ].join("");
  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
      "Vary": "User-Agent",
      "X-Robots-Tag": "noindex",
    },
  });
}

// Lien tracé : enregistre le clic (provenance, pays, IP tronquée) puis redirige.
// Les éventuels paramètres utm_* de l'adresse courte (ex. l/daily?utm_source=x)
// sont transmis à la destination, pour l'attribution dans l'outil de mesure :
// seulement s'ils sont explicitement mis dans le lien partagé. Sans eux, la
// destination est servie telle quelle : le clic reste compté ici, sans pistage.
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const accueil = NextResponse.redirect("https://www.dataparl.fr/", 302);
  if (!CODE.test(code)) return accueil;
  const lien = await lienParCode(code);
  if (!lien?.actif) return accueil;
  const ogImage = typeof lien.og_image === "string" ? lien.og_image : "";
  if (ogImage && appareilDe(req.headers.get("user-agent")) === "robot") {
    const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host)
      .split(",")[0]
      .trim();
    return apercuSocial({
      titre: typeof lien.og_titre === "string" && lien.og_titre ? lien.og_titre : "DataParl' : le Parlement, pièce par pièce",
      description:
        typeof lien.og_description === "string" && lien.og_description
          ? lien.og_description
          : "Les équipes parlementaires en données ouvertes.",
      image: ogImage,
      url: "https://" + host + "/l/" + code,
      destination: lien.destination,
      imageAlt: typeof lien.og_image_alt === "string" && lien.og_image_alt ? lien.og_image_alt : undefined,
      largeur: typeof lien.og_largeur === "number" ? lien.og_largeur : undefined,
      hauteur: typeof lien.og_hauteur === "number" ? lien.og_hauteur : undefined,
    });
  }
  const u = new URL(req.url);
  await journaliserClic(code, req);
  let destination = lien.destination;
  const utm = (["utm_source", "utm_medium", "utm_campaign"] as const)
    .map((k) => [k, u.searchParams.get(k)] as const)
    .filter(([, v]) => v);
  if (utm.length) {
    const d = new URL(destination);
    for (const [k, v] of utm) d.searchParams.set(k, (v as string).slice(0, 120));
    destination = d.toString();
  }
  return NextResponse.redirect(destination, { status: 302, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" } });
}
