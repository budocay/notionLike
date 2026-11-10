// Coût d'une mise à jour sur le document d'un espace (F-049-AC11, AC12, D-023) : le contrôle d'une
// mise à jour ne copie pas tout le document, donc son coût ne suit pas le nombre de pages. La
// mesure est écrite dans MEMORY/features/F-049.md.
import { nomDeDocument } from "@notionlike/contrats";
import { ouvrirBaseEmbarqueeMigree } from "@notionlike/db/essai";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as Y from "yjs";

import type { Journal } from "../src/journal.ts";
import { MINUTERIE_DU_SYSTEME, REGLAGES_SYNCHRO } from "../src/synchro-reglages.ts";
import { creerStockage } from "../src/synchro-stockage.ts";
import { DELAI_D_OUVERTURE_D_UNE_BASE_MS } from "./aides.ts";

const MISES_A_JOUR = 500;
const TYPE_MISE_A_JOUR = 2;
const ID_ESPACE = "00000000-0000-4000-8000-000000000049";
const RAPPORT_MAX = 2;
const REPETITIONS = 5;

let embarquee: Awaited<ReturnType<typeof ouvrirBaseEmbarqueeMigree>>;

beforeAll(async () => {
  embarquee = await ouvrirBaseEmbarqueeMigree();
}, DELAI_D_OUVERTURE_D_UNE_BASE_MS);
afterAll(() => embarquee.base.fermer());

// Un document d'espace de `pages` pages, et le client qui le modifie.
function espaceDe(pages: number): { serveur: Y.Doc; client: Y.Doc } {
  const client = new Y.Doc({ gc: true });
  const table = client.getMap<Y.Map<unknown>>("pages");
  client.transact(() => {
    for (let rang = 0; rang < pages; rang += 1) {
      const page = new Y.Map<unknown>();
      page.set("titre", `Page ${String(rang)}`);
      page.set("ordre", rang);
      table.set(`page-${String(rang)}`, page);
    }
  });
  const serveur = new Y.Doc({ gc: true });
  Y.applyUpdate(serveur, Y.encodeStateAsUpdate(client));
  return { serveur, client };
}

// Le temps moyen, en millisecondes, du contrôle puis de l'application d'une mise à jour.
async function tempsMoyenParMiseAJour(pages: number): Promise<number> {
  const journal = { evenementDeSynchro: () => undefined } as unknown as Journal;
  const stockage = creerStockage({
    base: embarquee.base,
    journal,
    reglages: REGLAGES_SYNCHRO,
    minuterie: MINUTERIE_DU_SYSTEME,
    fermerLesOuvertures: () => undefined,
  });
  const { serveur, client } = espaceDe(pages);
  await stockage.charger(
    serveur,
    nomDeDocument({ type: "espace", idEspace: ID_ESPACE, idDocument: ID_ESPACE }),
  );
  const miseAJours: Uint8Array[] = [];
  client.on("update", (miseAJour: Uint8Array) => miseAJours.push(miseAJour));
  const table = client.getMap<Y.Map<unknown>>("pages");
  for (let rang = 0; rang < MISES_A_JOUR; rang += 1) {
    table.get(`page-${String(rang % pages)}`)?.set("titre", `Titre ${String(rang)}`);
  }
  const debut = performance.now();
  for (const miseAJour of miseAJours) {
    await stockage.controlerLaMiseAJour(serveur, TYPE_MISE_A_JOUR, miseAJour);
    Y.applyUpdate(serveur, miseAJour);
    stockage.noterLeChangement(serveur, miseAJour);
  }
  const duree = (performance.now() - debut) / MISES_A_JOUR;
  serveur.destroy();
  client.destroy();
  return duree;
}

async function meilleur(pages: number): Promise<number> {
  const mesures: number[] = [];
  for (let essai = 0; essai < REPETITIONS; essai += 1) {
    mesures.push(await tempsMoyenParMiseAJour(pages));
  }
  return Math.min(...mesures);
}

describe("coût d'une mise à jour d'un document d'espace", () => {
  it("F-049-AC11 F-049-AC12 500 mises à jour : le temps moyen avec 2 000 pages vaut au plus deux fois celui avec 200 pages", async () => {
    const petit = await meilleur(200);
    const grand = await meilleur(2000);

    process.stdout.write(
      `MESURE F-049 : 200 pages ${petit.toFixed(3)} ms, 2000 pages ${grand.toFixed(3)} ms, rapport ${(grand / petit).toFixed(2)}\n`,
    );
    expect(grand).toBeLessThanOrEqual(petit * RAPPORT_MAX);
  }, 120_000);
});
