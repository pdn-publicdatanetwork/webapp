// Réseaux sociaux du Daily : composant commun aux pages /daily et
// /alertes (recette du 12/12/2026 : mêmes logos seuls sur les deux pages,
// sans pastille, sans bordure, sans fond).
import "./reseaux.css";

type Reseau = { href: string; nom: string; d: string };

const RESEAUX: Reseau[] = [
  { href: "https://x.com/DataParl_fr", nom: "X", d: "M18.9 2H22l-6.8 7.8L23.2 22h-6.4l-5-7.5L5.2 22H2l8.2-9.4L.8 2h6.6l4.6 6.9L18.9 2Zm-1.1 18h1.7L6.5 4H4.7z" },
  { href: "https://bsky.app/profile/dataparl.bsky.social", nom: "Bluesky", d: "M12 10.8C10.9 8.6 7.9 4.5 5.1 2.5 2.4.6 1.4 1 1 1.3.5 1.6.4 2.5.4 3c0 .6.3 5.5.5 6.2.7 2.6 3.2 3.5 5.6 3.2-3.5.5-6.6 1.8-2.5 6.4 4.5 4.7 6.2-1 8-4.4 1.8 3.4 3.5 9.1 8 4.4 4.1-4.6 1-5.9-2.5-6.4 2.4.3 4.9-.6 5.6-3.2.2-.7.5-5.6.5-6.2 0-.5-.1-1.4-.6-1.7-.4-.3-1.4-.7-4.1 1.2-2.8 2-5.8 6.1-6.9 8.3Z" },
  { href: "https://t.me/s/dataparl_daily", nom: "Telegram", d: "M21.8 3.2 2.4 10.7c-1.3.5-1.3 1.2-.2 1.5l5 1.6 11.6-7.3c.5-.3 1-.1.6.2l-9.4 8.5-.4 5c.6 0 .8-.3 1.1-.6l2.4-2.3 5 3.7c.9.5 1.5.2 1.7-.9l3.3-15.5c.3-1.3-.5-1.8-1.3-1.4Z" },
];

export default function ReseauxSociaux() {
  return (
    <nav className="reseaux-sociaux" aria-label="Le Daily sur les réseaux sociaux">
      {RESEAUX.map((r) => (
        <a key={r.href} href={r.href} title={r.nom} aria-label={"Lire le Daily sur " + r.nom} target="_blank" rel="noopener noreferrer">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={r.d} /></svg>
        </a>
      ))}
    </nav>
  );
}
