// Plafond de débit des demandes de passage en WebSocket (F-049-AC1 à AC6, AC13, AC14) : compté par
// adresse avant toute lecture de session, refus 429 avec `Retry-After`, plafond du serveur en 503.
import { request } from "node:http";

import {
  CANAUX_DES_MOTIFS,
  CHEMIN_SYNCHRO,
  EN_TETE_D_ATTENTE_DU_REFUS,
  MOTIFS_SYNCHRO,
  STATUTS_DE_REFUS_AVEC_ATTENTE,
} from "@notionlike/contrats";
import type { Base } from "@notionlike/db";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { creerCompteurs } from "../src/debit.ts";
import {
  attendreQue,
  connecter,
  connecterBrut,
  DELAI_SYNCHRO_MS,
  fermerLesClients,
} from "./aides-synchro.ts";
import { demarrerServeurDEssai, type ServeurDEssai } from "./fabrique.ts";

const LIMITE = 3;
const FENETRE_MS = 60_000;
const COOKIE_INVALIDE = "better-auth.session_token=invalide";

interface Reponse {
  readonly statut: number;
  readonly attente: string | undefined;
}

// Une demande de passage sans clé : si le serveur l'admet, `ws` la refuse en 400.
function demander(
  serveur: ServeurDEssai,
  adresse: string,
  cookie: string = COOKIE_INVALIDE,
): Promise<Reponse> {
  return new Promise((resolve, reject) => {
    const demande = request({
      host: "127.0.0.1",
      port: serveur.port,
      path: CHEMIN_SYNCHRO,
      headers: {
        Connection: "Upgrade",
        Upgrade: "websocket",
        "Sec-WebSocket-Version": "13",
        Cookie: cookie,
        Origin: serveur.urlPublique,
        "X-Forwarded-For": adresse,
      },
    });
    demande.once("response", (reponse) => {
      reponse.resume();
      const attente = reponse.headers["retry-after"];
      resolve({ statut: reponse.statusCode ?? 0, attente });
    });
    demande.once("upgrade", () => {
      reject(new Error("passage accepté sans clé"));
    });
    demande.once("error", reject);
    demande.end();
  });
}

let requetes = 0;
let serveur: ServeurDEssai;

function compterLesRequetes(base: Base): Base {
  const db = new Proxy(base.db, {
    get(cible, cle) {
      requetes += 1;
      const valeur: unknown = Reflect.get(cible, cle, cible);
      return typeof valeur === "function" ? (valeur as () => unknown).bind(cible) : valeur;
    },
  });
  return { ...base, db };
}

beforeAll(async () => {
  serveur = await demarrerServeurDEssai({
    limitePassageWebsocket: LIMITE,
    observerLaBase: compterLesRequetes,
  });
}, DELAI_SYNCHRO_MS);
afterEach(fermerLesClients);
afterAll(async () => {
  await serveur.fermer();
});

describe("limite des demandes de passage (F-049-AC1 à AC4)", () => {
  it(
    "F-049-AC1 F-049-AC2 F-049-AC3 au-delà de L demandes en 60 secondes, 429 avec Retry-After, sans requête vers la base ni valeur du cookie dans le journal ; la fenêtre écoulée, la demande est de nouveau admise",
    async () => {
      const adresse = "10.49.0.1";
      const { cookie } = await serveur.inscrire();
      // Admise : la session est lue (la base est sollicitée), puis `ws` refuse la poignée sans clé.
      for (let rang = 0; rang < LIMITE; rang += 1) {
        expect((await demander(serveur, adresse, cookie)).statut).toBe(400);
      }
      // Le compteur voit les requêtes des demandes admises : il n'est pas muet.
      expect(requetes).toBeGreaterThan(0);
      requetes = 0;

      const refusee = await demander(serveur, adresse, cookie);

      expect(refusee.statut).toBe(429);
      expect(Number(refusee.attente)).toBeGreaterThanOrEqual(1);
      expect(Number(refusee.attente)).toBeLessThanOrEqual(FENETRE_MS / 1000);
      expect(requetes).toBe(0);
      expect(serveur.texteDuJournal()).not.toContain(cookie.split("=")[1] ?? cookie);
      expect(
        serveur
          .lignesDuJournal()
          .some((ligne) => ligne.type === "connexion-refusee" && ligne.code === 429),
      ).toBe(true);

      serveur.horloge.avancer(FENETRE_MS + 1000);

      expect((await demander(serveur, adresse, cookie)).statut).toBe(400);
    },
    DELAI_SYNCHRO_MS,
  );

  it(
    "F-049-AC4 l'adresse est celle des routes protégées : une autre adresse annoncée par le proxy a son compteur, et une entrée forgée à gauche de la chaîne n'en change pas",
    async () => {
      const limitee = "10.49.1.1";
      for (let rang = 0; rang < LIMITE; rang += 1) {
        await demander(serveur, limitee);
      }

      expect((await demander(serveur, limitee)).statut).toBe(429);
      expect((await demander(serveur, "10.49.1.2")).statut).toBe(401);
      for (let rang = 0; rang < LIMITE + 2; rang += 1) {
        const forgee = await demander(serveur, `198.51.100.${String(rang)}, ${limitee}`);
        expect(forgee.statut).toBe(429);
      }
    },
    DELAI_SYNCHRO_MS,
  );

  it(
    "F-049-AC13 un client légitime sous la limite est accepté comme avant, session lue et connexion établie",
    async () => {
      const { cookie } = await serveur.inscrire();
      const adresse = { "X-Forwarded-For": "10.49.2.1" };

      for (let rang = 0; rang < LIMITE; rang += 1) {
        await connecterBrut(serveur, { cookie, enTetes: adresse });
      }

      expect(await connecter(serveur, { cookie, enTetes: adresse })).toEqual({
        issue: "refusee",
        statut: 429,
      });
    },
    DELAI_SYNCHRO_MS,
  );
});

describe("compteur d'adresses borné (F-049-AC5)", () => {
  it("F-049-AC5 à K entrées, les plus anciennes sont évincées et le compteur ne dépasse jamais K", () => {
    const K = 4;
    let maintenant = 0;
    const consommer = creerCompteurs(() => maintenant, K);
    const plafond = { fenetreS: 60, max: 1 };

    for (let rang = 0; rang < K; rang += 1) {
      expect(consommer(`a${String(rang)}`, plafond).permise).toBe(true);
    }
    // Une cinquième adresse évince la plus ancienne (a0), qui repart de zéro ; a2 est encore comptée.
    expect(consommer("a4", plafond).permise).toBe(true);
    expect(consommer("a2", plafond).permise).toBe(false);
    expect(consommer("a0", plafond).permise).toBe(true);
    maintenant += 1;
    for (let rang = 0; rang < 50; rang += 1) {
      consommer(`b${String(rang)}`, plafond);
    }
    // Seules les K dernières adresses distinctes sont retenues : a0 a été évincée.
    expect(consommer("a0", plafond).permise).toBe(true);
    expect(consommer("b49", plafond).permise).toBe(false);
  });

  it("F-049-AC5 la valeur par défaut de creerCompteurs reste 100 000 entrées pour les appelants existants", () => {
    const consommer = creerCompteurs(() => 0);
    const plafond = { fenetreS: 60, max: 1 };

    for (let rang = 0; rang < 20_000; rang += 1) {
      consommer(`x${String(rang)}`, plafond);
    }

    expect(consommer("x0", plafond).permise).toBe(false);
  });
});

describe("plafond du serveur (F-049-AC6, AC7)", () => {
  it(
    "F-049-AC6 le plafond du serveur atteint, un compte authentifié reçoit 503 avec Retry-After, et la place d'une connexion fermée est libérée avant la demande suivante",
    async () => {
      const petit = await demarrerServeurDEssai({ reglages: { connexionsParServeur: 2 } });
      try {
        const { cookie } = await petit.inscrire();
        const ouvertes = [
          await connecterBrut(petit, { cookie }),
          await connecterBrut(petit, { cookie }),
        ];

        const pleine = await demander(petit, "10.49.3.1", cookie);

        expect(pleine.statut).toBe(503);
        expect(Number(pleine.attente)).toBeGreaterThanOrEqual(1);

        await ouvertes[0]?.fermer();
        await attendreQue(async () => (await connecter(petit, { cookie })).issue === "etablie");
      } finally {
        await fermerLesClients();
        await petit.fermer();
      }
    },
    DELAI_SYNCHRO_MS,
  );
});

describe("contrat du refus (F-049-AC14)", () => {
  it("F-049-AC14 le refus 429 et le refus 503 sont des canaux publiés du motif quota-atteint, avec l'en-tête Retry-After", () => {
    expect(MOTIFS_SYNCHRO).toContain("quota-atteint");
    expect(EN_TETE_D_ATTENTE_DU_REFUS).toBe("Retry-After");
    const statuts = CANAUX_DES_MOTIFS["quota-atteint"].flatMap((canal) =>
      canal.canal === "refus-de-connexion" ? [canal.statut] : [],
    );
    for (const statut of STATUTS_DE_REFUS_AVEC_ATTENTE) {
      expect(statuts).toContain(statut);
    }
  });
});
