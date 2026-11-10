// Plafonds réglables et variables déclarées (F-049-AC7, AC8) : le plafond de connexions du serveur et
// la limite des demandes de passage se règlent par l'environnement, et toute variable que le serveur
// lit est déclarée dans le fichier d'exemple et parvient au conteneur (pendant de D-016, F-056).
import { readFileSync } from "node:fs";

import { LIMITES_SYNCHRO } from "@notionlike/contrats";
import { describe, expect, it } from "vitest";

import {
  ErreurConfiguration,
  lireConfiguration,
  RAISONS,
  VARIABLES,
  type Environnement,
} from "../src/configuration.ts";
import { ENV_DES_COMPTES_D_ESSAI } from "./aides.ts";

const RACINE = new URL("../../../", import.meta.url);
const BASE: Environnement = {
  ...ENV_DES_COMPTES_D_ESSAI,
  URL_BASE_DONNEES: "postgres://essai:essai@127.0.0.1:5432/essai",
};

function refusDe(env: Environnement): ErreurConfiguration {
  try {
    lireConfiguration(env);
  } catch (erreur) {
    if (erreur instanceof ErreurConfiguration) {
      return erreur;
    }
    throw erreur;
  }
  throw new Error("configuration acceptée");
}

describe("PLAFOND_CONNEXIONS_SERVEUR (F-049-AC7)", () => {
  it("F-049-AC7 absente, la variable laisse le plafond à 500, la valeur publiée", () => {
    expect(lireConfiguration(BASE).plafondConnexionsServeur).toBe(500);
    expect(LIMITES_SYNCHRO.connexionsParServeur).toBe(500);
  });

  it.each(["1", "250", "100000"])("F-049-AC7 la valeur %s est utilisée", (valeur) => {
    const lue = lireConfiguration({ ...BASE, PLAFOND_CONNEXIONS_SERVEUR: valeur });

    expect(lue.plafondConnexionsServeur).toBe(Number(valeur));
  });

  it.each(["0", "100001", "-1", "1.5", "abc", "", " 5", "1e3"])(
    "F-049-AC7 la valeur %j fait échouer le démarrage, avec un message qui nomme la variable sans la valeur",
    (valeur) => {
      const erreur = refusDe({ ...BASE, PLAFOND_CONNEXIONS_SERVEUR: valeur });

      expect(erreur.variables).toEqual(["PLAFOND_CONNEXIONS_SERVEUR"]);
      expect(erreur.message).toContain("PLAFOND_CONNEXIONS_SERVEUR");
      expect(erreur.raisons[0]?.raison).toBeTypeOf("string");
      if (valeur.length >= 3) {
        expect(JSON.stringify(erreur.raisons)).not.toContain(valeur);
      }
    },
  );

  it("F-049-AC7 une valeur hors bornes porte la raison de la liste", () => {
    expect(refusDe({ ...BASE, PLAFOND_CONNEXIONS_SERVEUR: "0" }).raisons).toEqual([
      { variable: "PLAFOND_CONNEXIONS_SERVEUR", raison: RAISONS.entierDeUnAMille },
    ]);
  });
});

describe("LIMITE_PASSAGE_WEBSOCKET (F-049-AC1, AC7)", () => {
  it("F-049-AC1 absente, la limite est de 30 demandes par minute (H1)", () => {
    expect(lireConfiguration(BASE).limitePassageWebsocket).toBe(30);
  });

  it("F-049-AC1 la valeur écrite est utilisée, et une valeur hors bornes fait échouer le démarrage", () => {
    expect(
      lireConfiguration({ ...BASE, LIMITE_PASSAGE_WEBSOCKET: "7" }).limitePassageWebsocket,
    ).toBe(7);
    expect(refusDe({ ...BASE, LIMITE_PASSAGE_WEBSOCKET: "0" }).variables).toEqual([
      "LIMITE_PASSAGE_WEBSOCKET",
    ]);
  });
});

// Les variables déclarées dans un fichier d'exemple : `NOM=` ou, laissée en commentaire, `# NOM=`.
function declarees(texte: string): Set<string> {
  return new Set([...texte.matchAll(/^#?\s*([A-Z][A-Z0-9_]*)=/gm)].map(([, nom]) => nom ?? ""));
}

// Le service `serveur` charge-t-il le fichier entier (`env_file`) ou nomme-t-il la variable ?
function parvientAuConteneur(compose: string, variable: string): boolean {
  const service = /^ {2}serveur:\n((?: {4}.*\n|\n)+)/m.exec(compose)?.[1] ?? "";
  return (
    /env_file:\s*\n\s*- path: \.\.\/apps\/server\/\.env/.test(service) || service.includes(variable)
  );
}

function variablesNonDeclarees(
  lues: readonly string[],
  exemple: string,
  compose: string,
): string[] {
  const connues = declarees(exemple);
  return lues.filter(
    (variable) => !connues.has(variable) || !parvientAuConteneur(compose, variable),
  );
}

describe("variables lues et déclarées (F-049-AC8)", () => {
  const exemple = readFileSync(new URL("apps/server/.env.example", RACINE), "utf8");
  const compose = readFileSync(new URL("infra/docker-compose.yml", RACINE), "utf8");

  it("F-049-AC8 chaque variable que lit le schéma est déclarée dans l'exemple et parvient au service serveur", () => {
    expect(VARIABLES).toEqual(
      expect.arrayContaining(["PLAFOND_CONNEXIONS_SERVEUR", "LIMITE_PASSAGE_WEBSOCKET"]),
    );
    expect(variablesNonDeclarees(VARIABLES, exemple, compose)).toEqual([]);
  });

  it("F-049-AC8 une variable non déclarée est détectée (cas fautif donné comme donnée)", () => {
    const sansElle = "HOTE=127.0.0.1\n";
    const composeSansFichier = "services:\n  serveur:\n    environment:\n      HOTE: x\n";

    expect(variablesNonDeclarees(["HOTE", "NOUVELLE_VARIABLE"], sansElle, compose)).toEqual([
      "NOUVELLE_VARIABLE",
    ]);
    expect(variablesNonDeclarees(["HOTE"], sansElle, composeSansFichier)).toEqual([]);
    expect(variablesNonDeclarees(["PORT"], "PORT=3000\n", composeSansFichier)).toEqual(["PORT"]);
  });

  it("F-049-AC8 les appelants de lireConfiguration dans le serveur sont l'entrée de production et l'entrée de vérification, qui lisent process.env", () => {
    const appelants = ["main.ts", "verifier-configuration.ts"].filter((fichier) =>
      /lireConfiguration\(process\.env\)/.test(
        readFileSync(new URL(`apps/server/src/${fichier}`, RACINE), "utf8"),
      ),
    );

    expect(appelants).toEqual(["main.ts", "verifier-configuration.ts"]);
  });
});
