// Couture de `useFocusDiffere` (F-038-AC7) : le hook de `use-courante.ts` pose le focus demandé après
// un déplacement, et redemande une fois après l'effet qui démonte une boîte. Ses consommateurs sont
// énumérés, les parcours de F-018 (flèches, saisie validée par Entrée) gardent un seul focus posé, et
// un focus refusé n'est pas réessayé à chaque rendu.
import type { DocumentTable } from "@notionlike/document";
import { act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { lire, lister } from "../aides-disque.ts";
import { cellule, focus, rendreLaTable, textesDesLignes } from "./aides-grille.tsx";

function troisLignes(table: DocumentTable): void {
  const nom = table.creerColonne("Nom", "texte");
  table.creerColonne("Prix", "nombre");
  for (const texte of ["A", "B", "C"]) {
    table.creerLigne(new Map<string, string | number>([[nom, texte]]));
  }
}

/** Espionne `focus()` : qui l'a reçu, dans l'ordre ; `refuse` désigne les éléments qui l'ignorent. */
function espionnerLeFocus(refuse: (element: HTMLElement) => boolean = () => false): HTMLElement[] {
  const recus: HTMLElement[] = [];
  const reel = HTMLElement.prototype.focus;
  vi.spyOn(HTMLElement.prototype, "focus").mockImplementation(function (
    this: HTMLElement,
    ...arguments_: Parameters<HTMLElement["focus"]>
  ) {
    recus.push(this);
    if (!refuse(this)) {
      reel.apply(this, arguments_);
    }
  });
  return recus;
}

afterEach(() => vi.restoreAllMocks());

describe("couture : useFocusDiffere (F-038-AC7)", () => {
  it("F-038-AC7 un seul consommateur : `useCourante`, lui-même appelé par le seul `use-vue-tableau.ts` ; personne d'autre n'écrit le focus demandé", () => {
    const sources = lister("src").filter((chemin) => /\.tsx?$/.test(chemin));
    const qui = (motif: RegExp): string[] =>
      sources.filter((chemin) => motif.test(lire(chemin))).sort();
    expect(qui(/\buseFocusDiffere\(/)).toEqual(["src/vues-de-table/use-courante.ts"]);
    expect(qui(/\buseCourante\(/)).toEqual([
      "src/vues-de-table/use-courante.ts",
      "src/vues-de-table/use-vue-tableau.ts",
    ]);
    expect(qui(/\baFocaliser\.current =/)).toEqual(["src/vues-de-table/use-courante.ts"]);
  });

  it("F-038-AC7 F-018-AC33 une flèche pose le focus sur la cellule visée une seule fois, comme avant la seconde tentative", async () => {
    const { utilisateur } = rendreLaTable(troisLignes);
    cellule(2, 2).focus();
    const recus = espionnerLeFocus();
    await utilisateur.keyboard("{ArrowRight}");
    await utilisateur.keyboard("{ArrowDown}");
    expect(focus()).toBe(cellule(3, 3));
    expect(recus.filter((element) => element === cellule(2, 3))).toHaveLength(1);
    expect(recus.filter((element) => element === cellule(3, 3))).toHaveLength(1);
  });

  it("F-038-AC7 F-018-AC27 une saisie validée par Entrée descend, le focus revient à la cellule du dessous et y reste", async () => {
    const { utilisateur } = rendreLaTable(troisLignes);
    cellule(2, 2).focus();
    await utilisateur.keyboard("x{Enter}");
    expect(textesDesLignes()[0]?.[0]).toBe("x");
    expect(focus()).toBe(cellule(3, 2));
    await utilisateur.keyboard("{ArrowUp}");
    expect(focus()).toBe(cellule(2, 2));
  });

  it("F-038-AC7 un focus refusé n'est redemandé qu'une fois après l'effet de démontage, jamais à chaque rendu suivant", async () => {
    const { utilisateur, rerendre } = rendreLaTable(troisLignes);
    cellule(2, 2).focus();
    const visee = cellule(2, 3);
    const recus = espionnerLeFocus((element) => element === visee);
    await utilisateur.keyboard("{ArrowRight}");
    const apres = recus.filter((element) => element === visee).length;
    // Mise en page, puis l'effet qui suit : deux essais au plus.
    expect(apres).toBe(2);
    expect(focus()).toBe(cellule(2, 2));
    for (let tour = 0; tour < 3; tour += 1) {
      act(() => rerendre());
    }
    expect(recus.filter((element) => element === visee)).toHaveLength(apres);
  });
});
