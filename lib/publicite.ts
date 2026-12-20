// Garde-fou commun au bandeau et aux emplacements. Aucun script publicitaire
// sur les sous-domaines de service, ni en dehors des sections éditoriales.
export function pageAvecPublicite(hote: string, chemin: string): boolean {
  if (!["www.dataparl.fr", "dataparl.fr"].includes(hote)) return false;
  const p = chemin.replace(/\/$/, "");
  if (/^\/(collab|parlementaires)\/[^/]+$/.test(p)) {
    return !["/collab/an", "/collab/senat", "/collab/pe", "/collab/liste", "/collab/parti", "/parlementaires/map"].includes(p);
  }
  if (p === "/groupe" || p === "/senatoriales2026" || p === "/vigiparl" || p === "/mixiparl") return true;
  return /^\/(vigiparl|mixiparl)\/[^/]+$/.test(p) &&
    !["/vigiparl/methode", "/vigiparl/timeline", "/mixiparl/methode", "/mixiparl/timeline", "/mixiparl/postulat"].includes(p);
}

export function publiciteAutorisee(parametresActifs: boolean, consentement: boolean | undefined, pageAutorisee: boolean): boolean {
  return parametresActifs && consentement === true && pageAutorisee;
}
