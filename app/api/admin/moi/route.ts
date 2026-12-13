import { z } from "zod";
import { audit } from "@/lib/adminAuth";
import { avecAdmin, corps, EQUIPE, erreur } from "@/lib/adminRoute";
import { majStaffD1, staffD1ParUserId } from "@/lib/adminD1";
import { changerAdresse } from "@/lib/equipe";

export const dynamic = "force-dynamic";

// Profil de la fiche équipe (signature, nom affiché), lu dans la base D1
// dataparl-accounts depuis la sortie de Supabase (l'ancien chemin lisait la
// table staff du projet auth via REST, en 402 puis projet supprimé). Le
// changement de mot de passe GoTrue a été retiré avec le projet.

export async function GET(req: Request) {
  return avecAdmin(req, async (a) => {
    const s = await staffD1ParUserId(a.userId);
    if (!s) return erreur(404, "profil introuvable");
    return { profil: { nom: s.nom, prenom: s.prenom, nom_famille: s.nom_famille, poste: s.poste, email: s.email, role: s.role } };
  }, EQUIPE);
}

const Champ = z.string().trim().max(80);
const Profil = z.object({
  prenom: Champ.max(60), nom_famille: Champ.max(60), nom: Champ.min(2), poste: Champ,
  email: z.string().trim().max(120).optional(), // administrateurs seulement
});

export async function PATCH(req: Request) {
  return avecAdmin(req, async (a) => {
    const p = Profil.safeParse(await corps(req));
    if (!p.success) return erreur(400, "vérifie les champs (nom affiché : 2 caractères au moins)");
    const { email, ...champs } = p.data;
    let adresse = a.email;
    if (email && email.toLowerCase() !== a.email.toLowerCase()) {
      if (a.role !== "admin") return erreur(403, "seuls les administrateurs changent d'adresse");
      const r = await changerAdresse(a.userId, email);
      if (!r.ok) return erreur(r.statut, r.erreur);
      adresse = r.email;
      await audit(a, "moi.adresse", r.email, { avant: a.email });
    }
    await majStaffD1(a.userId, champs);
    await audit(a, "moi.profil");
    return { ok: true, profil: { ...champs, email: adresse, role: a.role } };
  }, EQUIPE);
}
