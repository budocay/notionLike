// Sortie du bloc code et ligne de fin de page : les annonces de la région d'état (F-040-AC9) ;
// jouées par l'éditeur monté comme l'application le monte, document lu par `yjs` seul.
import { act, cleanup } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  PARAGRAPHE_AJOUTE_APRES_LE_CODE,
  PARAGRAPHE_AJOUTE_EN_FIN_DE_PAGE,
} from "../../src/interface/messages.ts";
import { ajouter, bloc, documentForge } from "../aides-facade-page.ts";
import { cliquer, type EditeurEspionne, regionDEtat } from "./aides-fin-de-page.tsx";
import {
  entrerDansLEditeur,
  monterLEditeur,
  placerLeCurseurALaFinDe,
  recevoirDUneReplique,
  presser,
  taper,
  zoneDeSaisie,
} from "./aides-edition.tsx";

describe("annonces (F-040-AC9)", () => {
  it("F-040-AC9 au démontage, les écoutes `transaction` et `blur` des annonces sont retirées par leur arrêt, avant la destruction de l'éditeur", () => {
    monterLEditeur(documentForge(bloc("codeBlock", "x")));
    const editeur = (zoneDeSaisie() as HTMLElement & { editor: EditeurEspionne }).editor;
    const ecoutes = (nom: string): number => (editeur.callbacks[nom] ?? []).length;
    const avant = { transaction: ecoutes("transaction"), blur: ecoutes("blur") };
    const comptes: { transaction: number; blur: number }[] = [];
    const detruire = editeur.destroy.bind(editeur);
    vi.spyOn(editeur, "destroy").mockImplementation(() => {
      comptes.push({ transaction: ecoutes("transaction"), blur: ecoutes("blur") });
      detruire();
    });

    cleanup();

    // À la destruction, chaque écoute des annonces est déjà retirée : une de moins qu'au montage.
    expect(comptes).toHaveLength(1);
    expect(comptes[0]?.transaction).toBe(avant.transaction - 1);
    expect(comptes[0]?.blur).toBe(avant.blur - 1);
  });

  it("F-040-AC9 un clic dans la zone sans que l'éditeur ait eu le focus : la région d'état naît vide puis dit le texte au rendu suivant, pour être lue", () => {
    monterLEditeur(documentForge(bloc("codeBlock", "x")));
    expect(regionDEtat()).toBeUndefined();
    const observateur = new MutationObserver(() => undefined);
    observateur.observe(document.body, { subtree: true, childList: true, characterData: true });

    cliquer();

    const region = document.querySelector('p[role="status"]');
    const enregistrements = observateur.takeRecords();
    observateur.disconnect();
    // Le texte est posé dans la région après sa naissance : une mutation la vise elle-même.
    expect(enregistrements.some((e) => e.target === region)).toBe(true);
    expect(regionDEtat()).toBe(PARAGRAPHE_AJOUTE_APRES_LE_CODE);
    expect(document.activeElement).toBe(zoneDeSaisie());
  });

  it("F-040-AC9 les textes sont des constantes de messages.ts, en français", () => {
    expect(PARAGRAPHE_AJOUTE_APRES_LE_CODE).toBe("Paragraphe ajouté après le bloc de code");
    expect(PARAGRAPHE_AJOUTE_EN_FIN_DE_PAGE).toBe("Paragraphe ajouté en fin de page");
  });

  it.each([
    ["bloc code", () => bloc("codeBlock", "x"), PARAGRAPHE_AJOUTE_APRES_LE_CODE],
    ["titre", () => bloc("heading", "t", { level: 2 }), PARAGRAPHE_AJOUTE_EN_FIN_DE_PAGE],
  ])(
    "F-040-AC9 clic dans la zone, dernier bloc : %s : l'annonce est dite dans la région d'état, le focus reste dans l'éditeur",
    (_nom, fabriquer, attendu) => {
      monterLEditeur(documentForge(fabriquer()));
      entrerDansLEditeur();

      cliquer();

      expect(regionDEtat()).toBe(attendu);
      expect(document.activeElement).toBe(zoneDeSaisie());
    },
  );

  it("F-040-AC9 deux ajouts de suite disent le même texte : la région est remise à zéro à la modification qui les sépare, pour être relue", () => {
    const { doc } = monterLEditeur(documentForge(bloc("codeBlock", "x")));
    entrerDansLEditeur();

    cliquer();
    expect(regionDEtat()).toBe(PARAGRAPHE_AJOUTE_APRES_LE_CODE);
    taper("a");
    expect(regionDEtat()).toBe("");
    recevoirDUneReplique(doc, (replique) => ajouter(replique, bloc("codeBlock", "z")));
    cliquer();

    expect(regionDEtat()).toBe(PARAGRAPHE_AJOUTE_APRES_LE_CODE);
  });

  it("F-040-AC9 clic qui ajoute, focus qui sort, clic dans la zone (dernier bloc paragraphe) : la région reste vide, aucune annonce périmée n'est redite", () => {
    monterLEditeur(documentForge(bloc("codeBlock", "x")));
    entrerDansLEditeur();
    cliquer();
    expect(regionDEtat()).toBe(PARAGRAPHE_AJOUTE_APRES_LE_CODE);

    act(() => zoneDeSaisie().blur());
    cliquer();

    expect(regionDEtat()).toBe("");
    act(() => zoneDeSaisie().blur());
    entrerDansLEditeur();
    expect(regionDEtat()).toBe("");
  });

  it("F-040-AC9 Entrée trois fois annonce « après le bloc de code » ; rien n'est annoncé quand rien n'est ajouté", () => {
    monterLEditeur(documentForge(bloc("codeBlock", "ab")));
    entrerDansLEditeur();
    placerLeCurseurALaFinDe("ab");
    presser("Enter");
    presser("Enter");
    expect(regionDEtat()).toBe("");

    presser("Enter");

    expect(regionDEtat()).toBe(PARAGRAPHE_AJOUTE_APRES_LE_CODE);
  });
});
