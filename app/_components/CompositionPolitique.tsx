successfully downloaded text file (SHA: a41be23c581335db34e6ae5abfa328766267ea47)
"use client";
// Composition politique d'un organe : deux représentations au choix,
// hémicycle statistique (SVG, sans correspondance avec le placement réel des
// parlementaires) et liste par groupe. La sélection d'un groupe mène aux
// membres filtrés (?groupe=SIGLE#membres). Les sièges sont posés de gauche à
// droite selon la famille politique du groupe (lib/familles), comme la
// lecture intuitive d'un hémicycle ; le survol d'un siège, d'une ligne ou
// d'une légende met le groupe en évidence, avec l'effectif et la part.
import { useState } from "react";
import { FAMILLES, familleDe } from "@/lib/familles";

export type GroupePolitique = { sigle: string; libelle: string; n: number; couleur: string };

// Ordre de lecture gauche → droite : rang de la famille politique dans
// FAMILLES (déjà ordonnée de la gauche vers la droite), puis effectif
// décroissant. Les groupes inconnus du référentiel passent après les
// familles identifiées, les non-inscrits ferment la courbe.
function ordrePolitique(chambre: string, groupes: GroupePolitique[]): GroupePolitique[] {
  const rang = (g: GroupePolitique) => {
    const f = familleDe(chambre, g.sigle);
    return f ? FAMILLES.indexOf(f) : FAMILLES.length;
  };
  return [...groupes].sort((a, b) => rang(a) - rang(b) || b.n - a.n);
}

// Place `n` sièges sur des demi-anneaux concentriques, remplis de gauche à
// droite (tri par angle décroissant, puis par rayon) comme un hémicycle.
// Chaque place porte son angle et son rayon ; les coordonnées sont calculées
// au rendu (le centre dépend du rayon maximal).
function sieges(n: number): { a: number; r: number }[] {
  const r0 = 53, dr = 24;
  if (n <= 9) {
    const cap = Math.max(n, 2);
    const r = r0 + dr;
    return Array.from({ length: n }, (_, i) => ({ a: Math.PI - (i * Math.PI) / (cap - 1), r }));
  }
  const capacites: number[] = [];
  let total = 0, c = 9;
  while (total < n) { capacites.push(c); total += c; c += 3; }
  const pos = capacites.flatMap((cap, ri) => {
    const r = r0 + ri * dr;
    return Array.from({ length: cap }, (_, i) => ({ a: Math.PI - (i * Math.PI) / (cap - 1), r }));
  });
  pos.sort((p, q) => q.a - p.a || p.r - q.r);
  return pos.slice(0, n);
}

export default function CompositionPolitique({
  groupes, total, chambre, prefixeLien,
}: { groupes: GroupePolitique[]; total: number; chambre: string; prefixeLien: string }) {
  const [mode, setMode] = useState<"hemicycle" | "liste">("hemicycle");
  const [selection, setSelection] = useState("");
  const [survol, setSurvol] = useState("");

  // Sièges : les groupes sont posés de gauche à droite selon leur famille
  // politique ; sieges() remplit les places en partant du bord gauche.
  const ordonnes = ordrePolitique(chambre, groupes);
  const etiquettes: string[] = [];
  for (const g of ordonnes) for (let i = 0; i < g.n; i++) etiquettes.push(g.sigle);
  const info = (s: string) => groupes.find((g) => g.sigle === s) ?? null;
  const sel = selection ? info(selection) : null;
  const accent = selection || survol;
  const survole = survol ? info(survol) : null;

  const places = sieges(etiquettes.length);
  const rMax = places.length ? Math.max(...places.map((p) => p.r)) : 53;
  const cx = rMax + 14;
  const baseY = rMax + 30;
  const rayonSiege = total > 120 ? 5.4 : total > 60 ? 7 : 8;

  return (
    <div className="composition-politique">
      <div className="seg-vue" role="group" aria-label="Vue du graphique">
        <button type="button" aria-pressed={mode === "hemicycle"} onClick={() => setMode("hemicycle")}>Hémicycle</button>
        <button type="button" aria-pressed={mode === "liste"} onClick={() => setMode("liste")}>Liste</button>
      </div>

      {mode === "hemicycle" ? (
        <div className="aire-hemicycle">
          <svg
            viewBox={`0 0 ${2 * (rMax + 14)} ${rMax + 44}`}
            role="img"
            aria-label={`Répartition statistique de ${total} sièges par groupe`}
          >
            {places.map((p, i) => {
              const s = etiquettes[i] ?? "";
              const g = info(s);
              const c = g?.couleur ?? "var(--muted)";
              const x = cx + Math.cos(p.a) * p.r;
              const y = baseY - Math.sin(p.a) * p.r;
              return (
                <circle
                  key={i} cx={x} cy={y} r={rayonSiege} fill={c}
                  opacity={!accent || accent === s ? 1 : 0.15}
                  className={`siege-commission${accent === s ? " siege-accent" : ""}`}
                  onClick={() => setSelection(selection === s ? "" : s)}
                  onMouseEnter={() => setSurvol(s)}
                  onMouseLeave={() => setSurvol("")}
                >
                  <title>{g ? `${g.libelle} : ${g.n} membre${g.n > 1 ? "s" : ""} (${total ? Math.round((g.n / total) * 100) : 0} % de la commission)` : s}</title>
                </circle>
              );
            })}
            <text x={cx} y={baseY - 18} textAnchor="middle" className="hemicycle-nombre">
              {sel ? sel.n : survole && !sel ? survole.n : total}
            </text>
            <text x={cx} y={baseY - 2} textAnchor="middle" className="hemicycle-libelle">
              {sel ? sel.sigle : survole && !sel ? survole.sigle : "membres"}
            </text>
          </svg>
        </div>
      ) : (
        <div className="lignes-groupes">
          {groupes.map((g) => (
            <button
              key={g.sigle} type="button"
              className="ligne-groupe" title={g.libelle}
              style={{ ["--c" as string]: g.couleur }}
              aria-pressed={selection === g.sigle}
              onClick={() => setSelection(selection === g.sigle ? "" : g.sigle)}
              onMouseEnter={() => setSurvol(g.sigle)}
              onMouseLeave={() => setSurvol("")}
              onFocus={() => setSurvol(g.sigle)}
              onBlur={() => setSurvol("")}
            >
              <strong><i className="point" aria-hidden="true" />{g.sigle}</strong>
              <span className="jauge" aria-hidden="true"><i style={{ width: `${groupes[0]?.n ? (g.n / groupes[0].n) * 100 : 0}%` }} /></span>
              <span className="num">{g.n}</span>
              <span className="num meta">{total ? Math.round((g.n / total) * 100) : 0} %</span>
            </button>
          ))}
        </div>
      )}

      <div className="legende-groupes">
        {groupes.map((g) => (
          <button
            key={g.sigle} type="button" title={g.libelle}
            aria-pressed={selection === g.sigle}
            style={{ ["--c" as string]: g.couleur }}
            onClick={() => setSelection(selection === g.sigle ? "" : g.sigle)}
            onMouseEnter={() => setSurvol(g.sigle)}
            onMouseLeave={() => setSurvol("")}
            onFocus={() => setSurvol(g.sigle)}
            onBlur={() => setSurvol("")}
          >
            <i className="point" aria-hidden="true" />{g.sigle}<strong>{g.n}</strong>
          </button>
        ))}
      </div>

      {sel && (
        <div className="selection-groupe">
          <span><strong>{sel.libelle}</strong> · {sel.n} membre{sel.n > 1 ? "s" : ""}</span>
          <span className="actions-selection">
            <button type="button" className="lien" onClick={() => setSelection("")}>Effacer</button>
            <a className="btn btn-jaune" href={`${prefixeLien}?groupe=${encodeURIComponent(sel.sigle)}#membres`}>Voir les membres</a>
          </span>
        </div>
      )}

      <p className="meta note-graphique">
        Représentation statistique des sièges, sans correspondance avec le placement réel des parlementaires.
        {mode === "hemicycle" ? " Sélectionnez un siège ou une légende pour isoler un groupe." : ""}
      </p>
    </div>
  );
}
