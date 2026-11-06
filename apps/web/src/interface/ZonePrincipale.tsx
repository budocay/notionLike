import type { PageLue } from "@notionlike/document";
import type { ReactElement, Ref } from "react";

import { EditeurDePage } from "../edition/index.ts";
import type { EtatSessionPage } from "../page/session-page.ts";
import type { EtatSessionTable } from "../table/session-table.ts";
import { EcranDeTable } from "../vues-de-table/index.ts";
import { Principale } from "./composants/Coquille.tsx";
import { CorpsDePage, NoteDePage } from "./composants/Edition.tsx";
import { Chargement, EntetePage } from "./composants/Etats.tsx";
import {
  CHARGEMENT_DE_LA_PAGE,
  EXPLICATION_PAGE_INTROUVABLE,
  INVITATION_CHOISIR_UNE_PAGE,
  INVITATION_PREMIERE_PAGE,
  NOM_APPLICATION,
  PAGE_DE_VERSION_NON_PRISE_EN_CHARGE,
  PAGE_INTROUVABLE,
  PAGES_PAS_ENCORE_TELECHARGEES,
  titreAffiche,
  titreEstVide,
} from "./messages.ts";
import { estUnClicAvecMod } from "./clic.ts";
import { cleAria, estLaFrappe, RACCOURCIS } from "./raccourcis.ts";

/** Ce que l'adresse désigne, confronté à l'arborescence lue. */
export type Selection =
  | { readonly type: "accueil" }
  | { readonly type: "page"; readonly page: PageLue }
  | { readonly type: "introuvable" };

interface Proprietes {
  readonly selection: Selection;
  readonly espaceVide: boolean;
  /**
   * Vrai pendant la première synchronisation de l'espace sur l'appareil (F-032-AC8) : l'accueil
   * vide dit que ses pages n'ont pas encore été téléchargées, au lieu d'inviter à en créer une.
   */
  readonly premiereSynchronisation?: boolean | undefined;
  /** État de la session de la page sélectionnée ; `undefined` quand aucune page ne l'est. */
  readonly page: EtatSessionPage | undefined;
  /** Le focus y est porté quand une page est choisie dans le tiroir (F-004-AC42). */
  readonly ref?: Ref<HTMLElement> | undefined;
  /** Vrai : l'espace est ouvert en lecture seule (F-013-AC25), l'éditeur n'est pas modifiable. */
  readonly lectureSeule?: boolean | undefined;
  /**
   * Raison de la lecture seule, que l'écran de table porte sur chaque action qui écrit
   * (F-018-AC52) ; donnée par l'appelant avec `lectureSeule`, de la même valeur. Absente : la table
   * est modifiable.
   */
  readonly raisonDeLectureSeule?: string | undefined;
  /** Faux sur écran étroit : les poignées de bloc ne sont pas rendues (F-006, hors périmètre). */
  readonly poignees?: boolean | undefined;
  /**
   * État de la session de la table sélectionnée (F-018-AC12) ; `undefined` quand la page
   * sélectionnée n'est pas une table. Une table n'a ni éditeur ni document de page.
   */
  readonly table?: EtatSessionTable | undefined;
  /** Espace ouvert : il désigne les réglages de vue d'une table (F-018-AC40). */
  readonly idEspace?: string | undefined;
}

const PAGE_REFUSEE = (
  <EntetePage titre={PAGE_INTROUVABLE} explication={EXPLICATION_PAGE_INTROUVABLE} />
);

function explicationDeLAccueil(
  espaceVide: boolean,
  premiereSynchronisation: boolean | undefined,
): string {
  if (!espaceVide) {
    return INVITATION_CHOISIR_UNE_PAGE;
  }
  return premiereSynchronisation === true
    ? PAGES_PAS_ENCORE_TELECHARGEES
    : INVITATION_PREMIERE_PAGE;
}

// La clé rejoue l'apparition du contenu quand la page sélectionnée change (F-004-AC14).
function entete(props: Proprietes): ReactElement {
  const { selection, page, table } = props;
  const ouverte = selection.type === "page" && selection.page.type === "table" ? table : page;
  if (selection.type === "page" && ouverte?.phase !== "introuvable") {
    return (
      <EntetePage
        key={selection.page.id}
        titre={titreAffiche(selection.page.titre)}
        vide={titreEstVide(selection.page.titre)}
      />
    );
  }
  if (selection.type !== "accueil") {
    return PAGE_REFUSEE;
  }
  return (
    <EntetePage
      titre={NOM_APPLICATION}
      explication={explicationDeLAccueil(props.espaceVide, props.premiereSynchronisation)}
    />
  );
}

function meneALaBarreDeBlocs(frappe: Parameters<typeof estLaFrappe>[0]): boolean {
  return estLaFrappe(frappe, RACCOURCIS.barreDeBlocs);
}

function ouvreLePanneauDeLien(frappe: Parameters<typeof estLaFrappe>[0]): boolean {
  return estLaFrappe(frappe, RACCOURCIS.lien);
}

// Alt+Maj+Flèche haut ou bas dans la zone de saisie : le bloc du curseur monte ou descend
// (F-006-AC18).
function deplacementDuBloc(
  frappe: Parameters<typeof estLaFrappe>[0],
): "monter" | "descendre" | undefined {
  if (estLaFrappe(frappe, RACCOURCIS.monterLeBloc)) {
    return "monter";
  }
  return estLaFrappe(frappe, RACCOURCIS.descendreLeBloc) ? "descendre" : undefined;
}

const RACCOURCIS_DU_BLOC = [RACCOURCIS.monterLeBloc, RACCOURCIS.descendreLeBloc]
  .map((combinaison) => cleAria(combinaison))
  .join(" ");

// Sous le titre, dans la même colonne : l'éditeur de la page, ou ce qui en tient lieu tant que son
// document n'est pas relu ou que sa version n'est pas prise en charge (F-003-AC1, AC4, AC19).
function corps(
  idPage: string,
  page: EtatSessionPage,
  { lectureSeule, poignees }: Pick<Proprietes, "lectureSeule" | "poignees">,
): ReactElement | null {
  switch (page.phase) {
    case "introuvable":
      return null;
    case "chargement":
      return <Chargement texte={CHARGEMENT_DE_LA_PAGE} />;
    case "version-non-prise-en-charge":
      return <NoteDePage texte={PAGE_DE_VERSION_NON_PRISE_EN_CHARGE} />;
    case "pret":
      return (
        <EditeurDePage
          key={idPage}
          contenu={page.contenu}
          garderVersion={page.garderVersion}
          preparerLaVersion={page.preparerLaVersion}
          meneALaBarre={meneALaBarreDeBlocs}
          ouvreLePanneauDeLien={ouvreLePanneauDeLien}
          ouvreLAdresse={estUnClicAvecMod}
          deplacementDuBloc={deplacementDuBloc}
          raccourcisDuBloc={RACCOURCIS_DU_BLOC}
          poignees={poignees}
          lectureSeule={lectureSeule}
        />
      );
  }
}

export function ZonePrincipale(props: Proprietes): ReactElement {
  const { selection, page, table } = props;
  if (selection.type === "page" && selection.page.type === "table") {
    return (
      <Principale ref={props.ref}>
        {entete(props)}
        {table !== undefined && (
          // Clé distincte de celle de l'en-tête, son voisin : l'écran est recréé à chaque table.
          <EcranDeTable
            key={`ecran:${selection.page.id}`}
            etat={table}
            idEspace={props.idEspace}
            idTable={selection.page.id}
            titre={titreAffiche(selection.page.titre)}
            lectureSeule={props.raisonDeLectureSeule}
          />
        )}
      </Principale>
    );
  }
  const contenu =
    selection.type === "page" && page !== undefined ? corps(selection.page.id, page, props) : null;
  // En colonne pour la seule page ouverte, éditeur rendu : l'accueil, « Page introuvable » et le
  // chargement gardent la zone et le corps d'origine (F-040-AC1).
  const ouverte = selection.type === "page" && page?.phase === "pret";
  return (
    <Principale ref={props.ref} enColonne={ouverte}>
      {entete(props)}
      {contenu !== null && <CorpsDePage enColonne={ouverte}>{contenu}</CorpsDePage>}
    </Principale>
  );
}
