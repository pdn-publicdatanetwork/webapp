"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { ADSENSE_CLIENT, ADSENSE_SLOT } from "@/lib/env";
import { chargerPub, pubAutorisee, suivrePublicite } from "@/lib/consentement";

function Emplacement({ identifiant, format }: { identifiant: string; format: string }) {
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
    <div style={{ margin: "28px 0", minHeight: 90 }}>
      <ins
        ref={ins}
        className="adsbygoogle"
        style={{ display: "block" }}
        data-ad-client={ADSENSE_CLIENT}
        data-ad-slot={identifiant}
        data-ad-format={format}
        data-full-width-responsive="true"
      />
    </div>
  );
}

// Aucun emplacement tant que le consentement, le réglage admin et la route
// ne sont pas validés. Une navigation Next.js monte un nouveau slot, pas un
// ancien élément déjà traité par Google.
export default function PubGoogle({ slot, format = "auto" }: { slot?: string; format?: string }) {
  const pathname = usePathname();
  const autorise = useSyncExternalStore(suivrePublicite, pubAutorisee, () => false);
  const identifiant = slot ?? ADSENSE_SLOT;
  if (!autorise || !identifiant) return null;
  return <Emplacement key={pathname + ":" + identifiant + ":" + format} identifiant={identifiant} format={format} />;
}
