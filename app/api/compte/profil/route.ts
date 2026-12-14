import { NextResponse } from "next/server";
import { z } from "zod";
import { majIdentiteD1 } from "@/lib/comptesD1";
import { utilisateur } from "@/lib/userAuth";

export const dynamic = "force-dynamic";

const Chaine = z.string().trim().min(1).max(60).regex(/^[\p{L}\p{N} .\x27\u2019-]+$/u);
const Corps = z.object({ prenom: Chaine, nom: Chaine });

// PUT : modifie le prénom et le nom du compte. Depuis le tour 14, l'identité
// vit dans la table comptes de dataparl-accounts (réconciliée à chaque
// session par lib/userAuth) : l'ancien updateUserById GoTrue était muet
// (REST 402 depuis le 11/12) et le formulaire paraissait enregistrer sans
// rien changer. Les comptes créés via Google ne passent pas ici : côté
// client, le formulaire est en lecture seule pour eux.
export async function PUT(req: Request) {
  const user = await utilisateur(req);
  if (!user) return NextResponse.json({ error: "connexion requise" }, { status: 401 });
  const parsed = Corps.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "prénom ou nom invalide" }, { status: 400 });
  try {
    await majIdentiteD1(user.id, parsed.data.prenom, parsed.data.nom.toUpperCase());
  } catch {
    return NextResponse.json({ error: "enregistrement impossible, réessaie" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, prenom: parsed.data.prenom, nom: parsed.data.nom.toUpperCase() });
}
