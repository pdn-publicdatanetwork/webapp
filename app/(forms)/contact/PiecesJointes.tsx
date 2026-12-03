"use client";
import { useRef, useState } from "react";

// Zone de pièces jointes du formulaire de contact (DataForm') : choix par
// clic ou glisser-déposer, retrait un à un. Les mêmes garde-fous que la
// route : PDF/JPEG/PNG/WebP, 5 Mo au total, 10 fichiers maximum. La
// validation serveur reste la référence (lib/contactPieces.ts).

const LIMITE_TOTALE = 5 * 1024 * 1024;
const NB_MAX = 10;
const EXT_OK = /\.(pdf|jpe?g|png|webp)$/i;

export function tailleFormatee(n: number): string {
  return n < 1024 * 1024
    ? Math.max(1, Math.round(n / 1024)) + " Ko"
    : (n / 1024 / 1024).toFixed(1).replace(".", ",") + " Mo";
}

export default function PiecesJointes({ fichiers, maj }: { fichiers: File[]; maj: (f: File[]) => void }) {
  const [erreur, setErreur] = useState("");
  const [survol, setSurvol] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const ajouter = (liste: FileList | File[]) => {
    const prochains = [...fichiers];
    let err = "";
    for (const f of Array.from(liste)) {
      if (!EXT_OK.test(f.name)) { err = "Format non accepté (PDF, JPEG, PNG ou WebP)."; continue; }
      if (prochains.length >= NB_MAX) { err = NB_MAX + " fichiers maximum."; continue; }
      if (prochains.reduce((a, x) => a + x.size, 0) + f.size > LIMITE_TOTALE) { err = "La limite totale est de 5 Mo."; continue; }
      if (!prochains.some((x) => x.name === f.name && x.size === f.size && x.lastModified === f.lastModified)) prochains.push(f);
    }
    setErreur(err);
    maj(prochains);
  };

  return (
    <div className="df5-field">
      <label htmlFor="df5-pieces">Pièces jointes <span className="df5-facultatif">(facultatif)</span></label>
      <label
        className={"df5-upload-zone" + (survol ? " drag" : "")}
        onDragOver={(e) => { e.preventDefault(); setSurvol(true); }}
        onDragLeave={() => setSurvol(false)}
        onDrop={(e) => { e.preventDefault(); setSurvol(false); ajouter(e.dataTransfer.files); }}
      >
        <span className="df5-upload-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" className="df5-icon"><path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4" /></svg>
        </span>
        <span className="df5-upload-texte">
          <strong>Choisir des fichiers</strong>
          <small>ou glisser-déposer ici</small>
          <small>PDF, JPEG, PNG, WebP, 5 Mo au total</small>
        </span>
        <input
          ref={input}
          id="df5-pieces"
          type="file"
          multiple
          accept=".pdf,.jpg,.jpeg,.png,.webp"
          onChange={() => { if (input.current?.files) ajouter(input.current.files); if (input.current) input.current.value = ""; }}
        />
      </label>
      {fichiers.length > 0 && (
        <div>
          {fichiers.map((f, i) => (
            <div className="df5-file-row" key={f.name + f.size + i}>
              <span>
                {f.name}
                <small className="df5-file-taille">{tailleFormatee(f.size)}</small>
              </span>
              <button type="button" onClick={() => { setErreur(""); maj(fichiers.filter((_, j) => j !== i)); }}>
                Retirer
              </button>
            </div>
          ))}
        </div>
      )}
      {erreur && <p className="df5-file-error" role="alert">{erreur}</p>}
    </div>
  );
}
