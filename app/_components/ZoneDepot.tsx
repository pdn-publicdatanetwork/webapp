"use client";
import { useState, type DragEvent } from "react";

// Zone de dépôt de fichier v6 (clic ou glisser-déposer) : le champ file
// natif couvre toute la zone, donc le clavier et les lecteurs d'écran
// tombent dessus ; le nom du fichier déposé remplace le libellé.
export default function ZoneDepot({ libelle, accepte, indice, surFichier, nomFichier }: {
  libelle: string;
  accepte: string;
  indice: string;
  surFichier: (fichier: File) => void;
  nomFichier?: string;
}) {
  const [drag, setDrag] = useState(false);
  const [nom, setNom] = useState("");
  const affiche = nomFichier ?? nom;
  return (
    <div className={"upload-zone" + (drag ? " drag" : "")}>
      <span className="upload-icone" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4" />
        </svg>
      </span>
      <span className="upload-copy">
        <strong>{affiche || "Choisir un fichier"}</strong>
        <small>{"ou glisser-déposer ici : " + indice}</small>
      </span>
      <input
        type="file"
        accept={accepte}
        aria-label={libelle}
        onChange={(e) => {
          const f = e.target.files && e.target.files[0];
          e.target.value = "";
          if (f) { setNom(f.name); surFichier(f); }
        }}
        onDragOver={(e: DragEvent) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e: DragEvent) => {
          e.preventDefault();
          setDrag(false);
          const f = e.dataTransfer.files && e.dataTransfer.files[0];
          if (f) { setNom(f.name); surFichier(f); }
        }}
      />
    </div>
  );
}
