// Précisions éditoriales affichées sur les fiches collaborateurs et dans les
// équipes des élus : alias, renommage par la source. Clé : collab_cle.
// Chaque entrée correspond soit à un tranchement documenté dans le pipeline
// (data/doutes.csv du dépôt collaborateurs), soit à une précision éditoriale
// sourcée (alias, nom d'usage) ; le rendre ici seulement avec ses sources.
export type NoteCollab = { texte: string; sources: { nom: string; url: string }[] };

export const NOTES_COLLAB: Record<string, NoteCollab> = {
  "chalendard robin": {
    texte:
      "Deux fiches distinctes existaient : la même personne est inscrite sous le nom « Robin Michel » dans les listes officielles de l'Assemblée nationale jusqu'en février 2026, puis sous le nom de « Robin Chalendard »",
    sources: [
      {
        nom: "Europe 1",
        url: "https://www.europe1.fr/police-justice/mort-de-quentin-un-deuxieme-assistant-parlementaire-de-raphael-arnault-fait-partie-des-personnes-interpellees-899113",
      },
      {
        nom: "TF1 Info",
        url: "https://www.tf1info.fr/politique/verif-l-assistant-parlementaire-de-raphael-arnault-a-t-il-ete-embauche-sous-pseudo-a-l-assemblee-nationale-2425716.html",
      },
    ],
  },
  "adrian galvan": {
    texte:
      "Inscrit sous le nom d'usage « Adrian Galvan » dans les listes officielles de l'Assemblée nationale : il s'agit d'Adrian Besseyre, qui n'a pas changé de nom à l'état civil",
    sources: [
      {
        nom: "Wikipédia",
        url: "https://fr.wikipedia.org/wiki/Mort_de_Quentin_Deranque",
      },
      {
        nom: "Zoomdici",
        url: "https://www.zoomdici.fr/actualite/affaire-quentin-deranque-un-suspect-de-haute-loire-libere-lautre-poursuivi",
      },
      {
        nom: "Observatoire des violences",
        url: "https://www.observatoire-violences.fr/articles/lyon-quentin-militant-nationaliste-de-23-ans-assassine-par-des-antifas-de-la-jeune-garde",
      },
    ],
  },
  // ---------------------------------------------------------------------------
  // Renommages d'orthographe détectés par le pipeline et tranchés dans
  // data/doutes.csv du dépôt collaborateurs (cas memes_elus, palier quasi
  // certain) : deux fiches ou plus, une seule personne. Texte affiché dans la
  // carte « Précision » ; sources internes (listes officielles) donc vides.
  // ---------------------------------------------------------------------------
  "acquier deguara noemie": {
    texte:
      "Inscrite sous l'orthographe « Noémie Deguara » dans les listes officielles de l'Assemblée nationale jusqu'en mai 2024, puis sous l'orthographe « Noémie Deguara Acquier »",
    sources: [],
  },
  "adelaide choulot de de lavenne": {
    texte:
      "Inscrite sous l'orthographe « Adélaïde De Choulot » dans les listes officielles de l'Assemblée nationale jusqu'en juillet 2017, puis sous l'orthographe « Adélaïde De Lavenne de Choulot »",
    sources: [],
  },
  "adrien vogel": {
    texte:
      "Inscrit sous l'orthographe « Andrien Vogel » dans les listes officielles de l'Assemblée nationale jusqu'en décembre 2023, puis sous l'orthographe « Adrien Vogel »",
    sources: [],
  },
  "agathe aurelia duquaire": {
    texte:
      "Inscrite sous l'orthographe « Aurélie-Agathe Duquaire » dans les listes officielles de l'Assemblée nationale jusqu'en novembre 2022, puis sous l'orthographe « Aurélia-Agathe Duquaire »",
    sources: [],
  },
  "ajrouche camille fortin": {
    texte:
      "Inscrite sous l'orthographe « Camille AJROUCHE » dans les listes officielles du Sénat jusqu'en juillet 2017, puis sous l'orthographe « Camille AJROUCHE-FORTIN »",
    sources: [],
  },
  "albane de philpin piepape": {
    texte:
      "Inscrite sous l'orthographe « Albane Philpin de Piépage » dans les listes officielles de l'Assemblée nationale jusqu'en juin 2020, puis sous l'orthographe « Albane Philpin de Piépape »",
    sources: [],
  },
  "albane duteurtre huard": {
    texte:
      "Inscrite sous l'orthographe « Albane Duteurtre » jusqu'en juillet 2021, puis brièvement sous l'orthographe « Albane Huard », puis sous l'orthographe « Albane Duteurtre-Huard »",
    sources: [],
  },
  "alcaraz alix soler": {
    texte:
      "Inscrit sous l'orthographe « Alix ALCARAZ » dans les listes officielles du Sénat jusqu'en février 2017, puis sous l'orthographe « Alix SOLER-ALCARAZ »",
    sources: [],
  },
  "aldea fourmont malina": {
    texte:
      "Inscrite sous l'orthographe « Malinia Aldea-Fourmont » dans les listes officielles de l'Assemblée nationale jusqu'en août 2018, puis sous l'orthographe « Malina Aldea-Fourmont »",
    sources: [],
  },
  "allard juliette": {
    texte:
      "Inscrite sous l'orthographe « Juliette Juliette » dans les listes officielles de l'Assemblée nationale jusqu'en avril 2021, puis sous l'orthographe « Juliette Allard »",
    sources: [],
  },
  "anne gabrielle jouffrey mathieu": {
    texte:
      "Inscrite sous l'orthographe « Anne-Gabrielle MATHIEU » dans les listes officielles du Sénat jusqu'en septembre 2021, puis sous l'orthographe « Anne-Gabrielle JOUFFREY-MATHIEU »",
    sources: [],
  },
  "anne karababa leburgue": {
    texte:
      "Inscrite sous l'orthographe « Anne LEBURGUE » dans les listes officielles du Sénat jusqu'en février 2017, puis sous l'orthographe « Anne LEBURGUE-KARABABA »",
    sources: [],
  },
  "anne leboulanger": {
    texte:
      "Inscrite sous l'orthographe « Anne Leboulanger-Mathis » dans les listes officielles de l'Assemblée nationale jusqu'en mars 2017, puis sous l'orthographe « Anne Leboulanger »",
    sources: [],
  },
  "anthony de lassee": {
    texte:
      "Inscrit sous l'orthographe « Anthony Marie De Lassée » dans les listes officielles de l'Assemblée nationale jusqu'en février 2018, puis sous l'orthographe « Anthony De Lassée »",
    sources: [],
  },
  "ariane enaud forgues": {
    texte:
      "Inscrite sous l'orthographe « Ariane Forgues » dans les listes officielles de l'Assemblée nationale jusqu'en octobre 2019, puis sous l'orthographe « Ariane Forgues-Enaud »",
    sources: [],
  },
  "armel le ruyet": {
    texte:
      "Inscrite sous l'orthographe « Armel lLe Ruyet » dans les listes officielles de l'Assemblée nationale jusqu'en octobre 2020, puis sous l'orthographe « Armel Le Ruyet »",
    sources: [],
  },
  "attal molere rachel": {
    texte:
      "Inscrite sous l'orthographe « Rachel Molère-Attal » dans les listes officielles de l'Assemblée nationale ; une fiche distincte « Rachel Molère » y est brièvement apparue en octobre 2022 : il s'agit de la même personne",
    sources: [],
  },
  "aubert brielle mathis": {
    texte:
      "Inscrit sous l'orthographe « Mathias Aubert Brielle » dans les listes officielles de l'Assemblée nationale jusqu'en octobre 2023, puis sous l'orthographe « Mathis Aubert Brielle »",
    sources: [],
  },
  "aude chavane": {
    texte:
      "Inscrite sous l'orthographe « Aude GOUBLE-CHAVANE » dans les listes officielles du Sénat jusqu'en octobre 2015, puis sous l'orthographe « Aude CHAVANE »",
    sources: [],
  },
  "audrey le vavasseur": {
    texte:
      "Inscrite sous l'orthographe « Audrey Levavasseur » dans les listes officielles de l'Assemblée nationale jusqu'en novembre 2024, puis sous l'orthographe « Audrey Le Vavasseur »",
    sources: [],
  },
  "aurelien battut": {
    texte:
      "Inscrit sous l'orthographe « Aurléien Battut » dans les listes officielles de l'Assemblée nationale jusqu'en décembre 2021, puis sous l'orthographe « Aurélien Battut »",
    sources: [],
  },
  "aziza nouioua": {
    texte:
      "Inscrite sous l'orthographe « Aziza Mouioua » dans les listes officielles de l'Assemblée nationale jusqu'en juillet 2022, puis sous l'orthographe « Aziza Nouioua »",
    sources: [],
  },
  "barberis matthieu": {
    texte:
      "Inscrit sous l'orthographe « Mathieu Barberis » dans les listes officielles de l'Assemblée nationale jusqu'en septembre 2025, puis sous l'orthographe « Matthieu Barberis »",
    sources: [],
  },
  "bardon paul": {
    texte:
      "Inscrit sous l'orthographe « Paul Baron » dans les listes officielles de l'Assemblée nationale jusqu'en mai 2021, puis sous l'orthographe « Paul Bardon »",
    sources: [],
  },
  "beau fournier melanie": {
    texte:
      "Inscrite sous l'orthographe « Mélanie Fournier » dans les listes officielles de l'Assemblée nationale jusqu'en juin 2019, puis sous l'orthographe « Mélanie Beau-Fournier »",
    sources: [],
  },
  "benjamin chaix": {
    texte:
      "Inscrit sous l'orthographe « Benjamin Chaix-morel » dans les listes officielles de l'Assemblée nationale jusqu'en février 2019, puis sous l'orthographe « Benjamin Chaix »",
    sources: [],
  },
  "benoit de la moriniere": {
    texte:
      "Inscrit sous l'orthographe « Benoît Le Lièvre de la Morinière » dans les listes officielles de l'Assemblée nationale jusqu'en septembre 2018, puis sous l'orthographe « Benoît de la Morinière »",
    sources: [],
  },
  "biliana ilic": {
    texte:
      "Inscrite sous l'orthographe « Biljana ILIC » dans les listes officielles du Sénat jusqu'en février 2025, puis sous l'orthographe « Biliana ILIC »",
    sources: [],
  },
  "boissard de kilien messai": {
    texte:
      "Inscrit sous l'orthographe « Kilien Messaï » dans les listes officielles de l'Assemblée nationale jusqu'en novembre 2018, puis sous l'orthographe « Kilien Messaï de Boissard »",
    sources: [],
  },
  "bonte favre valentine": {
    texte:
      "Inscrite sous l'orthographe « Valentine Faure-Bonté » dans les listes officielles de l'Assemblée nationale jusqu'en septembre 2020, puis sous l'orthographe « Valentine Favre-Bonté »",
    sources: [],
  },
  "bouillon chahbi ines": {
    texte:
      "Inscrite sous l'orthographe « Inès Chahbi » dans les listes officielles jusqu'en octobre 2019, puis sous l'orthographe « Inès BOUILLON-CHAHBI »",
    sources: [],
  },
  "bousquet olivier pierre": {
    texte:
      "Inscrit sous l'orthographe « Pierre Bousquet » dans les listes officielles de l'Assemblée nationale jusqu'en août 2017, puis sous l'orthographe « Pierre-Olivier Bousquet »",
    sources: [],
  },
  "bremond caroline forest": {
    texte:
      "Inscrite sous l'orthographe « Caroline BREMOND » dans les listes officielles du Sénat jusqu'en janvier 2016, puis sous l'orthographe « Caroline BREMOND-FOREST »",
    sources: [],
  },
  "brikh harris": {
    texte:
      "Inscrit sous l'orthographe « Harrys Brikh » dans les listes officielles de l'Assemblée nationale jusqu'en janvier 2022, puis sous l'orthographe « Harris Brikh »",
    sources: [],
  },
  "burnand galpin vincent": {
    texte:
      "Inscrit sous l'orthographe « Vincent Burnaud-Galpin » dans les listes officielles de l'Assemblée nationale jusqu'en juillet 2022, puis sous l'orthographe « Vincent Burnand-Galpin »",
    sources: [],
  },
  "camilia hamed m said": {
    texte:
      "Inscrite sous l'orthographe « Camilia Hamed-Said » dans les listes officielles de l'Assemblée nationale jusqu'en septembre 2017, puis sous l'orthographe « Camilia M'Hamed-Said »",
    sources: [],
  },
  "camille lenen vieira": {
    texte:
      "Inscrite sous l'orthographe « Camille Ghislaine Marie Vieira-Lenen » dans les listes officielles de l'Assemblée nationale jusqu'en mai 2017, puis sous l'orthographe « Camille Vieira-Lenen »",
    sources: [],
  },
  "carteron michele": {
    texte:
      "Inscrite successivement sous les orthographes « Michèle BARDOT » jusqu'en septembre 2018, « Michèle BARDOT-CARTERON » jusqu'en décembre 2019, puis « Michèle CARTERON »",
    sources: [],
  },
  "celine plescy": {
    texte:
      "Inscrite sous l'orthographe « Céline PLESCY-MARQUOIN » dans les listes officielles du Sénat jusqu'en novembre 2019, puis sous l'orthographe « Céline Plescy »",
    sources: [],
  },
  "chambon leopoldine": {
    texte:
      "Inscrite sous l'orthographe « Lépoldine Chambon » dans les listes officielles de l'Assemblée nationale jusqu'en septembre 2017, puis sous l'orthographe « Léopoldine Chambon »",
    sources: [],
  },
  "chantal louis williatte": {
    texte:
      "Inscrite sous l'orthographe « Chantal Williatte » dans les listes officielles de l'Assemblée nationale jusqu'en novembre 2017, puis sous l'orthographe « Chantal Louis-Williatte »",
    sources: [],
  },
  "chonville nadia": {
    texte:
      "Inscrite sous l'orthographe « Nadia Marie Annie Chonville » dans les listes officielles de l'Assemblée nationale jusqu'en mai 2025, puis sous l'orthographe « Nadia Chonville »",
    sources: [],
  },
  "christelle duhaut laly": {
    texte:
      "Inscrite sous l'orthographe « Christelle Laly » dans les listes officielles de l'Assemblée nationale jusqu'en juin 2021, puis sous l'orthographe « Christelle Laly Duhaut »",
    sources: [],
  },
  "claire planchou": {
    texte:
      "Inscrite sous l'orthographe « Claire Laurence Planchou » dans les listes officielles de l'Assemblée nationale jusqu'en mai 2017, puis sous l'orthographe « Claire PLANCHOU »",
    sources: [],
  },
  "claire tholance": {
    texte:
      "Inscrite sous l'orthographe « Claire Tholance Gloeser » dans les listes officielles de l'Assemblée nationale jusqu'en octobre 2018, puis sous l'orthographe « Claire Tholance »",
    sources: [],
  },
  "clement monville plouze": {
    texte:
      "Inscrit sous l'orthographe « Clément Plouze-Nonville » dans les listes officielles de l'Assemblée nationale jusqu'en avril 2018, puis sous l'orthographe « Clément Plouze-Monville »",
    sources: [],
  },
  "cornevaux remi": {
    texte:
      "Inscrit sous l'orthographe « Rémi Cornvevaux » dans les listes officielles de l'Assemblée nationale jusqu'en juillet 2022, puis sous l'orthographe « Rémi Cornevaux »",
    sources: [],
  },
  "creton lucile": {
    texte:
      "Inscrite sous l'orthographe « Lucile CRETON-FERAT » dans les listes officielles du Sénat jusqu'en janvier 2016, puis sous l'orthographe « Lucile CRETON »",
    sources: [],
  },
  "cyprien demaegdt": {
    texte:
      "Inscrit sous l'orthographe « Cyprien Demaert » dans les listes officielles de l'Assemblée nationale jusqu'en septembre 2017, puis sous l'orthographe « Cyprien Demaegdt »",
    sources: [],
  },
  "de deloche jorna joseph marie": {
    texte:
      "Inscrite sous l'orthographe « Marie-Joseph DELOCHE » dans les listes officielles du Sénat jusqu'en décembre 2017, puis sous l'orthographe « Marie-Joseph de JORNA DELOCHE »",
    sources: [],
  },
  "de h keranflec poupard stephanie": {
    texte:
      "Inscrite sous l'orthographe « Stéphanie POUPARD » dans les listes officielles du Sénat jusqu'en janvier 2016, puis sous l'orthographe « Stéphanie POUPARD de KERANFLEC'H »",
    sources: [],
  },
  "de maupeou segolene": {
    texte:
      "Inscrite sous l'orthographe « Ségolène de MAUPEOU d'ABLEIGES de MONBAIL » dans les listes officielles du Sénat jusqu'en novembre 2023, puis sous l'orthographe « Ségolène de MAUPEOU »",
    sources: [],
  },
  "de miroschedji stephane": {
    texte:
      "Inscrit sous l'orthographe « Stéphane de Mirochesdji » dans les listes officielles de l'Assemblée nationale jusqu'en février 2021, puis sous l'orthographe « Stéphane de Miroschedji »",
    sources: [],
  },
  "dho nathalie roques": {
    texte:
      "Inscrite sous l'orthographe « Nathalie DHO » dans les listes officielles du Sénat jusqu'en février 2020, puis sous l'orthographe « Nathalie DHO-ROQUES »",
    sources: [],
  },
  "dognin victoria": {
    texte:
      "Inscrite sous l'orthographe « Victoria Dagnin » dans les listes officielles de l'Assemblée nationale jusqu'en novembre 2023, puis sous l'orthographe « Victoria Dognin »",
    sources: [],
  },
  "du durieu mathilde pradel": {
    texte:
      "Inscrite successivement sous les orthographes « Mathilde Marie Durieu Dupradel » jusqu'en janvier 2018, « Mathilde Marie Durieu Du pradel » jusqu'en février 2018, puis « Mathilde Durieu du Pradel »",
    sources: [],
  },
  "dumas myriam": {
    texte:
      "Inscrite sous l'orthographe « Myriam Lougraida-Dumas » dans les listes officielles de l'Assemblée nationale jusqu'en septembre 2017, puis sous l'orthographe « Myriam Dumas »",
    sources: [],
  },
  "dutarde fourtic yseline": {
    texte:
      "Inscrite sous l'orthographe « Yseline FOURTIC » dans les listes officielles du Sénat jusqu'en février 2021, puis sous l'orthographe « Yseline FOURTIC-DUTARDE »",
    sources: [],
  },
  "edith sellier": {
    texte:
      "Inscrite sous l'orthographe « Edith Sellier-Pascal » dans les listes officielles de l'Assemblée nationale jusqu'en avril 2024, puis sous l'orthographe « Edith Sellier »",
    sources: [],
  },
  "eliane pires": {
    texte:
      "Inscrite sous l'orthographe « Eliane Monteiro Pires » dans les listes officielles de l'Assemblée nationale jusqu'en octobre 2022, puis sous l'orthographe « Eliane Pires »",
    sources: [],
  },
  "esther manon": {
    texte:
      "Inscrite successivement sous les orthographes « Esther Hervieu » jusqu'en juillet 2020, « Esther Esther Hervieu » jusqu'en décembre 2020, « Manon Esther Hervieu » jusqu'en janvier 2023, puis « Manon Esther »",
    sources: [],
  },
  "florence rodinger": {
    texte:
      "Inscrite sous l'orthographe « Florence RODINGER-DEMILLY » dans les listes officielles du Sénat jusqu'en janvier 2016, puis sous l'orthographe « Florence RODINGER »",
    sources: [],
  },
  "fraisse frederic": {
    texte:
      "Inscrit sous l'orthographe « Frédéric Fraysse » dans les listes officielles de l'Assemblée nationale jusqu'en janvier 2018, puis sous l'orthographe « Frédéric Fraisse »",
    sources: [],
  },
  "gagnebin nasha weber": {
    texte:
      "Inscrit sous l'orthographe « Nasha Gagnebin » dans les listes officielles de l'Assemblée nationale jusqu'en août 2018, puis sous l'orthographe « Nasha Gagnebin-Weber »",
    sources: [],
  },
  "gautier lagarde": {
    texte:
      "Inscrit sous l'orthographe « Gautier Boudinet-Lagarde » dans les listes officielles de l'Assemblée nationale jusqu'en janvier 2021, puis sous l'orthographe « Gautier Lagarde »",
    sources: [],
  },
  "georget roxanne": {
    texte:
      "Inscrite sous l'orthographe « Roxane Georget » dans les listes officielles de l'Assemblée nationale jusqu'en août 2021, puis sous l'orthographe « Roxanne Georget »",
    sources: [],
  },
  "geraldine noaillon": {
    texte:
      "Inscrite sous l'orthographe « Géraldine NOAILLON-FAILLE » dans les listes officielles du Sénat jusqu'en mars 2018, puis sous l'orthographe « Géraldine NOAILLON »",
    sources: [],
  },
  "graet le nicolas": {
    texte:
      "Inscrit sous l'orthographe « Nicolas Caure le Graet » dans les listes officielles de l'Assemblée nationale jusqu'en novembre 2023, puis sous l'orthographe « Nicolas Le Graët »",
    sources: [],
  },
  "gritti nathalie rival": {
    texte:
      "Inscrite sous l'orthographe « Nathalie Rival » dans les listes officielles de l'Assemblée nationale jusqu'en juin 2022, puis sous l'orthographe « Nathalie Gritti-Rival »",
    sources: [],
  },
  "gromil joy le liboux": {
    texte:
      "Inscrite sous l'orthographe « Joy Gromil » dans les listes officielles de l'Assemblée nationale jusqu'en juin 2019, puis sous l'orthographe « Joy Le Liboux-Gromil »",
    sources: [],
  },
  "hagobian marjorie": {
    texte:
      "Inscrite sous l'orthographe « Marjorie Hagobian-Mazille » dans les listes officielles de l'Assemblée nationale jusqu'en décembre 2017, puis sous l'orthographe « Marjorie Hagobian »",
    sources: [],
  },
  "hanima ibrahima jouwaou": {
    texte:
      "Inscrite sous l'orthographe « Hanima IBRAHIMA » dans les listes officielles du Sénat jusqu'en juin 2017, puis sous l'orthographe « Hanima IBRAHIMA-JOUWAOU »",
    sources: [],
  },
  "harielle lesueur": {
    texte:
      "Inscrite sous l'orthographe « Marielle Lesueur » dans les listes officielles de l'Assemblée nationale jusqu'en mai 2021, puis sous l'orthographe « Harielle Lesueur »",
    sources: [],
  },
  "homolle marie milan": {
    texte:
      "Inscrite sous l'orthographe « Marie Milan » dans les listes officielles de l'Assemblée nationale jusqu'en janvier 2024, puis sous l'orthographe « Marie Milan-Homolle »",
    sources: [],
  },
  "hugo isadora provost": {
    texte:
      "Inscrite sous l'orthographe « Isadora Provost » dans les listes officielles de l'Assemblée nationale jusqu'en octobre 2017, puis sous l'orthographe « Isadora Hugo Provost »",
    sources: [],
  },
  "ilhan karakaya turkan": {
    texte:
      "Inscrite sous l'orthographe « Türkân Ilhan » dans les listes officielles de l'Assemblée nationale jusqu'en janvier 2024, puis sous l'orthographe « Türkân Ilhan-Karakaya »",
    sources: [],
  },
  "imoula layla": {
    texte:
      "Inscrite sous l'orthographe « Leyla Imoula » dans les listes officielles de l'Assemblée nationale jusqu'en novembre 2017, puis sous l'orthographe « Layla Imoula »",
    sources: [],
  },
  "inayat mdahoma": {
    texte:
      "Inscrite sous l'orthographe « Inayat MADI MDAHOMA » dans les listes officielles du Sénat jusqu'en janvier 2016, puis sous l'orthographe « Inayat MDAHOMA »",
    sources: [],
  },
  "isabelle maligne": {
    texte:
      "Inscrite sous l'orthographe « Isabelle Maligne-Perruchot » dans les listes officielles de l'Assemblée nationale jusqu'en janvier 2019, puis sous l'orthographe « Isabelle Maligne »",
    sources: [],
  },
  "issermann vanessa": {
    texte:
      "Inscrite sous l'orthographe « Vanessa Hinkel-Issermann » dans les listes officielles de l'Assemblée nationale jusqu'en mai 2023, puis sous l'orthographe « Vanessa Issermann »",
    sources: [],
  },
  "jacques kamga peka": {
    texte:
      "Inscrit sous l'orthographe « Jacques Calvin KAMGA PEKA » dans les listes officielles du Sénat jusqu'en octobre 2021, puis sous l'orthographe « Jacques KAMGA PEKA »",
    sources: [],
  },
  "jalton murielle": {
    texte:
      "Inscrite sous l'orthographe « Murielle JALTON-MEPHON » dans les listes officielles du Sénat jusqu'en juin 2015, puis sous l'orthographe « Murielle JALTON »",
    sources: [],
  },
  "janvrin thomas": {
    texte:
      "Inscrit sous l'orthographe « Thomas JANVRIN-COSNARD » dans les listes officielles du Sénat jusqu'en septembre 2026, puis sous l'orthographe « Thomas JANVRIN »",
    sources: [],
  },
  "jennifer payen": {
    texte:
      "Inscrite sous l'orthographe « Jennyfer Payen » dans les listes officielles de l'Assemblée nationale jusqu'en novembre 2022, puis sous l'orthographe « Jennifer Payen »",
    sources: [],
  },
  "julien leonardelli": {
    texte:
      "Inscrit sous l'orthographe « Julien Leornardelli » dans les listes officielles de l'Assemblée nationale jusqu'en octobre 2023, puis sous l'orthographe « Julien Leonardelli »",
    sources: [],
  },
  "larher mael yann": {
    texte:
      "Inscrit sous l'orthographe « Yann-Mahël Larher » dans les listes officielles de l'Assemblée nationale jusqu'en avril 2025, puis sous l'orthographe « Yann-Maël Larher »",
    sources: [],
  },
  "laurent nicole teke": {
    texte:
      "Inscrite sous l'orthographe « Nicole TEKE » dans les listes officielles du Sénat jusqu'en juin 2022, puis sous l'orthographe « Nicole TEKE-LAURENT »",
    sources: [],
  },
  "le lou nabasque": {
    texte:
      "Inscrite sous l'orthographe « Lou Le Nabasque-Ganachaud » dans les listes officielles de l'Assemblée nationale jusqu'en mars 2019, puis sous l'orthographe « Lou Le Nabasque »",
    sources: [],
  },
  "lindy pollet": {
    texte:
      "Inscrite sous l'orthographe « Lindy POLLET-LHOTE » dans les listes officielles du Sénat jusqu'en juin 2017, puis sous l'orthographe « Lindy Pollet »",
    sources: [],
  },
  "lippmann martin": {
    texte:
      "Inscrit sous l'orthographe « Martin Lippmann Neubauer » dans les listes officielles de l'Assemblée nationale jusqu'en août 2018, puis sous l'orthographe « Martin Lippmann »",
    sources: [],
  },
  "marc siffert sirvent": {
    texte:
      "Inscrit sous l'orthographe « Marc Siffert Servent » dans les listes officielles de l'Assemblée nationale jusqu'en septembre 2017, puis sous l'orthographe « Marc Siffert Sirvent »",
    sources: [],
  },
  "marie spring": {
    texte:
      "Inscrite sous l'orthographe « Spring Spring » dans les listes officielles de l'Assemblée nationale jusqu'en avril 2023, puis sous l'orthographe « Marie Spring »",
    sources: [],
  },
  "mario moreau": {
    texte:
      "Inscrit sous l'orthographe « Jules Mario MOREAU » dans les listes officielles du Sénat jusqu'en février 2025, puis sous l'orthographe « Mario MOREAU »",
    sources: [],
  },
  "martinon pigeat valerie": {
    texte:
      "Inscrite sous l'orthographe « Valérie PIGEAT » dans les listes officielles du Sénat jusqu'en mars 2023, puis sous l'orthographe « Valérie MARTINON PIGEAT »",
    sources: [],
  },
  "mathilde thuet": {
    texte:
      "Inscrite sous l'orthographe « Matihilde Thuet » dans les listes officielles de l'Assemblée nationale jusqu'en décembre 2020, puis sous l'orthographe « Mathilde Thuet »",
    sources: [],
  },
  "melanie vasselin": {
    texte:
      "Inscrite sous l'orthographe « Mélanie Marie Claudine Françoise Vasselin » dans les listes officielles de l'Assemblée nationale jusqu'en juillet 2020, puis sous l'orthographe « Mélanie Vasselin »",
    sources: [],
  },
  "moulinat sebastien": {
    texte:
      "Inscrit sous l'orthographe « Sébastien Moulinat-kergoat » dans les listes officielles de l'Assemblée nationale jusqu'en septembre 2017, puis sous l'orthographe « Sébastien Moulinat »",
    sources: [],
  },
  "olgun tulay": {
    texte:
      "Inscrite sous l'orthographe « Talay Olgun » dans les listes officielles de l'Assemblée nationale jusqu'en août 2022, puis sous l'orthographe « Tülay Olgun »",
    sources: [],
  },
  "petit sandy": {
    texte:
      "Inscrite sous l'orthographe « Petit Petit » dans les listes officielles de l'Assemblée nationale jusqu'en février 2021, puis sous l'orthographe « Sandy Petit »",
    sources: [],
  },
  "regine vilain": {
    texte:
      "Inscrite sous l'orthographe « Régine VILAIN-MOOKHERJEE » dans les listes officielles du Sénat jusqu'en janvier 2016, puis sous l'orthographe « Régine VILAIN »",
    sources: [],
  },
  "sandrine scali": {
    texte:
      "Inscrite sous l'orthographe « Sandrine Scali-Agazzini » dans les listes officielles de l'Assemblée nationale jusqu'en septembre 2017, puis sous l'orthographe « Sandrine Scali »",
    sources: [],
  },
  "stephanie tantart": {
    texte:
      "Inscrite sous l'orthographe « Stéphanie TANTART GROSDIDIER » dans les listes officielles du Sénat jusqu'en mars 2018, puis sous l'orthographe « Stéphanie TANTART »",
    sources: [],
  },
};

// Rendu partagé des sources d'une précision (liens externes), utilisé sur la
// fiche collaborateur et dans le tableau d'équipe de la page élu.
export function SourcesNoteCollab({ cle }: { cle: string }) {
  const note = NOTES_COLLAB[cle];
  if (!note || note.sources.length === 0) return null;
  return (
    <>
      {" "}Sources :{" "}
      {note.sources.map((s, i) => (
        <span key={s.url}>
          {i ? ", " : ""}
          <a href={s.url} target="_blank" rel="noopener noreferrer">{s.nom}</a>
        </span>
      ))}
    </>
  );
}
