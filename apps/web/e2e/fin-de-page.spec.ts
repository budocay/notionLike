// F-040-AC12 : sortie du bloc code et zone de fin de page dans un navigateur réel (Chromium).
// Contexte souris : dans une page vide, trois accents graves, `json` et une espace ; `{ test }` puis
// Entrée trois fois donnent un paragraphe sous le bloc, où `suite` est saisi ; un second bloc code
// en dernier, un clic dans la zone dessous donne un paragraphe où `fin` est saisi. Contexte tactile :
// même chose avec `tap`. Rechargement : la page porte exactement ces blocs. Hors des hooks tant que
// D-003 n'est pas levée. À la main, par le dev (H5) : le clavier virtuel sur un appareil tactile réel.
// Découpage (AC12) : la spec décrit un seul parcours (souris, puis toucher sur un troisième bloc,
// rechargement final). Il est joué en deux tests, un par contexte, chacun complet (Entrée trois
// fois, second bloc code, geste dans la zone, rechargement), avec la même fonction `scenario`. Ce
// n'est pas une contrainte de Playwright : dans un contexte `hasTouch`, `click()` reste une souris et
// `tap()` y est le toucher. Deux contextes gardent un pointeur fin pour la souris, et un pointeur
// tactile pour le toucher, comme deux appareils réels. Le geste se porte tout en bas de la zone,
// dans l'espace vide sous le
// dernier bloc, et non au centre de la zone : c'est ce qui prouve qu'elle atteint le bas de la page.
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

/** Le geste, porté à 2 pixels du bas de la zone : l'espace vide sous le dernier bloc, pas la bande du haut. */
async function gesteEnBas(
  zoneDeFin: Locator,
  agir: (position: { x: number; y: number }) => Promise<void>,
): Promise<void> {
  await zoneAtteintLeBas(zoneDeFin);
  const boite = await zoneDeFin.boundingBox();
  expect(boite?.height ?? 0).toBeGreaterThan(100);
  await agir({ x: (boite?.width ?? 0) / 2, y: (boite?.height ?? 0) - 2 });
}

async function scenario(page: Page, geste: (zoneDeFin: Locator) => Promise<void>): Promise<void> {
  const console_ = ecouterLaConsole(page);
  await ouvrir(page);
  await creerPageNommee(page, "Fin de page");
  const zone = zoneDeSaisie(page);
  await zone.click();
  await paragrapheSousLeBloc(page, zone, "suite");

  await page.keyboard.press("Enter");
  await page.keyboard.type("```json ");
  await page.keyboard.type("x");
  await expect(zone.locator("pre")).toHaveCount(2);
  const zoneDeFin = page.locator("[data-fin-de-page]");
  await geste(zoneDeFin);
  await page.keyboard.type("fin");

  const attendu = { codes: ["{ test }", "x"], paragraphes: ["suite", "fin"] };
  expect(await lesBlocs(zone)).toEqual(attendu);
  await recharger(page);
  expect(await lesBlocs(zoneDeSaisie(page))).toEqual(attendu);
  expect(console_).toEqual([]);
}

test("F-040-AC12 souris : Entrée trois fois sort du bloc code, un clic sous le dernier bloc crée un paragraphe, la page relue porte exactement ces blocs", async ({
  page,
}) => {
  await scenario(page, (zoneDeFin) =>
    gesteEnBas(zoneDeFin, (position) => zoneDeFin.click({ position })),
  );
});

test("F-040-AC12 tactile : le même scénario, la zone sous le dernier bloc touchée par `tap`", async ({
  browser,
  baseURL,
}) => {
  const contexte = await contexteTactile(browser, baseURL, LARGEUR_TACTILE);
  const page = await contexte.newPage();
  await scenario(page, (zoneDeFin) =>
    gesteEnBas(zoneDeFin, (position) => zoneDeFin.tap({ position })),
  );
  await contexte.close();
});
