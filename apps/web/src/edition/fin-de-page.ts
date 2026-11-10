// Zone et ligne de fin de page (F-040, H1 option b) : rendues par la vue, hors du document. Rien
// n'est écrit à l'ouverture ni au focus ; un paragraphe n'est ajouté qu'à un geste de la personne
// (clic ou toucher dans la zone, Entrée trois fois en fin de bloc code), en une seule transaction.
import type { Editor } from "@tiptap/core";
import { Selection, type Transaction } from "@tiptap/pm/state";
import { useEffect, useState } from "react";

import {
  PARAGRAPHE_AJOUTE_APRES_LE_CODE,
  PARAGRAPHE_AJOUTE_EN_FIN_DE_PAGE,
} from "../interface/messages.ts";
import { estUnBlocDeCode, PARAGRAPHE_DE_FIN } from "./bloc-code.ts";

type SuiteDe = "code" | "page";

const PARAGRAPHE = "paragraph";

/** Vrai si le dernier bloc de premier niveau existe et n'est pas un paragraphe. */
function dernierBlocHorsParagraphe(editeur: Editor): boolean {
  const dernier = editeur.state.doc.lastChild;
  return dernier !== null && dernier.type.name !== PARAGRAPHE;
}

/**
 * Vrai tant que la ligne de fin se rend : le dernier bloc n'est pas un paragraphe, à chaque
 * transaction, y compris celles que Yjs reçoit, que l'éditeur soit modifiable ou non (F-040-AC1) ;
 * en lecture seule la zone est rendue mais inerte (F-040-AC6).
 */
export function useLigneDeFin(editeur: Editor | null): boolean {
  const [ligne, setLigne] = useState(false);
  useEffect(() => {
    if (editeur === null || editeur.isDestroyed) {
      setLigne(false);
      return undefined;
    }
    const lire = (): void => setLigne(dernierBlocHorsParagraphe(editeur));
    lire();
    editeur.on("transaction", lire);
    return () => void editeur.off("transaction", lire);
  }, [editeur]);
  return ligne;
}

/**
 * Clic ou toucher dans la zone : un paragraphe vide après le dernier bloc de premier niveau, curseur
 * dedans ; si le dernier bloc en est un, le curseur va à sa fin, sans rien écrire (F-040-AC2).
 */
export function activerLaFinDePage(editeur: Editor): void {
  if (editeur.isDestroyed || !editeur.isEditable) {
    return;
  }
  const paragraphe = editeur.schema.nodes[PARAGRAPHE];
  const dernier = editeur.state.doc.lastChild;
  if (paragraphe === undefined || dernier === null) {
    return;
  }
  // Une commande de l'éditeur : un paragraphe et le curseur à la fin, en une seule transaction.
  editeur.commands.command(({ tr }) => {
    if (dernier.type.name !== PARAGRAPHE) {
      const suite: SuiteDe = estUnBlocDeCode(dernier.type) ? "code" : "page";
      tr.insert(tr.doc.content.size, paragraphe.createAndFill() ?? paragraphe.create());
      tr.setMeta(PARAGRAPHE_DE_FIN, suite);
    }
    tr.setSelection(Selection.atEnd(tr.doc)).scrollIntoView();
    return true;
  });
  editeur.view.focus();
}

/** Le texte à annoncer pour cette transaction, ou `undefined` si elle n'a rien ajouté (F-040-AC9). */
function annonceDeFin(transaction: Transaction): string | undefined {
  const suite: unknown = transaction.getMeta(PARAGRAPHE_DE_FIN);
  if (suite === "code") {
    return PARAGRAPHE_AJOUTE_APRES_LE_CODE;
  }
  return suite === "page" ? PARAGRAPHE_AJOUTE_EN_FIN_DE_PAGE : undefined;
}

/**
 * Dit dans la région d'état chaque paragraphe ajouté (F-040-AC9). Une région dont le texte ne change
 * pas n'est pas relue : deux ajouts de suite disent donc le même texte, et la région est remise à
 * zéro à la première modification suivante du document ou à la sortie du focus. Rend l'arrêt de l'écoute.
 */
export function annoncerLesAjoutsDeFin(
  editeur: Editor,
  annoncer: (texte: string) => void,
): () => void {
  let enAttente = false;
  const suivre = ({ transaction }: { readonly transaction: Transaction }): void => {
    const texte = annonceDeFin(transaction);
    if (texte !== undefined) {
      enAttente = true;
      annoncer(texte);
    } else if (enAttente && transaction.docChanged) {
      enAttente = false;
      annoncer("");
    }
  };
  // Remettre à vide efface toute annonce en cours, pas seulement celle de fin (sans effet visible).
  // Le focus qui sort périme l'annonce : la région renaît à son retour et ne doit pas la redire.
  const perimer = (): void => {
    if (enAttente) {
      enAttente = false;
      annoncer("");
    }
  };
  editeur.on("transaction", suivre);
  editeur.on("blur", perimer);
  return () => {
    editeur.off("transaction", suivre);
    editeur.off("blur", perimer);
  };
}
