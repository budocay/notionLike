// Ajout de colonne découvrable (F-038) : diagnostic du bouton « Ajouter une colonne » (AC1) puis
// plusieurs colonnes, « + » d'en-tête, focus, annonce, lecture seule, refus et couture.
import type { DocumentTable } from "@notionlike/document";
import { cleanup, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { largeurDesActions } from "../../src/vues-de-table/grille.ts";
import { LARGEUR_PAR_DEFAUT } from "../../src/vues-de-table/reglages.ts";
import { lire, lister } from "../aides-disque.ts";
import { rendreLeKanban } from "./aides-ecran-kanban.tsx";
import { cellule, focus, grille, nomsDesEnTetes, rendreLaTable } from "./aides-grille.tsx";

async function creerLaColonne(
  utilisateur: ReturnType<typeof rendreLaTable>["utilisateur"],
  declencheur: HTMLElement,
  nom: string,
): Promise<void> {
  await utilisateur.click(declencheur);
  const boite = await screen.findByRole("dialog", { name: "Nouvelle colonne" });
  if (nom !== "") {
    await utilisateur.type(within(boite).getByLabelText("Nom de la colonne"), nom);
  }
  await utilisateur.click(within(boite).getByRole("button", { name: "Créer la colonne" }));
}

describe("diagnostic : le bouton « Ajouter une colonne » d'une table de une colonne (F-038-AC1)", () => {
  it("F-038-AC1 F-038-AC2 le scénario de la capture : table sans colonne, colonne « zer » de type Texte par l'invitation, puis un bouton exposé et actif", async () => {
    const { utilisateur } = rendreLaTable();
    await creerLaColonne(
      utilisateur,
      screen.getByRole("button", { name: "Ajouter une colonne" }),
      "zer",
    );
    expect(nomsDesEnTetes()).toEqual(["zer"]);
    const boutons = screen.getAllByRole("button", { name: "Ajouter une colonne" });
    expect(boutons).toHaveLength(1);
    expect((boutons[0] as HTMLButtonElement).disabled).toBe(false);
    // `getByRole` lève si la commande « Nouvelle ligne » manque : le scénario la garde à côté.
    screen.getByRole("button", { name: "Nouvelle ligne" });
  });

  it("F-038-AC1 trois colonnes : le bouton est exposé et actif", () => {
    rendreLaTable((table) => {
      table.creerColonne("A", "texte");
      table.creerColonne("B", "texte");
      table.creerColonne("C", "texte");
    });
    const bouton = screen.getByRole<HTMLButtonElement>("button", { name: "Ajouter une colonne" });
    expect(bouton.disabled).toBe(false);
    expect(bouton.hidden).toBe(false);
  });
});

const NOM_DU_PLUS = "Ajouter une colonne à droite";

function plus(): HTMLButtonElement {
  return screen.getByRole<HTMLButtonElement>("button", { name: NOM_DU_PLUS });
}

// La zone polie de l'écran de la table : celle qui partage son parent avec la grille, quel que soit
// l'ordre des autres zones « status » de la page.
function annonce(): string {
  const zone = screen
    .getAllByRole("status")
    .find((une) => une.parentElement?.contains(grille()) === true);
  return zone?.textContent ?? "";
}

function deuxColonnes(table: DocumentTable): void {
  table.creerColonne("Nom", "texte");
  table.creerColonne("Prix", "nombre");
}

describe("autant de colonnes qu'on veut (F-038-AC3)", () => {
  it("F-038-AC3 trois colonnes A, B, C par la barre d'outils : trois en-têtes dans l'ordre, la commande reste disponible, aria-colcount exact", async () => {
    const { utilisateur } = rendreLaTable(deuxColonnes);
    await creerLaColonne(
      utilisateur,
      screen.getByRole("button", { name: "Ajouter une colonne" }),
      "A",
    );
    for (const nom of ["B", "C"]) {
      await creerLaColonne(
        utilisateur,
        screen.getByRole("button", { name: "Ajouter une colonne" }),
        nom,
      );
    }
    expect(nomsDesEnTetes()).toEqual(["Nom", "Prix", "A", "B", "C"]);
    expect(grille().getAttribute("aria-colcount")).toBe("6");
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Ajouter une colonne" }).disabled,
    ).toBe(false);
  });
});

describe("« + » d'en-tête (F-038-AC4, AC6)", () => {
  it("F-038-AC4 le « + » n'existe qu'avec au moins une colonne, de nom « Ajouter une colonne à droite », pictogramme masqué, et ouvre la boîte « Nouvelle colonne » sur Texte", async () => {
    const { utilisateur } = rendreLaTable();
    expect(screen.queryByRole("button", { name: NOM_DU_PLUS })).toBeNull();
    await utilisateur.click(screen.getByRole("button", { name: "Ajouter une colonne" }));
    await utilisateur.type(screen.getByLabelText("Nom de la colonne"), "A");
    await utilisateur.click(screen.getByRole("button", { name: "Créer la colonne" }));

    expect(plus().querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    await utilisateur.click(plus());
    const boite = await screen.findByRole("dialog", { name: "Nouvelle colonne" });
    expect(within(boite).getByRole<HTMLSelectElement>("combobox").value).toBe("texte");
  });

  it("F-038-AC6 le « + » n'est pas dans la grille, n'est pas une cellule, et se tabule juste après elle ; la flèche droite depuis le dernier en-tête ne l'atteint pas", async () => {
    const { utilisateur } = rendreLaTable(deuxColonnes);
    expect(grille().contains(plus())).toBe(false);
    expect(grille().getAttribute("aria-colcount")).toBe("3");
    expect(grille().getAttribute("aria-rowcount")).toBe("1");
    expect(within(grille()).getAllByRole("columnheader")).toHaveLength(3);

    cellule(1, 3).focus();
    await utilisateur.keyboard("{ArrowRight}");
    expect(focus()).toBe(cellule(1, 3));
    await utilisateur.tab();
    expect(focus()).toBe(plus());
  });

  it("F-038-AC6 la largeur calculée des colonnes ne compte pas le « + »", () => {
    rendreLaTable(deuxColonnes);
    const [groupeDesEnTetes, groupeDuCorps] =
      grille().querySelectorAll<HTMLElement>('[role="rowgroup"]');
    const somme = 2 * LARGEUR_PAR_DEFAUT + largeurDesActions(false);
    expect(groupeDuCorps?.style.width).toBe(`${String(somme)}px`);
    // Les en-têtes gardent une réserve : le dernier se range à gauche du « + » quand la grille défile.
    expect(Number.parseInt(groupeDesEnTetes?.style.width ?? "0", 10)).toBeGreaterThan(somme);
  });
});

const LECTEURS_DE_LARGEUR = [
  "src/interface/composants/Table.tsx",
  "src/vues-de-table/ChoixDeCellule.tsx",
  "src/vues-de-table/EnTetes.tsx",
  "src/vues-de-table/kanban/VueKanban.tsx",
  "src/vues-de-table/menu-de-grille.ts",
  "src/vues-de-table/menus.ts",
  "src/vues-de-table/Rangees.tsx",
  "src/vues-de-table/reglages.ts",
  "src/vues-de-table/Separateur.tsx",
  "src/vues-de-table/textes.ts",
  "src/vues-de-table/use-reglages.ts",
  "src/vues-de-table/use-vue-tableau.ts",
  "src/vues-de-table/VueTableau.tsx",
];

const LECTEURS_DES_COLONNES = [
  "src/interface/composants/Table.tsx",
  "src/vues-de-table/actions.ts",
  "src/vues-de-table/BarreDesTris.tsx",
  "src/vues-de-table/BarresDeDefinition.tsx",
  "src/vues-de-table/Boites.tsx",
  "src/vues-de-table/ChoixDeCellule.tsx",
  "src/vues-de-table/clavier.ts",
  "src/vues-de-table/courante.ts",
  "src/vues-de-table/EcranDeTable.tsx",
  "src/vues-de-table/EnTetes.tsx",
  "src/vues-de-table/filtres.ts",
  "src/vues-de-table/kanban/deplacement.ts",
  "src/vues-de-table/kanban/piles.ts",
  "src/vues-de-table/kanban/reglages-kanban.ts",
  "src/vues-de-table/kanban/use-regroupement.ts",
  "src/vues-de-table/kanban/use-titre-de-carte.ts",
  "src/vues-de-table/lignes-affichees.ts",
  "src/vues-de-table/navigation-grille.ts",
  "src/vues-de-table/PanneauDesOptions.tsx",
  "src/vues-de-table/Rangees.tsx",
  "src/vues-de-table/reglages.ts",
  "src/vues-de-table/textes.ts",
  "src/vues-de-table/tris.ts",
  "src/vues-de-table/use-affichage.ts",
  "src/vues-de-table/use-courante.ts",
  "src/vues-de-table/use-edition.ts",
  "src/vues-de-table/use-reglages.ts",
  "src/vues-de-table/use-vue-tableau.ts",
  "src/vues-de-table/VueTableau.tsx",
];

describe("couture : les lecteurs du nombre, de la largeur et de la liste des colonnes (F-038-AC6)", () => {
  const SOURCES = lister("src").filter((chemin) => /\.tsx?$/.test(chemin));
  const DE_LA_TABLE = SOURCES.filter(
    (chemin) =>
      chemin.startsWith("src/vues-de-table/") || chemin === "src/interface/composants/Table.tsx",
  );
  const lecteurs = (motif: RegExp, parmi: readonly string[] = SOURCES): string[] =>
    parmi.filter((chemin) => motif.test(lire(chemin))).sort();
  // Seuls ces fichiers nomment le « + » : Table.tsx le dessine, VueTableau.tsx lui donne son nom et
  // sa commande, textes.ts porte le nom. Aucun autre lecteur ne peut donc le compter.
  const NOMMENT_LE_PLUS = [
    "src/interface/composants/Table.tsx",
    "src/vues-de-table/VueTableau.tsx",
    "src/vues-de-table/textes.ts",
  ];

  it("F-038-AC6 chaque lecteur de `nombreDeColonnes` le tient des colonnes lues, sans compter le « + »", () => {
    expect(lecteurs(/nombreDeColonnes/)).toEqual([
      "src/demonstration/PageDemonstration.tsx",
      "src/interface/composants/Table.tsx",
      "src/vues-de-table/VueTableau.tsx",
      "src/vues-de-table/use-vue-tableau.ts",
    ]);
    // Seule la grille de la table passe le nombre ; il vaut les colonnes plus la colonne d'actions.
    expect(lire("src/vues-de-table/VueTableau.tsx")).toContain(
      "nombreDeColonnes={vue.colonnes.length + 1}",
    );
    expect(lire("src/interface/composants/Table.tsx")).toContain(
      "aria-colcount={props.nombreDeColonnes}",
    );
  });

  it("F-038-AC6 chaque lecteur de `largeur` (de la grille) et de la liste des colonnes est énuméré, et aucun, hors Table.tsx, VueTableau.tsx et textes.ts, ne nomme le « + »", () => {
    expect(lecteurs(/\blargeur\b/, DE_LA_TABLE)).toEqual([...LECTEURS_DE_LARGEUR].sort());
    expect(lecteurs(/\bcolonnes\b/, DE_LA_TABLE)).toEqual([...LECTEURS_DES_COLONNES].sort());
    expect(lecteurs(/RESERVE_DU_PLUS|AjoutDeColonne|AJOUTER_UNE_COLONNE_A_DROITE/)).toEqual(
      NOMMENT_LE_PLUS,
    );
    // La largeur du corps reste celle des colonnes et de la colonne d'actions ; seule celle des
    // en-têtes reçoit la réserve du « + ».
    expect(lire("src/vues-de-table/VueTableau.tsx")).toMatch(
      /largeurDesActions\([^)]*\) \+\s+vue\.colonnes\.reduce\(\(somme, \{ id \}\) => somme \+ largeurDe\(id\), 0\)/,
    );
    const grilleDeLaTable = lire("src/interface/composants/Table.tsx");
    expect(grilleDeLaTable).toContain("style={{ width: props.largeur + reserve }}");
    expect(grilleDeLaTable).toContain(
      "style={{ width: props.largeur, height: props.hauteurDuCorps }}",
    );
    // Le « + » ne reçoit ni colonne ni largeur : un nom, une hauteur, une raison, une commande.
    const bloc = lire("src/vues-de-table/VueTableau.tsx").match(/ajout=\{\{([^]*?)\}\}/)?.[1] ?? "";
    expect(bloc).not.toMatch(/colonnes|largeur/);
  });

  it("F-038-AC6 Début, Fin, Ctrl+Début et Ctrl+Fin restent dans la grille avec le « + » présent : il n'est jamais le but d'un déplacement", async () => {
    const { utilisateur } = rendreLaTable((table) => {
      const nom = table.creerColonne("Nom", "texte");
      table.creerColonne("Prix", "nombre");
      for (const texte of ["A", "B", "C"]) {
        table.creerLigne(new Map<string, string | number>([[nom, texte]]));
      }
    });
    const place = (): [number, number] => {
      const courante = focus() as HTMLElement;
      return [
        Number(courante.closest('[role="row"]')?.getAttribute("aria-rowindex")),
        Number(courante.getAttribute("aria-colindex")),
      ];
    };
    cellule(2, 2).focus();
    const parcours: [number, number][] = [];
    for (const touche of [
      "{End}",
      "{ArrowRight}",
      "{Home}",
      "{Control>}{End}{/Control}",
      "{ArrowRight}",
      "{Control>}{Home}{/Control}",
    ]) {
      await utilisateur.keyboard(touche);
      expect(grille().contains(focus()), touche).toBe(true);
      expect(focus(), touche).not.toBe(plus());
      parcours.push(place());
    }
    expect(parcours).toEqual([
      [2, 3],
      [2, 3],
      [2, 2],
      [4, 3],
      [4, 3],
      [2, 2],
    ]);
  });
});

describe("focus, annonce, clavier (F-038-AC7, AC8)", () => {
  it("F-038-AC7 valider depuis le « + » crée la colonne en dernier par une seule opération, focalise son en-tête et annonce « Colonne … ajoutée, position N sur M »", async () => {
    const { utilisateur, table, emises } = rendreLaTable(deuxColonnes);
    await creerLaColonne(utilisateur, plus(), "Échéance");
    expect(emises).toHaveLength(1);
    expect(table.lire().colonnes.map(({ nom }) => nom)).toEqual(["Nom", "Prix", "Échéance"]);
    expect(focus()).toBe(cellule(1, 4));
    expect(annonce()).toBe("Colonne Échéance ajoutée, position 3 sur 3.");
  });

  it("F-038-AC7 le même message depuis la barre d'outils et depuis l'invitation ; « Sans nom » si le nom est vide", async () => {
    const { utilisateur } = rendreLaTable();
    await creerLaColonne(
      utilisateur,
      screen.getByRole("button", { name: "Ajouter une colonne" }),
      "",
    );
    expect(annonce()).toBe("Colonne Sans nom ajoutée, position 1 sur 1.");
    await creerLaColonne(
      utilisateur,
      screen.getByRole("button", { name: "Ajouter une colonne" }),
      "Prix",
    );
    expect(annonce()).toBe("Colonne Prix ajoutée, position 2 sur 2.");
  });

  it("F-038-AC8 Échap et « Annuler » rendent le focus au « + » ; Entrée et Espace l'ouvrent", async () => {
    const { utilisateur, emises } = rendreLaTable(deuxColonnes);
    plus().focus();
    await utilisateur.keyboard("{Enter}");
    await screen.findByRole("dialog", { name: "Nouvelle colonne" });
    await utilisateur.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(focus()).toBe(plus());

    await utilisateur.keyboard(" ");
    await screen.findByRole("dialog", { name: "Nouvelle colonne" });
    await utilisateur.click(screen.getByRole("button", { name: "Annuler" }));
    expect(focus()).toBe(plus());
    expect(emises).toEqual([]);
  });
});

describe("lecture seule et refus (F-038-AC9, AC10)", () => {
  it("F-038-AC9 en lecture seule, le « + » est désactivé, sa raison en description accessible, aucune boîte ni écriture", async () => {
    const { utilisateur, emises } = rendreLaTable(deuxColonnes, {
      lectureSeule: "Hors connexion.",
    });
    const bouton = plus();
    expect(bouton.disabled).toBe(true);
    const description = bouton.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(description)?.textContent).toBe("Hors connexion.");
    await utilisateur.click(bouton);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(emises).toEqual([]);
  });

  it("F-038-AC10 un nom de plus de 200 caractères est refusé par le « + » comme par la barre d'outils : limite citée, boîte et texte gardés, rien d'annoncé", async () => {
    const { utilisateur, table } = rendreLaTable(deuxColonnes);
    const trop = "x".repeat(201);
    const declencheurs = [
      () => plus(),
      () => screen.getByRole("button", { name: "Ajouter une colonne" }),
    ];
    for (const declencheur of declencheurs) {
      await utilisateur.click(declencheur());
      const boite = await screen.findByRole("dialog", { name: "Nouvelle colonne" });
      const champ = within(boite).getByLabelText<HTMLInputElement>("Nom de la colonne");
      await utilisateur.click(champ);
      await utilisateur.paste(trop);
      await utilisateur.click(within(boite).getByRole("button", { name: "Créer la colonne" }));
      within(boite).getByText(/au plus 200 caractères/);
      expect(champ.value).toBe(trop);
      expect(annonce()).toBe("");
      expect(table.lire().colonnes).toHaveLength(2);
      await utilisateur.click(within(boite).getByRole("button", { name: "Annuler" }));
    }
  });
});

describe("appelants de la commande d'ajout (F-038-AC12)", () => {
  const SOURCES = lister("src").filter((chemin) => /\.tsx?$/.test(chemin));
  const qui = (motif: RegExp, sauf: string): string[] =>
    SOURCES.filter((chemin) => chemin !== sauf && motif.test(lire(chemin))).sort();
  // Les fichiers qui écrivent l'ouverture de la boîte, avec le nombre d'ouvertures de chacun.
  const OUVREURS = new Map([
    // L'invitation, la barre d'outils et le « + ».
    ["src/vues-de-table/VueTableau.tsx", 3],
    // Le type de la boîte (`grille.ts`) n'est pas un appel ; l'aiguillage `BoiteOuverte` (`Boites.tsx`) la rend par un `case`.
    ["src/vues-de-table/grille.ts", 1],
  ]);

  it("F-038-AC12 la boîte « Nouvelle colonne » n'est ouverte que par les appelants connus ; `ajouterUneColonne` n'a qu'un appelant, l'aiguillage de la boîte, et le kanban passe par `creerUneColonne`, sans annonce", () => {
    const ouvreurs = SOURCES.filter((chemin) =>
      lire(chemin).includes('sorte: "nouvelle-colonne"'),
    ).sort();
    expect(ouvreurs).toEqual([...OUVREURS.keys()].sort());
    for (const [chemin, attendues] of OUVREURS) {
      expect(lire(chemin).match(/sorte: "nouvelle-colonne"/g) ?? [], chemin).toHaveLength(
        attendues,
      );
    }
    // Les appelants de l'écriture : seule `ajouterUneColonne` dit l'annonce.
    expect(qui(/\bajouterUneColonne\b/, "src/vues-de-table/actions.ts")).toEqual([
      "src/vues-de-table/Boites.tsx",
    ]);
    expect(qui(/<BoiteNouvelleColonne\b/, "")).toEqual([
      "src/vues-de-table/Boites.tsx",
      "src/vues-de-table/kanban/VueKanban.tsx",
    ]);
    expect(qui(/\bcreerUneColonne\(/, "src/vues-de-table/actions.ts")).toEqual([
      "src/vues-de-table/kanban/VueKanban.tsx",
    ]);
    expect(qui(/\bcolonneAjoutee\b/, "")).toEqual([
      "src/vues-de-table/actions.ts",
      "src/vues-de-table/textes.ts",
    ]);
    const actions = lire("src/vues-de-table/actions.ts");
    const creation = actions.slice(
      actions.indexOf("export function creerUneColonne"),
      actions.indexOf("export function ajouterUneColonne"),
    );
    expect(creation).not.toContain("annoncer(");
    expect(actions).toContain("moyens.annoncer(colonneAjoutee(nom, rang + 1, rang + 1));");
    // La signature de la commande : inchangée.
    expect(actions).toContain(
      "export function ajouterUneColonne(\n  moyens: Moyens,\n  nom: string,\n  type: TypeDeColonne,\n): string | undefined {",
    );
  });

  it("F-038-AC12 chaque appelant de la table ouvre la boîte « Nouvelle colonne » sur Texte et, créée, annonce la colonne ajoutée", async () => {
    const { utilisateur } = rendreLaTable(deuxColonnes);
    const declencheurs = [plus, () => screen.getByRole("button", { name: "Ajouter une colonne" })];
    for (const [rang, declencheur] of declencheurs.entries()) {
      await utilisateur.click(declencheur());
      const boite = await screen.findByRole("dialog", { name: "Nouvelle colonne" });
      expect(within(boite).getByRole<HTMLSelectElement>("combobox").value).toBe("texte");
      await utilisateur.type(within(boite).getByLabelText("Nom de la colonne"), `N${String(rang)}`);
      await utilisateur.click(within(boite).getByRole("button", { name: "Créer la colonne" }));
      const position = String(rang + 3);
      expect(annonce()).toBe(
        `Colonne N${String(rang)} ajoutée, position ${position} sur ${position}.`,
      );
    }
    cleanup();
    const vide = rendreLaTable();
    await vide.utilisateur.click(screen.getByRole("button", { name: "Ajouter une colonne" }));
    await screen.findByRole("dialog", { name: "Nouvelle colonne" });
  });

  it("F-038-AC12 le kanban, sans colonne Sélection, ouvre la boîte « Nouvelle colonne » sur « Sélection » et n'annonce aucune colonne ajoutée", async () => {
    const { table, utilisateur } = rendreLeKanban([], {
      remplir: ({ table: ouverte }) =>
        ouverte.supprimerColonne(ouverte.lire().colonnes[1]?.id ?? ""),
    });
    await utilisateur.click(screen.getByRole("button", { name: "Ajouter une colonne Sélection" }));
    const boite = await screen.findByRole("dialog", { name: "Nouvelle colonne" });
    expect(within(boite).getByRole<HTMLSelectElement>("combobox").value).toBe("selection");
    await utilisateur.type(within(boite).getByLabelText("Nom de la colonne"), "Étape");
    await utilisateur.click(within(boite).getByRole("button", { name: "Créer la colonne" }));
    expect(table.lire().colonnes.map(({ type }) => type)).toEqual(["texte", "selection"]);
    const dites = screen.getAllByRole("status").map((une) => une.textContent ?? "");
    expect(dites.join(" ")).not.toMatch(/ajoutée/);
  });
});
