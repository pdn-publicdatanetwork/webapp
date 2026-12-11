"use client";
import { useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import Autocompletion, { chargerElus } from "@/app/_components/Autocompletion";
import { familleDe, FAMILLES } from "@/lib/familles";
import { CHAMBRE_LONG, nomAffiche, prenomNom } from "@/lib/format";
import { libelleParti } from "@/lib/partisNoms";
import { sessionActuelle } from "@/lib/supabaseBrowser";

// Configuration des alertes, maquette dataparl-alertes-v6, recette du
// 12/12/2026 : formulaire à gauche, récapitulatif « Votre alerte » à
// droite mis à jour en temps réel (intitulés sans majuscules, bouton sans
// flèche, adresse de réception affichée). Les chambres sont trois
// options fixes : cases à cocher, plus de sélection assistée. La
// sélection personnalisée reste par autocomplétion dans les référentiels
// (parlementaires, groupes, partis, commissions), jamais de saisie
// libre, avec logique inclusive entre les critères côté envoi. Un
// abonné actif retrouve ses CGU et son consentement déjà donnés : une
// simple modification n'en demande pas de nouvelles.

type Elu = { chambre: string; cle: string; nom: string; groupe: string };
type EluCompact = { s: string; p: string; n: string; c: string };
type Reglage = {
  actives: boolean;
  frequences: ("quotidienne" | "hebdomadaire")[];
  chambres: string[];
  types: string[];
  groupes: string[];
  elus: string[];
  partis: string[];
  commissions: string[];
};

const CHAMBRES = ["assemblee", "senat", "europarl"];
const CHAMBRE_COURTE: Record<string, string> = { assemblee: "AN", senat: "Sénat", europarl: "PE" };
const TYPES = [
  { v: "arrivee", l: "Arrivées" },
  { v: "depart", l: "Départs" },
  { v: "transfert", l: "Transferts" },
];
const LIBELLE_FREQUENCE: Record<string, string> = { quotidienne: "DataParl' Daily", hebdomadaire: "DataParl' Weekly" };

export default function ReglageAlertes() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [r, setR] = useState<Reglage | null>(null);
  const [elus, setElus] = useState<Elu[]>([]);
  const [compacts, setCompacts] = useState<EluCompact[]>([]);
  const [raz, setRaz] = useState(0);
  const [cgu, setCgu] = useState(false);
  const [consent, setConsent] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; t: string } | null>(null);
  const [enCours, setEnCours] = useState(false);
  // Portée choisie explicitement : « Personnaliser » peut être ouvert sans
  // aucune entité (le bouton d'enregistrement attend la première).
  const [perso, setPerso] = useState(false);

  useEffect(() => { sessionActuelle().then(setSession); }, []);
  useEffect(() => {
    fetch("/api/referentiel").then((x) => (x.ok ? x.json() : null)).then((d) => { if (d) setElus(d.elus); });
    chargerElus().then(setCompacts);
  }, []);
  useEffect(() => {
    if (!session) return;
    fetch("/api/compte", { headers: { Authorization: "Bearer " + session.access_token } })
      .then((x) => (x.ok ? x.json() : null))
      .then((d) => {
        if (!d) return;
        const a = d.alertes ?? {};
        // Anciens réglages : la colonne frequences vide retombe sur la
        // fréquence unique d'origine, même reprise que le cron d'envoi.
        const freqs = a.frequences?.length ? a.frequences : a.frequence ? [a.frequence] : [];
        setR({
          actives: !!a.actives,
          frequences: freqs,
          chambres: a.chambres ?? [],
          types: a.types ?? [],
          groupes: a.groupes ?? [],
          elus: a.elus ?? [],
          partis: a.partis ?? [],
          commissions: a.commissions ?? [],
        });
        // Abonné actif : CGU et consentement déjà acceptés, une simple
        // modification ne redemande pas de confirmation.
        setPerso(!!((a.groupes?.length ?? 0) + (a.elus?.length ?? 0) + (a.partis?.length ?? 0) + (a.commissions?.length ?? 0)));
        if (a.actives) { setCgu(true); setConsent(true); }
      });
  }, [session]);

  // Élus enregistrés : identifiant de fiche (slug) ou, pour les anciens
  // réglages, clé de nom affichée telle quelle.
  const nomDe = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of elus) m.set(e.cle, nomAffiche(e.nom));
    for (const e of compacts) m.set(e.s, prenomNom(e.p, e.n));
    return m;
  }, [elus, compacts]);
  const libelleGroupe = (v: string) => {
    const f = FAMILLES.find((x) => x.code === v);
    if (f) return f.code + " : " + f.libelle;
    const fam = ["assemblee", "senat", "europarl"].map((c) => familleDe(c, v)).find(Boolean);
    return fam ? v + " (" + fam.code + ")" : v;
  };
  const libelleCommission = (v: string) => {
    const i = v.indexOf("|");
    if (i < 0) return v;
    return v.slice(i + 1) + " (" + (CHAMBRE_COURTE[v.slice(0, i)] ?? v.slice(0, i)) + ")";
  };

  if (session === undefined) return <p className="meta">Chargement…</p>;
  if (!session) {
    return (
      <div className="card">
        <p style={{ marginTop: 0 }}>Les alertes sont liées à un compte DataParl&apos;, gratuit : une adresse email suffit.</p>
        <a className="btn" href="/connexion?suite=/alertes">Créer un compte ou se connecter</a>
      </div>
    );
  }
  if (!r) return <p className="meta">Chargement…</p>;

  const scopePerso = perso || r.groupes.length > 0 || r.elus.length > 0 || r.partis.length > 0 || r.commissions.length > 0;
  const basculerFreq = (f: "quotidienne" | "hebdomadaire") =>
    setR({ ...r, frequences: r.frequences.includes(f) ? r.frequences.filter((x) => x !== f) : [...r.frequences, f] });
  const basculerType = (v: string) =>
    setR({ ...r, types: r.types.includes(v) ? r.types.filter((x) => x !== v) : [...r.types, v] });
  const basculerChambre = (c: string) =>
    setR({ ...r, chambres: r.chambres.includes(c) ? r.chambres.filter((x) => x !== c) : [...r.chambres, c] });
  const ajouter = (k: "groupes" | "elus" | "partis" | "commissions", v: string) => {
    if (v && !r[k].includes(v)) setR({ ...r, [k]: [...r[k], v] });
    setRaz((n) => n + 1);
  };
  const retirer = (k: "groupes" | "elus" | "partis" | "commissions", v: string) =>
    setR({ ...r, [k]: r[k].filter((x) => x !== v) });
  // « Tous les parlementaires » vide la sélection personnalisée : côté
  // stockage, l'absence d'entité suivie signifie bien « tous ».
  // « Personnaliser » ouvre le panneau même vide : sans état explicite,
  // la case restait inaccessible (impossible d'ajouter une entité tant
  // que le panneau n'était pas ouvert).
  const choisirPortee = (veutPerso: boolean) => {
    if (!veutPerso) { setPerso(false); setR({ ...r, groupes: [], elus: [], partis: [], commissions: [] }); }
    else setPerso(true);
  };
  const nbEntites = r.groupes.length + r.elus.length + r.partis.length + r.commissions.length;
  const pret = cgu && consent && r.frequences.length > 0 && r.chambres.length > 0 && r.types.length > 0
    && (!scopePerso || nbEntites > 0);

  async function enregistrer(actives: boolean) {
    if (!session || !r) return;
    setEnCours(true);
    const res = await fetch("/api/compte/alertes", {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
      body: JSON.stringify({ ...r, actives, cgu, consentement: consent }),
    });
    setEnCours(false);
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return setMessage({ ok: false, t: d.error ?? "Erreur, réessayez." });
    setR({ ...r, actives });
    setMessage({ ok: true, t: actives ? "C'est fait : vos alertes sont actives." : "Vos alertes sont désactivées." });
  }

  const texteFrequence = r.frequences.map((f) => LIBELLE_FREQUENCE[f]).join(" et ") || "Aucun récapitulatif";
  const texteChambres = r.chambres.map((c) => CHAMBRE_LONG[c] ?? c).join(", ") || "Aucune chambre";
  const texteTypes = r.types.map((t) => TYPES.find((x) => x.v === t)?.l ?? t).join(", ") || "Aucun mouvement";
  const morceaux: string[] = [];
  if (r.elus.length) morceaux.push("Parlementaires : " + r.elus.map((k) => nomDe.get(k) ?? k).join(", "));
  if (r.groupes.length) morceaux.push("Groupes : " + r.groupes.map(libelleGroupe).join(", "));
  if (r.partis.length) morceaux.push("Partis : " + r.partis.map((p) => libelleParti(p)).join(", "));
  if (r.commissions.length) morceaux.push("Commissions : " + r.commissions.map(libelleCommission).join(", "));
  const textePortee = !scopePerso ? "Tous les parlementaires" : (morceaux.join(" / ") || "Sélection à préciser");

  return (
    <div className="alertes-disposition">
      <form className="alertes-form" onSubmit={(e) => e.preventDefault()}>
        <div className="alertes-etape">
          <h3>Quels récapitulatifs souhaitez-vous recevoir ?</h3>
          <p>Vous pouvez choisir les deux formats.</p>
          <div className="alertes-frequences">
            <label className="alertes-choix">
              <input type="checkbox" checked={r.frequences.includes("quotidienne")} onChange={() => basculerFreq("quotidienne")} />
              <span><strong>DataParl&apos; Daily</strong><small>Chaque matin, uniquement si un mouvement vous concerne.</small></span>
            </label>
            <label className="alertes-choix">
              <input type="checkbox" checked={r.frequences.includes("hebdomadaire")} onChange={() => basculerFreq("hebdomadaire")} />
              <span><strong>DataParl&apos; Weekly</strong><small>Le récapitulatif de la semaine, chaque lundi.</small></span>
            </label>
          </div>
        </div>

        <div className="alertes-etape">
          <h3>Quelles chambres suivre ?</h3>
          <div className="alertes-cases">
            {CHAMBRES.map((c) => (
              <label key={c}>
                <input type="checkbox" checked={r.chambres.includes(c)} onChange={() => basculerChambre(c)} />
                <span>{CHAMBRE_LONG[c] ?? c}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="alertes-etape">
          <h3>Qui souhaitez-vous suivre ?</h3>
          <p>Suivez tous les élus des chambres sélectionnées ou affinez votre sélection.</p>
          <div className="alertes-cases">
            <label><input type="radio" name="alerte-portee" checked={!scopePerso} onChange={() => choisirPortee(false)} /> <span>Tous les parlementaires</span></label>
            <label><input type="radio" name="alerte-portee" checked={scopePerso} onChange={() => choisirPortee(true)} /> <span>Personnaliser ma sélection</span></label>
          </div>
          {scopePerso && (
            <div>
              <label className="alertes-libelle" htmlFor="alerte-elu">Parlementaires</label>
              <Autocompletion key={"e" + raz} id="alerte-elu" source="elus" placeholder="Nom du parlementaire"
                onChoix={(o) => o && ajouter("elus", o.valeur)} />
              <div className="alertes-tags" aria-live="polite">
                {r.elus.map((k) => (
                  <span key={k} className="alertes-tag">{nomDe.get(k) ?? k}
                    <button type="button" aria-label="Retirer" onClick={() => retirer("elus", k)}>×</button>
                  </span>
                ))}
              </div>
              <p className="alertes-aide">Ajoutez autant de parlementaires que souhaité, un par un.</p>

              <label className="alertes-libelle" htmlFor="alerte-groupe">Groupes politiques</label>
              <Autocompletion key={"g" + raz} id="alerte-groupe" source="groupes" placeholder="Nom du groupe"
                onChoix={(o) => o && ajouter("groupes", o.valeur)} />
              <div className="alertes-tags" aria-live="polite">
                {r.groupes.map((g) => (
                  <span key={g} className="alertes-tag">{libelleGroupe(g)}
                    <button type="button" aria-label="Retirer" onClick={() => retirer("groupes", g)}>×</button>
                  </span>
                ))}
              </div>
              <p className="alertes-aide">Ajoutez autant de groupes politiques que souhaité, un par un.</p>

              <label className="alertes-libelle" htmlFor="alerte-parti">Partis politiques</label>
              <Autocompletion key={"p" + raz} id="alerte-parti" source="partis" placeholder="Nom du parti"
                onChoix={(o) => o && ajouter("partis", o.valeur)} />
              <div className="alertes-tags" aria-live="polite">
                {r.partis.map((p) => (
                  <span key={p} className="alertes-tag">{libelleParti(p)}
                    <button type="button" aria-label="Retirer" onClick={() => retirer("partis", p)}>×</button>
                  </span>
                ))}
              </div>
              <p className="alertes-aide">Ajoutez autant de partis politiques que souhaité, un par un.</p>

              <label className="alertes-libelle" htmlFor="alerte-commission">Commissions parlementaires</label>
              <Autocompletion key={"c" + raz} id="alerte-commission" source="commissions" placeholder="Nom de la commission"
                onChoix={(o) => o && ajouter("commissions", o.valeur)} />
              <div className="alertes-tags" aria-live="polite">
                {r.commissions.map((c) => (
                  <span key={c} className="alertes-tag">{libelleCommission(c)}
                    <button type="button" aria-label="Retirer" onClick={() => retirer("commissions", c)}>×</button>
                  </span>
                ))}
              </div>
              <p className="alertes-aide">Ajoutez autant de commissions parlementaires que souhaité, un par un.</p>
            </div>
          )}
        </div>

        <div className="alertes-etape">
          <h3>Quels mouvements ?</h3>
          <div className="alertes-cases">
            {TYPES.map((t) => (
              <label key={t.v}><input type="checkbox" checked={r.types.includes(t.v)} onChange={() => basculerType(t.v)} /> <span>{t.l}</span></label>
            ))}
          </div>
        </div>

        <div className="alertes-etape">
          <h3>Confirmations</h3>
          <div className="alertes-cases alertes-colonne">
            <label>
              <input type="checkbox" checked={cgu} onChange={(e) => setCgu(e.target.checked)} />
              <span>J&apos;ai lu et j&apos;accepte les <a href="/informations-legales/cgu" target="_blank" rel="noopener noreferrer">conditions d&apos;utilisation</a>.</span>
            </label>
            <label>
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>J&apos;accepte de recevoir ces alertes par e-mail. Je pourrai me désinscrire à tout moment, en un clic, depuis chaque message.</span>
            </label>
          </div>
        </div>
      </form>

      <aside className="alertes-resume" aria-label="Récapitulatif de votre alerte">
        <h2>Votre alerte</h2>
        <dl>
          <dt>Fréquence</dt>
          <dd>{texteFrequence}</dd>
          <dt>Chambres</dt>
          <dd>{texteChambres}</dd>
          <dt>Sélection</dt>
          <dd>{textePortee}</dd>
          <dt>Mouvements</dt>
          <dd>{texteTypes}</dd>
          <dt>Adresse de réception</dt>
          <dd>{session.user.email ?? ""}</dd>
        </dl>
        <button type="button" className="alertes-bouton" disabled={!pret || enCours} onClick={() => enregistrer(true)}>
          {r.actives ? "Mettre à jour mes préférences" : "Enregistrer mes préférences"}
        </button>
        {r.actives && (
          <button type="button" className="alertes-bouton alertes-bouton-secondaire" disabled={enCours} onClick={() => enregistrer(false)}>
            Désactiver mes alertes
          </button>
        )}
        {message
          ? <p className={"alertes-statut" + (message.ok ? " ok" : " erreur")} role="status">{message.t}</p>
          : <p className="alertes-note">Vous pourrez modifier vos préférences à tout moment depuis Mon espace.</p>}
      </aside>
    </div>
  );
}
