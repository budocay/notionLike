// F-034-AC11 : contrat de yjs 13.6.33 dont la table tenue dépend (conception F-034, bloc 1).
// `transaction.changed` doit signaler toute modification visible d'une ligne, locale ou reçue, et
// `AbstractType.parent` doit remonter d'un type modifié jusqu'à sa racine. Une montée de version de yjs
// qui change l'un des deux fait échouer ce fichier avant de rendre fausse la table tenue.
import { describe, expect, it } from "vitest";
import * as Y from "yjs";

import { creerDocumentTable, type DocumentTable } from "../src/index.ts";

// Le type que Yjs range dans `transaction.changed`.
type TypeYjs = Y.Transaction["changed"] extends Map<infer T, unknown> ? T : never;

interface Changement {
  /** Nom de la racine atteinte en remontant par `parent`. */
  readonly racine: string;
  /** Nombre de remontées par `parent` pour l'atteindre : 0 pour la racine elle-même. */
  readonly profondeur: number;
  readonly cles: readonly string[];
}

// Décrit `transaction.changed` par ce que le module en tire : la racine, la profondeur, les clés.
function decrire(doc: Y.Doc, transaction: Y.Transaction): Changement[] {
  const noms = new Map<unknown, string>();
  doc.share.forEach((type, nom) => noms.set(type, nom));
  const changements: Changement[] = [];
  transaction.changed.forEach((cles, type) => {
    let courant: TypeYjs = type;
    let profondeur = 0;
    while (courant.parent !== null) {
      courant = courant.parent as TypeYjs;
      profondeur += 1;
    }
    changements.push({
      racine: noms.get(courant) ?? "inconnue",
      profondeur,
      cles: [...cles].map(String).sort(),
    });
  });
  return changements.sort(
    (a, b) => a.racine.localeCompare(b.racine) || a.profondeur - b.profondeur,
  );
}

// Les transactions d'un document, une description par fin de transaction.
function journaliser(doc: Y.Doc): Changement[][] {
  const journal: Changement[][] = [];
  doc.on("afterTransaction", (transaction: Y.Transaction) => {
    journal.push(decrire(doc, transaction));
  });
  return journal;
}

function emises(doc: Y.Doc): Uint8Array[] {
  const miseAJour: Uint8Array[] = [];
  doc.on("update", (u: Uint8Array) => miseAJour.push(u));
  return miseAJour;
}

function tableAvecColonne(): { table: DocumentTable; colonne: string } {
  const table = creerDocumentTable();
  return { table, colonne: table.creerColonne("Nom", "texte") };
}

describe("F-034-AC11 contrat de yjs : transaction.changed et parent", () => {
  it("F-034-AC11 la création d'une ligne signale la clé de la racine, pas la carte neuve", () => {
    const { table, colonne } = tableAvecColonne();
    const journal = journaliser(table.doc);
    const ligne = table.creerLigne(new Map([[colonne, "a"]]));
    expect(journal).toEqual([[{ racine: "lignes", profondeur: 0, cles: [ligne] }]]);
  });

  it("F-034-AC11 un rang réattribué signale la clé rang de la carte de la ligne", () => {
    const { table } = tableAvecColonne();
    const premiere = table.creerLigne();
    const seconde = table.creerLigne();
    const journal = journaliser(table.doc);
    table.deplacerLigne(seconde, 0);
    expect(journal).toEqual([[{ racine: "lignes", profondeur: 1, cles: ["rang"] }]]);
    expect(table.lire().lignes.map((ligne) => ligne.id)).toEqual([seconde, premiere]);
  });

  it("F-034-AC11 une suppression signale la clé supprimee de la carte de la ligne", () => {
    const { table } = tableAvecColonne();
    const ligne = table.creerLigne();
    const journal = journaliser(table.doc);
    table.supprimerLigne(ligne);
    expect(journal).toEqual([[{ racine: "lignes", profondeur: 1, cles: ["supprimee"] }]]);
  });

  it("F-034-AC11 une cellule écrite, réécrite ou vidée signale la clé de la colonne dans cellules", () => {
    const { table, colonne } = tableAvecColonne();
    const ligne = table.creerLigne();
    const journal = journaliser(table.doc);
    table.ecrireCellule(ligne, colonne, "a");
    table.ecrireCellule(ligne, colonne, "b");
    table.ecrireCellule(ligne, colonne, null);
    const attendu = [{ racine: "lignes", profondeur: 2, cles: [colonne] }];
    expect(journal).toEqual([attendu, attendu, attendu]);
  });

  it("F-034-AC11 un changement de colonne ou d'option est rattaché à la racine colonnes", () => {
    const table = creerDocumentTable();
    const colonne = table.creerColonne("Statut", "selection");
    const option = table.ajouterOption(colonne, "Ouvert");
    const journal = journaliser(table.doc);
    table.renommerColonne(colonne, "Etat");
    table.renommerOption(colonne, option, "Fermé");
    expect(journal).toEqual([
      [{ racine: "colonnes", profondeur: 1, cles: ["nom"] }],
      [{ racine: "colonnes", profondeur: 3, cles: ["libelle"] }],
    ]);
  });

  it("F-034-AC11 une mise à jour d'un pair appliquée signale les mêmes entrées qu'une écriture locale", () => {
    const { table: origine, colonne } = tableAvecColonne();
    const pair = creerDocumentTable();
    Y.applyUpdate(pair.doc, Y.encodeStateAsUpdate(origine.doc));
    const locales = journaliser(origine.doc);
    const recues = journaliser(pair.doc);
    const miseAJour = emises(origine.doc);
    const ligne = origine.creerLigne(new Map([[colonne, "a"]]));
    origine.ecrireCellule(ligne, colonne, "b");
    origine.deplacerLigne(origine.creerLigne(), 0);
    miseAJour.forEach((u) => Y.applyUpdate(pair.doc, u));
    expect(recues).toEqual(locales);
    expect(recues).toHaveLength(4);
  });

  it("F-034-AC11 une mise à jour retenue puis intégrée signale ses entrées avec la transaction qui l'intègre", () => {
    const origine = creerDocumentTable();
    const miseAJour = emises(origine.doc);
    const colonne = origine.creerColonne("Nom", "texte");
    const ligne = origine.creerLigne();
    origine.ecrireCellule(ligne, colonne, "z");
    const [colonnes, creation, cellule] = miseAJour;
    const pair = creerDocumentTable();
    const journal = journaliser(pair.doc);
    // La cellule puis la ligne arrivent avant la colonne : rien n'est intégrable, rien n'est signalé.
    Y.applyUpdate(pair.doc, cellule as Uint8Array);
    Y.applyUpdate(pair.doc, creation as Uint8Array);
    expect(journal).toEqual([[], []]);
    Y.applyUpdate(pair.doc, colonnes as Uint8Array);
    // La ligne n'existe qu'ici : sa clé est signalée, pas les types qu'elle contient.
    expect(journal[2]).toEqual([
      { racine: "colonnes", profondeur: 0, cles: [colonne] },
      { racine: "lignes", profondeur: 0, cles: [ligne] },
    ]);
    expect(pair.lire().lignes.map((l) => l.cellules)).toEqual([["z"]]);
  });

  it("F-034-AC11 parent remonte d'une cellule jusqu'à la racine lignes, en passant par la carte de ligne", () => {
    const { table, colonne } = tableAvecColonne();
    const ligne = table.creerLigne();
    let cellules: TypeYjs | undefined;
    table.doc.once("afterTransaction", (transaction: Y.Transaction) => {
      cellules = [...transaction.changed.keys()][0];
    });
    table.ecrireCellule(ligne, colonne, "a");
    const racine = table.doc.getMap<Y.Map<unknown>>("lignes");
    const carte = racine.get(ligne);
    expect(cellules).toBeDefined();
    expect(cellules?.parent).toBe(carte);
    expect(carte?.parent).toBe(racine);
    expect(racine.parent).toBeNull();
  });

  it("F-034-AC11 une écriture directe hors du module est signalée de la même façon", () => {
    const { table } = tableAvecColonne();
    const ligne = table.creerLigne();
    const journal = journaliser(table.doc);
    const carte = table.doc.getMap<Y.Map<unknown>>("lignes").get(ligne);
    carte?.delete("rang");
    table.doc.getMap<unknown>("lignes").set(ligne, "scalaire");
    expect(journal).toEqual([
      [{ racine: "lignes", profondeur: 1, cles: ["rang"] }],
      [{ racine: "lignes", profondeur: 0, cles: [ligne] }],
    ]);
  });
});
