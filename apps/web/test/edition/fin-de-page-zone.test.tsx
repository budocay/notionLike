// Sortie du bloc code et ligne de fin de page : la ligne et la zone de fin, le clic et le toucher, la lecture seule (F-040-AC1 à AC3, AC6) ;
// jouées par l'éditeur monté comme l'application le monte, document lu par `yjs` seul.
import { act, fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";

import { INVITE_DU_BLOC_VIDE } from "../../src/interface/messages.ts";
import { lire } from "../aides-disque.ts";
import { ajouter, bloc, documentForge } from "../aides-facade-page.ts";
import { documentDeLaLigne, VERSIONS_DE_LA_TABLE } from "../aides-lignes.ts";
import {
  ALT_MAJ,
  DERNIERS_BLOCS,
  zoneDeFin,
  laZone,
  ligneDeFin,
  regionDEtat,
  cliquer,
  toucher,
  lu,
} from "./aides-fin-de-page.tsx";
import {
  blocDuCurseur,
  entrerDansLEditeur,
  monterLEditeur,
  placerLeCurseurALaFinDe,
  placerLeCurseurAuDebutDe,
  placerLeCurseurDansLeDernierBloc,
  recevoirDUneReplique,
  presser,
  presserAvecMod,
  selectionDansLeBloc,
  selectionnerLeBlocEntier,
  taper,
  zoneDeSaisie,
} from "./aides-edition.tsx";

describe("la ligne de fin (F-040-AC1)", () => {
  it.each(DERNIERS_BLOCS)(
    "F-040-AC1 dernier bloc : %s : la ligne de fin est sous lui, masquée aux technologies d'assistance, non focalisable, sans texte, sans écriture",
    (_nom, fabriquer) => {
      const { emises } = monterLEditeur(documentForge(bloc("paragraph", "avant"), fabriquer()));
      entrerDansLEditeur();

      const ligne = ligneDeFin();
      expect(ligne).not.toBeNull();
      expect(ligne?.closest('[aria-hidden="true"]')).not.toBeNull();
      expect(ligne?.hasAttribute("tabindex")).toBe(false);
      expect(ligne?.textContent).toBe("");
      expect(zoneDeSaisie().contains(ligne)).toBe(false);
      expect(zoneDeSaisie().querySelector("[data-ligne-de-fin]")).toBeNull();
      expect(emises).toEqual([]);
    },
  );

  it("F-040-AC1 la ligne disparaît quand le dernier bloc devient un paragraphe, et revient quand il n'en est plus un (mise à jour reçue)", () => {
    const { doc } = monterLEditeur(documentForge(bloc("codeBlock", "x")));
    entrerDansLEditeur();
    placerLeCurseurALaFinDe("x");
    expect(ligneDeFin()).not.toBeNull();

    presserAvecMod("Enter");
    expect(ligneDeFin()).toBeNull();

    // Une mise à jour reçue ajoute un bloc code : il redevient le dernier.
    recevoirDUneReplique(doc, (replique) => ajouter(replique, bloc("codeBlock", "z")));
    expect(lu(doc)).toBe("<codeblock>x</codeblock><paragraph></paragraph><codeblock>z</codeblock>");
    expect(ligneDeFin()).not.toBeNull();
  });

  it("F-040-AC1 une frappe qui transforme le dernier bloc (`# ` puis l'inverse) fait paraître puis disparaître la ligne, sans autre écriture que la frappe", () => {
    monterLEditeur(documentForge(bloc("paragraph", "avant"), bloc("paragraph", "")));
    entrerDansLEditeur();
    placerLeCurseurDansLeDernierBloc();
    expect(ligneDeFin()).toBeNull();

    taper("# ");
    expect(blocDuCurseur().noeud).toBe("heading");
    expect(ligneDeFin()).not.toBeNull();

    presser("Backspace");
    expect(blocDuCurseur()).toEqual({ noeud: "paragraph", texte: "# " });
    expect(ligneDeFin()).toBeNull();
  });

  it("F-040-AC1 le déplacement du dernier bloc par F-006 (Alt+Maj+Flèche) fait suivre la ligne, en une seule mise à jour", () => {
    const { doc, emises } = monterLEditeur(
      documentForge(bloc("codeBlock", "x"), bloc("paragraph", "fin")),
    );
    entrerDansLEditeur();
    placerLeCurseurALaFinDe("fin");
    expect(ligneDeFin()).toBeNull();
    const avant = emises.length;

    presser("ArrowUp", ALT_MAJ);

    expect(lu(doc)).toBe("<paragraph>fin</paragraph><codeblock>x</codeblock>");
    expect(ligneDeFin()).not.toBeNull();
    expect(emises.length - avant).toBe(1);
  });

  it("F-040-AC1 la suppression du dernier bloc fait disparaître la ligne quand l'avant-dernier est un paragraphe, et la garde quand c'est un titre", () => {
    const { doc } = monterLEditeur(
      documentForge(
        bloc("paragraph", "a"),
        bloc("heading", "t", { level: 1 }),
        bloc("codeBlock", "x"),
      ),
    );
    entrerDansLEditeur();
    expect(ligneDeFin()).not.toBeNull();

    selectionnerLeBlocEntier(2);
    presser("Backspace");
    expect(lu(doc)).toBe('<paragraph>a</paragraph><heading level="1">t</heading>');
    expect(ligneDeFin()).not.toBeNull();

    selectionnerLeBlocEntier(1);
    presser("Backspace");
    expect(lu(doc)).toBe("<paragraph>a</paragraph>");
    expect(ligneDeFin()).toBeNull();
  });

  it("F-040-AC1 F-040-AC11 l'habillage tient en classes de l'application : hauteur d'au moins la cible tactile, étirement jusqu'au bas, curseur de texte, jetons seuls", () => {
    const classes = lire("src/interface/composants/edition.classes.ts");
    const finDePage = /finDePage:\s*"([^"]*)"/.exec(classes)?.[1]?.split(/\s+/) ?? [];
    const ligne = /ligneDeFin:\s*"([^"]*)"/.exec(classes)?.[1]?.split(/\s+/) ?? [];

    const inerte = /finDePageInerte:\s*"([^"]*)"/.exec(classes)?.[1]?.split(/\s+/) ?? [];

    expect(finDePage).toEqual(expect.arrayContaining(["min-h-cible", "grow", "cursor-text"]));
    expect(inerte).toEqual(expect.arrayContaining(["min-h-cible", "grow"]));
    expect(inerte).not.toContain("cursor-text");
    expect(ligne).toContain("min-h-cible");
    expect([...finDePage, ...ligne].filter((c) => /\[|transition|animate/.test(c))).toEqual([]);
  });
});

describe("un fichier lâché sur la zone de fin (F-040-AC1)", () => {
  const transfert = (types: string[]) => ({ dataTransfer: { types, files: [] } });

  it("F-040-AC1 un fichier survolé ou lâché sur la zone n'ouvre pas la page : l'action par défaut est empêchée ; un autre geste n'est pas touché", () => {
    monterLEditeur(documentForge(bloc("codeBlock", "x")));
    entrerDansLEditeur();

    for (const geste of [fireEvent.dragOver, fireEvent.drop]) {
      expect(geste(laZone(), transfert(["Files"]))).toBe(false);
      expect(geste(laZone(), transfert(["text/plain"]))).toBe(true);
    }
  });
});

describe("clic ou toucher dans la zone (F-040-AC2, AC3)", () => {
  it.each(DERNIERS_BLOCS)(
    "F-040-AC2 F-040-AC11 dernier bloc : %s : un clic ajoute un paragraphe vide après le dernier bloc de premier niveau, curseur dedans, focus à l'éditeur, une seule mise à jour",
    (_nom, fabriquer) => {
      const { doc, emises } = monterLEditeur(documentForge(fabriquer()));
      entrerDansLEditeur();
      const avant = lu(doc);
      const compte = emises.length;

      cliquer();

      expect(lu(doc)).toBe(`${avant}<paragraph></paragraph>`);
      expect(emises.length - compte).toBe(1);
      expect(blocDuCurseur()).toEqual({ noeud: "paragraph", texte: "" });
      expect(document.activeElement).toBe(zoneDeSaisie());
      // F-040-AC11 : le paragraphe créé affiche l'invite habituelle du bloc vide, et rien de plus.
      expect(
        [...zoneDeSaisie().querySelectorAll("[data-invite]")].map((b) => [
          b.tagName,
          b.getAttribute("data-invite"),
        ]),
      ).toEqual([["P", INVITE_DU_BLOC_VIDE]]);
      taper("suite");
      expect(lu(doc)).toBe(`${avant}<paragraph>suite</paragraph>`);
    },
  );

  it("F-040-AC2 un second clic avant toute frappe n'ajoute pas de second paragraphe", () => {
    const { doc, emises } = monterLEditeur(documentForge(bloc("codeBlock", "x")));
    entrerDansLEditeur();

    cliquer();
    const compte = emises.length;
    cliquer();

    expect(lu(doc)).toBe("<codeblock>x</codeblock><paragraph></paragraph>");
    expect(emises.length).toBe(compte);
  });

  it.each([
    ["non vide", "texte", "texte"],
    ["vide", "", ""],
  ])(
    "F-040-AC2 dernier bloc paragraphe %s : le clic place le curseur à sa fin et donne le focus, sans rien écrire ni annoncer",
    (_nom, contenu, attendu) => {
      const { doc, emises } = monterLEditeur(
        documentForge(bloc("paragraph", "premier"), bloc("paragraph", contenu)),
      );
      placerLeCurseurAuDebutDe("premier");

      cliquer();

      expect(emises).toEqual([]);
      expect(lu(doc)).toBe(`<paragraph>premier</paragraph><paragraph>${attendu}</paragraph>`);
      expect(blocDuCurseur().texte).toBe(attendu);
      expect(selectionDansLeBloc()).toEqual({ ancre: attendu.length, tete: attendu.length });
      expect(document.activeElement).toBe(zoneDeSaisie());
      expect(regionDEtat()).toBe("");
    },
  );

  it("F-040-AC3 la séquence d'un clic de souris n'ajoute qu'un seul paragraphe, en une seule mise à jour", () => {
    const { doc, emises } = monterLEditeur(documentForge(bloc("codeBlock", "x")));
    entrerDansLEditeur();

    cliquer();

    expect([lu(doc), emises.length]).toEqual([
      "<codeblock>x</codeblock><paragraph></paragraph>",
      1,
    ]);
  });

  it("F-040-AC3 la séquence d'un toucher (pointeur `touch`, puis événements de souris émulés) n'ajoute qu'un seul paragraphe, en une seule mise à jour", () => {
    const { doc, emises } = monterLEditeur(documentForge(bloc("codeBlock", "y")));
    entrerDansLEditeur();

    toucher();

    expect([lu(doc), emises.length]).toEqual([
      "<codeblock>y</codeblock><paragraph></paragraph>",
      1,
    ]);
  });
});

describe("lecture seule et aucune écriture sans geste (F-040-AC6)", () => {
  it.each(DERNIERS_BLOCS)(
    "F-040-AC1 F-040-AC6 en lecture seule, dernier bloc : %s : la zone et la ligne de fin sont rendues mais inertes : ni curseur de texte, ni geste pris, ni focus, aucune écriture",
    (_nom, fabriquer) => {
      const { doc, emises } = monterLEditeur(documentForge(fabriquer()), { lectureSeule: true });
      const avant = lu(doc);
      const zone = laZone();
      const focus = document.activeElement;

      expect(ligneDeFin()).not.toBeNull();
      expect(zone.getAttribute("aria-hidden")).toBe("true");
      expect(zone.className.split(/\s+/)).not.toContain("cursor-text");
      expect(zone.className.split(/\s+/)).toContain("grow");
      // Sans gestionnaire d'activation : l'appui n'est pas retenu (le fichier lâché, lui, est refusé).
      expect(fireEvent.mouseDown(zone)).toBe(true);
      cliquer();
      toucher();

      expect(emises).toEqual([]);
      expect(lu(doc)).toBe(avant);
      expect(document.activeElement).toBe(focus);
      expect(regionDEtat()).toBeUndefined();
    },
  );

  it("F-040-AC1 F-040-AC6 en lecture seule, un fichier survolé ou lâché sur la zone inerte n'ouvre pas la page : l'action par défaut est empêchée ; un autre geste n'est pas touché", () => {
    monterLEditeur(documentForge(bloc("codeBlock", "x")), { lectureSeule: true });

    for (const geste of [fireEvent.dragOver, fireEvent.drop]) {
      expect(geste(laZone(), { dataTransfer: { types: ["Files"], files: [] } })).toBe(false);
      expect(geste(laZone(), { dataTransfer: { types: ["text/plain"], files: [] } })).toBe(true);
    }
  });

  it("F-040-AC1 F-040-AC6 en lecture seule, dernier bloc paragraphe : la zone est rendue, la ligne ne l'est pas", () => {
    monterLEditeur(documentForge(bloc("paragraph", "a")), { lectureSeule: true });

    expect(zoneDeFin()).not.toBeNull();
    expect(ligneDeFin()).toBeNull();
  });

  it.each(VERSIONS_DE_LA_TABLE)(
    "F-040-AC6 ligne %i de la table des versions : ouvrir, afficher, donner le focus et défiler n'écrivent rien, octet pour octet (`yjs` seul)",
    (version) => {
      const doc = documentDeLaLigne(version);
      const avant = Y.encodeStateAsUpdate(doc);
      const { emises } = monterLEditeur(doc);

      entrerDansLEditeur();
      act(() => void zoneDeSaisie().dispatchEvent(new Event("scroll", { bubbles: true })));

      expect(emises).toEqual([]);
      expect(Y.encodeStateAsUpdate(doc)).toEqual(avant);
    },
  );

  it("F-040-AC6 une mise à jour reçue d'une autre réplique ne fait rien écrire à la ligne de fin", () => {
    const { doc, emises } = monterLEditeur(documentForge(bloc("paragraph", "a")));
    entrerDansLEditeur();
    const autre = new Y.Doc();
    Y.applyUpdate(autre, Y.encodeStateAsUpdate(doc));
    const depart = Y.encodeStateVector(autre);
    autre.getXmlFragment("contenu").insert(1, [bloc("codeBlock", "z")]);

    act(() => Y.applyUpdate(doc, Y.encodeStateAsUpdate(autre, depart)));

    expect(ligneDeFin()).not.toBeNull();
    expect(emises.length).toBe(1);
    expect(lu(doc)).toBe("<paragraph>a</paragraph><codeblock>z</codeblock>");
  });
});
