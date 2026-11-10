// Coutures de F-040-AC7 : les fichiers qui lisent Entrée ou sortent du bloc code sont inscrits à un
// consommateur dont le test les exerce, et les appelants des composants de la page, comme les états que
// rend la zone principale, sont énumérés. Lit le texte des sources et du test de comportement.
import type { PageLue } from "@notionlike/document";
import { cleanup } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";

import { COQUILLE } from "../../src/interface/composants/coquille.classes.ts";
import { EDITION } from "../../src/interface/composants/edition.classes.ts";
import type { Selection } from "../../src/interface/ZonePrincipale.tsx";
import type { EtatSessionPage } from "../../src/page/session-page.ts";
import { lire, lireDossier } from "../aides-disque.ts";
import { rendreLaZone } from "../aides-session-page.tsx";

// Couture des composants de présentation de la page (F-040-AC7) : qui rend CorpsDePage, ZoneDEdition
// et ZoneDeSaisie, et qui leur passe la variante de page (`enColonne`) ou `finDePage`.

/** Un appelant : ses composants, et ce qu'il passe de la variante de page. */
interface Appelant {
  readonly composants: readonly string[];
  readonly variante: readonly string[];
}

const COMPOSANTS = ["CorpsDePage", "ZoneDEdition", "ZoneDeSaisie"] as const;

/** Liste fermée : la page passe la variante de page, la démonstration garde les classes d'origine. */
const APPELANTS: Readonly<Record<string, Appelant>> = {
  "src/demonstration/PageDemonstration.tsx": {
    composants: ["CorpsDePage", "ZoneDEdition", "ZoneDeSaisie"],
    variante: [],
  },
  "src/edition/EditeurDePage.tsx": {
    composants: ["ZoneDEdition", "ZoneDeSaisie"],
    variante: ["enColonne", "finDePage"],
  },
  "src/interface/ZonePrincipale.tsx": { composants: ["CorpsDePage"], variante: ["enColonne"] },
};

/** Les fichiers de `src` (hors la définition) qui rendent un des composants, et la variante passée. */
function appelantsDesComposants(
  sources: ReadonlyMap<string, string>,
): Readonly<Record<string, Appelant>> {
  const trouves: Record<string, Appelant> = {};
  for (const chemin of [...sources.keys()].sort()) {
    const texte = sources.get(chemin) ?? "";
    if (chemin === "src/interface/composants/Edition.tsx") {
      continue;
    }
    const composants = COMPOSANTS.filter((nom) => new RegExp(`<${nom}\\b`).test(texte));
    if (composants.length === 0) {
      continue;
    }
    const variante = ["enColonne", "finDePage"].filter((nom) =>
      new RegExp(`<(?:${COMPOSANTS.join("|")})\\b[^>]*\\b${nom}\\b`).test(texte),
    );
    trouves[chemin] = { composants, variante };
  }
  return trouves;
}

/** Les appelants absents de la liste fermée, ou dont la variante de page passée n'est pas celle attendue. */
function nonListes(appelants: Readonly<Record<string, Appelant>>): string[] {
  return Object.entries(appelants)
    .filter(([chemin, { variante }]) => {
      const attendu = APPELANTS[chemin];
      return attendu === undefined || attendu.variante.join() !== variante.join();
    })
    .map(([chemin]) => chemin);
}

// Couture de la zone principale (F-040-AC1) : chaque état que rend le dernier `<Principale>` de
// ZonePrincipale, et la variante (zone, corps) qu'il porte.

const IDENTIFIANT = "11111111-2222-4333-8444-555555555555";
const PAGE: PageLue = {
  id: IDENTIFIANT,
  titre: "Une page",
  type: "page",
} as unknown as PageLue;

const PRET: EtatSessionPage = {
  phase: "pret",
  contenu: new Y.Doc().getXmlFragment("contenu"),
  garderVersion: () => () => undefined,
  preparerLaVersion: () => true,
  enregistre: true,
  baseRelue: true,
  reessayer: () => undefined,
  refuserLaVersion: () => undefined,
};

interface EtatDeLaZone {
  readonly nom: string;
  readonly selection: Selection;
  readonly page: EtatSessionPage | undefined;
}

const ETATS_DE_LA_ZONE: readonly EtatDeLaZone[] = [
  { nom: "page ouverte", selection: { type: "page", page: PAGE }, page: PRET },
  {
    nom: "table",
    selection: { type: "page", page: { ...PAGE, type: "table" } },
    page: undefined,
  },
  { nom: "accueil", selection: { type: "accueil" }, page: undefined },
  { nom: "page introuvable (adresse)", selection: { type: "introuvable" }, page: undefined },
  {
    nom: "page introuvable (session)",
    selection: { type: "page", page: PAGE },
    page: { phase: "introuvable" },
  },
  { nom: "chargement", selection: { type: "page", page: PAGE }, page: { phase: "chargement" } },
];

/** La variante d'un état : la classe de la zone principale et celle du corps de page, s'il y en a un. */
interface Variante {
  readonly zone: string;
  readonly corps: string | undefined;
}

const D_ORIGINE = { zone: COQUILLE.principale, corps: undefined } as const;

const VARIANTES_ATTENDUES: Readonly<Record<string, Variante>> = {
  "page ouverte": { zone: COQUILLE.principaleEnColonne, corps: EDITION.corpsEnColonne },
  table: D_ORIGINE,
  accueil: D_ORIGINE,
  "page introuvable (adresse)": D_ORIGINE,
  "page introuvable (session)": D_ORIGINE,
  chargement: { zone: COQUILLE.principale, corps: EDITION.corps },
};

/** Rend l'état et lit la variante portée, puis démonte. */
function rendu({ selection, page }: EtatDeLaZone): Variante {
  const { container } = rendreLaZone({ selection, espaceVide: false, page });
  const zone = container.querySelector("main");
  const corps = zone?.children[1];
  const variante = {
    zone: zone?.className ?? "",
    corps: corps === undefined ? undefined : corps.className,
  };
  cleanup();
  return variante;
}

/** Les états dont la variante observée n'est pas celle attendue. */
function ecartsDeVariante(observe: Readonly<Record<string, Variante>>): string[] {
  return Object.entries(VARIANTES_ATTENDUES)
    .filter(([nom, attendue]) => JSON.stringify(observe[nom]) !== JSON.stringify(attendue))
    .map(([nom]) => nom);
}

interface Consommateur {
  readonly fichiers: readonly string[];
  /** Titre (début) du test de ce fichier qui exerce le consommateur. */
  readonly test: string;
  /** Ce que le corps de ce test doit contenir pour exercer vraiment le consommateur. */
  readonly exerce: readonly RegExp[];
}

/** Chaque consommateur, ses fichiers, et le test de ce fichier qui l'exerce, sortie active. */
const CONSOMMATEURS: Readonly<Record<string, Consommateur>> = {
  "les touches de bloc-code.ts": {
    fichiers: ["src/edition/bloc-code.ts", "src/edition/fin-de-page.ts"],
    test: "F-040-AC4 `{ test }` puis Entrée trois fois",
    exerce: [/presser\("Enter"\)/, /PARAGRAPHE|<paragraph><\/paragraph>/],
  },
  "l'élément de liste qui neutralise ses raccourcis dans un bloc code": {
    fichiers: ["src/edition/schema.ts"],
    test: "F-040-AC4 dans un bloc code d'un élément de liste",
    exerce: [/liste\("bulletList"/, /presser\("Enter"\)/, /<listitem>/],
  },
  "la reprise de l'indentation de F-033-AC18": {
    fichiers: ["src/edition/indentation.ts"],
    test: "F-040-AC4 l'indentation reprise par F-033-AC18",
    exerce: [/dansUnBloc\(" {2}x"\)/, /presser\("Enter"\)/],
  },
  "le menu slash de F-005-AC18": {
    fichiers: ["src/edition/menu-slash.ts"],
    test: "F-040-AC5 le menu slash ne s'ouvre pas dans un bloc code",
    exerce: [/menuSlash\(\)/, /presser\("Enter"\)/],
  },
  "la barre de blocs": {
    fichiers: ["src/edition/barre.ts", "src/edition/EditeurDePage.tsx"],
    test: "F-040-AC7 la barre de blocs affichée",
    exerce: [/barreDeBlocs\(\)/, /presser\("Enter"\)/],
  },
  "le déplacement de bloc de F-006": {
    fichiers: ["src/edition/deplacement-de-bloc.ts"],
    test: "F-040-AC7 le déplacement du dernier bloc par F-006",
    exerce: [
      /presser\("ArrowUp", ALT_MAJ\)/,
      /ligneDeFin\(\)/,
      /presser\("Enter"\)/,
      /cliquer\(\)/,
    ],
  },
};

/** Les fichiers du module d'édition qui lisent la touche Entrée ou la sortie du bloc code. */
const LIT_ENTREE = /["']Enter["']|\bEnter:|exitCode|sortieParEntree|activerLaFinDePage/;

/** Les fichiers qui lisent Entrée ou la sortie du bloc code et qu'aucun consommateur n'inscrit. */
function nonInscrits(
  sources: ReadonlyMap<string, string>,
  inscrits: ReadonlySet<string>,
): string[] {
  return [...sources]
    .filter(([chemin, texte]) => /\.tsx?$/.test(chemin) && LIT_ENTREE.test(texte))
    .map(([chemin]) => chemin)
    .filter((chemin) => !inscrits.has(chemin));
}

/** Le corps du test dont le titre commence ainsi, jusqu'au test suivant ; `undefined` s'il n'existe pas. */
function corpsDuTest(source: string, titre: string): string | undefined {
  const debut = source.indexOf(`it("${titre}`);
  if (debut < 0) {
    return undefined;
  }
  const reste = source.slice(debut + 1);
  const fin = reste.search(/\n {2}it(\.each)?\(|\n\}\);|\ndescribe\(/);
  return fin < 0 ? reste : reste.slice(0, fin);
}

/** Les consommateurs dont le test n'existe pas, ou n'exerce pas ce qu'on attend de lui. */
function nonExerces(
  source: string,
  consommateurs: Readonly<Record<string, Consommateur>>,
): string[] {
  return Object.entries(consommateurs)
    .filter(([, { test, exerce }]) => {
      const corps = corpsDuTest(source, test);
      return corps === undefined || !exerce.every((marque) => marque.test(corps));
    })
    .map(([nom]) => nom);
}

describe("couture : Entrée et sortie du bloc code (F-040-AC7)", () => {
  const inscrits = new Set<string>(Object.values(CONSOMMATEURS).flatMap((c) => c.fichiers));

  it("F-040-AC7 chaque fichier du module d'édition qui lit Entrée ou sort du bloc code est inscrit à un consommateur, et le test de chaque consommateur l'exerce", () => {
    const sources = lireDossier("src/edition");

    expect(nonInscrits(sources, inscrits)).toEqual([]);
    expect([...inscrits].filter((chemin) => !sources.has(chemin))).toEqual([]);
    expect(nonExerces(lire("test/edition/fin-de-page.test.tsx"), CONSOMMATEURS)).toEqual([]);
  });

  it("F-040-AC7 cas fautifs, par les mêmes fonctions : un fichier qui lit Entrée sans être inscrit est nommé ; un consommateur dont le test n'a qu'un titre, ou n'existe pas, est nommé", () => {
    const sources = new Map([
      ["src/edition/nouveau.ts", 'if (evenement.key === "Enter") {}'],
      ["src/edition/neutre.ts", "export const a = 1;"],
      ["src/edition/bloc-code.ts", 'exitCode("Enter")'],
    ]);
    const source = [
      'it("F-040-AC4 `{ test }` puis Entrée trois fois : titre seul", () => {',
      "  expect(1).toBe(1);",
      "});",
      'it("F-040-AC5 le menu slash ne s\'ouvre pas dans un bloc code : exerce", () => {',
      "  menuSlash();",
      '  presser("Enter");',
      "});",
    ].join("\n  ");
    const consommateurs = {
      seul: CONSOMMATEURS["les touches de bloc-code.ts"] as Consommateur,
      menu: CONSOMMATEURS["le menu slash de F-005-AC18"] as Consommateur,
      absent: CONSOMMATEURS["la barre de blocs"] as Consommateur,
    };

    expect(nonInscrits(sources, inscrits)).toEqual(["src/edition/nouveau.ts"]);
    expect(nonExerces(source, consommateurs)).toEqual(["seul", "absent"]);
  });

  it("F-040-AC7 appelants de la zone principale : seule la page ouverte la veut en colonne, la table, l'accueil, « Page introuvable » et le chargement gardent la leur, et la chaîne de classes l'étire jusqu'au bas", () => {
    const zone = lire("src/interface/ZonePrincipale.tsx");
    const sources = lireDossier("src");
    const coquille = lire("src/interface/composants/coquille.classes.ts");

    expect(zone.match(/<Principale[^>]*>/g)).toEqual([
      "<Principale ref={props.ref}>",
      "<Principale ref={props.ref} enColonne={ouverte}>",
    ]);
    const appelants = [...sources].filter(([, t]) => /<Principale\b/.test(t));
    expect(appelants.map(([chemin]) => chemin)).toEqual([
      "src/demonstration/PageDemonstration.tsx",
      "src/interface/Application.tsx",
      "src/interface/ZonePrincipale.tsx",
    ]);
    expect(
      appelants.filter(([, t]) => /<Principale\b[^>]*enColonne/.test(t)).map(([chemin]) => chemin),
    ).toEqual(["src/interface/ZonePrincipale.tsx"]);
    expect(/principaleEnColonne:\s*"[^"]*flex-col/.test(coquille)).toBe(true);
  });

  it("F-040-AC7 les états que rend ZonePrincipale, un par un : la page ouverte seule a la zone et le corps en colonne ; la table, l'accueil, « Page introuvable » (deux voies) et le chargement gardent les classes d'origine", () => {
    const observe = Object.fromEntries(ETATS_DE_LA_ZONE.map((etat) => [etat.nom, rendu(etat)]));

    expect(observe).toEqual(VARIANTES_ATTENDUES);
    expect(ecartsDeVariante(observe)).toEqual([]);
  });

  it("F-040-AC7 cas fautif, par la même fonction : un état rendu avec la variante d'un autre est nommé", () => {
    const fautif = {
      ...VARIANTES_ATTENDUES,
      accueil: VARIANTES_ATTENDUES["page ouverte"] as Variante,
      "page introuvable (adresse)": { zone: COQUILLE.principaleEnColonne, corps: undefined },
    };

    expect(ecartsDeVariante(fautif)).toEqual(["accueil", "page introuvable (adresse)"]);
  });

  it("F-040-AC7 appelants de CorpsDePage, ZoneDEdition et ZoneDeSaisie : la liste est fermée, seule la page passe enColonne et finDePage, et les classes partagées d'origine ne s'étirent pas", () => {
    const classes = lire("src/interface/composants/edition.classes.ts");
    const appelants = appelantsDesComposants(lireDossier("src"));

    expect(appelants).toEqual(APPELANTS);
    expect(nonListes(appelants)).toEqual([]);
    for (const cle of ["corps", "colonne", "zone"]) {
      expect(new RegExp(`\\b${cle}:\\s*"[^"]*\\bgrow\\b`).test(classes), cle).toBe(false);
    }
    for (const cle of ["corpsEnColonne", "colonneEnColonne", "zoneEnColonne", "finDePage"]) {
      expect(new RegExp(`\\b${cle}:\\s*"[^"]*\\bgrow\\b`).test(classes), cle).toBe(true);
    }
  });

  it("F-040-AC7 cas fautif, par les mêmes fonctions : un nouvel appelant, ou une variante de page passée ailleurs, est nommé", () => {
    const sources = new Map([
      ["src/interface/ZonePrincipale.tsx", "<CorpsDePage enColonne>{x}</CorpsDePage>"],
      ["src/vues-de-table/Nouvelle.tsx", "<CorpsDePage enColonne><ZoneDEdition>"],
      ["src/edition/EditeurDePage.tsx", "<ZoneDEdition enColonne><ZoneDeSaisie finDePage={f}>"],
    ]);

    expect(nonListes(appelantsDesComposants(sources))).toEqual(["src/vues-de-table/Nouvelle.tsx"]);
  });
});
