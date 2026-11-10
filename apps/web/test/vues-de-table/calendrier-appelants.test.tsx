// Coutures des contrats partagés entre la vue Tableau et la vue Calendrier (F-021) : les fichiers qui
// importent chacun d'eux sont énumérés, et ceux dont la signature a changé restent corrects.
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Bouton } from "../../src/interface/composants/Espaces.tsx";
import { lire, lister } from "../aides-disque.ts";

const MODULE = "src/vues-de-table";

/** Les fichiers de `src` (hors la définition) qui importent ce nom depuis ce fichier. */
function importeurs(nom: string, depuis: string): string[] {
  const import_ = new RegExp(
    `import\\s*(?:type\\s*)?\\{[^}]*\\b${nom}\\b[^}]*\\}\\s*from\\s*"[^"]*/${depuis.replace(".", "\\.")}"`,
  );
  return lister("src")
    .filter((chemin) => /\.tsx?$/.test(chemin) && !chemin.endsWith(`/${depuis}`))
    .filter((chemin) => import_.test(lire(chemin)))
    .sort();
}

const CONTRATS: readonly (readonly [string, string, readonly string[]])[] = [
  [
    "BoiteNouvelleColonne",
    "Boites.tsx",
    [`${MODULE}/calendrier/VueCalendrier.tsx`, `${MODULE}/kanban/VueKanban.tsx`],
  ],
  [
    "Confirmation",
    "Boites.tsx",
    [`${MODULE}/calendrier/VueCalendrier.tsx`, `${MODULE}/kanban/VueKanban.tsx`],
  ],
  [
    "useAnnonce",
    "use-annonce.ts",
    [
      `${MODULE}/kanban/use-vue-kanban.ts`,
      `${MODULE}/calendrier/use-vue-calendrier.ts`,
      `${MODULE}/use-vue-tableau.ts`,
    ],
  ],
  ["ecouterLeDehors", "menu-de-grille.ts", [`${MODULE}/calendrier/use-menu-calendrier.ts`]],
  [
    "creerUneColonne",
    "actions.ts",
    [`${MODULE}/kanban/VueKanban.tsx`, `${MODULE}/calendrier/use-ecritures-calendrier.ts`],
  ],
  ["ajouterUneColonne", "actions.ts", [`${MODULE}/Boites.tsx`]],
];

describe("appelants des contrats partagés (F-021)", () => {
  it.each(CONTRATS)(
    "F-021-AC7 « %s » (%s) n'est importé que par les fichiers de la liste",
    (nom, depuis, attendus) => {
      expect(importeurs(nom, depuis)).toEqual([...attendus].sort());
    },
  );

  it("F-021-AC7 la boîte de nouvelle colonne reçoit `ajouter` et `fermerLaBoite` de ses appelants, et plus d'objet de la vue Tableau", () => {
    for (const chemin of [
      `${MODULE}/Boites.tsx`,
      `${MODULE}/calendrier/VueCalendrier.tsx`,
      `${MODULE}/kanban/VueKanban.tsx`,
    ]) {
      const texte = lire(chemin);
      const appel = /<BoiteNouvelleColonne(.*?)\/>/s.exec(texte)?.[1] ?? "";
      expect(appel, chemin).toMatch(/ajouter=/);
      expect(appel, chemin).toMatch(/fermerLaBoite=/);
      expect(appel, chemin).not.toMatch(/\bvue=/);
    }
  });

  it("F-021-AC2 les deux commandes de mois aux bornes passent par `indisponible` + `raison` (aria-disabled, focalisables) ; `resterFocalisable` n'existe plus", () => {
    const fournisseurs = lister("src")
      .filter((chemin) => /\.tsx$/.test(chemin) && /\bindisponible\b/.test(lire(chemin)))
      .filter((chemin) => chemin.startsWith(`${MODULE}/`))
      .sort();
    expect(fournisseurs).toEqual([`${MODULE}/calendrier/VueCalendrier.tsx`]);
    expect(lister("src").filter((chemin) => lire(chemin).includes("resterFocalisable"))).toEqual(
      [],
    );
    render(<Bouton libelle="Sans" raison="Pas maintenant." />);
    expect((screen.getByRole("button", { name: "Sans" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Sans" }).hasAttribute("aria-disabled")).toBe(false);
  });
});
