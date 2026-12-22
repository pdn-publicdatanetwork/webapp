"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { ADSENSE_CLIENT, ADSENSE_SLOT } from "@/lib/env";
import { chargerPub, pubAutorisee, suivrePublicite } from "@/lib/consentement";

// Charte publicitaire : formats verrouillés à horizontal (bannières 728x90 en
// desktop, 320x100 en mobile, servies par AdSense selon la largeur) ou
// rectangle (300x250), jamais « auto » ni plein écran responsive. La hauteur
// est réservée par format : la mise en page ne bouge pas quand l'annonce
// arrive (anti-CLS) et un emplacement non rempli reste discret.
const FORMATS = ["horizontal", "rectangle"] as const;
type Format = (typeof FORMATS)[number];
const FORMAT_DEFAUT: Format = "horizontal";
const HAUTEURS: Record<Format, number> = { horizontal: 100, rectangle: 250 };

function Emplacement({ identifiant, format }: { identifiant: string; format: Format }) {
  const ins = useRef<HTMLModElement>(null);
  const pousse = useRef(false);
  useEffect(() => {
    if (!ins.current || pousse.current || !chargerPub()) return;
    try {
      const w = window as unknown as { adsbygoogle?: unknown[] };
      w.adsbygoogle = w.adsbygoogle ?? [];
      w.adsbygoogle.push({});
      pousse.current = true;
    } catch { /* AdSense indisponible : la page reste utilisable. */ }
  }, []);
  return (
    <div style={{ margin: "28px 0", minHeight: HAUTEURS[format] }}>
      <ins
        ref={ins}
        className="adsbygoogle"
        style={{ display: "block" }}
        data-ad-client={ADSENSE_CLIENT}
        data-ad-slot={identifiant}
        data-ad-format={format}
      />
    </div>
  );
}

// Aucun emplacement tant que le consentement, le réglage admin et la route
// ne sont pas validés. Une navigation Next.js monte un nouveau slot, pas un
// ancien élément déjà traité par Google.
export default function PubGoogle({ slot, format }: { slot?: string; format?: string }) {
  const pathname = usePathname();
  const autorise = useSyncExternalStore(suivrePublicite, pubAutorisee, () => false);
  const identifiant = slot ?? ADSENSE_SLOT;
  // Verrou charte : tout format hors liste (notamment « auto », servi en
  // production depuis le 13/11 alors que la charte l'interdit) retombe sur
  // horizontal. Un futur appelant ne peut pas déverrouiller seul.
  const verrouille: Format = FORMATS.includes(format as Format) ? (format as Format) : FORMAT_DEFAUT;
  if (!autorise || !identifiant) return null;
  return <Emplacement key={pathname + ":" + identifiant + ":" + verrouille} identifiant={identifiant} format={verrouille} />;
}
