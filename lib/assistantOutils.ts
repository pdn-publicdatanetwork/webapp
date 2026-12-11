import "server-only";
import { compteAffectations } from "./data";
import { rechercherSite } from "./rechercheSite";
import { statsElus, tauxTurnover } from "./stats";

// Outils du DataParl' Assistant (CDC, étape 03, première tranche) :
// lecture seule, aucun SQL arbitraire, exécution mutualisée avec les
// fonctions métier du site (moteur de recherche, statistiques VigiParl',
// compteurs de la page d'accueil). Le contrat de réponse de chaque outil
// suit le CDC : statut, donnees, nombre_resultats, perimetre,
// methodologie, sources, avertissements. Les résultats sont tronqués à
// 30 000 caractères comme l'ancien dpchat : un appel ne gonfle jamais le
// contexte du modèle au-delà du nécessaire.

export type SourceAssistant = { libelle: string; href: string };
export type OutilAssistant = { type: "function"; function: { name: string; description: string; parameters: Record<string, unknown> } };

const SOURCE_SITE: SourceAssistant = { libelle: "DataParl'", href: "https://www.dataparl.fr" };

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
      name: "effectifs_collaborateurs",
      description: "Nombre de collaborateurs parlementaires suivis par DataParl', par chambre (Assemblée nationale, Sénat, Parlement européen) et au total.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
];

// Exécute un outil côté serveur et renvoie le contenu passé au modèle
// ainsi que les sources à afficher dans l'interface (les mêmes que celles
// du contrat, jamais réinterprétées par le modèle).
export async function executerOutil(nom: string, argsJson: string): Promise<{ contenu: string; sources: SourceAssistant[] }> {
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
          taux_renouvellement_en_dixiemes: Math.round((x.taux ?? 0) * 1000) / 10,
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
    return { contenu: JSON.stringify({ statut: "erreur", message: "Outil inconnu." }), sources: [] };
  } catch {
    return { contenu: JSON.stringify({ statut: "erreur", message: "Outil indisponible pour le moment." }), sources: [] };
  }
}

const tronque = (s: string) => (s.length > 30_000 ? s.slice(0, 30_000) : s);
