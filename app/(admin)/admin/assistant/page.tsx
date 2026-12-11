"use client";
import { useAdmin } from "@/app/_components/admin/Porte";
import { dateHeure, useRessource } from "@/app/_components/admin/utils";

type Question = { question: string; reponse: string; statut: string; duree_ms: number | null; compte: string | null; ip: string | null; cree_le: string };
type Recherche = { terme: string; nombre_resultats: number | null; compte: string | null; ip: string | null; cree_le: string };
type Suivi = { questions: Question[]; recherches: Recherche[]; questions_24h: number; recherches_24h: number };

const CLASSE_STATUT: Record<string, string> = { reponse: "ok", refus: "meta", erreur: "erreur" };

export default function AssistantSuivi() {
  useAdmin();
  const { data: s, err } = useRessource<Suivi>("/api/admin/assistant");
  if (err) return <p className="erreur">{err}</p>;
  if (!s) return <p className="meta">Chargement…</p>;

  return (
    <>
      <h1>DataParl&rsquo; Assistant : suivi</h1>
      <p className="chiffres">
        <div><strong>{s.questions_24h}</strong> questions à l&rsquo;Assistant (24 h)</div>
        <div><strong>{s.recherches_24h}</strong> recherches (24 h)</div>
      </p>

      <h2>Dernières questions à l&rsquo;Assistant</h2>
      {s.questions.length === 0 ? (
        <p className="meta">Aucune question pour l&rsquo;instant.</p>
      ) : (
        <table className="stats">
          <thead><tr><th>Question</th><th>Statut</th><th className="num">Durée</th><th>Compte</th><th>Quand</th></tr></thead>
          <tbody>
            {s.questions.map((q, i) => (
              <tr key={i}>
                <td>{q.question}<br /><span className="meta">{q.reponse.slice(0, 180)}{q.reponse.length > 180 ? "…" : ""}</span></td>
                <td className={CLASSE_STATUT[q.statut] ?? ""}>{q.statut}</td>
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
