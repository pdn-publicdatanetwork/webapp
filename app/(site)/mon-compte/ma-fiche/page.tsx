"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import CapsuleV6 from "@/app/_components/CapsuleV6";
import ZoneDepot from "@/app/_components/ZoneDepot";
import { sessionActuelle } from "@/lib/supabaseBrowser";
import styles from "./maFiche.module.css";

// Ma fiche (v6) : éditeur du profil CV déclaratif, section par section :
// ajout et édition en place, champs adaptés à chaque rubrique, publication
// immédiate (éléments futurs publiés automatiquement à leur date d'effet).
// Import d'un CV PDF : possible après acceptation des CGU du Chat (case
// cochée, consentement enregistré) ; l'IA propose des entrées, rien n'est
// publié sans validation. Photo de profil : recadrage carré dans le
// navigateur (aucun envoi avant validation), publication immédiate,
// suppression à tout moment. « Tout supprimer » retire la rubrique du
// site immédiatement ; le contenu est conservé en sauvegarde interne,
// restaurable sur demande.

type Declaration = {
  id: string; collab_id: string; categorie: string; libelle: string;
  precision_text: string | null; periode: string | null; visible_a_partir_de: string | null;
  supprime_le?: string | null;
};
type Etat = {
  association: { statut: string; collab_slug: string; collab_id: string; gel_jusqu_a: string | null } | null;
  declarations: Declaration[];
  photo_url?: string | null;
};
type Champs = { libelle: string; precision_text: string; periode: string; visible_a_partir_de: string };
type Proposition = { libelle: string; precision_text: string | null; periode: string | null; visible_a_partir_de?: string | null };
type Propositions = { formation: Proposition[]; carriere: Proposition[]; autre_activite: Proposition[]; langues: Proposition[] };
type Crop = { src: string; l: number; h: number; x: number; y: number; s: number };

const VIDE: Champs = { libelle: "", precision_text: "", periode: "", visible_a_partir_de: "" };

const CATS = [
  {
    k: "formation", titre: "Formation", aide: "Diplômes, écoles, universités",
    libelle: "Diplôme ou formation", phLibelle: "ex. ESCP Business School",
    precision: "Mention ou spécialité (facultatif)", phPrecision: "ex. Master in Management",
    periode: "Années (facultatif)", phPeriode: "ex. 2018 – 2023", futur: false,
  },
  {
    k: "carriere", titre: "Expérience",
    aide: "Postes, y compris à venir : un poste futur est publié automatiquement à sa date d'effet",
    libelle: "Poste", phLibelle: "ex. Attaché parlementaire",
    precision: "Missions ou employeur (facultatif)", phPrecision: "ex. Chargé des questions économiques et financières",
    periode: "Période (facultatif)", phPeriode: "ex. Depuis 2024", futur: true,
  },
  {
    k: "autre_activite", titre: "Autres activités", aide: "Associations, enseignement, publications…",
    libelle: "Activité", phLibelle: "ex. Enseignant vacataire à Sciences Po",
    precision: "Précision (facultatif)", phPrecision: "ex. Cours de finances publiques",
    periode: "Période (facultatif)", phPeriode: "ex. Depuis 2022", futur: false,
  },
  {
    k: "langues", titre: "Langues", aide: "Une entrée par langue",
    libelle: "Langue", phLibelle: "ex. Anglais",
    precision: "Niveau (facultatif)", phPrecision: "ex. Courant (C1)",
    periode: null, phPeriode: "", futur: false,
  },
] as const;

async function appel(url: string, init?: RequestInit) {
  const s = await sessionActuelle();
  const r = await fetch(url, {
    ...init,
    headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${s?.access_token}`, "Content-Type": "application/json" },
  });
  return { ok: r.ok, data: await r.json().catch(() => ({})) };
}

function dateFr(iso: string) {
  try { return new Date(iso).toLocaleDateString("fr-FR"); } catch { return iso; }
}

// Champs communs (ajout manuel, édition, proposition issue du CV) : la
// date d'effet n'apparaît que pour les postes à venir.
function champsForm<T extends Champs>(
  cat: (typeof CATS)[number], valeurs: T, set: (c: T) => void,
) {
  return (
    <>
      <label>{cat.libelle}
        <input autoFocus value={valeurs.libelle} maxLength={120}
          onChange={(e) => set({ ...valeurs, libelle: e.target.value })} placeholder={cat.phLibelle} />
      </label>
      <label>{cat.precision}
        <input value={valeurs.precision_text} maxLength={240}
          onChange={(e) => set({ ...valeurs, precision_text: e.target.value })} placeholder={cat.phPrecision} />
      </label>
      {cat.periode && (
        <label>{cat.periode}
          <input value={valeurs.periode} maxLength={60}
            onChange={(e) => set({ ...valeurs, periode: e.target.value })} placeholder={cat.phPeriode} />
        </label>
      )}
      {cat.futur && (
        <label>À partir du (poste à venir, facultatif)
          <input type="date" value={valeurs.visible_a_partir_de}
            onChange={(e) => set({ ...valeurs, visible_a_partir_de: e.target.value })} />
        </label>
      )}
    </>
  );
}

export default function MaFiche() {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [erreur, setErreur] = useState("");
  const [ouvertAjout, setOuvertAjout] = useState<string | null>(null);
  const [nouveau, setNouveau] = useState<Champs>(VIDE);
  const [edition, setEdition] = useState<Champs & { id: string } | null>(null);
  const [confirmation, setConfirmation] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoErreur, setPhotoErreur] = useState("");
  const [crop, setCrop] = useState<Crop | null>(null);
  const [cguOk, setCguOk] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [propositions, setPropositions] = useState<Propositions | null>(null);
  const cadre = useRef<HTMLDivElement>(null);
  const drag = useRef<{ px: number; py: number; x: number; y: number; s: number; mode: "deplacer" | "taille" } | null>(null);

  const rafraichir = useCallback(async () => {
    const { ok, data } = await appel("/api/ma-fiche");
    if (ok) {
      setEtat(data);
      setPhotoUrl(data.photo_url ?? null);
    }
  }, []);

  useEffect(() => { rafraichir(); }, [rafraichir]);

  const associe = etat?.association?.statut === "verifie";
  const collabId = etat?.association?.collab_id ?? null;
  const declarations = (etat?.declarations ?? []).filter((d) => !d.supprime_le);
  const deCat = (k: string) => declarations.filter((d) => d.categorie === k);
  const remplies = CATS.filter((c) => deCat(c.k).length > 0).length;
  const pct = Math.round((remplies / CATS.length) * 100);

  async function ajouter(categorie: string, valeurs: Champs) {
    if (!collabId) return false;
    const { ok, data } = await appel("/api/ma-fiche", {
      method: "POST",
      body: JSON.stringify({
        collab_id: collabId, categorie,
        libelle: valeurs.libelle.trim(), precision_text: valeurs.precision_text,
        periode: valeurs.periode, visible_a_partir_de: valeurs.visible_a_partir_de,
      }),
    });
    if (!ok) { setErreur(data.error ?? "erreur"); return false; }
    setErreur("");
    return true;
  }

  async function ajouterManuel(categorie: string) {
    setErreur("");
    if (await ajouter(categorie, nouveau)) setNouveau(VIDE); // le formulaire reste ouvert pour enchaîner
    rafraichir();
  }

  async function enregistrer() {
    if (!edition) return;
    setErreur("");
    const { ok, data } = await appel("/api/ma-fiche", {
      method: "PATCH",
      body: JSON.stringify({ ...edition, libelle: edition.libelle.trim() }),
    });
    if (!ok) return setErreur(data.error ?? "erreur");
    setEdition(null);
    rafraichir();
  }

  async function supprimer(id: string) {
    await appel(`/api/ma-fiche?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (edition?.id === id) setEdition(null);
    rafraichir();
  }

  async function toutSupprimer() {
    await appel("/api/ma-fiche", { method: "DELETE" });
    setConfirmation(false);
    rafraichir();
  }

  // Import du CV : lecture locale en base64, envoi au serveur qui interroge
  // l'IA de DataParl' Chat ; les propositions reviennent pour validation.
  // L'acceptation des CGU (case cochée) part avec la requête et est
  // enregistrée côté serveur : preuve de consentement horodatée.
  async function importerCv(fichier: File) {
    if (!cguOk) return setErreur("Accepte d'abord les CGU du Chat DataParl' pour importer ton CV.");
    if (fichier.type !== "application/pdf") return setErreur("Seul un PDF peut être importé.");
    const pdf = await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result ?? "").split(",")[1] ?? "");
      r.onerror = rej;
      r.readAsDataURL(fichier);
    }).catch(() => "");
    if (!pdf) return setErreur("Lecture du fichier impossible.");
    setImportBusy(true);
    setErreur("");
    const { ok, data } = await appel("/api/ma-fiche/import", {
      method: "POST",
      body: JSON.stringify({ pdf, accepte_cgu: cguOk }),
    });
    setImportBusy(false);
    if (!ok || !data.propositions) {
      return setErreur(
        data.error === "cv_illisible" ? "CV illisible : essaie un PDF en texte plutôt qu'un scan."
          : data.error === "import non configuré" ? "L'import de CV n'est pas encore activé sur DataParl', réessaie plus tard."
          : data.error === "pdf invalide ou trop volumineux (5 Mo max)" ? data.error
          : "Import impossible pour le moment. Réessaie dans un instant.",
      );
    }
    const p = data.propositions;
    setPropositions({
      formation: p.formation ?? [], carriere: p.carriere ?? [],
      autre_activite: p.autre_activite ?? [], langues: p.langues ?? [],
    });
  }

  // Validation d'une proposition : ajout comme une saisie manuelle, puis
  // retrait de la liste (les autres restent à valider).
  async function validerProposition(k: keyof Propositions, i: number) {
    if (!propositions || !collabId) return;
    const p = propositions[k][i];
    if (!await ajouter(k, {
      libelle: p.libelle ?? "", precision_text: p.precision_text ?? "",
      periode: p.periode ?? "", visible_a_partir_de: p.visible_a_partir_de ?? "",
    })) return;
    setPropositions({ ...propositions, [k]: propositions[k].filter((_, j) => j !== i) });
    rafraichir();
  }

  async function validerToutes(k: keyof Propositions) {
    if (!propositions) return;
    for (const p of [...propositions[k]]) {
      if (!await ajouter(k, {
        libelle: p.libelle ?? "", precision_text: p.precision_text ?? "",
        periode: p.periode ?? "", visible_a_partir_de: p.visible_a_partir_de ?? "",
      })) break;
    }
    setPropositions({ ...propositions, [k]: [] });
    rafraichir();
  }

  // Photo de profil : l'image choisie reste dans le navigateur ; elle est
  // recadrée en carré (512 px, JPEG) et n'est envoyée qu'au clic sur
  // « Utiliser cette photo ». Une photo lourde devient donc légère.
  function choisirPhoto(fichier: File) {
    setPhotoErreur("");
    if (!/image\/(jpeg|png|webp)/.test(fichier.type)) return setPhotoErreur("Format non accepté : JPEG, PNG ou WebP.");
    if (fichier.size > 25 * 1024 * 1024) return setPhotoErreur("Photo trop lourde : choisis un fichier de moins de 25 Mo.");
    const src = URL.createObjectURL(fichier);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, img.naturalHeight / img.naturalWidth);
      setCrop({ src, l: img.naturalWidth, h: img.naturalHeight, x: (1 - s) / 2, y: (1 - s * img.naturalWidth / img.naturalHeight) / 2, s });
    };
    img.onerror = () => { URL.revokeObjectURL(src); setPhotoErreur("Fichier image illisible."); };
    img.src = src;
  }

  // Sélection carrée : déplacement au doigt ou à la souris, redimensionnement
  // par la poignée (coin bas droit). Coordonnées en fractions de l'image.
  function debutDrag(e: React.PointerEvent, mode: "deplacer" | "taille") {
    e.preventDefault();
    e.stopPropagation();
    if (!crop) return;
    drag.current = { px: e.clientX, py: e.clientY, x: crop.x, y: crop.y, s: crop.s, mode }; (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  }

  function pendantDrag(e: React.PointerEvent) {
    const d = drag.current;
    const r = cadre.current?.getBoundingClientRect();
    if (!d || !r || !crop) return;
    const dx = (e.clientX - d.px) / r.width;
    const dy = (e.clientY - d.py) / r.height;
    if (d.mode === "deplacer") {
      setCrop({
        ...crop,
        x: Math.min(Math.max(0, d.x + dx), 1 - crop.s),
        y: Math.min(Math.max(0, d.y + dy), 1 - crop.s * crop.l / crop.h),
      });
    } else {
      const s = Math.min(Math.min(1, crop.h / crop.l), Math.max(0.1, d.s + Math.max(dx, dy)));
      setCrop({ ...crop, s, x: Math.min(crop.x, 1 - s), y: Math.min(crop.y, 1 - s * crop.l / crop.h) });
    }
  }

  function finDrag() { drag.current = null; }

  function annulerCrop() {
    if (crop) URL.revokeObjectURL(crop.src);
    setCrop(null);
    setPhotoErreur("");
  }

  function validerCrop() {
    if (!crop) return;
    const c = document.createElement("canvas");
    c.width = 512; c.height = 512;
    const ctx = c.getContext("2d");
    if (!ctx) { setPhotoErreur("Recadrage impossible sur ce navigateur."); return; }
    const img = new Image();
    img.onload = () => {
      const cote = crop.s * crop.l;
      ctx.drawImage(img, crop.x * crop.l, crop.y * crop.h, cote, cote, 0, 0, 512, 512);
      c.toBlob(async (b) => {
        URL.revokeObjectURL(crop.src);
        setCrop(null);
        if (!b) return setPhotoErreur("Recadrage impossible sur ce navigateur.");
        await envoyerPhoto(new File([b], "photo.jpg", { type: "image/jpeg" }));
      }, "image/jpeg", 0.9);
    };
    img.onerror = () => setPhotoErreur("Recadrage impossible sur ce navigateur.");
    img.src = crop.src;
  }

  async function envoyerPhoto(fichier: File) {
    setPhotoBusy(true);
    setPhotoErreur("");
    const s = await sessionActuelle();
    const fd = new FormData();
    fd.append("photo", fichier);
    const r = await fetch("/api/ma-fiche/photo", {
      method: "POST",
      headers: { Authorization: `Bearer ${s?.access_token}` },
      body: fd,
    });
    const d = await r.json().catch(() => ({}));
    setPhotoBusy(false);
    if (r.ok) setPhotoUrl(d.photo_url ?? null);
    else setPhotoErreur(d.error ?? "Photo refusée.");
  }

  async function retirerPhoto() {
    setPhotoBusy(true);
    await appel("/api/ma-fiche/photo", { method: "DELETE" });
    setPhotoBusy(false);
    setPhotoUrl(null);
  }

  if (!etat) return <CapsuleV6><p className="muted">Chargement…</p></CapsuleV6>;

  if (!associe) {
    return (
      <CapsuleV6>
        <h1>Ma <mark>fiche</mark></h1>
        <section>
          <p>Aucune fiche collaborateur n&apos;est associée à ton compte.</p>
          <p><a className="cv6-bouton" href="/mon-compte/associer-fiche">Associer ma fiche</a></p>
        </section>
      </CapsuleV6>
    );
  }

  const restePropositions = propositions
    ? CATS.reduce((n, c) => n + (propositions[c.k as keyof Propositions]?.length ?? 0), 0)
    : 0;

  return (
    <CapsuleV6>
      <h1>Ma <mark>fiche</mark></h1>
      <p className="muted">Chaque ajout validé est publié immédiatement. La partie Parlement reste éditée par DataParl&apos;.</p>
      <p className="muted">À savoir : désassocier ton compte ou supprimer ton compte DataParl&apos; entraîne la suppression de ta fiche collaborateur complétée (profil CV, photo, éléments déclarés).</p>

      <section className={styles.entete}>
        <div className={styles.enteteGauche}>
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className={styles.avatar} src={photoUrl} alt="Ta photo de profil" />
          ) : (
            <div className={styles.avatarVide} aria-hidden>👤</div>
          )}
          <div className={styles.photoActions}>
            {!crop && (
              <ZoneDepot
                libelle="Photo de profil"
                accepte="image/jpeg,image/png,image/webp"
                indice="JPEG, PNG, WebP, 25 Mo max."
                surFichier={choisirPhoto}
              />
            )}
            {photoUrl && (
              <button className="lien" onClick={retirerPhoto} disabled={photoBusy}>Retirer la photo</button>
            )}
            <span className="muted" style={{ fontSize: ".78rem" }}>Recadrée en carré, visible sur ta fiche.</span>
            {photoErreur && <p className={styles.photoErreur} role="alert">{photoErreur}</p>}
          </div>
        </div>
        <div className={styles.avancement}>
          <div className={styles.barre}><span style={{ width: pct + "%" }}></span></div>
          <p className="muted" style={{ margin: "6px 0 0" }}>
            {remplies === 0
              ? "Renseigne au moins une rubrique pour activer ton profil CV."
              : `Profil complété à ${pct} % (${remplies} rubrique${remplies > 1 ? "s" : ""} sur ${CATS.length}).`}
          </p>
        </div>
        <a className="muted" href={`/collab/${encodeURIComponent(etat.association?.collab_slug ?? "")}`}>Voir ma fiche publique ↗</a>
      </section>

      {crop && (
        <div className={styles.cropVoile} role="dialog" aria-label="Recadrer la photo">
          <div className={styles.cropBoite}>
            <h2 style={{ margin: "0 0 8px", fontSize: "1.1rem" }}>Recadrer la photo</h2>
            <p className="muted" style={{ margin: "0 0 12px" }}>
              Déplace le carré sur ton visage, tire la poignée du coin pour l&apos;ajuster.
              Seule la zone sélectionnée est envoyée.
            </p>
            <div ref={cadre} className={styles.cropCadre}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={crop.src} alt="Aperçu de la photo" className={styles.cropImage} draggable={false} />
              <div className={styles.cropSelection}
                style={{
                  left: crop.x * 100 + "%",
                  top: crop.y * 100 + "%",
                  width: crop.s * 100 + "%",
                  height: (crop.s * crop.l / crop.h) * 100 + "%",
                }}
                onPointerDown={(e) => debutDrag(e, "deplacer")}
                onPointerMove={pendantDrag}
                onPointerUp={finDrag}
                onPointerCancel={finDrag}>
                <span className={styles.cropPoignee}
                  onPointerDown={(e) => debutDrag(e, "taille")} />
              </div>
            </div>
            <div className={styles.actions} style={{ marginTop: 14 }}>
              <button onClick={validerCrop} disabled={photoBusy}>{photoBusy ? "Envoi…" : "Utiliser cette photo"}</button>{" "}
              <button className={styles.lien} onClick={annulerCrop} disabled={photoBusy}>Annuler</button>
            </div>
          </div>
        </div>
      )}

      <section className={styles.importZone}>
        <h2 style={{ marginTop: 0 }}>Importer mon CV</h2>
        <label className={styles.cguCase}>
          <input type="checkbox" checked={cguOk} onChange={(e) => setCguOk(e.target.checked)} />
          <span>En important un CV, tu acceptes les{" "}
            <a href="/informations-legales/cgu-chat" target="_blank" rel="noopener noreferrer">CGU du Chat DataParl&apos;</a>.</span>
        </label>
        {cguOk ? (
          <ZoneDepot
            libelle="CV au format PDF"
            accepte="application/pdf"
            indice="PDF, 5 Mo max."
            surFichier={importerCv}
          />
        ) : (
          <p className="muted">Accepte d&apos;abord les CGU du Chat DataParl&apos; pour importer ton CV.</p>
        )}
        {importBusy && <p className="muted" role="status">Lecture de ton CV…</p>}
      </section>

      {propositions && restePropositions > 0 && (
        <section className={styles.propositions}>
          <h2 style={{ marginTop: 0 }}>Propositions issues de ton CV</h2>
          <p className="muted">Rien n&apos;est publié sans validation.</p>
          {CATS.map((cat) => {
            const props = propositions[cat.k as keyof Propositions] ?? [];
            if (!props.length) return null;
            return (
              <div key={cat.k} style={{ marginTop: 14 }}>
                <div className={styles.sectionTitre}>
                  <h3 style={{ margin: 0, fontSize: "1rem" }}>{cat.titre}</h3>
                  <button onClick={() => validerToutes(cat.k as keyof Propositions)}>Tout ajouter</button>
                </div>
                {props.map((p, i) => (
                  <form key={i} className={styles.form} onSubmit={(e) => { e.preventDefault(); validerProposition(cat.k as keyof Propositions, i); }}>
                    {champsForm(cat, {
                      libelle: p.libelle ?? "", precision_text: p.precision_text ?? "",
                      periode: p.periode ?? "", visible_a_partir_de: p.visible_a_partir_de ?? "",
                    }, (c) => {
                      const maj = [...props];
                      maj[i] = { libelle: c.libelle, precision_text: c.precision_text, periode: c.periode, visible_a_partir_de: c.visible_a_partir_de };
                      setPropositions({ ...propositions, [cat.k]: maj });
                    })}
                    <div className={styles.actions}>
                      <button type="submit" disabled={!(p.libelle ?? "").trim()}>Ajouter</button>{" "}
                      <button type="button" className={styles.lien} onClick={() => setPropositions({ ...propositions, [cat.k]: props.filter((_, j) => j !== i) })}>Ignorer</button>
                    </div>
                  </form>
                ))}
              </div>
            );
          })}
          <div className={styles.actions}>
            <button className={styles.lien} onClick={() => setPropositions(null)}>Ignorer toutes les propositions</button>
          </div>
        </section>
      )}

      {CATS.map((cat) => {
        const items = deCat(cat.k);
        const ajoutOuvert = ouvertAjout === cat.k;
        return (
          <section key={cat.k} className={styles.section}>
            <div className={styles.sectionTitre}>
              <h2>{cat.titre}</h2>
              {items.length > 0 && <span className={styles.compteur}>{items.length}</span>}
              <span className={styles.aide}>{cat.aide}</span>
              {!ajoutOuvert && (
                <button className={styles.ajoutBouton} onClick={() => { setOuvertAjout(cat.k); setNouveau(VIDE); }}>+ Ajouter</button>
              )}
            </div>

            {items.length === 0 && !ajoutOuvert && (
              <p className={styles.vide}>Aucune entrée. « + Ajouter » pour commencer.</p>
            )}

            {items.length > 0 && (
              <div className={styles.items}>
                {items.map((d) => {
                  const futur = d.visible_a_partir_de && new Date(d.visible_a_partir_de).getTime() > Date.now();
                  if (edition?.id === d.id) {
                    return (
                      <form key={d.id} className={styles.form} onSubmit={(e) => { e.preventDefault(); enregistrer(); }}>
                        {champsForm(cat, edition, setEdition)}
                        <div className={styles.actions}>
                          <button type="submit">Enregistrer</button>{" "}
                          <button type="button" className={styles.lien} onClick={() => setEdition(null)}>Annuler</button>
                        </div>
                      </form>
                    );
                  }
                  return (
                    <div key={d.id} className={styles.item}>
                      <div className={styles.itemTitre}>
                        <strong>{d.libelle}</strong>
                        {d.periode && <span className={styles.chip}>{d.periode}</span>}
                        {futur && <span className={styles.futur}>Publié à partir du {dateFr(d.visible_a_partir_de as string)}</span>}
                      </div>
                      {d.precision_text && <p className="muted" style={{ margin: "4px 0 0" }}>{d.precision_text}</p>}
                      <div className={styles.itemActions}>
                        <button onClick={() =>
                          setEdition({ id: d.id, libelle: d.libelle, precision_text: d.precision_text ?? "",
                            periode: d.periode ?? "", visible_a_partir_de: d.visible_a_partir_de ?? "" })
                        }>Modifier</button>
                        <button onClick={() => supprimer(d.id)}>Supprimer</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {ajoutOuvert && (
              <form className={styles.form} onSubmit={(e) => { e.preventDefault(); ajouterManuel(cat.k); }}>
                {champsForm(cat, nouveau, setNouveau)}
                <div className={styles.actions}>
                  <button type="submit" disabled={!nouveau.libelle.trim()}>Ajouter</button>{" "}
                  <button type="button" className={styles.lien} onClick={() => setOuvertAjout(null)}>Fermer</button>
                </div>
              </form>
            )}
          </section>
        );
      })}

      {erreur && <p className="erreur" role="alert">{erreur}</p>}

      <section className="zone-sensible">
        <h2>Zone sensible</h2>
        <p>
          <b>Supprimer tout mon profil CV déclaré</b> : la rubrique disparaît immédiatement de ta fiche.
          Le contenu est conservé dans nos sauvegardes internes et ne peut être restauré que sur ta demande.
          La partie « Parlement » (sources officielles) reste publiée conformément à nos règles.
        </p>
        {confirmation ? (
          <>
            <button className="danger" onClick={toutSupprimer}>Confirmer la suppression</button>{" "}
            <button className="lien" onClick={() => setConfirmation(false)}>Annuler</button>
          </>
        ) : (
          <button className="danger" onClick={() => setConfirmation(true)}>Tout supprimer</button>
        )}
      </section>
    </CapsuleV6>
  );
}
