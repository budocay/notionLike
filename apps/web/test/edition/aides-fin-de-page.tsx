// Aides communes des tests de la ligne de fin de page et de la sortie du bloc code (F-040). Aucun test ici.
import { act, fireEvent } from "@testing-library/react";
import * as Y from "yjs";

import { bloc, contenuLu } from "../aides-facade-page.ts";

/** Ce que le test lit de l'éditeur monté : ses écoutes et sa destruction. */
export interface EditeurEspionne {
  destroy: () => void;
  callbacks: Record<string, unknown[] | undefined>;
}

export const ALT_MAJ = { altKey: true, shiftKey: true } as const;

export const TEXTE_DE_L_AIDE =
  "Tab indente. Échap puis Tab : quitter l'éditeur. Entrée trois fois en fin de bloc : sortir du bloc.";

export function liste(nom: "bulletList" | "orderedList", ...enfants: Y.XmlElement[]): Y.XmlElement {
  const un = new Y.XmlElement(nom);
  const element = new Y.XmlElement("listItem");
  element.insert(0, enfants);
  un.insert(0, [element]);
  return un;
}

/** Un dernier bloc de chacun des types de la dernière ligne de la table qui n'est pas un paragraphe. */
export const DERNIERS_BLOCS: readonly (readonly [string, () => Y.XmlElement])[] = [
  ["bloc code", () => bloc("codeBlock", "x")],
  ["titre", () => bloc("heading", "titre", { level: 1 })],
  ["liste à puces", () => liste("bulletList", bloc("paragraph", "puce"))],
  ["liste numérotée", () => liste("orderedList", bloc("paragraph", "un"))],
];

export function zoneDeFin(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-fin-de-page]");
}

export function laZone(): HTMLElement {
  const zone = zoneDeFin();
  if (zone === null) {
    throw new Error("La zone de fin de page est absente.");
  }
  return zone;
}

export function ligneDeFin(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-ligne-de-fin]");
}

export function regionDEtat(): string | undefined {
  return document.querySelector('p[role="status"]')?.textContent;
}

/** La séquence d'un clic de souris : pointeur, souris, clic. */
export function cliquer(cible: HTMLElement = laZone()): void {
  act(() => {
    fireEvent.pointerDown(cible, { pointerType: "mouse" });
    fireEvent.mouseDown(cible);
    fireEvent.pointerUp(cible, { pointerType: "mouse" });
    fireEvent.mouseUp(cible);
    fireEvent.click(cible);
  });
}

/** Celle d'un toucher : pointeur de type `touch`, puis les événements de souris que le navigateur émule. */
export function toucher(): void {
  const cible = laZone();
  act(() => {
    fireEvent.pointerDown(cible, { pointerType: "touch" });
    fireEvent.pointerUp(cible, { pointerType: "touch" });
    fireEvent.mouseDown(cible);
    fireEvent.mouseUp(cible);
    fireEvent.click(cible);
  });
}

export function lu(doc: Y.Doc): string {
  return contenuLu(doc).toLowerCase();
}
