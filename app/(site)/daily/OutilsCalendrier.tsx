"use client";

import { useRouter } from "next/navigation";

// Outils du calendrier du Daily : flèches de navigation par trois mois et
// sélecteurs de mois et d'année, bornés au premier mois d'archives (2015-01)
// et au mois courant. Le rendu des mois reste serveur (paramètre ?mois=).

const MOIS_LONGS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

export default function OutilsCalendrier({ reference, courant, premier }: { reference: string; courant: string; premier: string }) {
  const router = useRouter();
  const [annee, mois] = reference.split("-").map(Number);
  const borne = (cible: string) => (cible > courant ? courant : cible < premier ? premier : cible);
  const aller = (cibleBrute: string) => {
    const cible = borne(cibleBrute);
    if (cible !== reference) router.push("/daily?mois=" + cible);
  };
  const decale = (n: number) => {
    const d = new Date(Date.UTC(annee, mois - 1 + n, 1));
    aller(d.toISOString().slice(0, 7));
  };
  const premiereAnnee = Number(premier.slice(0, 4));
  const annees = Array.from({ length: Number(courant.slice(0, 4)) - premiereAnnee + 1 }, (_, i) => premiereAnnee + i);
  return (
    <div className="daily-outils">
      <button type="button" onClick={() => decale(-3)} disabled={reference <= premier} aria-label="Trois mois précédents">‹</button>
      <div>
        <select value={String(mois)} aria-label="Dernier mois affiché" onChange={(e) => aller(annee + "-" + e.target.value.padStart(2, "0"))}>
          {MOIS_LONGS.map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}
        </select>
        <select value={String(annee)} aria-label="Année" onChange={(e) => aller(e.target.value + "-" + String(mois).padStart(2, "0"))}>
          {annees.map((a) => <option key={a} value={String(a)}>{a}</option>)}
        </select>
      </div>
      <button type="button" onClick={() => decale(3)} disabled={reference >= courant} aria-label="Trois mois suivants">›</button>
    </div>
  );
}
