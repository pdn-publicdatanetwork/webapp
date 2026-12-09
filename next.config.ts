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
      // Renommages d'orthographe tranchés (pipeline, doutes.csv, cas memes_elus) :
      // les anciennes fiches (orthographe obsolète) renvoient vers la fiche unifiée.
      { source: "/collab/ajrouche_camille67bd3f94", destination: "/collab/ajrouche_fortin_camille0bb923f2", permanent: true },
      { source: "/collab/aldea_fourmont_malinia53d025f2", destination: "/collab/aldea_fourmont_malina952d320e", permanent: true },
      { source: "/collab/juliette_juliette6e727f77", destination: "/collab/allard_juliette13b887ff", permanent: true },
      { source: "/collab/aubert_brielle_mathias638cbe8e", destination: "/collab/aubert_brielle_mathis2e7f254a", permanent: true },
      { source: "/collab/barberis_mathieu60510d3b", destination: "/collab/barberis_matthieu206fa17f", permanent: true },
      { source: "/collab/baron_paul0ccb35ed", destination: "/collab/bardon_paul3d6ec8d9", permanent: true },
      { source: "/collab/battut_aurleien2dfb1271", destination: "/collab/battut_aurelienb83fdba1", permanent: true },
      { source: "/collab/fournier_melanie5a5073c0", destination: "/collab/beau_fournier_melaniec870698d", permanent: true },
      { source: "/collab/chahbi_inese9798f84", destination: "/collab/bouillon_chahbi_ines2a07924b", permanent: true },
      { source: "/collab/bousquet_pierre6ca60387", destination: "/collab/bousquet_pierre_olivier1ac19fba", permanent: true },
      { source: "/collab/bremond_caroline4c4be94a", destination: "/collab/bremond_forest_carolined1e59d8a", permanent: true },
      { source: "/collab/brikh_harrys82571ecf", destination: "/collab/brikh_harris94ff49fa", permanent: true },
      { source: "/collab/burnaud_galpin_vincentfb4529a8", destination: "/collab/burnand_galpin_vincent830713c5", permanent: true },
      { source: "/collab/bardot_carteron_michele18b41e0c", destination: "/collab/carteron_micheleff38f5e2", permanent: true },
      { source: "/collab/bardot_michelea00a22e3", destination: "/collab/carteron_micheleff38f5e2", permanent: true },
      { source: "/collab/chaix_morel_benjamin25addbbd", destination: "/collab/chaix_benjamina5f14b53", permanent: true },
      { source: "/collab/chambon_lepoldine131f22b4", destination: "/collab/chambon_leopoldine82d5ed51", permanent: true },
      { source: "/collab/gouble_chavane_audef0680198", destination: "/collab/chavane_audecca4cce9", permanent: true },
      { source: "/collab/chonville_nadia_marie_annie200bccd3", destination: "/collab/chonville_nadia1d42cf82", permanent: true },
      { source: "/collab/cornvevaux_remib00c95f8", destination: "/collab/cornevaux_remicdc5551a", permanent: true },
      { source: "/collab/creton_ferat_lucilee82fa2b3", destination: "/collab/creton_lucilecbab5da0", permanent: true },
      { source: "/collab/deloche_marie_joseph21bbd780", destination: "/collab/de_jorna_deloche_marie_joseph6e938792", permanent: true },
      { source: "/collab/le_lievre_de_la_moriniere_benoit466c40d8", destination: "/collab/de_la_moriniere_benoit7e6c5a25", permanent: true },
      { source: "/collab/marie_de_lassee_anthonydaaedffb", destination: "/collab/de_lassee_anthony370c49bd", permanent: true },
      { source: "/collab/de_choulot_adelaide51a22e6d", destination: "/collab/de_lavenne_de_choulot_adelaide32992123", permanent: true },
      { source: "/collab/de_maupeou_dableiges_de_monbail_segolenef4e02017", destination: "/collab/de_maupeou_segolene597466c8", permanent: true },
      { source: "/collab/de_mirochesdji_stephane5d1a78c4", destination: "/collab/de_miroschedji_stephanedbb651b0", permanent: true },
      { source: "/collab/deguara_noemief490e599", destination: "/collab/deguara_acquier_noemieb3db3ab6", permanent: true },
      { source: "/collab/demaert_cypriene179fa86", destination: "/collab/demaegdt_cyprien0910728b", permanent: true },
      { source: "/collab/dho_nathalie34c92762", destination: "/collab/dho_roques_nathaliecdc194ae", permanent: true },
      { source: "/collab/dagnin_victoriad6845345", destination: "/collab/dognin_victoriaff05651b", permanent: true },
      { source: "/collab/lougraida_dumas_myriam6ae23b21", destination: "/collab/dumas_myriam2c54820b", permanent: true },
      { source: "/collab/duquaire_aurelie_agathe965b1928", destination: "/collab/duquaire_aurelia_agathec5e4c2b2", permanent: true },
      { source: "/collab/marie_durieu_du_pradel_mathilde15d3a6a4", destination: "/collab/durieu_du_pradel_mathildebf1fada3", permanent: true },
      { source: "/collab/marie_durieu_dupradel_mathilde0212f51d", destination: "/collab/durieu_du_pradel_mathildebf1fada3", permanent: true },
      { source: "/collab/duteurtre_albane33bef23d", destination: "/collab/duteurtre_huard_albane1ec7435c", permanent: true },
      { source: "/collab/huard_albane99cfab95", destination: "/collab/duteurtre_huard_albane1ec7435c", permanent: true },
      { source: "/collab/esther_hervieu_esther4c29d615", destination: "/collab/esther_manon9a1a1f3a", permanent: true },
      { source: "/collab/esther_hervieu_manonce19ec50", destination: "/collab/esther_manon9a1a1f3a", permanent: true },
      { source: "/collab/hervieu_estherb845d477", destination: "/collab/esther_manon9a1a1f3a", permanent: true },
      { source: "/collab/faure_bonte_valentinee0757bf1", destination: "/collab/favre_bonte_valentine34f5294d", permanent: true },
      { source: "/collab/forgues_ariane7f31fd1b", destination: "/collab/forgues_enaud_arianeb69afcbb", permanent: true },
      { source: "/collab/fourtic_yseline1c757e6a", destination: "/collab/fourtic_dutarde_yseline971691be", permanent: true },
      { source: "/collab/fraysse_frederic88bdfd88", destination: "/collab/fraisse_fredericbaf52d8a", permanent: true },
      { source: "/collab/gagnebin_nasha3a4d3aed", destination: "/collab/gagnebin_weber_nasha799f1db7", permanent: true },
      { source: "/collab/georget_roxane2269b95a", destination: "/collab/georget_roxanne8f465a67", permanent: true },
      { source: "/collab/rival_nathalied698c7d6", destination: "/collab/gritti_rival_nathalie1ae6ab6e", permanent: true },
      { source: "/collab/hagobian_mazille_marjorie2ef45ba7", destination: "/collab/hagobian_marjorie457140e8", permanent: true },
      { source: "/collab/provost_isadora61e60910", destination: "/collab/hugo_provost_isadora867ad4ee", permanent: true },
      { source: "/collab/ibrahima_hanimaed4990d4", destination: "/collab/ibrahima_jouwaou_hanimaeb4bc0ce", permanent: true },
      { source: "/collab/ilhan_turkanc5753f94", destination: "/collab/ilhan_karakaya_turkan1022e57b", permanent: true },
      { source: "/collab/ilic_biljanaea1cd866", destination: "/collab/ilic_biliana3adbab08", permanent: true },
      { source: "/collab/imoula_leylad6d24293", destination: "/collab/imoula_layla507b109e", permanent: true },
      { source: "/collab/hinkel_issermann_vanessa823b2bb4", destination: "/collab/issermann_vanessaf9a4a750", permanent: true },
      { source: "/collab/jalton_mephon_murielleb4724417", destination: "/collab/jalton_murielleedd79099", permanent: true },
      { source: "/collab/janvrin_cosnard_thomasbf7228d1", destination: "/collab/janvrin_thomas76c8aa2a", permanent: true },
      { source: "/collab/mathieu_anne_gabrielle288467db", destination: "/collab/jouffrey_mathieu_anne_gabrielled4ad6d47", permanent: true },
      { source: "/collab/kamga_peka_jacques_calvincc99c335", destination: "/collab/kamga_peka_jacques15d15c9d", permanent: true },
      { source: "/collab/boudinet_lagarde_gautieraee16ae0", destination: "/collab/lagarde_gautiera4d5f6c3", permanent: true },
      { source: "/collab/laly_christelleaa551201", destination: "/collab/laly_duhaut_christelle9fbb9988", permanent: true },
      { source: "/collab/larher_yann_mahel01e62b9c", destination: "/collab/larher_yann_maeld5a76316", permanent: true },
      { source: "/collab/caure_le_graet_nicolasf3cf6177", destination: "/collab/le_graet_nicolas8eae3f96", permanent: true },
      { source: "/collab/gromil_joy0b71cecc", destination: "/collab/le_liboux_gromil_joy3ae80936", permanent: true },
      { source: "/collab/le_nabasque_ganachaud_lou486695fc", destination: "/collab/le_nabasque_lou746d777e", permanent: true },
      { source: "/collab/lle_ruyet_armelb0ac62bd", destination: "/collab/le_ruyet_armel02a807e6", permanent: true },
      { source: "/collab/levavasseur_audrey18fa6429", destination: "/collab/le_vavasseur_audrey28f8f3f3", permanent: true },
      { source: "/collab/leboulanger_mathis_anne8a088736", destination: "/collab/leboulanger_anne222b509b", permanent: true },
      { source: "/collab/leburgue_annef36ba4c5", destination: "/collab/leburgue_karababa_anne8bbb0e4f", permanent: true },
      { source: "/collab/leornardelli_juliena0ac81ff", destination: "/collab/leonardelli_julien3f73a745", permanent: true },
      { source: "/collab/lesueur_marielleb3b94578", destination: "/collab/lesueur_harielle57ad21be", permanent: true },
      { source: "/collab/lippmann_neubauer_martine464e2ca", destination: "/collab/lippmann_martinc04f8107", permanent: true },
      { source: "/collab/williatte_chantal11a6e748", destination: "/collab/louis_williatte_chantal09e72ed8", permanent: true },
      { source: "/collab/maligne_perruchot_isabelle7eb9920a", destination: "/collab/maligne_isabelle3264ad30", permanent: true },
      { source: "/collab/pigeat_valerie2eb6b73f", destination: "/collab/martinon_pigeat_valeriefaeda98f", permanent: true },
      { source: "/collab/madi_mdahoma_inayatc3ff9cbb", destination: "/collab/mdahoma_inayat24ab2c5f", permanent: true },
      { source: "/collab/messai_kiliend651bdff", destination: "/collab/messai_de_boissard_kilien6bd68f8a", permanent: true },
      { source: "/collab/hamed_said_camilia0a31e69a", destination: "/collab/mhamed_said_camilia495c9f08", permanent: true },
      { source: "/collab/milan_marie4bd258b6", destination: "/collab/milan_homolle_mariee412a74d", permanent: true },
      { source: "/collab/molere_rachel2519970f", destination: "/collab/molere_attal_rachela775b834", permanent: true },
      { source: "/collab/moreau_jules_marioa0b36a05", destination: "/collab/moreau_mario47558c28", permanent: true },
      { source: "/collab/moulinat_kergoat_sebastien61316c54", destination: "/collab/moulinat_sebastienfbca182d", permanent: true },
      { source: "/collab/noaillon_faille_geraldine808571f6", destination: "/collab/noaillon_geraldine02cf9630", permanent: true },
      { source: "/collab/mouioua_aziza9a94cb4b", destination: "/collab/nouioua_aziza22ede218", permanent: true },
      { source: "/collab/olgun_talayb82f0b66", destination: "/collab/olgun_tulay7b18facd", permanent: true },
      { source: "/collab/payen_jennyfer6d5690ec", destination: "/collab/payen_jenniferaeaca69c", permanent: true },
      { source: "/collab/petit_petit601ac9b1", destination: "/collab/petit_sandy20bcaae3", permanent: true },
      { source: "/collab/philpin_de_piepage_albaneebf2e8ef", destination: "/collab/philpin_de_piepape_albane4596f8d5", permanent: true },
      { source: "/collab/monteiro_pires_eliane09fa1040", destination: "/collab/pires_elianefd566751", permanent: true },
      { source: "/collab/planchou_claire_laurence2597e557", destination: "/collab/planchou_claire60085771", permanent: true },
      { source: "/collab/plescy_marquoin_celine05eef344", destination: "/collab/plescy_celine361e73a0", permanent: true },
      { source: "/collab/plouze_nonville_clement7ffa9b38", destination: "/collab/plouze_monville_clement468b5b80", permanent: true },
      { source: "/collab/pollet_lhote_lindy18a09ed3", destination: "/collab/pollet_lindy3b7b1d5e", permanent: true },
      { source: "/collab/poupard_stephanie9d20431c", destination: "/collab/poupard_de_keranflech_stephanie7b5e5741", permanent: true },
      { source: "/collab/rodinger_demilly_florencea4c11f11", destination: "/collab/rodinger_florencefe1ff555", permanent: true },
      { source: "/collab/scali_agazzini_sandrine35122c5f", destination: "/collab/scali_sandrine653b4bff", permanent: true },
      { source: "/collab/sellier_pascal_edith679c950f", destination: "/collab/sellier_edith94f5cfe7", permanent: true },
      { source: "/collab/siffert_servent_marcac6dbb2b", destination: "/collab/siffert_sirvent_marc223fceb2", permanent: true },
      { source: "/collab/alcaraz_alix769445cc", destination: "/collab/soler_alcaraz_alixb1f2cc11", permanent: true },
      { source: "/collab/spring_springf559fd2c", destination: "/collab/spring_marie32a6bf87", permanent: true },
      { source: "/collab/tantart_grosdidier_stephanie538d2201", destination: "/collab/tantart_stephanief08e31be", permanent: true },
      { source: "/collab/teke_nicole8956b4b2", destination: "/collab/teke_laurent_nicole059bf4c7", permanent: true },
      { source: "/collab/tholance_gloeser_claire3d99e769", destination: "/collab/tholance_clairee829db01", permanent: true },
      { source: "/collab/thuet_matihildeecc91dff", destination: "/collab/thuet_mathilded3e89e14", permanent: true },
      { source: "/collab/marie_claudine_francoise_vasselin_melanie82e608e8", destination: "/collab/vasselin_melanie86fd3476", permanent: true },
      { source: "/collab/vieira_lenen_camille_ghislaine_mariefa4fb06f", destination: "/collab/vieira_lenen_camille9f0b8c15", permanent: true },
      { source: "/collab/vilain_mookherjee_regine21620a51", destination: "/collab/vilain_regineae7cb783", permanent: true },
      { source: "/collab/vogel_andriend2f68561", destination: "/collab/vogel_adrien9c9f74c3", permanent: true },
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
