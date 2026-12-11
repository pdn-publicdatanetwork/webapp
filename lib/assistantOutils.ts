import "server-only";
import { compteAffectations, derniersMouvements } from "./data";
import { eluDepuisId, equipe, mouvementsElu, statsElu as statsUneEquipe } from "./elus";
import { rechercherSite } from "./rechercheSite";
import { groupesAvecComptes } from "./collectifsData";
import { hrefGroupe } from "./collectifs";
import { statsElus, tauxTurnover, tauxMixite, equipeEligible, partFemmes } from "./stats";

// Outils du DataParl' Assistant (CDC, étape 03, première tranche) :
// lecture seule, aucun SQL arbitraire, exécution mutualisée avec les
// fonctions métier du site (moteur de recherche, statistiques VigiParl',
// compteurs de la page d'accueil). Le contrat de réponse de chaque outil
// suit le CDC : statut, donnees, nombre_resultats, perimetre,
// methodologie, sources, avertissements. Les résultats sont tronqués à
// 30 000 caractères comme l'ancien dpchat : un appel ne gonfle jamais le
// contexte du modèle au-delà du nécessaire.

export type SourceAssistant = { libelle: string; href: string };
export type FicheAssistant = { nom: string; chambre: string; groupe: string | null; slug: string | null; lien: string };
export type EvenementChronologie = { date: string; type: string; collaborateur: string; fonction: string | null };
export type OutilAssistant = { type: "function"; function: { name: string; description: string; parameters: Record<string, unknown> } };

const SOURCE_SITE: SourceAssistant = { libelle: "DataParl'", href: "https://www.dataparl.fr" };

// Adresses électroniques institutionnelles reconstituées (arbitrage Théo du
// 12/12 : l'Assistant fournit le contact au format standard des chambres,
// uniquement quand le visiteur demande explicitement une adresse).
// Minuscules, sans accents ni cédille, tirets conservés pour les noms
// composés. Parlementaires : prenom.nom@assemblee-nationale.fr ou
// initiales du prénom puis nom@senat.fr. Collaborateurs Assemblée
// nationale : prenom.nom@clb-an.fr. Collaborateurs Sénat : initiales du
// prénom puis nom@clb.senat.fr (format du trombinoscope du Sénat).
// Parlement européen : assistants accrédités prenom.nom@europarl.europa.eu,
// assistants locaux prenom.nom@la.europarl.europa.eu, sinon aucune adresse.
// Ces adresses suivent le format institutionnel, elles ne sont pas
// vérifiées une par une.
function sansDiacritiques(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/œ/g, "oe").replace(/æ/g, "ae").toLowerCase();
}
// Nom au format messagerie : apostrophes supprimées, tirets d'origine
// conservés ; espaces accollées à l'Assemblée nationale et au Parlement
// européen, remplacées par des tirets au Sénat.
function nomMessagerie(s: string, chambre: string): string {
  const base = sansDiacritiques(s).replace(/['’]/g, "");
  if (chambre === "senat") return base.replace(/[^a-z-]+/g, "-").replace(/^-+|-+$/g, "");
  return base.replace(/[^a-z-]+/g, "").replace(/^-+|-+$/g, "");
}
function adresseInstitutionnelle(prenom: string, nom: string, chambre: string): string {
  const n = nomMessagerie(nom, chambre);
  if (!n) return "";
  if (chambre === "senat") {
    const initiales = sansDiacritiques(prenom).split(/[-\s]+/).filter(Boolean).map((m) => m[0]).join("");
    return initiales ? initiales + "." + n + "@senat.fr" : "";
  }
  if (chambre === "assemblee") {
    const p = nomMessagerie(prenom, chambre);
    return p ? p + "." + n + "@assemblee-nationale.fr" : "";
  }
  return "";
}
function adresseCollaborateur(prenom: string, nom: string, chambre: string, fonction: string | null): string {
  const p = nomMessagerie(prenom, chambre);
  const n = nomMessagerie(nom, chambre);
  if (!p || !n) return "";
  if (chambre === "assemblee") return p + "." + n + "@clb-an.fr";
  if (chambre === "senat") {
    const initiales = sansDiacritiques(prenom).split(/[-\s]+/).filter(Boolean).map((m) => m[0]).join("");
    return initiales ? initiales + "." + n + "@clb.senat.fr" : "";
  }
  if (chambre === "europarl") {
    const f = sansDiacritiques(fonction ?? "");
    if (f.includes("accredite")) return p + "." + n + "@europarl.europa.eu";
    if (f.includes("local")) return p + "." + n + "@la.europarl.europa.eu";
  }
  return "";
}

export const OUTILS_ASSISTANT: OutilAssistant[] = [
  {
    type: "function",
    function: {
      name: "rechercher_sur_dataparl",
      description: "Rechercher un parlementaire, un collaborateur parlementaire, un groupe, un parti, un département, une circonscription, une chambre ou une page du site dataparl.fr. Retourne les fiches trouvées avec leurs liens.",
      parameters: {
        type: "object",
        properties: {
          terme: { type: "string", description: "Nom ou début de nom (personne, groupe, parti, département, page)." },
        },
        required: ["terme"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "classement_renouvellement",
      description: "Classement des équipes de collaborateurs parlementaires par taux de renouvellement (turnover) sur les 12 derniers mois, produit VigiParl' de DataParl'. Retourne les équipes les plus renouvelées avec effectif, départs et taux, élus par élus.",
      parameters: {
        type: "object",
        properties: {
          chambre: { type: "string", enum: ["assemblee", "senat"], description: "Chambre à filtrer : assemblee (Assemblée nationale) ou senat (Sénat). Absent = les deux chambres." },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "classement_mixite",
      description: "Classement des équipes de collaborateurs parlementaires par taux de mixité (100 % à la parité femmes-hommes, 0 % pour une équipe d'un seul genre), produit MixiParl' de DataParl'. Retourne les équipes les moins mixtes avec effectif, nombre de femmes et d'hommes, part de femmes et taux de mixité.",
      parameters: {
        type: "object",
        properties: {
          chambre: { type: "string", enum: ["assemblee", "senat"], description: "Chambre à filtrer : assemblee (Assemblée nationale) ou senat (Sénat). Absent = les deux chambres." },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "mouvements_elu",
      description: "Derniers mouvements (arrivées, départs, transferts) des collaborateurs d'un parlementaire précis, avec l'effectif actuel de son équipe et son taux de renouvellement. À utiliser pour toute question sur les collaborateurs d'un élu nommé.",
      parameters: {
        type: "object",
        properties: {
          nom: { type: "string", description: "Nom du parlementaire (nom de famille, éventuellement précédé du prénom)." },
        },
        required: ["nom"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "derniers_mouvements",
      description: "Derniers mouvements de collaborateurs parlementaires publiés sur DataParl' (arrivées, départs, transferts), toutes chambres ou filtrés. À utiliser pour « les derniers mouvements », « les mouvements de la semaine », « qui a rejoint ou quitté une équipe récemment ».",
      parameters: {
        type: "object",
        properties: {
          chambre: { type: "string", enum: ["assemblee", "senat", "europarl"], description: "Chambre à filtrer : assemblee (Assemblée nationale), senat (Sénat), europarl (Parlement européen). Absent = les trois." },
          type: { type: "string", enum: ["arrivee", "depart", "transfert"], description: "Type de mouvement à filtrer. Absent = tous types." },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "composition_groupes",
      description: "Composition des groupes parlementaires : nombre d'élus par groupe et par chambre, avec le lien vers la fiche de chaque groupe. Répond aux questions sur la composition, les effectifs ou le poids des groupes.",
      parameters: {
        type: "object",
        properties: {
          chambre: { type: "string", enum: ["assemblee", "senat", "europarl"], description: "Chambre à filtrer. Absent = toutes chambres." },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "equipe_elu",
      description: "Membres actuels de l'équipe de collaborateurs d'un parlementaire précis, avec leurs fonctions, l'effectif actuel et le taux de renouvellement. À utiliser pour « les collaborateurs de X », « qui travaille pour X », l'équipe d'un élu nommé.",
      parameters: {
        type: "object",
        properties: {
          nom: { type: "string", description: "Nom du parlementaire (nom de famille, éventuellement précédé du prénom)." },
        },
        required: ["nom"],
      },
    },
  },
    {
    type: "function",
    function: {
      name: "effectifs_collaborateurs",
      description: "Nombre de collaborateurs parlementaires suivis par DataParl', par chambre (Assemblée nationale, Sénat, Parlement européen) et au total.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
];

// Exécute un outil côté serveur et renvoie le contenu passé au modèle
// ainsi que les sources à afficher dans l'interface (les mêmes que celles
// du contrat, jamais réinterprétées par le modèle).
export async function executerOutil(nom: string, argsJson: string): Promise<{ contenu: string; sources: SourceAssistant[]; fiche?: FicheAssistant; chronologie?: EvenementChronologie[]; detail?: string }> {
  let args: Record<string, unknown> = {};
  try { args = JSON.parse(argsJson || "{}") as Record<string, unknown>; } catch { args = {}; }
  try {
    if (nom === "rechercher_sur_dataparl") {
      const terme = typeof args.terme === "string" ? args.terme.trim().slice(0, 60) : "";
      const resultats = await rechercherSite(terme, 6);
      const contenu = JSON.stringify({
        statut: "ok",
        nombre_resultats: resultats.length,
        donnees: resultats.map((r) => ({ nom: r.libelle, detail: r.detail ?? null, categorie: r.groupe, lien: "https://www.dataparl.fr" + r.href })),
        perimetre: "Élus, collaborateurs, groupes, partis, départements, circonscriptions, chambres et pages du site.",
        methodologie: "Moteur de recherche interne de dataparl.fr, insensible aux accents.",
        sources: [SOURCE_SITE],
      });
      return { contenu: tronque(contenu), sources: [SOURCE_SITE] };
    }
    if (nom === "classement_renouvellement") {
      const chambre = args.chambre === "assemblee" || args.chambre === "senat" ? args.chambre : null;
      const lignes = (await statsElus()).filter((r) => r.chambre !== "europarl" && (!chambre || r.chambre === chambre));
      const trie = lignes
        .map((r) => ({ r, taux: tauxTurnover(r) }))
        .filter((x) => x.taux !== null)
        .sort((a, b) => (b.taux ?? 0) - (a.taux ?? 0))
        .slice(0, 10);
      const contenu = JSON.stringify({
        statut: "ok",
        nombre_resultats: trie.length,
        donnees: trie.map((x) => ({
          parlementaire: x.r.elu_nom,
          chambre: x.r.chambre === "assemblee" ? "Assemblée nationale" : "Sénat",
          groupe: x.r.elu_groupe,
          effectif_equipe: x.r.effectif,
          departs_12_mois: x.r.departs_12m,
          arrivees_12_mois: x.r.arrivees_12m,
          taux_renouvellement_pct: Math.round((x.taux ?? 0) * 10_000) / 100,
          lien: "https://www.dataparl.fr/parlementaires/" + encodeURIComponent(x.r.elu_id),
        })),
        perimetre: chambre
          ? "Équipes des parlementaires de " + (chambre === "assemblee" ? "l'Assemblée nationale" : "du Sénat") + ", 12 derniers mois."
          : "Équipes des parlementaires de l'Assemblée nationale et du Sénat, 12 derniers mois.",
        methodologie: "Taux de renouvellement VigiParl' : départs sur 12 mois rapportés à l'effectif moyen de l'équipe (moyenne entre l'effectif d'il y a un an et l'effectif actuel).",
        avertissements: [
          "Le taux est sensible à la taille de l'équipe : une petite équipe peut afficher un taux élevé avec peu de départs (l'effectif est fourni pour nuancer).",
          "Un départ est un fait daté dans les données, ni un licenciement ni une démission.",
        ],
        sources: [{ libelle: "VigiParl'", href: "https://www.dataparl.fr/vigiparl" }],
      });
      return { contenu: tronque(contenu), sources: [{ libelle: "VigiParl'", href: "https://www.dataparl.fr/vigiparl" }] };
    }
    if (nom === "classement_mixite") {
      const chambre = args.chambre === "assemblee" || args.chambre === "senat" ? args.chambre : null;
      const lignes = (await statsElus()).filter((r) => r.chambre !== "europarl" && (!chambre || r.chambre === chambre));
      const trie = lignes
        .filter(equipeEligible)
        .map((r) => ({ r, taux: tauxMixite(r) }))
        .filter((x) => x.taux !== null)
        .sort((a, b) => (a.taux ?? 0) - (b.taux ?? 0))
        .slice(0, 10);
      const contenu = JSON.stringify({
        statut: "ok",
        nombre_resultats: trie.length,
        donnees: trie.map((x) => ({
          parlementaire: x.r.elu_nom,
          chambre: x.r.chambre === "assemblee" ? "Assemblée nationale" : "Sénat",
          groupe: x.r.elu_groupe,
          effectif_equipe: x.r.femmes + x.r.hommes,
          femmes: x.r.femmes,
          hommes: x.r.hommes,
          part_femmes_pct: Math.round((partFemmes(x.r) ?? 0) * 10_000) / 100,
          taux_mixite_pct: Math.round((x.taux ?? 0) * 10_000) / 100,
          lien: "https://www.dataparl.fr/parlementaires/" + encodeURIComponent(x.r.elu_id),
        })),
        perimetre: chambre
          ? "Équipes des parlementaires de " + (chambre === "assemblee" ? "l'Assemblée nationale" : "du Sénat") + ", 2 membres ou plus, toutes de genre déterminé."
          : "Équipes des parlementaires de l'Assemblée nationale et du Sénat, 2 membres ou plus, toutes de genre déterminé.",
        methodologie: "Taux de mixité MixiParl' : 1 − |2 × part de femmes − 1|, 100 % à la parité, 0 % pour une équipe d'un seul genre.",
        avertissements: [
          "Les équipes d'une seule personne et celles comptant un membre de genre indéterminé sont exclues des indicateurs.",
          "Le taux est sensible à la taille de l'équipe : une équipe de 2 personnes non mixte affiche 0 %.",
        ],
        sources: [{ libelle: "MixiParl'", href: "https://www.dataparl.fr/mixiparl" }],
      });
      return { contenu: tronque(contenu), sources: [{ libelle: "MixiParl'", href: "https://www.dataparl.fr/mixiparl" }] };
    }
    if (nom === "mouvements_elu") {
      const nomRecherche = typeof args.nom === "string" ? args.nom.trim().slice(0, 60) : "";
      if (!nomRecherche) return { contenu: JSON.stringify({ statut: "erreur", message: "Nom du parlementaire manquant." }), sources: [] };
      const resultats = await rechercherSite(nomRecherche, 5);
      const fiche = resultats.find((r) => r.groupe === "Élus" && r.href.startsWith("/parlementaires/"));
      if (!fiche) {
        return {
          contenu: JSON.stringify({
            statut: "aucun_resultat",
            message: "Aucun parlementaire trouvé pour ce nom.",
            perimetre: "Parlementaires de l'Assemblée nationale, du Sénat et du Parlement européen.",
            methodologie: "Résolution du nom par le moteur de recherche interne de dataparl.fr.",
          }),
          sources: [],
        };
      }
      const elu = await eluDepuisId(decodeURIComponent(fiche.href.split("/").pop() ?? ""));
      if (!elu) return { contenu: JSON.stringify({ statut: "erreur", message: "Parlementaire introuvable." }), sources: [] };
      const morceaux = elu.nom.split(" ");
      const emailElu = adresseInstitutionnelle(morceaux.shift() ?? "", morceaux.join(" "), elu.chambre);
      const mouvements = await mouvementsElu(elu, 8);
      const stats = await statsUneEquipe(elu);
      const taux = stats ? tauxTurnover(stats) : null;
      const lien = "https://www.dataparl.fr/parlementaires/" + encodeURIComponent(elu.id);
      const contenu = JSON.stringify({
        statut: "ok",
        nombre_resultats: mouvements.length,
        donnees: mouvements.map((m) => ({
          date: m.date_event,
          type: m.type === "arrivee" ? "arrivée" : m.type === "depart" ? "départ" : "transfert",
          collaborateur: (m.collab_prenom + " " + m.collab_nom).trim(),
          fonction: m.fonction,
          contexte: m.contexte,
        })),
        parlementaire: elu.nom,
        chambre: elu.chambre === "assemblee" ? "Assemblée nationale" : elu.chambre === "senat" ? "Sénat" : "Parlement européen",
        groupe: elu.groupe,
        adresse_institutionnelle: emailElu || null,
        effectif_actuel: stats?.effectif ?? null,
        departs_12_mois: stats?.departs_12m ?? null,
        taux_renouvellement_pct: taux === null ? null : Math.round(taux * 10_000) / 100,
        perimetre: "Derniers mouvements de collaborateurs de l'équipe de ce parlementaire (8 au maximum).",
        methodologie: "Mouvements datés des données DataParl' : un mouvement n'est ni un licenciement ni une démission.",
        sources: [{ libelle: "Fiche de " + elu.nom, href: lien }],
      });
      return {
        contenu: tronque(contenu),
        sources: [{ libelle: "Fiche de " + elu.nom, href: lien }],
        fiche: { nom: elu.nom, chambre: elu.chambre, groupe: elu.groupe ?? null, slug: fiche.valeur.startsWith("elu:") ? fiche.valeur.slice(4) : null, lien },
        chronologie: mouvements.map((m) => ({ date: m.date_event, type: m.type === "arrivee" ? "arrivée" : m.type === "depart" ? "départ" : "transfert", collaborateur: (m.collab_prenom + " " + m.collab_nom).trim(), fonction: m.fonction || null })),
      };
    }
        if (nom === "effectifs_collaborateurs") {
      const c = await compteAffectations();
      const an = c.assemblee ?? 0;
      const sn = c.senat ?? 0;
      const pe = c.europarl ?? 0;
      const contenu = JSON.stringify({
        statut: "ok",
        nombre_resultats: 3,
        donnees: { assemblee_nationale: an, senat: sn, parlement_europeen: pe, total: an + sn + pe },
        perimetre: "Collaborateurs parlementaires suivis par le site, personnes en poste ou l'ayant été.",
        methodologie: "Compteur d'affectations de la page d'accueil. Au Parlement européen, seules les personnes sont comptées, pas les sociétés.",
        sources: [SOURCE_SITE],
      });
      return { contenu: tronque(contenu), sources: [SOURCE_SITE] };
    }
    if (nom === "derniers_mouvements") {
      const chambre = args.chambre === "assemblee" || args.chambre === "senat" || args.chambre === "europarl" ? args.chambre : null;
      const type = args.type === "arrivee" || args.type === "depart" || args.type === "transfert" ? args.type : null;
      const base = await derniersMouvements(type ? 60 : 12, chambre ?? undefined);
      const lignes = (type ? base.filter((m) => m.type === type) : base).slice(0, 12);
      const nomChambre = (c: string) => (c === "assemblee" ? "Assemblée nationale" : c === "senat" ? "Sénat" : "Parlement européen");
      const contenu = JSON.stringify({
        statut: "ok",
        nombre_resultats: lignes.length,
        donnees: lignes.map((m) => ({
          date: m.date_event,
          type: m.type === "arrivee" ? "arrivée" : m.type === "depart" ? "départ" : "transfert",
          collaborateur: (m.collab_prenom + " " + m.collab_nom).trim(),
          parlementaire: m.elu_nom,
          groupe: m.elu_groupe,
          chambre: nomChambre(m.chambre),
          fonction: m.fonction,
        })),
        perimetre: (chambre ? "12 derniers mouvements publiés au " + nomChambre(chambre) : "12 derniers mouvements publiés, toutes chambres.") + (type ? " Type " + type + "." : ""),
        methodologie: "Mouvements datés issus des sources publiques et du suivi DataParl', les plus récents d'abord. Un mouvement n'est ni un licenciement ni une démission.",
        sources: [{ libelle: "Mouvements", href: "https://www.dataparl.fr/mouvements" }],
      });
      return { contenu: tronque(contenu), sources: [{ libelle: "Mouvements", href: "https://www.dataparl.fr/mouvements" }] };
    }
    if (nom === "composition_groupes") {
      const chambre = args.chambre === "assemblee" || args.chambre === "senat" || args.chambre === "europarl" ? args.chambre : null;
      const groupes = (await groupesAvecComptes()).filter((g) => !chambre || g.chambre === chambre);
      const nomChambre = (c: string) => (c === "assemblee" ? "Assemblée nationale" : c === "senat" ? "Sénat" : "Parlement européen");
      const contenu = JSON.stringify({
        statut: "ok",
        nombre_resultats: groupes.length,
        donnees: groupes.map((g) => ({
          chambre: nomChambre(g.chambre),
          sigle: g.groupe,
          libelle: g.groupe_libelle,
          elus: g.elus,
          lien: "https://www.dataparl.fr" + hrefGroupe(g.chambre, g.groupe),
        })),
        perimetre: chambre
          ? "Groupes parlementaires de " + nomChambre(chambre) + ", fiches actives uniquement."
          : "Groupes parlementaires de toutes les chambres, fiches actives uniquement.",
        methodologie: "Comptage des parlementaires actifs par groupe et par chambre, depuis les fiches publiées.",
        sources: [SOURCE_SITE],
      });
      return { contenu: tronque(contenu), sources: [SOURCE_SITE] };
    }
    if (nom === "equipe_elu") {
      const nomRecherche = typeof args.nom === "string" ? args.nom.trim().slice(0, 60) : "";
      if (!nomRecherche) return { contenu: JSON.stringify({ statut: "erreur", message: "Nom du parlementaire manquant." }), sources: [] };
      const resultats = await rechercherSite(nomRecherche, 5);
      const fiche = resultats.find((r) => r.groupe === "Élus" && r.href.startsWith("/parlementaires/"));
      if (!fiche) {
        return {
          contenu: JSON.stringify({
            statut: "aucun_resultat",
            message: "Aucun parlementaire trouvé pour ce nom.",
            perimetre: "Parlementaires de l'Assemblée nationale, du Sénat et du Parlement européen.",
            methodologie: "Résolution du nom par le moteur de recherche interne de dataparl.fr.",
          }),
          sources: [],
        };
      }
      const elu = await eluDepuisId(decodeURIComponent(fiche.href.split("/").pop() ?? ""));
      if (!elu) return { contenu: JSON.stringify({ statut: "erreur", message: "Parlementaire introuvable." }), sources: [] };
      const morceaux = elu.nom.split(" ");
      const emailElu = adresseInstitutionnelle(morceaux.shift() ?? "", morceaux.join(" "), elu.chambre);
      const membres = await equipe(elu).catch(() => []);
      const stats = await statsUneEquipe(elu);
      const taux = stats ? tauxTurnover(stats) : null;
      const lien = "https://www.dataparl.fr/parlementaires/" + encodeURIComponent(elu.id);
      const contenu = JSON.stringify({
        statut: "ok",
        nombre_resultats: membres.length,
        donnees: membres.map((m) => ({
          collaborateur: (m.collab_prenom + " " + m.collab_nom).trim(),
          fonction: m.fonction || "Collaborateur",
          adresse_institutionnelle: adresseCollaborateur(m.collab_prenom, m.collab_nom, elu.chambre, m.fonction) || null,
        })),
        parlementaire: elu.nom,
        chambre: elu.chambre === "assemblee" ? "Assemblée nationale" : elu.chambre === "senat" ? "Sénat" : "Parlement européen",
        groupe: elu.groupe,
        adresse_institutionnelle: emailElu || null,
        effectif_actuel: membres.length,
        departs_12_mois: stats?.departs_12m ?? null,
        taux_renouvellement_pct: taux === null ? null : Math.round(taux * 10_000) / 100,
        perimetre: "Collaborateurs actuels de l'équipe de ce parlementaire (fiches publiées).",
        methodologie: "Affectations en cours dans les données DataParl' ; les personnes retirées de la publication apparaissent anonymisées.",
        sources: [{ libelle: "Fiche de " + elu.nom, href: lien }],
      });
      return {
        contenu: tronque(contenu),
        sources: [{ libelle: "Fiche de " + elu.nom, href: lien }],
        fiche: { nom: elu.nom, chambre: elu.chambre, groupe: elu.groupe ?? null, slug: fiche.valeur.startsWith("elu:") ? fiche.valeur.slice(4) : null, lien },
      };
    }
    return { contenu: JSON.stringify({ statut: "erreur", message: "Outil inconnu." }), sources: [] };
  } catch (e) {
    // La cause de l'échec remonte à la route pour le journal (detail_erreur,
    // suivi admin) : elle ne part JAMAIS au modèle ni au client.
    return { contenu: JSON.stringify({ statut: "erreur", message: "Outil indisponible pour le moment." }), sources: [], detail: (e instanceof Error ? e.message : String(e)).slice(0, 150) };
  }
}

const tronque = (s: string) => (s.length > 30_000 ? s.slice(0, 30_000) : s);
