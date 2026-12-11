"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useAdmin } from "@/app/_components/admin/Porte";
import { dateHeure, useRessource } from "@/app/_components/admin/utils";

type Question = { question: string; reponse: string; statut: string; duree_ms: number | null; compte: string | null; ip: string | null; cree_le: string; vote: string | null; detail_erreur: string | null };
type Recherche = { terme: string; nombre_resultats: number | null; compte: string | null; ip: string | null; cree_le: string };
type Config = { quota_compte_24h: number; quota_global_24h: number; tarif_entree_million: number; tarif_sortie_million: number; actif: boolean; maj_le: string };
type Suivi = { questions: Question[]; recherches: Recherche[]; questions_24h: number; recherches_24h: number; config: Config | null; cout_24h: { entree: number; sortie: number; euros: number } };

const CLASSE_STATUT: Record<string, string> = { reponse: "ok", refus: "meta", erreur: "erreur" };

type Formulaire = { quota_compte_24h: string; quota_global_24h: string; tarif_entree_million: string; tarif_sortie_million: string; actif: boolean };

export default function AssistantSuivi() {
  const { api } = useAdmin();
  const { data: s, err } = useRessource<Suivi>("/api/admin/assistant");
  const [formulaire, setFormulaire] = useState<Formulaire | null>(null);
  const [enregistre, setEnregistre] = useState(false);
  const [erreurForm, setErreurForm] = useState("");

  useEffect(() => {
    if (!s || formulaire) return;
    const c = s.config;
    setFormulaire({
      quota_compte_24h: String(c?.quota_compte_24h ?? 20),
      quota_global_24h: String(c?.quota_global_24h ?? 2000),
      tarif_entree_million: String(c?.tarif_entree_million ?? 2),
      tarif_sortie_million: String(c?.tarif_sortie_million ?? 6),
      actif: c?.actif ?? true,
    });
  }, [s, formulaire]);

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (!formulaire) return;
    setEnregistre(false);
    setErreurForm("");
    const compte = Math.round(Number(formulaire.quota_compte_24h));
    const global = Math.round(Number(formulaire.quota_global_24h));
    const tarifEntree = Number(formulaire.tarif_entree_million);
    const tarifSortie = Number(formulaire.tarif_sortie_million);
    if (!Number.isInteger(compte) || !Number.isInteger(global) || !Number.isFinite(tarifEntree) || !Number.isFinite(tarifSortie)) {
      setErreurForm("Valeurs invalides : les quotas sont des entiers, les tarifs des nombres.");
      return;
    }
    try {
      await api("/api/admin/assistant", { method: "POST", body: { quota_compte_24h: compte, quota_global_24h: global, tarif_entree_million: tarifEntree, tarif_sortie_million: tarifSortie, actif: formulaire.actif } });
      setEnregistre(true);
    } catch {
      setErreurForm("Enregistrement impossible.");
    }
  }

  if (err) return <p className="erreur">{err}</p>;
  if (!s) return <p className="meta">Chargement…</p>;

  return (
    <>
      <h1>DataParl&rsquo; Assistant : suivi</h1>
      <p className="chiffres">
        <div><strong>{s.questions_24h}</strong> questions à l&rsquo;Assistant (24 h)</div>
        <div><strong>{s.recherches_24h}</strong> recherches (24 h)</div>
        <div><strong>{s.cout_24h.entree.toLocaleString("fr-FR")}</strong> tokens d&rsquo;entrée (24 h)</div>
        <div><strong>{s.cout_24h.sortie.toLocaleString("fr-FR")}</strong> tokens de sortie (24 h)</div>
        <div><strong>{s.cout_24h.euros.toFixed(2)} €</strong> coût estimé (24 h)</div>
      </p>

      <h2>Configuration</h2>
      {formulaire && (
        <form className="stats" onSubmit={enregistrer}>
          <table className="stats">
            <thead><tr><th>Réglage</th><th>Valeur</th></tr></thead>
            <tbody>
              <tr><td>Assistant actif</td><td><label><input type="checkbox" checked={formulaire.actif} onChange={(e) => setFormulaire({ ...formulaire, actif: e.target.checked })} /> ouvert aux questions</label></td></tr>
              <tr><td>Quota par compte (24 h, 0 = illimité)</td><td><input type="number" min={0} max={100000} value={formulaire.quota_compte_24h} onChange={(e) => setFormulaire({ ...formulaire, quota_compte_24h: e.target.value })} /></td></tr>
              <tr><td>Quota global (24 h, 0 = illimité)</td><td><input type="number" min={0} max={10000000} value={formulaire.quota_global_24h} onChange={(e) => setFormulaire({ ...formulaire, quota_global_24h: e.target.value })} /></td></tr>
              <tr><td>Tarif entrée (par million de tokens)</td><td><input type="number" min={0} step="0.1" value={formulaire.tarif_entree_million} onChange={(e) => setFormulaire({ ...formulaire, tarif_entree_million: e.target.value })} /></td></tr>
              <tr><td>Tarif sortie (par million de tokens)</td><td><input type="number" min={0} step="0.1" value={formulaire.tarif_sortie_million} onChange={(e) => setFormulaire({ ...formulaire, tarif_sortie_million: e.target.value })} /></td></tr>
              <tr><td></td><td><button type="submit">Enregistrer</button></td></tr>
            </tbody>
          </table>
        </form>
      )}
      {s.config && <p className="meta">Dernier enregistrement : {dateHeure(s.config.maj_le)}. La route relit la config toutes les cinq minutes.</p>}
      {enregistre && <p className="ok">Configuration enregistrée.</p>}
      {erreurForm && <p className="erreur">{erreurForm}</p>}

      <h2>Dernières questions à l&rsquo;Assistant</h2>
      {s.questions.length === 0 ? (
        <p className="meta">Aucune question pour l&rsquo;instant.</p>
      ) : (
        <table className="stats">
          <thead><tr><th>Question</th><th>Statut</th><th>Avis</th><th className="num">Durée</th><th>Compte</th><th>Quand</th></tr></thead>
          <tbody>
            {s.questions.map((q, i) => (
              <tr key={i}>
                <td>{q.question}<br /><span className="meta">{q.reponse.slice(0, 180)}{q.reponse.length > 180 ? "…" : ""}</span></td>
                <td className={CLASSE_STATUT[q.statut] ?? ""}>{q.statut}{q.detail_erreur ? <br /> : null}{q.detail_erreur ? <span className="meta">{q.detail_erreur}</span> : null}</td>
                <td className={q.vote === "utile" ? "ok" : q.vote === "inutile" ? "erreur" : ""}>{q.vote ?? ":"}</td>
                <td className="num">{q.duree_ms ? (q.duree_ms / 1000).toFixed(1) + " s" : ":"}</td>
                <td>{q.compte ?? <span className="meta">anonyme</span>}{q.ip ? <br /> : null}{q.ip ? <span className="meta">{q.ip}</span> : null}</td>
                <td>{dateHeure(q.cree_le)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>Dernières recherches du menu</h2>
      {s.recherches.length === 0 ? (
        <p className="meta">Aucune recherche pour l&rsquo;instant.</p>
      ) : (
        <table className="stats">
          <thead><tr><th>Recherche</th><th className="num">Résultats</th><th>Compte</th><th>Quand</th></tr></thead>
          <tbody>
            {s.recherches.map((r, i) => (
              <tr key={i}>
                <td>{r.terme}</td>
                <td className="num">{r.nombre_resultats ?? ":"}</td>
                <td>{r.compte ?? <span className="meta">anonyme</span>}{r.ip ? <br /> : null}{r.ip ? <span className="meta">{r.ip}</span> : null}</td>
                <td>{dateHeure(r.cree_le)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
