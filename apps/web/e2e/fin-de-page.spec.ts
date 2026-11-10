// F-040-AC12 : sortie du bloc code et zone de fin de page dans un navigateur réel (Chromium).
// Un parcours en deux contextes, comme le texte d'AC12 : un contexte souris ordinaire (`pointer: fine`,
// sans `hasTouch`), puis un contexte tactile (`hasTouch`, `pointer: coarse`) qui reprend le document de
// l'appareil (IndexedDB, par `storageState({ indexedDB: true })`) : le serveur de synchro est absent de
// cette pile (D-003), et le document local est la source de la page.
// Dans une page vide : trois accents graves, `json` et une espace ; `{ test }` puis Entrée trois fois
// donnent un paragraphe sous le bloc, où `suite` est saisi ; un second bloc code en dernier, un clic
// dans la zone dessous donne un paragraphe où `fin` est saisi ; un troisième, un `tap` donne `toucher`.
// Rechargement : la page porte exactement ces blocs. Hors des hooks tant que D-003 n'est pas levée.
// À la main, par le dev (H5) : le clavier virtuel sur un appareil tactile réel.
// Le geste se porte tout en bas de la zone, dans l'espace vide sous le dernier bloc, et non au
// centre : c'est ce qui prouve qu'elle atteint le bas de la page.
import { expect, type Locator, type Page, test } from "@playwright/test";

import { HAUTEUR_DE_FENETRE } from "./captures-attendues.ts";
import { creerPageNommee, ecouterLaConsole, ouvrir, recharger } from "./aides.ts";

// Large (comme `largeurs.spec.ts`) : la barre latérale reste affichée, pour créer la page.
const LARGEUR = 1280;

function zoneDeSaisie(page: Page): Locator {
  return page.getByRole("textbox", { name: "Contenu de la page" });
}

async function paragrapheSousLeBloc(page: Page, zone: Locator, texte: string): Promise<void> {
  await page.keyboard.type("```json ");
  await page.keyboard.type("{ test }");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(zone.locator("pre")).toHaveCount(1);
  await page.keyboard.type(texte);
  await expect(zone.locator("p").first()).toHaveText(texte);
}

async function lesBlocs(zone: Locator): Promise<{ codes: string[]; paragraphes: string[] }> {
  return {
    codes: await zone.locator("pre > code").allTextContents(),
    paragraphes: await zone.locator("p").allTextContents(),
  };
}

/** La zone atteint le bas de la zone principale, au remplissage du corps de page près. */
async function zoneAtteintLeBas(zoneDeFin: Locator): Promise<void> {
  const reste = await zoneDeFin.evaluate((zone) => {
    const principale = zone.closest("main");
    const corps = principale?.lastElementChild;
    if (principale === null || principale === undefined || !(corps instanceof HTMLElement)) {
      return Number.NaN;
    }
    const remplissage = parseFloat(getComputedStyle(corps).paddingBottom);
    return (
      principale.getBoundingClientRect().bottom - zone.getBoundingClientRect().bottom - remplissage
    );
  });
  expect(reste).toBeLessThanOrEqual(1);
}

/** La ligne de fin a la largeur de la colonne d'édition (F-040-AC1), à un pixel près. */
async function ligneDeLaLargeurDeLaColonne(zoneDeFin: Locator): Promise<void> {
  const largeurs = await zoneDeFin.evaluate((zone) => {
    const ligne = zone.querySelector("[data-ligne-de-fin]");
    const colonne = zone.closest("main")?.querySelector('[role="textbox"]');
    return [ligne?.getBoundingClientRect().width, colonne?.getBoundingClientRect().width];
  });
  expect(largeurs[0]).toBeGreaterThan(0);
  expect(Math.abs((largeurs[0] ?? 0) - (largeurs[1] ?? -1))).toBeLessThanOrEqual(1);
}

/** Le geste, porté à 2 pixels du bas de la zone : l'espace vide sous le dernier bloc, pas la bande du haut. */
async function gesteEnBas(
  zoneDeFin: Locator,
  agir: (position: { x: number; y: number }) => Promise<void>,
): Promise<void> {
  await zoneAtteintLeBas(zoneDeFin);
  await ligneDeLaLargeurDeLaColonne(zoneDeFin);
  const boite = await zoneDeFin.boundingBox();
  expect(boite?.height ?? 0).toBeGreaterThan(100);
  await agir({ x: (boite?.width ?? 0) / 2, y: (boite?.height ?? 0) - 2 });
}

async function ajouterUnBlocCode(
  page: Page,
  zone: Locator,
  texte: string,
  total: number,
): Promise<void> {
  await page.keyboard.press("Enter");
  await page.keyboard.type("```json ");
  await page.keyboard.type(texte);
  await expect(zone.locator("pre")).toHaveCount(total);
}

async function pointeur(page: Page, type: "fine" | "coarse"): Promise<boolean> {
  return page.evaluate((valeur) => matchMedia(`(pointer: ${valeur})`).matches, type);
}

const ATTENDU = { codes: ["{ test }", "x", "y"], paragraphes: ["suite", "fin", "toucher"] };

test("F-040-AC12 souris puis toucher : Entrée trois fois sort du bloc code, un clic puis un `tap` sous le dernier bloc créent un paragraphe, la page relue porte exactement ces blocs", async ({
  browser,
  baseURL,
}) => {
  // Contexte souris : ni `hasTouch` ni `isMobile`, le pointeur est précis.
  const souris = await browser.newContext({
    ...(baseURL === undefined ? {} : { baseURL }),
    viewport: { width: LARGEUR, height: HAUTEUR_DE_FENETRE },
  });
  const pageSouris = await souris.newPage();
  const consoleSouris = ecouterLaConsole(pageSouris);
  await ouvrir(pageSouris);
  expect(await pointeur(pageSouris, "fine")).toBe(true);
  expect(await pointeur(pageSouris, "coarse")).toBe(false);
  await creerPageNommee(pageSouris, "Fin de page");
  const zone = zoneDeSaisie(pageSouris);
  await zone.click();
  await paragrapheSousLeBloc(pageSouris, zone, "suite");
  await ajouterUnBlocCode(pageSouris, zone, "x", 2);
  const zoneDeFin = pageSouris.locator("[data-fin-de-page]");
  await gesteEnBas(zoneDeFin, (position) => zoneDeFin.click({ position }));
  await pageSouris.keyboard.type("fin");
  await expect(zone.locator("p").nth(1)).toHaveText("fin");
  await recharger(pageSouris);
  expect(await lesBlocs(zoneDeSaisie(pageSouris))).toEqual({
    codes: ["{ test }", "x"],
    paragraphes: ["suite", "fin"],
  });
  expect(consoleSouris).toEqual([]);
  const adresse = pageSouris.url();
  const etat = await souris.storageState({ indexedDB: true });
  await souris.close();

  // Contexte tactile : `hasTouch`, pointeur imprécis ; il reprend le document de l'appareil.
  const tactile = await browser.newContext({
    ...(baseURL === undefined ? {} : { baseURL }),
    storageState: etat,
    hasTouch: true,
    isMobile: true,
    viewport: { width: LARGEUR, height: HAUTEUR_DE_FENETRE },
  });
  const page = await tactile.newPage();
  const console_ = ecouterLaConsole(page);
  await ouvrir(page, adresse);
  expect(await pointeur(page, "coarse")).toBe(true);
  const zoneTactile = zoneDeSaisie(page);
  await expect(zoneTactile.locator("pre")).toHaveCount(2);
  await zoneTactile.locator("p").last().click();
  await page.keyboard.press("End");
  await ajouterUnBlocCode(page, zoneTactile, "y", 3);
  const finTactile = page.locator("[data-fin-de-page]");
  await gesteEnBas(finTactile, (position) => finTactile.tap({ position }));
  await page.keyboard.type("toucher");

  expect(await lesBlocs(zoneTactile)).toEqual(ATTENDU);
  await recharger(page);
  expect(await lesBlocs(zoneDeSaisie(page))).toEqual(ATTENDU);
  expect(console_).toEqual([]);
  await tactile.close();
});
