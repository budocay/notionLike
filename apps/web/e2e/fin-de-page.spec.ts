// F-040-AC12 : sortie du bloc code et zone de fin de page dans un navigateur réel (Chromium).
// Un seul parcours, comme le texte d'AC12 (« contexte souris puis contexte tactile ») le permet : un
// contexte tactile (`hasTouch`) où `click()` reste un geste de souris et `tap()` est le toucher.
// Dans une page vide : trois accents graves, `json` et une espace ; `{ test }` puis Entrée trois fois
// donnent un paragraphe sous le bloc, où `suite` est saisi ; un second bloc code en dernier, un clic
// dans la zone dessous donne un paragraphe où `fin` est saisi ; un troisième, un `tap` donne `toucher`.
// Rechargement : la page porte exactement ces blocs. Hors des hooks tant que D-003 n'est pas levée.
// À la main, par le dev (H5) : le clavier virtuel sur un appareil tactile réel.
// Un seul parcours, comme la spec : un contexte tactile (`hasTouch`) où `click()` reste une souris et
// `tap()` est le toucher. Le geste se porte tout en bas de la zone, dans l'espace vide sous le
// dernier bloc, et non au centre : c'est ce qui prouve qu'elle atteint le bas de la page.
import { expect, type Locator, type Page, test } from "@playwright/test";

import { contexteTactile } from "./aides-ecrans.ts";
import { creerPageNommee, ecouterLaConsole, ouvrir, recharger } from "./aides.ts";

// Large (comme `largeurs.spec.ts`) : la barre latérale reste affichée, pour créer la page ; le geste est tactile.
const LARGEUR_TACTILE = 1280;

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

test("F-040-AC12 souris puis toucher : Entrée trois fois sort du bloc code, un clic puis un `tap` sous le dernier bloc créent un paragraphe, la page relue porte exactement ces blocs", async ({
  browser,
  baseURL,
}) => {
  const contexte = await contexteTactile(browser, baseURL, LARGEUR_TACTILE);
  const page = await contexte.newPage();
  const console_ = ecouterLaConsole(page);
  await ouvrir(page);
  await creerPageNommee(page, "Fin de page");
  const zone = zoneDeSaisie(page);
  await zone.click();
  await paragrapheSousLeBloc(page, zone, "suite");

  await ajouterUnBlocCode(page, zone, "x", 2);
  const zoneDeFin = page.locator("[data-fin-de-page]");
  await gesteEnBas(zoneDeFin, (position) => zoneDeFin.click({ position }));
  await page.keyboard.type("fin");

  await ajouterUnBlocCode(page, zone, "y", 3);
  await gesteEnBas(zoneDeFin, (position) => zoneDeFin.tap({ position }));
  await page.keyboard.type("toucher");

  const attendu = { codes: ["{ test }", "x", "y"], paragraphes: ["suite", "fin", "toucher"] };
  expect(await lesBlocs(zone)).toEqual(attendu);
  await recharger(page);
  expect(await lesBlocs(zoneDeSaisie(page))).toEqual(attendu);
  expect(console_).toEqual([]);
  await contexte.close();
});
