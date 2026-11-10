// F-054-AC7 : les fichiers qui démarrent un serveur d'essai dans beforeAll le ferment dans afterAll
// sous la même garde, pour qu'un beforeAll en échec laisse voir son erreur d'origine (F-054-AC6).
//
// Procédures de F-054 portées par ce périmètre (relevés dans MEMORY/features/F-054.md) :
// F-054-AC2 pire temps sur 10 exécutions sous charge, F-054-AC8 fichiers modifiés repassés,
// F-054-AC11 diff limité aux délais, commentaires de délai, gardes d'afterAll et titre de
// F-017-AC25 (témoin : CARTES_PAR_PAGE passée à 101 fait échouer F-020-AC8 par son assertion),
// F-054-AC14 protocole de marge, F-054-AC15 aucun des quatre tests du crochet Stop au-delà de 5 s.
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const FICHIERS = [
  "connexion.test.ts",
  "passe.test.ts",
  "refus.test.ts",
  "adoption.test.ts",
  "volume.test.ts",
] as const;

const GARDE = /\(serveur as ServeurDEssai \| undefined\)\?\.fermer\(\)/;

/** Le corps du premier afterAll de premier niveau d'un source ; `undefined` s'il n'y en a pas. */
function corpsDeLAfterAll(source: string): string | undefined {
  return /^afterAll\(async \(\) => \{\n([\s\S]*?)\n\}\);/m.exec(source)?.[1];
}

/** Vrai quand l'afterAll ferme le serveur sous la garde, jamais en l'appelant à nu. */
function fermetureGardee(source: string): boolean {
  const corps = corpsDeLAfterAll(source);
  return corps !== undefined && GARDE.test(corps) && !/\bserveur\.fermer\(\)/.test(corps);
}

describe("F-054-AC7 fermeture gardée du serveur d'essai", () => {
  it.each(FICHIERS)("F-054-AC6 F-054-AC7 %s ferme le serveur sous la garde", (fichier) => {
    const source = readFileSync(new URL(`./${fichier}`, import.meta.url), "utf8");

    expect(fermetureGardee(source), fichier).toBe(true);
  });

  it.each([
    [
      "appel à nu (cas fautif de adoption.test.ts avant F-054)",
      "afterAll(async () => {\n  await serveur.fermer();\n});",
      false,
    ],
    [
      "garde présente",
      "afterAll(async () => {\n  await (serveur as ServeurDEssai | undefined)?.fermer();\n});",
      true,
    ],
    [
      "garde et appel à nu ensemble",
      "afterAll(async () => {\n  await (serveur as ServeurDEssai | undefined)?.fermer();\n  await serveur.fermer();\n});",
      false,
    ],
    ["aucun afterAll", "beforeAll(async () => {});", false],
  ] as const)("F-054-AC7 donnée %s", (_nom, source, attendu) => {
    expect(fermetureGardee(source)).toBe(attendu);
  });
});
