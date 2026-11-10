// Sonde de disponibilité bornée par le code (F-008-AC3, F-008-AC17) : une course entre la
// requête et une minuterie. Aucun réglage de la base (`statement_timeout`) n'intervient.
import { ErreurBase } from "./erreurs.ts";

export const DELAI_SONDE_MS = 2000;

// À l'échéance, `abandonner` est appelée une fois : elle libère ce que la requête tient (F-049-AC9).
// Sans elle, la requête reste en vol et son issue est ignorée.
export async function sonderDansLeDelai(
  requete: () => PromiseLike<unknown>,
  abandonner: () => void = () => undefined,
): Promise<void> {
  let minuterie: NodeJS.Timeout | undefined;
  const echeance = new Promise<never>((_resolve, reject) => {
    minuterie = setTimeout(() => {
      abandonner();
      reject(new ErreurBase("sonde-hors-delai"));
    }, DELAI_SONDE_MS);
  });
  const reponse = Promise.resolve()
    .then(requete)
    .catch((cause: unknown) => {
      throw new ErreurBase("base-injoignable", { cause });
    });
  try {
    await Promise.race([reponse, echeance]);
  } finally {
    clearTimeout(minuterie);
  }
}
