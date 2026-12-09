import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

const securityHeaders = [
  // HSTS : force HTTPS pendant 1 an, sous-domaines inclus.
  // "preload" volontairement omis pour l'instant (engageant, lent à annuler) :
  // à activer après validation sur hstspreload.org.
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  // CSP en mode effectif (audit ANSSI R14/R19, 31/10/2026) : la phase
  // Report-Only a servi de transition ; les violations sont désormais
  // collectées par /api/csp-rapport (visible dans les logs Vercel).
  // 'unsafe-inline' reste nécessaire pour les chargeurs GTM/Clarity/AdSense ;
  // retrait prévu avec les nonces middleware (étape 3).
  // Diffusion AdSense (correctif du 13/11/2026) : les domaines de diffusion
  // manquaient (aucune annonce ne pouvait être servie, même avec consentement) :
  // connect-src doit couvrir les requêtes d'annonces (pagead2, tpc,
  // doubleclick) et frame-src les SafeFrames Google (tpc.googlesyndication.com,
  // tous les doubleclick).
  { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://www.clarity.ms https://pagead2.googlesyndication.com https://*.doubleclick.net https://*.google.com https://cdn.applixir.com https://challenges.cloudflare.com https://www.gstatic.com https://scripts.clarity.ms; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self' https://challenges.cloudflare.com https://pagead2.googlesyndication.com https://tpc.googlesyndication.com https://*.doubleclick.net https://*.google.com https://*.supabase.co wss://*.supabase.co https://*.sentry.io https://*.google-analytics.com https://*.analytics.google.com https://*.clarity.ms https://cdn.applixir.com https://*.applixir.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://dataparl-auth.firebaseapp.com https://www.gstatic.com https://auth.dataparl.fr; frame-src https://challenges.cloudflare.com https://tpc.googlesyndication.com https://*.doubleclick.net https://cdn.applixir.com https://*.applixir.com https://dataparl-auth.firebaseapp.com https://auth.dataparl.fr https://accounts.google.com github.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests; report-uri /api/csp-rapport" },
];

const config: NextConfig = {
  // Cloudflare Workers : le SDK firebase-admin Node (gRPC + eval de modules externes
  // par le chargeur OpenNext) est remplacé par le shim REST dp-firebase-admin
  // (dep file:). L'alias ne s'active que quand la variable DEPLOY_CIBLE=cloudflare
  // est fournie par la CI (voir ci_secrets) : les builds Vercel et le typecheck
  // gardent le vrai SDK.
  ...(process.env.DEPLOY_CIBLE === "cloudflare"
    ? {
        turbopack: {
          resolveAlias: {
            "firebase-admin": "dp-firebase-admin",
            "firebase-admin/app": "dp-firebase-admin/app",
            "firebase-admin/auth": "dp-firebase-admin/auth",
            "firebase-admin/firestore": "dp-firebase-admin/firestore",
          },
        },
      }
    : {}),
  poweredByHeader: false,
  async redirects() {
    return [
      { source: "/gouvernement", destination: "/gouv", permanent: true },
      { source: "/gouvernement/:chemin*", destination: "/gouv/:chemin*", permanent: true },
      { source: "/collabs", destination: "/collab", permanent: true },
      { source: "/collaborateur", destination: "/collab", permanent: true },
      { source: "/collaborateurs", destination: "/collab", permanent: true },
      { source: "/equipes", destination: "/collab", permanent: true },
      // Alias tranché (pipeline, doutes.csv c7e93a1f5b2d8604) : l'ancienne
      // fiche « Robin Michel » (nom de la liste AN avant le 27/02/2026)
      // renvoie vers la fiche unifiée de Robin Chalendard.
      { source: "/collab/michel_robin86403d2d", destination: "/collab/chalendard_robin52a3079e", permanent: true },
      { source: "/espace-presse", destination: "/presse", permanent: true },
      { source: "/espace-presse/:chemin*", destination: "/presse/:chemin*", permanent: true },
      { source: "/vigiparl/methodologie", destination: "/vigiparl/methode", permanent: true },
      { source: "/mixiparl/methodologie", destination: "/mixiparl/methode", permanent: true },
      { source: "/parlementaires/:id/PAhistory", destination: "/parlementaires/:id/historique", permanent: true },
      { source: "/sheets/vigiparl/annual-chart", destination: "/sheets/vigiparl-annual-chart", permanent: true },
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

// Sentry : build instrumenté. Sans DSN dans l'environnement, l'init reste
// silencieuse côté runtime (voir instrumentation.ts) — pas besoin de désactiver ici.
export default withSentryConfig(config, { silent: true });
