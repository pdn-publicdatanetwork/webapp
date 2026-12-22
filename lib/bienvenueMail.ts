import "server-only";
import { SITE_URL } from "./env";
import { expedier } from "./mail";
import { baseServices } from "./communicationD1";
import { copieSlack, SLACK_MAINTENANCE } from "./slack";

// Mail de bienvenue (template validé le 23/10/2026), depuis
// bienvenue@dataparl.fr : jamais d'adresse personnelle comme expéditeur
// (règle absolue). Envoyé une seule fois par compte, à la création, depuis
// la route de consentement des CGU (appelée au moment de l'inscription).
//
// Stabilisation V5 (22/12/2026) : plus aucune dépendance Supabase. La lecture
// du compte (getUserById) et le verrou (tables emails / bienvenues_envoyees
// du projet auth) dépendaient du REST Supabase de l'organisation, en erreur
// 402 depuis le 11/12 : l'ancienne implémentation échouait en silence et
// aucun mail de bienvenue n'est parti pendant 11 jours. Le verrou vit
// désormais dans la base D1 dataparl-services (table bienvenues_envoyees,
// scripts/bienvenues-envoyees-d1.sql) et la route appelante transmet
// directement l'adresse et le prénom.
//
// Best-effort ne veut jamais dire invisible (retour du 22/12 au soir) : le
// flux de l'inscription n'est jamais bloqué, mais tout échec est journalisé
// (logs du Worker) et signalé sur le canal de supervision Slack.

export const FROM_BIENVENUE = "bienvenue@dataparl.fr";

const LIENS = {
  compte: `${SITE_URL}/mon-compte`,
  alertes: `${SITE_URL}/alertes`,
  telegram: "https://t.me/dataparl_daily",
  vigiparl: "https://vigiparl.fr",
  mixiparl: "https://mixiparl.fr",
  senatoriales: `${SITE_URL}/senatoriales2026`,
  contact: `${SITE_URL}/contact`,
  securite: `${SITE_URL}/mon-compte/securite`,
};

function corps(prenom: string): { html: string; text: string } {
  const bonjourHtml = prenom ? `Bonjour ${prenom},` : "Bonjour,";
  const html = [
    `<p style="margin:0 0 16px">${bonjourHtml}</p>`,
    "<p style=\"margin:0 0 16px\">Ton compte DataParl' est prêt : bienvenue ! Depuis ton espace, tu peux rechercher et suivre les élus et leurs collaborateurs, lancer des téléchargements et régler tes alertes.</p>",
    `<p style="margin:24px 0"><a href="${LIENS.compte}" style="display:inline-block;background:#0F172A;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:13px 24px;border-radius:8px">Accéder à mon espace</a></p>`,
    "<p style=\"margin:0 0 8px\"><strong>Pour bien démarrer :</strong></p>",
    "<ul style=\"margin:0 0 16px;padding-left:22px\">",
    `<li style="margin-bottom:6px">Des alertes quotidiennes sur les mouvements qui t'intéressent : <a href="${LIENS.alertes}" style="color:#164DFF">dataparl.fr/alertes</a></li>`,
    `<li style="margin-bottom:6px">Le canal Telegram pour la revue de presse parlementaire : <a href="${LIENS.telegram}" style="color:#164DFF">t.me/dataparl_daily</a></li>`,
    `<li style="margin-bottom:6px">Les indices Vigiparl (<a href="${LIENS.vigiparl}" style="color:#164DFF">vigiparl.fr</a>) et Mixiparl (<a href="${LIENS.mixiparl}" style="color:#164DFF">mixiparl.fr</a>)</li>`,
    `<li style="margin-bottom:6px">Les Sénatoriales 2026 : <a href="${LIENS.senatoriales}" style="color:#164DFF">dataparl.fr/senatoriales2026</a></li>`,
    "</ul>",
    "<p style=\"margin:0 0 16px\">Pense aussi à faire le tour de tes réglages de sécurité : mot de passe, validation en deux étapes, méthodes de connexion, le tout depuis « Mon compte ».</p>",
    "<p style=\"margin:24px 0 0;color:#475569\">L'équipe DataParl' — Le Parlement, pièce par pièce.</p>",
  ].join("\n");
  const text = [
    `${bonjourHtml}`,
    "",
    "Ton compte DataParl' est prêt : bienvenue ! Depuis ton espace, tu peux rechercher et suivre les élus et leurs collaborateurs, lancer des téléchargements et régler tes alertes.",
    "",
    `Accéder à mon espace : ${LIENS.compte}`,
    "",
    "Pour bien démarrer :",
    `- Des alertes quotidiennes : ${LIENS.alertes}`,
    `- Canal Telegram : ${LIENS.telegram}`,
    `- Indices Vigiparl (${LIENS.vigiparl}) et Mixiparl (${LIENS.mixiparl})`,
    `- Sénatoriales 2026 : ${LIENS.senatoriales}`,
    "",
    "Pense aussi à faire le tour de tes réglages de sécurité : mot de passe, validation en deux étapes, méthodes de connexion, depuis « Mon compte ».",
    "",
    "L'équipe DataParl' — Le Parlement, pièce par pièce.",
  ].join("\n");
  return { html, text };
}

// Anti-doublon absolu : le mail de bienvenue n'est jamais renvoyé à la même
// adresse, même en cas d'appels concurrents (retries après erreur 500 de
// l'API auth, incident du 03/11/2026 : trois requêtes voyaient chacune
// « 0 mail » et partaient trois fois). La clé primaire sur l'adresse ne
// laisse gagner qu'un seul INSERT OR IGNORE : les perdants voient
// meta.changes à 0 et s'arrêtent là.
//
// Scénarios couverts (revue du 22/12) :
// - envoi en double concurrent : un seul gagne le verrou, les autres s'arrêtent ;
// - nouvelle tentative après échec : le verrou est relâché (DELETE), le
//   prochain appel repart de zéro ;
// - échec d'envoi ou de verrou : l'inscription continue, l'anomalie est
//   journalisée et signalée sur le canal de supervision ;
// - Worker interrompu entre le verrou et l'envoi : le verrou reste posé sans
//   mail parti ; cas résiduel à faible fréquence, détectable par l'écart
//   comptes récents / bienvenues récentes (couvert par l'audit post-merge).
export async function envoyerBienvenue(email: string, prenom: string): Promise<void> {
  let scenario = "verrou";
  try {
    const adresse = email.trim().toLowerCase();
    if (!adresse) return;
    const d1 = await baseServices();
    const r = await d1
      .prepare("INSERT OR IGNORE INTO bienvenues_envoyees (email) VALUES (?)")
      .bind(adresse)
      .all();
    const pris = (((r as unknown as { meta?: { changes?: number } }).meta?.changes ?? 0) > 0);
    if (!pris) return;
    scenario = "envoi";
    const p = prenom.trim();
    const c = corps(p ? p.charAt(0).toUpperCase() + p.slice(1) : "");
    try {
      await expedier({
        to: [adresse],
        from: FROM_BIENVENUE,
        nomExpediteur: "L'équipe DataParl'",
        subject: "Bienvenue sur DataParl' 👋",
        titre: "Bienvenue sur DataParl'",
        corpsHtml: c.html,
        text: c.text,
        pied: `Tu reçois ce message parce qu'un compte vient d'être créé avec ton adresse. Une question ? <a href="${LIENS.contact}" style="color:#4A5670">Écris-nous</a>.`,
        type: "transactionnel",
      });
    } catch (e) {
      // Échec d'envoi : relâcher le verrou pour permettre un renvoi lors
      // d'une éventuelle nouvelle tentative.
      await d1.prepare("DELETE FROM bienvenues_envoyees WHERE email = ?").bind(adresse).all();
      throw e;
    }
  } catch (e) {
    console.error("bienvenue : échec " + scenario, String(e).slice(0, 300));
    // Signal visible vers le canal de supervision (copie elle-même
    // best-effort, jamais bloquante).
    await copieSlack(SLACK_MAINTENANCE, {
      subject: scenario === "envoi" ? "Anomalie : mail de bienvenue non parti" : "Anomalie : verrou de bienvenue inaccessible",
      titre: "Anomalie bienvenue",
      corpsHtml:
        scenario === "envoi"
          ? "<p>Échec d'envoi du mail de bienvenue. Le verrou a été relâché : une nouvelle tentative repartira de zéro.</p>"
          : "<p>La table de verrou bienvenues_envoyees est inaccessible : aucun mail de bienvenue ne peut partir.</p>",
      text:
        "Échec (" + scenario + ") du mail de bienvenue. Détail : " + String(e).slice(0, 300),
    });
  }
}
