// Sortie du bloc code et ligne de fin de page : Entrée trois fois en fin de bloc code, sa découvrabilité et les consommateurs d'Entrée (F-040-AC4, AC5, AC7, AC10) ;
// jouées par l'éditeur monté comme l'application le monte, document lu par `yjs` seul.
import { act } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AIDE_DU_BLOC_CODE } from "../../src/interface/messages.ts";
import { bloc, documentForge } from "../aides-facade-page.ts";
import { ALT_MAJ, TEXTE_DE_L_AIDE, liste, ligneDeFin, cliquer, lu } from "./aides-fin-de-page.tsx";
import {
  annuler,
  barreDeBlocs,
  blocDuCurseur,
  entrerDansLEditeur,
  laisserLeMenuSuivre,
  menuSlash,
  monterLEditeur,
  placerLeCurseurALaFinDe,
  placerLeCurseurAuDebutDe,
  poserLaComposition,
  prisParLesGestionnaires,
  presser,
  presserAvecMod,
  selectionnerDansLeBloc,
  taper,
  zoneDeSaisie,
} from "./aides-edition.tsx";

describe("Entrée trois fois en fin de bloc code (F-040-AC4, AC5)", () => {
  /** Un bloc code seul, curseur à sa fin. */
  function dansUnBloc(texte: string, lectureSeule = false) {
    const montage = monterLEditeur(documentForge(bloc("codeBlock", texte)), { lectureSeule });
    entrerDansLEditeur();
    placerLeCurseurALaFinDe(texte);
    return montage;
  }

  it("F-040-AC4 `{ test }` puis Entrée trois fois : les deux lignes vides sont retirées, un paragraphe suit, curseur dedans, en une seule mise à jour", () => {
    const { doc, emises } = dansUnBloc("{ test }");
    presser("Enter");
    presser("Enter");
    expect(lu(doc)).toBe("<codeblock>{ test }\n\n</codeblock>");
    const compte = emises.length;

    presser("Enter");

    expect(lu(doc)).toBe("<codeblock>{ test }</codeblock><paragraph></paragraph>");
    expect(emises.length - compte).toBe(1);
    expect(blocDuCurseur()).toEqual({ noeud: "paragraph", texte: "" });
    expect(document.activeElement).toBe(zoneDeSaisie());
    taper("suite");
    expect(lu(doc)).toBe("<codeblock>{ test }</codeblock><paragraph>suite</paragraph>");
  });

  it("F-040-AC4 l'indentation reprise par F-033-AC18 sur les deux lignes vides part avec elles, aucun autre caractère", () => {
    const { doc } = dansUnBloc("  x");
    presser("Enter");
    presser("Enter");
    expect(lu(doc)).toBe("<codeblock>  x\n  \n  </codeblock>");

    presser("Enter");

    expect(lu(doc)).toBe("<codeblock>  x</codeblock><paragraph></paragraph>");
  });

  it("F-040-AC4 Mod+Z remet le texte et retire le paragraphe en une seule étape", () => {
    const { doc } = dansUnBloc("ab");
    presser("Enter");
    presser("Enter");
    presser("Enter");
    expect(lu(doc)).toBe("<codeblock>ab</codeblock><paragraph></paragraph>");

    annuler();

    expect(lu(doc)).toBe("<codeblock>ab\n\n</codeblock>");
  });

  it("F-040-AC4 Mod+Z défait la sortie seule : la frappe qui la suit est une étape à part, le texte écrit après la sortie part le premier", () => {
    const { doc } = dansUnBloc("ab");
    presser("Enter");
    presser("Enter");
    presser("Enter");
    taper("suite");
    expect(lu(doc)).toBe("<codeblock>ab</codeblock><paragraph>suite</paragraph>");

    annuler();
    expect(lu(doc)).toBe("<codeblock>ab</codeblock><paragraph></paragraph>");
    annuler();

    expect(lu(doc)).toBe("<codeblock>ab\n\n</codeblock>");
  });

  it("F-040-AC4 dans un bloc code d'un élément de liste, le paragraphe est dans cet élément, l'élément n'est pas coupé", () => {
    const { doc } = monterLEditeur(
      documentForge(liste("bulletList", bloc("paragraph", "puce"), bloc("codeBlock", "ab"))),
    );
    entrerDansLEditeur();
    placerLeCurseurALaFinDe("ab");

    presser("Enter");
    presser("Enter");
    presser("Enter");

    expect(lu(doc)).toBe(
      "<bulletlist><listitem><paragraph>puce</paragraph><codeblock>ab</codeblock><paragraph></paragraph></listitem></bulletlist>",
    );
    expect(blocDuCurseur()).toEqual({ noeud: "paragraph", texte: "" });
  });

  /** Un noeud ProseMirror de l'éditeur monté, pour en atteindre le prototype. */
  function unNoeud(): object {
    return (zoneDeSaisie() as HTMLElement & { editor: { state: { doc: object } } }).editor.state
      .doc;
  }

  it("F-040-AC4 si le parent n'admet pas de paragraphe après le bloc, rien ne part : ni retrait des lignes vides seul, ni paragraphe, Entrée insère un saut de ligne en une mise à jour", () => {
    const { doc, emises } = dansUnBloc("a\n\n");
    const refus = vi
      .spyOn(
        Object.getPrototypeOf(unNoeud()) as { canReplaceWith: () => boolean },
        "canReplaceWith",
      )
      .mockReturnValue(false);
    const compte = emises.length;
    presser("Enter");
    refus.mockRestore();

    expect(lu(doc)).toBe("<codeblock>a\n\n\n</codeblock>");
    expect(emises.length - compte).toBe(1);
  });

  it("F-040-AC5 `a` + Entrée + Entrée : les deux sauts restent dans le bloc, aucun bloc créé ; une seule ligne vide finale ou aucune : Entrée insère un saut de ligne", () => {
    const { doc } = dansUnBloc("a");

    presser("Enter");
    expect(lu(doc)).toBe("<codeblock>a\n</codeblock>");
    presser("Enter");
    expect(lu(doc)).toBe("<codeblock>a\n\n</codeblock>");
  });

  it("F-040-AC5 un bloc qui contient une ligne vide au milieu, curseur à la fin d'une ligne non vide : Entrée insère un saut de ligne", () => {
    const { doc } = dansUnBloc("a\n\nb");

    presser("Enter");

    expect(lu(doc)).toBe("<codeblock>a\n\nb\n</codeblock>");
  });

  it("F-040-AC5 curseur hors de la toute fin du bloc : Entrée garde F-033-AC18, sans créer de bloc", () => {
    const { doc } = dansUnBloc("ab\n\n");
    placerLeCurseurAuDebutDe("ab\n\n");

    presser("Enter");

    expect(lu(doc)).toBe("<codeblock>\nab\n\n</codeblock>");
  });

  it("F-040-AC5 sélection non vide en fin de texte : Entrée la remplace par un saut de ligne, sans créer de bloc", () => {
    const { doc } = dansUnBloc("ab\n\n");
    selectionnerDansLeBloc("ab\n\n", 2, 4);
    const avant = lu(doc);

    presser("Enter");

    expect(avant).toBe("<codeblock>ab\n\n</codeblock>");
    expect(lu(doc)).toBe("<codeblock>ab\n</codeblock>");
  });

  it("F-040-AC5 le menu slash ne s'ouvre pas dans un bloc code, donc ne dispute pas Entrée à la sortie : les trois Entrée sortent du bloc", async () => {
    const { doc } = dansUnBloc("/");
    await laisserLeMenuSuivre();
    expect(menuSlash()).toBeNull();

    presser("Enter");
    presser("Enter");
    presser("Enter");

    expect(lu(doc)).toBe("<codeblock>/</codeblock><paragraph></paragraph>");
  });

  it("F-040-AC5 composition en cours : la vue écarte Entrée, et sans cette garde de la vue la sortie ne se fait pas non plus (gardes de `selectionPrise`)", () => {
    const { doc } = dansUnBloc("ab\n\n");
    const editeur = zoneDeSaisie();
    act(() => {
      editeur.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    });

    // Chemin de la vue : sa garde de composition écarte la touche avant tout gestionnaire.
    const parLaVue = presser("Enter", { isComposing: true });
    expect(parLaVue).toBe(false);
    expect(lu(doc)).toBe("<codeblock>ab\n\n</codeblock>");
    act(() => {
      editeur.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
    });

    // Chemin des gestionnaires de l'application, sans la garde de la vue : seule la garde de
    // l'application (`view.composing`) empêche la sortie ; sans elle, un paragraphe naîtrait.
    poserLaComposition(true);
    prisParLesGestionnaires("Enter");
    poserLaComposition(false);

    expect(lu(doc)).not.toContain("<paragraph>");
    expect(lu(doc).startsWith("<codeblock>ab\n\n")).toBe(true);
  });

  it("F-040-AC5 F-040-AC6 éditeur en lecture seule : Entrée n'est pas prise et rien n'est écrit", () => {
    const { doc, emises } = dansUnBloc("ab\n\n", true);

    expect(presser("Enter")).toBe(false);
    expect(lu(doc)).toBe("<codeblock>ab\n\n</codeblock>");
    expect(emises).toEqual([]);
  });
});

describe("la sortie reste découvrable (F-040-AC10)", () => {
  it("F-040-AC10 curseur dans un bloc code : l'aide de la barre dit les trois sorties au clavier en une phrase de plus, désignée par aria-describedby", () => {
    monterLEditeur(documentForge(bloc("codeBlock", "ab")));
    entrerDansLEditeur();
    placerLeCurseurALaFinDe("ab");

    const aide = barreDeBlocs()?.querySelector(
      `[id="${zoneDeSaisie().getAttribute("aria-describedby") ?? ""}"]`,
    );

    expect(AIDE_DU_BLOC_CODE).toBe(TEXTE_DE_L_AIDE);
    expect(aide?.textContent).toBe(TEXTE_DE_L_AIDE);
  });

  it("F-040-AC10 Mod+Entrée garde sa sortie (F-005-AC4)", () => {
    const { doc } = monterLEditeur(documentForge(bloc("codeBlock", "ab")));
    entrerDansLEditeur();
    placerLeCurseurALaFinDe("ab");

    presserAvecMod("Enter");

    expect(lu(doc)).toBe("<codeblock>ab</codeblock><paragraph></paragraph>");
  });
});

// ——— Couture : appelants et consommateurs d'Entrée et de la sortie du bloc code (F-040-AC7) ———

describe("consommateurs exercés avec la zone et la sortie actives (F-040-AC7)", () => {
  it("F-040-AC7 le déplacement du dernier bloc par F-006 (Alt+Maj+Flèche), la zone et la sortie actives : la ligne suit, la sortie et la zone écrivent chacune une seule fois, le déplacement une seule fois", () => {
    const { doc, emises } = monterLEditeur(
      documentForge(bloc("codeBlock", "ab\n\n"), bloc("paragraph", "p")),
    );
    entrerDansLEditeur();
    placerLeCurseurALaFinDe("p");
    expect(ligneDeFin()).toBeNull();
    let compte = emises.length;

    presser("ArrowUp", ALT_MAJ);
    expect(lu(doc)).toBe("<paragraph>p</paragraph><codeblock>ab\n\n</codeblock>");
    expect(ligneDeFin()).not.toBeNull();
    expect(emises.length - compte).toBe(1);

    compte = emises.length;
    placerLeCurseurALaFinDe("ab");
    presser("Enter");
    expect(lu(doc)).toBe(
      "<paragraph>p</paragraph><codeblock>ab</codeblock><paragraph></paragraph>",
    );
    expect(ligneDeFin()).toBeNull();
    expect(emises.length - compte).toBe(1);

    compte = emises.length;
    presser("ArrowUp", ALT_MAJ);
    expect(lu(doc)).toBe(
      "<paragraph>p</paragraph><paragraph></paragraph><codeblock>ab</codeblock>",
    );
    expect(ligneDeFin()).not.toBeNull();
    expect(emises.length - compte).toBe(1);

    compte = emises.length;
    cliquer();
    expect(lu(doc)).toBe(
      "<paragraph>p</paragraph><paragraph></paragraph><codeblock>ab</codeblock><paragraph></paragraph>",
    );
    expect(emises.length - compte).toBe(1);
  });

  it("F-040-AC7 la barre de blocs affichée : Entrée trois fois sort du bloc code, la barre restant celle du bloc", () => {
    const { doc } = monterLEditeur(documentForge(bloc("codeBlock", "ab")));
    entrerDansLEditeur();
    placerLeCurseurALaFinDe("ab");
    expect(barreDeBlocs()).not.toBeNull();

    presser("Enter");
    presser("Enter");
    expect(barreDeBlocs()).not.toBeNull();
    presser("Enter");

    expect(lu(doc)).toBe("<codeblock>ab</codeblock><paragraph></paragraph>");
    expect(blocDuCurseur()).toEqual({ noeud: "paragraph", texte: "" });
  });
});
