"use client";
// Plateforme de dépôt de fichiers (recette du 12/12/2026) : deux familles de
// destinations. Les fichiers du site (logos de partis, de départements ou
// chemin libre sous public/) sont des SVG enregistrés en base, intégrés
// ensuite au dépôt git du site ; les médias publics partent dans le bucket
// Supabase « assets », servis par media.dataparl.fr/assets/…
import { useCallback, useEffect, useState } from "react";

type Entree = { chemin: string; taille: number | null; maj: string | null };
type Depot = { id: number; destination: string; nom: string; chemin: string; taille: number | null; etat: string | null; cree_le: string | null };
const MEDIA = "https://media.dataparl.fr/assets";
const DOSSIERS_DEFAUT: Record<string, string> = {
  partis: "public/media/logos/partis",
  departements: "public/media/logos/departements",
  libre: "",
  bucket: "logos",
};

function enKo(n: number | null): string {
  return n ? Math.max(1, Math.round(n / 1024)) + " Ko" : "–";
}

export default function PageAssets() {
  const [destination, setDestination] = useState("partis");
  const [dossier, setDossier] = useState(DOSSIERS_DEFAUT.partis);
  const [fichiers, setFichiers] = useState<File[]>([]);
  const [entrees, setEntrees] = useState<Entree[]>([]);
  const [depots, setDepots] = useState<Depot[]>([]);
  const [message, setMessage] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [survol, setSurvol] = useState(false);

  const site = destination !== "bucket";

  const charger = useCallback(async () => {
    try {
      const prefix = destination === "bucket" ? dossier : "";
      const r = await fetch("/api/admin/assets?prefix=" + encodeURIComponent(prefix), { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "liste indisponible");
      setEntrees(j.entrees ?? []);
      setDepots(j.depots ?? []);
    } catch (e) { setMessage(e instanceof Error ? e.message : "erreur"); }
  }, [destination, dossier]);

  useEffect(() => { charger(); }, [charger]);

  function choisirDestination(v: string) {
    setDestination(v);
    setDossier(DOSSIERS_DEFAUT[v] ?? "");
    setFichiers([]);
  }

  function ajouterFichiers(nouveaux: File[]) {
    setFichiers((deja) => {
      const cles = new Set(deja.map((f) => f.name + "|" + f.size));
      return [...deja, ...nouveaux.filter((f) => !cles.has(f.name + "|" + f.size))];
    });
  }

  async function deposer() {
    if (!fichiers.length) { setMessage("Choisis au moins un fichier."); return; }
    setOccupe(true); setMessage("");
    try {
      const form = new FormData();
      form.set("destination", destination);
      if (destination === "bucket" || destination === "libre") form.set("dossier", dossier);
      for (const f of fichiers) form.append("fichiers", f);
      const r = await fetch("/api/admin/assets", { method: "POST", body: form });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "dépôt impossible");
      if (destination === "bucket") {
        setMessage(j.deposes.length + " fichier(s) déposé(s) : " + j.deposes.map((d: { media: string }) => d.media).join(" · "));
      } else {
        setMessage(j.deposes.length + " fichier(s) enregistré(s), en attente d&apos;intégration au site : " + j.deposes.map((d: { chemin: string }) => d.chemin).join(" · "));
      }
      setFichiers([]);
      const input = document.getElementById("depot-fichiers") as HTMLInputElement | null;
      if (input) input.value = "";
      charger();
    } catch (e) { setMessage(e instanceof Error ? e.message : "erreur"); }
    finally { setOccupe(false); }
  }

  async function annuler(id: number, nom: string) {
    if (!confirm("Annuler le dépôt de " + nom + " ?")) return;
    try {
      const r = await fetch("/api/admin/assets", {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ depot: id }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "annulation impossible");
      charger();
    } catch (e) { setMessage(e instanceof Error ? e.message : "erreur"); }
  }

  async function supprimer(chemin: string) {
    if (!confirm("Supprimer " + chemin + " ?")) return;
    try {
      const r = await fetch("/api/admin/assets", {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chemin }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "suppression impossible");
      charger();
    } catch (e) { setMessage(e instanceof Error ? e.message : "erreur"); }
  }

  return (
    <>
      <h1>Dépôt de fichiers</h1>
      <p className="meta">Les fichiers du site (SVG uniquement) sont enregistrés puis intégrés au dépôt git ; les médias publics partent dans le bucket Supabase « assets », servis par <strong>media.dataparl.fr/assets/…</strong>.</p>
      <div className="card" style={{ maxWidth: "none" }}>
        <label htmlFor="depot-destination">Destination</label>
        <select id="depot-destination" value={destination} onChange={(e) => choisirDestination(e.target.value)}>
          <option value="partis">Logos de partis (site, dépôt git)</option>
          <option value="departements">Logos de départements (site, dépôt git)</option>
          <option value="libre">Chemin libre sous public/ (site, dépôt git)</option>
          <option value="bucket">Médias publics (bucket Supabase)</option>
        </select>
        {(destination === "libre" || destination === "bucket") && (
          <>
            <label htmlFor="depot-dossier" style={{ marginTop: 10 }}>{destination === "bucket" ? "Dossier cible" : "Dossier cible (sous public/)"}</label>
            <input id="depot-dossier" value={dossier} onChange={(e) => setDossier(e.target.value)} placeholder={destination === "bucket" ? "logos" : "public/media/logos/…"} />
          </>
        )}
        <div
          onDragOver={(e) => { e.preventDefault(); setSurvol(true); }}
          onDragLeave={() => setSurvol(false)}
          onDrop={(e) => { e.preventDefault(); setSurvol(false); ajouterFichiers(Array.from(e.dataTransfer.files ?? [])); }}
          onClick={() => document.getElementById("depot-fichiers")?.click()}
          style={{ marginTop: 10, border: "2px dashed " + (survol ? "#F4C52A" : "var(--line)"), borderRadius: 8, padding: 24, textAlign: "center", cursor: "pointer" }}
        >
          Glissez vos fichiers ici, ou cliquez pour les choisir.
          {site && <p className="meta" style={{ margin: "8px 0 0" }}>SVG uniquement, 1 Mo max par fichier.</p>}
        </div>
        <input id="depot-fichiers" type="file" multiple accept={site ? ".svg,image/svg+xml" : undefined} style={{ display: "none" }} onChange={(e) => ajouterFichiers(Array.from(e.target.files ?? []))} />
        {fichiers.length > 0 && (
          <table className="feuille-grille" style={{ marginTop: 12 }}>
            <thead><tr><th>Fichier</th><th>Taille</th><th></th></tr></thead>
            <tbody>
              {fichiers.map((f) => (
                <tr key={f.name + "|" + f.size}>
                  <td>{f.name}</td>
                  <td>{enKo(f.size)}</td>
                  <td><button className="btn secondaire" onClick={() => setFichiers((deja) => deja.filter((x) => x !== f))}>Retirer</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <button className="btn" onClick={deposer} disabled={occupe || !fichiers.length}>{occupe ? "Dépôt en cours…" : "Déposer"}</button>
        {message && <p className="meta" style={{ marginTop: 10 }}>{message}</p>}
      </div>

      <h2>Fichiers du site (dépôt git)</h2>
      {depots.length === 0 ? <p className="meta">Aucun dépôt en attente. Les logos déposés ici sont intégrés au site à la mise à jour suivante du dépôt git.</p> : (
        <table className="feuille-grille">
          <thead><tr><th>Chemin</th><th>Taille</th><th>État</th><th>Déposé le</th><th></th></tr></thead>
          <tbody>
            {depots.map((d) => (
              <tr key={d.id}>
                <td>{d.chemin}</td>
                <td>{enKo(d.taille)}</td>
                <td>{d.etat === "integre" ? <span style={{ color: "#1F8A4C" }}>Intégré au site</span> : <span style={{ color: "#b38300" }}>En attente d&apos;intégration</span>}</td>
                <td>{d.cree_le?.slice(0, 10) ?? "–"}</td>
                <td>{d.etat !== "integre" && <button className="btn secondaire" onClick={() => annuler(d.id, d.nom)}>Annuler</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>Médias publics {destination === "bucket" ? "du dossier « " + dossier + "/ »" : "du bucket « assets »"}</h2>
      {entrees.length === 0 ? <p className="meta">Aucun fichier dans ce dossier.</p> : (
        <table className="feuille-grille">
          <thead><tr><th>Fichier</th><th>Taille</th><th>Modifié</th><th>URL publique</th><th></th></tr></thead>
          <tbody>
            {entrees.map((e) => (
              <tr key={e.chemin}>
                <td>{e.chemin}</td>
                <td>{enKo(e.taille)}</td>
                <td>{e.maj?.slice(0, 10) ?? "–"}</td>
                <td><a href={MEDIA + "/" + e.chemin} target="_blank" rel="noreferrer">{MEDIA}/{e.chemin}</a></td>
                <td><button className="btn secondaire" onClick={() => supprimer(e.chemin)}>Supprimer</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
