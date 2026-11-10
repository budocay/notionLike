// Sortie du bloc code et ligne de fin de page : la convergence de deux répliques (F-040-AC8) ;
// jouées par l'éditeur monté comme l'application le monte, document lu par `yjs` seul.
import { act, cleanup } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";

import { bloc, documentForge } from "../aides-facade-page.ts";
import { cliquer, lu } from "./aides-fin-de-page.tsx";
import { monterDeuxRepliques, presser, type Replique } from "./aides-edition.tsx";

describe("convergence de deux répliques (F-040-AC8)", () => {
  const DISTANT = "mise-a-jour-de-l-autre";

  /**
   * Deux documents du même départ, reliés chacun à un éditeur vivant ; chaque réplique fait `geste`
   * de son côté, puis chacune reçoit la mise à jour de l'autre, dans l'ordre donné. Rend ce qui est
   * nécessaire pour lire les deux côtés et compter les écritures locales de chacun.
   */
  function converger(depart: Y.Doc, geste: (replique: Replique) => void, ordre: "a" | "b") {
    const commun = Y.encodeStateAsUpdate(depart);
    const docs = [new Y.Doc(), new Y.Doc()] as const;
    docs.forEach((doc, rang) => {
      doc.clientID = rang + 1;
      Y.applyUpdate(doc, commun);
    });
    const ecrites: Uint8Array[][] = [[], []];
    docs.forEach((doc, rang) =>
      doc.on("update", (miseAJour: Uint8Array, origine: unknown) => {
        if (origine !== DISTANT) {
          ecrites[rang]?.push(miseAJour);
        }
      }),
    );
    const repliques = monterDeuxRepliques(docs[0], docs[1]);
    const apresLeMontage = ecrites.map((e) => e.length);

    repliques.forEach(geste);
    const apresLesGestes = ecrites.map((e) => e.length);
    const [deA, deB] = ecrites.map((e) => e[0] as Uint8Array);
    const livraisons: readonly (readonly [Y.Doc, Uint8Array])[] =
      ordre === "a"
        ? [
            [docs[1], deA as Uint8Array],
            [docs[0], deB as Uint8Array],
          ]
        : [
            [docs[0], deB as Uint8Array],
            [docs[1], deA as Uint8Array],
          ];
    livraisons.forEach(([doc, miseAJour]) => act(() => Y.applyUpdate(doc, miseAJour, DISTANT)));

    return {
      docs,
      repliques,
      apresLeMontage,
      apresLesGestes,
      apresLaConvergence: ecrites.map((e) => e.length),
    };
  }

  it.each([
    [
      "le clic dans la zone",
      () => documentForge(bloc("codeBlock", "x")),
      (replique: Replique) =>
        cliquer(replique.racine.querySelector<HTMLElement>("[data-fin-de-page]") as HTMLElement),
      "<codeblock>x</codeblock><paragraph></paragraph><paragraph></paragraph>",
    ],
    [
      "Entrée trois fois",
      () => documentForge(bloc("codeBlock", "a\n\n")),
      (replique: Replique) => {
        act(() => {
          replique.zone.focus();
          replique.editeur.commands.focus("end");
        });
        presser("Enter");
      },
      "<codeblock>a</codeblock><paragraph></paragraph><paragraph></paragraph>",
    ],
  ])(
    "F-040-AC8 %s sur deux répliques vivantes, dans les deux ordres : même contenu, aucun texte perdu, exactement deux paragraphes vides, aucune écriture à la convergence, ligne de fin et curseur cohérents",
    (_nom, depart, geste, attendu) => {
      for (const ordre of ["a", "b"] as const) {
        const { docs, repliques, apresLeMontage, apresLesGestes, apresLaConvergence } = converger(
          depart(),
          geste,
          ordre,
        );

        expect(apresLeMontage).toEqual([0, 0]);
        expect(apresLesGestes).toEqual([1, 1]);
        expect(lu(docs[0])).toBe(attendu);
        expect(lu(docs[1])).toBe(attendu);
        expect(apresLaConvergence).toEqual(apresLesGestes);
        for (const replique of repliques) {
          expect(replique.racine.querySelector("[data-ligne-de-fin]")).toBeNull();
          expect(replique.editeur.state.selection.$from.parent.type.name).toBe("paragraph");
        }
        cleanup();
      }
    },
  );
});
