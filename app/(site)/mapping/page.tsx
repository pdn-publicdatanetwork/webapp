import type { Metadata } from "next";
import MappingRecherche from "./MappingRecherche";

// Page /mapping : vue réseau d'une personne (mapping individuel), élus comme 
// collabororateurs. Les réseaux complets sont réservés aux comptes : la page 
// n'est pas indexée (arbitrage mapping du 30/11/2026).
export const metadata: Metadata = {
  title: "Mapping",
  description: "Qui travaille avec qui, pour qui, depuis quand : les relations professionnelles documentées entre élus et collaborateurs parlementaires.",
  robots: { index: false, follow: false },
};

export default function PageMapping() {
  return (
    <>
      <p className="meta" style={{ marginBottom: 0 }}>Exploration des relations parlementaires</p>
      <h1>Mapping</h1>
      <p className="lead">
        Qui travaille avec qui, pour qui, depuis quand. Les réseaux complets sont réserés aux comptes DataParl&apos; gratuits :
          chX]YHؚ]\݈[ȘYٙXݘ][ۈ؝[Y[ݰꙋ	؜܎؜Ъ𮜈\ț\ݙ\țٙژڙ[\˂Ȉ܏X\[ٔ٘ڙ\ؚHςȈۘ\ܓ؛YOHۙ]HȜݞ[O^ވX\ٚ[՛܎Ȍ͈_O[وٛ][ۈٜۙܚ[ۛٛHɘ\܎ٜ݈؛XZ\ȝ[و۞[Z]0ꈜۚ]\]YH݈\ܛۛٛKȓ\Țۛ۞[Y\țو݈ۛ\\ݚ[ٝp꜋Ȕݜșؚ\و٘ݚYڙ\ȝ[و[ٛܛX][ۈȏHٙψ˘ۛݘXݏܝZٝ\ٜϙۜ۝[Z\وHۛݘXݏ؏˂Ȉ܏ςȈ
NB