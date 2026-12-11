"use client";
import { useState } from "react";
import { useAdmin } from "@/app/_components/admin/Porte";
import { dateHeure, useRessource } from "@/app/_components/admin/utils";

// Retraits de publication (RGPD, art. 17) : passer une fiche de « publiée »
// à « anonymisée » (slug anonyme_00001…, redirection de l'ancienne URL),
// identité retirée de tout ce que le site sert. Réservé aux admins.

type Retrait = {
  collab_id: string; collab_cle: string; prenom: string | null; nom: string | null; slug: string;
  chambres: string; actif: boolean; anonymous_slug: string | null;
  withdrawal_reason: string | null; withdrawal_requested_by: string | null;
  withdrawal_requested_at: string | null; withdrawal_processed_at: string | null; prevent_republication: boolean;
};

type Resultat = {
  collab_id: string; collab_cle: string; prenom: string | null; nom: string | null; slug: string;
  chambres: string; actif: boolean; derniere_date: string; publication_status: string | null; anonymous_slug: string | null;
};

export default function Retraits() {
  const { api } = useAdmin();
  const { data, err, recharger } = useRessource<{ retraits: Retrait[] }>("/api/admin/retraits");
  const [q, setQ] = useState("");
  const [motif, setMotif] = useState("");
  const [formel, setFormel] = useState(true);
  const [resultats, setResultats] = useState<Resultat[] | null>(null);
  const [etat, setEtat] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const identite = (r: { prenom: string | null; nom: string | null; collab_cle: string }) =>
    `${r.prenom ?? ""} ${r.nom ?? ""}`.trim() || r.collab_cle;

  async function chercher(e: React.FormEvent) {
    e.preventDefault();
    const cible = q.trim();
    if (cible.length < 2) return;
    try {
      setEtat(null);
      const r = await api<{ resultats: Resultat[] }>("/api/admin/retraits", { query: { q: cible } });
      setResultats(r.resultats);
      if (r.resultats.length === 0) setEtat("Aucun collaborateur trouvé pour cette recherche.");
    } catch (e) {
      setEtat((e as Error).message);
    }
  }

  async function retirer(r: Resultat) {
    const detail = formel
      ? `Retirer la publication de la fiche de ${identite(r)} ?

L'ancienne URL /collab/${r.slug} redirigera vers la fiche anonymisée.
Demande formelle cochée : la réactivation sera ensuite bloquée.`
      : `Retirer la publication de la fiche de ${identite(r)} ?

L'ancienne URL /collab/${r.slug} redirigera vers la fiche anonymisée.`;
    if (!confirm(detail)) return;
    setEnCours(true);
    try {
      const r2 = await api<{ anonymous_slug: string }>("/api/admin/retraits", {
        method: "POST",
        body: { collab_id: r.collab_id, motif: motif.trim() || undefined, demande_formelle: formel },
      });
      setEtat(`Fiche retirée : /collab/${r.slug} redirige vers /collab/${r2.anonymous_slug}. Pages rafraîchies, effet au plus tard dans l'heure.`);
      setResultats(null);
      setQ("");
      recharger();
    } catch (e) {
      setEtat((e as Error).message);
    } finally {
      setEnCours(false);
    }
  }

  async function retablir(r: Retrait) {
    if (!confirm(`Rétablir la publication de la fiche de ${identite(r)} à son URL d'origine /collab/${r.slug} ?`)) return;
    try {
      await api("/api/admin/retraits", { method: "DELETE", body: { collab_id: r.collab_id } });
      setEtat("Publication rétablie.");
      recharger();
    } catch (e) {
      setEtat((e as Error).message);
    }
  }

  return (
    <>
      <h1>Retraits de publication</h1>
      <p className="lead">Demande RGPD (art. 17) ou d'anonymisation : la fiche passe sous un slug anonymisé (anonyme_00001…), l'ancienne URL redirige, l'identité disparaît de la recherche, des équipes, des annuaires et des exports. Le parcours et les statistiques restent en ligne, la fiche anonymisée n'est pas indexée.</p>

      <form onSubmit={chercher} className="card">
        <div className="grille-filtres">
          <div><label>Collaborateur à retirer</label>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="prénom, nom, ou les deux" /></div>
          <div style={{ alignSelf: "end" }}><button>Chercher</button></div>
        </div>
        <p className="meta">En cas d'homonymie, la recherche liste toutes les fiches : vérifier la chambre et le parcours avant de retirer.</p>
      </form>

      {resultats && resultats.length > 0 && (
        <div className="card">
          <label>Motif (interne, facultatif)</label>
          <input type="text" value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="ex. demande RGPD reçue le…, e-mail de la personne…" />
          <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 12 }}>
            <input type="checkbox" checked={formel} onChange={(e) => setFormel(e.target.checked)} />
            Demande formelle (RGPD) : réactivation bloquée ensuite
          </label>
          <table className="stats" style={{ marginTop: 12 }}>
            <thead><tr><th>Collaborateur</th><th>Chambres</th><th>Statut</th><th></th></tr></thead>
            <tbody>{resultats.map((r) => (
              <tr key={r.collab_id}>
                <td><strong>{identite(r)}</strong><br /><span className="meta">{r.actif ? "en poste" : "ancien"} · /collab/{r.slug}</span></td>
                <td className="meta">{r.chambres}</td>
                <td>{r.publication_status === "withdrawn" ? <span className="meta">retirée (/collab/{r.anonymous_slug})</span> : "publiée"}</td>
                <td>{r.publication_status === "withdrawn" ? null : <button disabled={enCours} onClick={() => retirer(r)}>Retirer la publication</button>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {etat && <p className="meta">{etat}</p>}
      {err && <p className="erreur">{err}</p>}

      <h2>Retraits enregistrés</h2>
      {data && (data.retraits.length === 0 ? <p className="meta">Aucun retrait enregistré.</p> : (
        <table className="stats">
          <thead><tr><th>Collaborateur</th><th>Ancienne URL</th><th>Fiche anonymisée</th><th>Motif</th><th>Depuis</th><th></th></tr></thead>
          <tbody>{data.retraits.map((r) => (
            <tr key={r.collab_id}>
              <td><strong>{identite(r)}</strong>{r.prevent_republication && <span className="meta"> · demande formelle</span>}</td>
              <td className="meta">/collab/{r.slug}</td>
              <td className="meta">/collab/{r.anonymous_slug}</td>
              <td className="meta">{r.withdrawal_reason ?? "–"}</td>
              <td className="meta">{dateHeure(r.withdrawal_processed_at)}</td>
              <td>{r.prevent_republication ? null : <button className="lien" onClick={() => retablir(r)}>Rétablir</button>}</td>
            </tr>
          ))}</tbody>
        </table>
      ))}
    </>
  );
}
