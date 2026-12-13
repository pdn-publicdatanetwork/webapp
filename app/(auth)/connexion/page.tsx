"use client";
import { useEffect, useState } from "react";
import ConnexionFirebase from "./ConnexionFirebase";

// Porte unique de connexion : Firebase (projet dataparl-auth), servie sur
// www., api., media. et admin. L'ancienne porte GoTrue (Supabase) a été
// retirée avec la suppression du projet : Google, GitHub et le lien magique
// couvrent tous les comptes ; l'espace équipe passe la même porte, puis la
// Porte d'accès applique son second facteur (clé d'accès, code TOTP).

export default function Connexion() {
  const [surAdmin, setSurAdmin] = useState(() => typeof window !== "undefined" && window.location.hostname.startsWith("admin."));
  useEffect(() => { setSurAdmin(window.location.hostname.startsWith("admin.")); }, []);
  return <ConnexionFirebase surAdmin={surAdmin} />;
}
