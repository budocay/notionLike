// F-038-AC13 : la fenêtre de lignes est calculée sur les lignes du corps (32 pixels), la hauteur de
// la rangée d'en-têtes (44 pixels sous le seuil étroit ou en pointeur imprécis) étant mesurée.
import type { DocumentTable, LigneLue, TableLue } from "@notionlike/document";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { VueTableau } from "../../src/vues-de-table/VueTableau.tsx";

const HAUTEUR_DE_LA_ZONE = 640;
const HAUTEUR_DE_RANGEE = 32;
const LIGNES = 5000;

const TABLE: TableLue = {
  colonnes: [{ id: "c0", nom: "Nom", type: "texte" as const, options: [] }],
  lignes: Array.from({ length: LIGNES }, (_, rang): LigneLue => ({
    id: `l${String(rang)}`,
    cellules: [String(rang)],
  })),
};

const FACADE = { ecrireCellule: () => undefined } as unknown as DocumentTable;

function surcharger(propriete: "clientHeight" | "offsetHeight", valeur: number): () => void {
  const avant = Object.getOwnPropertyDescriptor(HTMLElement.prototype, propriete);
  Object.defineProperty(HTMLElement.prototype, propriete, {
    configurable: true,
    get: () => valeur,
  });
  return () => {
    if (avant !== undefined) {
      Object.defineProperty(HTMLElement.prototype, propriete, avant);
    }
  };
}

function lignesDuCorps(): HTMLElement[] {
  render(
    <VueTableau
      table={FACADE}
      lue={TABLE}
      lignes={TABLE.lignes}
      titre="Grande"
      largeurDe={() => 180}
      reglerLargeur={() => undefined}
    />,
  );
  return screen.getAllByRole("row").slice(1);
}

let restaurations: (() => void)[] = [];
afterEach(() => {
  cleanup();
  restaurations.forEach((restaurer) => restaurer());
  restaurations = [];
});

describe("rangée d'en-têtes mesurée (F-038-AC13)", () => {
  it("F-038-AC13 rangée d'en-têtes plus haute que 32 pixels, mesurée : la fenêtre se calcule sur les lignes du corps, toutes à 32 pixels, avec moins de lignes présentes qu'à 32", () => {
    restaurations.push(surcharger("clientHeight", HAUTEUR_DE_LA_ZONE));
    restaurations.push(surcharger("offsetHeight", 32));
    const a32 = lignesDuCorps().length;
    cleanup();
    restaurations.pop()?.();
    restaurations.push(surcharger("offsetHeight", 96));
    const rangees = lignesDuCorps();
    expect(new Set(rangees.map((rangee) => rangee.style.height))).toEqual(
      new Set([`${String(HAUTEUR_DE_RANGEE)}px`]),
    );
    expect(rangees.length).toBeLessThan(a32);
    expect(a32 - rangees.length).toBeGreaterThanOrEqual(2);
  });

  it("F-038-AC13 sans mise en page (offsetHeight nul), la fenêtre retombe sur 32 pixels", () => {
    restaurations.push(surcharger("clientHeight", HAUTEUR_DE_LA_ZONE));
    restaurations.push(surcharger("offsetHeight", 0));
    const rangees = lignesDuCorps();
    const visibles = (HAUTEUR_DE_LA_ZONE - HAUTEUR_DE_RANGEE) / HAUTEUR_DE_RANGEE;
    expect(rangees.length).toBeGreaterThan(visibles);
    expect(new Set(rangees.map((rangee) => rangee.style.height))).toEqual(new Set(["32px"]));
  });
});
