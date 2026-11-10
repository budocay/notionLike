// Garde de la copie de contrôle de la version d'un document d'espace (F-049-AC11) : tenue d'une mise à
// jour à l'autre, elle ne change aucune décision du contrôle (F-012-AC38, F-018-AC58).
import { nomDeDocument } from "@notionlike/contrats";
import { ouvrirBaseEmbarqueeMigree } from "@notionlike/db/essai";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as Y from "yjs";

import type { Journal } from "../src/journal.ts";
import { MINUTERIE_DU_SYSTEME, REGLAGES_SYNCHRO } from "../src/synchro-reglages.ts";
import { creerStockage } from "../src/synchro-stockage.ts";
import { DELAI_D_OUVERTURE_D_UNE_BASE_MS } from "./aides.ts";
import { documentEnVersionDeux, ecrireUneTable, miseAJourSurUneCopie } from "./aides-versions.ts";

const ID = "00000000-0000-4000-8000-000000000050";
const MISE_A_JOUR = 2;

let embarquee: Awaited<ReturnType<typeof ouvrirBaseEmbarqueeMigree>>;

beforeAll(async () => {
  embarquee = await ouvrirBaseEmbarqueeMigree();
}, DELAI_D_OUVERTURE_D_UNE_BASE_MS);
afterAll(() => embarquee.base.fermer());

async function stockageChargeSur(document: Y.Doc) {
  const stockage = creerStockage({
    base: embarquee.base,
    journal: { evenementDeSynchro: () => undefined } as unknown as Journal,
    reglages: REGLAGES_SYNCHRO,
    minuterie: MINUTERIE_DU_SYSTEME,
    fermerLesOuvertures: () => undefined,
  });
  await stockage.charger(document, nomDeDocument({ type: "espace", idEspace: ID, idDocument: ID }));
  return stockage;
}

async function motifDeRefus(
  stockage: Awaited<ReturnType<typeof stockageChargeSur>>,
  document: Y.Doc,
  miseAJour: Uint8Array,
): Promise<string | undefined> {
  try {
    await stockage.controlerLaMiseAJour(document, MISE_A_JOUR, miseAJour);
    return undefined;
  } catch (refus) {
    return (refus as { reason: string }).reason;
  }
}

describe("copie de contrôle de la version (F-049-AC11)", () => {
  it("F-049-AC11 une suite de mises à jour admises, une baisse de version refusée, puis une mise à jour admise : les décisions sont celles du contrôle sans copie", async () => {
    const document = documentEnVersionDeux();
    const stockage = await stockageChargeSur(document);
    const baisse = miseAJourSurUneCopie(document, (copie) => {
      copie.getMap<unknown>("meta").set("version", 1);
    });

    const premiere = miseAJourSurUneCopie(document, (copie) => ecrireUneTable(copie, "A"));
    expect(await motifDeRefus(stockage, document, premiere)).toBeUndefined();
    Y.applyUpdate(document, premiere);
    expect(await motifDeRefus(stockage, document, baisse)).toBe("version-refusee");
    const suivante = miseAJourSurUneCopie(document, (copie) => ecrireUneTable(copie, "B"));
    expect(await motifDeRefus(stockage, document, suivante)).toBeUndefined();
    Y.applyUpdate(document, suivante);
    const encore = miseAJourSurUneCopie(document, (copie) => {
      copie.getMap<unknown>("meta").set("version", 1);
    });

    expect(await motifDeRefus(stockage, document, encore)).toBe("version-refusee");
  });

  it("F-049-AC11 une mise à jour admise par le contrôle mais jamais appliquée au document ne fausse pas le contrôle suivant", async () => {
    const document = documentEnVersionDeux();
    const stockage = await stockageChargeSur(document);
    const jamaisAppliquee = miseAJourSurUneCopie(document, (copie) => {
      copie.getMap<unknown>("meta").set("version", 2);
      copie.getArray<unknown>("versions").push([2]);
      ecrireUneTable(copie, "perdue");
    });
    expect(await motifDeRefus(stockage, document, jamaisAppliquee)).toBeUndefined();

    const forgee = miseAJourSurUneCopie(document, (copie) => {
      copie.getArray<unknown>("versions").push([99]);
    });

    expect(await motifDeRefus(stockage, document, forgee)).toBe("version-refusee");
  });
});
