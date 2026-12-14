// État de déverrouillage partagé entre les instances d'une même coordonnée
// (carte latérale « Contacter » et onglet Contacts de la fiche parlementaire).
// La vérification Turnstile n'est demandée qu'une fois par coordonnée et par
// fenêtre d'autorisation : les autres instances de la page s'alignent, sans
// nouvelle vérification, dans les limites de l'autorisation serveur de 5
// minutes (cf. /api/coordonnees). Rien n'est persisté : cet état vit le temps
// de la page, en mémoire du navigateur, et n'est jamais écrit dans le HTML.

export const DUREE_AUTORISATION = 5 * 60 * 1000;

export type Devoilement = {
  /** Adresse e-mail révélée (coordonnée de type courriel), jamais pour un téléphone. */
  valeur?: string;
  /** Page source qui publie la coordonnée (mode redirection, téléphones). */
  url?: string;
  /** Fin de l'autorisation partagée (Date.now, en mémoire). */
  expire: number;
};

const devoiles = new Map<string, Devoilement>();
const abonnes = new Map<string, Set<() => void>>();

/** Déverrouillage en cours de validité pour une coordonnée, sinon null. */
export function devoilementActif(id: string): Devoilement | null {
  const d = devoiles.get(id);
  if (!d) return null;
  if (Date.now() > d.expire) {
    devoiles.delete(id);
    return null;
  }
  return d;
}

/** Publie un déverrouillage réussi : toutes les instances de la page s'alignent. */
export function publierDevoilement(id: string, resultat: { valeur?: string; url?: string }) {
  devoiles.set(id, { ...resultat, expire: Date.now() + DUREE_AUTORISATION });
  for (const rafraichir of abonnes.get(id) ?? []) rafraichir();
}

/** S'abonne aux déverrouillages d'une coordonnée ; retourne le désabonnement. */
export function abonnerDevoilement(id: string, rafraichir: () => void) {
  let abonnesId = abonnes.get(id);
  if (!abonnesId) {
    abonnesId = new Set();
    abonnes.set(id, abonnesId);
  }
  abonnesId.add(rafraichir);
  return () => {
    abonnesId.delete(rafraichir);
  };
}
