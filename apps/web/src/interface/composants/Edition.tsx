import {
  type CSSProperties,
  type DragEvent,
  Fragment,
  type FocusEvent,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import { EDITION } from "./edition.classes.ts";

/** Corps d'une page, sous son titre : la même colonne de lecture, centrée (F-003-AC38). */
export function CorpsDePage(props: {
  readonly children: ReactNode;
  /** Vrai pour une page ouverte seule : le corps s'étire jusqu'au bas de la zone principale (F-040-AC1). */
  readonly enColonne?: boolean | undefined;
}): ReactElement {
  const enColonne = props.enColonne === true;
  return (
    <div className={enColonne ? EDITION.corpsEnColonne : EDITION.corps}>
      <div className={enColonne ? EDITION.colonneEnColonne : EDITION.colonne}>{props.children}</div>
    </div>
  );
}

/** Message tenu à la place de l'éditeur : il est annoncé dès qu'il paraît. */
export function NoteDePage({ texte }: { readonly texte: string }): ReactElement {
  return (
    <p className={EDITION.note} role="alert">
      {texte}
    </p>
  );
}

interface ProprietesZoneDEdition {
  readonly ref?: Ref<HTMLDivElement> | undefined;
  readonly surFocus: (evenement: FocusEvent<HTMLDivElement>) => void;
  readonly surPerteDeFocus: (evenement: FocusEvent<HTMLDivElement>) => void;
  readonly surTouche: (evenement: KeyboardEvent<HTMLDivElement>) => void;
  /** La zone de saisie, puis la barre de blocs quand elle est affichée. */
  readonly children: ReactNode;
  /**
   * Région d'état de l'éditeur, hors de la vue : ce que le clavier n'a pas pu faire (F-006-AC18,
   * AC28). Absente : aucune région.
   */
  readonly annonce?: string | undefined;
  /** Vrai : la zone s'étire avec le corps de page en colonne (F-040-AC1). */
  readonly enColonne?: boolean | undefined;
}

/** Repère de position de la barre de blocs : ni cadre, ni surface propre (F-003-AC37). */
export function ZoneDEdition(props: ProprietesZoneDEdition): ReactElement {
  return (
    <div
      ref={props.ref}
      className={props.enColonne === true ? EDITION.zoneEnColonne : EDITION.zone}
      onFocus={props.surFocus}
      onBlur={props.surPerteDeFocus}
      onKeyDown={props.surTouche}
    >
      {props.children}
      {props.annonce !== undefined && (
        <p role="status" className={EDITION.annonce}>
          {props.annonce}
        </p>
      )}
    </div>
  );
}

/** Habille le contenu saisi : titres, paragraphes, listes, invite du bloc vide. */
export function ZoneDeSaisie(props: {
  readonly children: ReactNode;
  readonly finDePage?: FinDePageAffichee | null | undefined;
}): ReactElement {
  const { finDePage } = props;
  return (
    <>
      <div className={EDITION.saisie}>{props.children}</div>
      {finDePage !== undefined && finDePage !== null && (
        <ZoneDeFinDePage ligne={finDePage.ligne} surActivation={finDePage.surActivation} />
      )}
    </>
  );
}

/** Ce que la zone de fin de page affiche et déclenche. */
export interface FinDePageAffichee {
  readonly ligne: boolean;
  /** Absent : la zone est inerte (éditeur en lecture seule, F-040-AC6), sans geste ni curseur de texte. */
  readonly surActivation?: (() => void) | undefined;
}

// Hors de la vue de l'éditeur, la zone n'a pas la garde de `depot.ts` : un fichier lâché dessus
// n'ouvrirait pas la page dans le navigateur (F-006). Un autre geste n'est pas touché.
function refuserUnFichier(evenement: DragEvent<HTMLElement>): void {
  if (Array.from(evenement.dataTransfer.types).includes("Files")) {
    evenement.preventDefault();
  }
}

/**
 * Zone de fin de page (F-040-AC1 à AC3) : sous la zone de saisie, hors du contenu, étirée jusqu'au
 * bas de la zone principale ; masquée aux technologies d'assistance et non focalisable. Un clic ou
 * un toucher l'active ; l'appui de la souris n'ôte pas le focus à l'éditeur. La ligne de fin n'est
 * rendue que si le dernier bloc n'est pas un paragraphe. Sans `surActivation`, la zone et la ligne
 * sont rendues, inertes : sans geste d'activation ni curseur de texte, mais avec la garde contre un fichier lâché.
 */
function ZoneDeFinDePage(props: FinDePageAffichee): ReactElement {
  const ligne = props.ligne && <div data-ligne-de-fin="" className={EDITION.ligneDeFin} />;
  if (props.surActivation === undefined) {
    return (
      <div
        role="presentation"
        aria-hidden="true"
        data-fin-de-page=""
        className={EDITION.finDePageInerte}
        onDragOver={refuserUnFichier}
        onDrop={refuserUnFichier}
      >
        {ligne}
      </div>
    );
  }
  return (
    <div
      role="presentation"
      aria-hidden="true"
      data-fin-de-page=""
      className={EDITION.finDePage}
      onMouseDown={(evenement) => evenement.preventDefault()}
      onDragOver={refuserUnFichier}
      onDrop={refuserUnFichier}
      onClick={props.surActivation}
    >
      {ligne}
    </div>
  );
}

export interface CommandeDeBloc {
  /** Nom accessible, en toutes lettres. */
  readonly nom: string;
  /** Ce que le bouton montre, en peu de signes ; décoratif. */
  readonly repere: string;
  /** Vrai si le bloc courant est de ce type, ou si le texte du curseur porte cette marque. */
  readonly active: boolean;
  /** Vrai : la commande est exposée, mais rien ne se passe à son activation (F-028-AC6). */
  readonly indisponible?: boolean | undefined;
  readonly surActivation: () => void;
}

/** Coin haut gauche de la barre, en pixels depuis celui de la zone d'édition. */
export interface PositionDeBarre {
  readonly gauche: number;
  readonly haut: number;
}

/** Coin haut gauche du menu slash, en pixels depuis celui de la fenêtre. */
export interface PositionDuMenu {
  readonly gauche: number;
  readonly haut: number;
}

/** Sélecteur de la barre de blocs : une valeur parmi des options, toutes nommées en français. */
export interface SelecteurDeBarre {
  /** Nom accessible du sélecteur. */
  readonly nom: string;
  /** La valeur montrée, celle d'une des options. */
  readonly valeur: string;
  readonly options: readonly { readonly valeur: string; readonly nom: string }[];
  readonly surChoix: (valeur: string) => void;
}

interface ProprietesBarreDeBlocs {
  readonly nom: string;
  readonly commandes: readonly CommandeDeBloc[];
  /** Après les commandes de type de bloc : le langage du bloc code (F-005-AC6). */
  readonly selecteur?: SelecteurDeBarre | undefined;
  /** Nombre de commandes avant le sélecteur. */
  readonly rangDuSelecteur?: number | undefined;
  /** Aide, sous les commandes, que l'éditeur désigne par son identifiant (F-033-AC23). */
  readonly aide?: { readonly id: string; readonly texte: string } | undefined;
  /** Mention, sous les commandes : pourquoi le bloc n'est pas coloré (F-033-AC9). */
  readonly mention?: string | undefined;
  readonly position: PositionDeBarre;
  /** Échap dans la barre : le focus retourne d'où il vient. */
  readonly surAbandon: () => void;
  readonly ref?: Ref<HTMLDivElement> | undefined;
}

const PAS_DES_FLECHES_DE_BARRE: Readonly<Record<string, number>> = {
  ArrowRight: 1,
  ArrowLeft: -1,
};
const ABANDON = "Escape";

// Flèche droite et Flèche gauche parcourent les commandes, en boucle ; Entrée et Espace sont ceux
// d'un bouton natif.
function surToucheDeBarre(evenement: KeyboardEvent<HTMLDivElement>, surAbandon: () => void): void {
  if (evenement.key === ABANDON) {
    evenement.preventDefault();
    surAbandon();
    return;
  }
  const pas = PAS_DES_FLECHES_DE_BARRE[evenement.key];
  if (pas === undefined) {
    return;
  }
  evenement.preventDefault();
  const commandes = [...evenement.currentTarget.querySelectorAll<HTMLElement>("button, select")];
  const rang = commandes.findIndex((commande) => commande === evenement.target);
  commandes[(rang + pas + commandes.length) % commandes.length]?.focus();
}

// Le bouton enfoncé à la souris ne prend pas le focus : la sélection reste dans la zone de saisie.
function garderLeFocus(evenement: MouseEvent<HTMLElement>): void {
  evenement.preventDefault();
}

/**
 * Barre de blocs flottante (F-003-AC41) : une barre d'outils hors de l'ordre de tabulation, que le
 * raccourci de l'éditeur atteint. Elle ne porte aucune logique d'édition.
 */
export function BarreDeBlocs(props: ProprietesBarreDeBlocs): ReactElement {
  const { nom, commandes, selecteur, position, surAbandon, ref, aide, mention } = props;
  const style = { "--barre-gauche": position.gauche, "--barre-haut": position.haut };
  const rang = props.rangDuSelecteur ?? commandes.length;
  const avecAide = aide !== undefined || mention !== undefined;
  return (
    <div
      ref={ref}
      className={avecAide ? EDITION.barreAvecAide : EDITION.barre}
      style={style as CSSProperties}
      role="toolbar"
      aria-label={nom}
      onKeyDown={(evenement) => surToucheDeBarre(evenement, surAbandon)}
    >
      {commandes.slice(0, rang).map(boutonDeCommande)}
      {selecteur !== undefined && <SelecteurDeLaBarre {...selecteur} />}
      {commandes.slice(rang).map(boutonDeCommande)}
      {mention !== undefined && <p className={EDITION.aideDeBarre}>{mention}</p>}
      {aide !== undefined && (
        <p id={aide.id} className={EDITION.aideDeBarre}>
          {aide.texte}
        </p>
      )}
    </div>
  );
}

function boutonDeCommande(commande: CommandeDeBloc): ReactElement {
  return (
    <button
      key={commande.nom}
      type="button"
      className={commande.active ? EDITION.commandeActive : EDITION.commande}
      aria-label={commande.nom}
      aria-pressed={commande.active}
      aria-disabled={commande.indisponible === true ? true : undefined}
      title={commande.nom}
      tabIndex={-1}
      onMouseDown={garderLeFocus}
      onClick={commande.indisponible === true ? undefined : commande.surActivation}
    >
      <span aria-hidden="true">{commande.repere}</span>
    </button>
  );
}

/**
 * Sélecteur natif de la barre (F-005-AC6, AC22) : atteint par les flèches de la barre comme ses
 * boutons, il change de valeur au clavier comme tout sélecteur ; Échap rend le focus à l'éditeur.
 */
function SelecteurDeLaBarre(props: SelecteurDeBarre): ReactElement {
  return (
    <select
      className={EDITION.selecteur}
      aria-label={props.nom}
      title={props.nom}
      tabIndex={-1}
      value={props.valeur}
      onChange={(evenement) => props.surChoix(evenement.target.value)}
    >
      {props.options.map((option) => (
        <option key={option.valeur} value={option.valeur}>
          {option.nom}
        </option>
      ))}
    </select>
  );
}

/** Une commande du menu slash : son identifiant, son nom, et si elle est la commande active. */
export interface OptionDuMenu {
  readonly id: string;
  readonly nom: string;
  readonly active: boolean;
}

export interface ProprietesMenuDeCommandes {
  readonly ref?: Ref<HTMLDivElement> | undefined;
  /** Identifiant de la liste d'options, que l'éditeur désigne par `aria-controls`. */
  readonly id: string;
  /** Nom accessible de la liste : « Commandes de bloc ». */
  readonly nom: string;
  readonly options: readonly OptionDuMenu[];
  /** Ce que le menu affiche quand aucune commande n'est listée. */
  readonly vide: string;
  /** Coin haut gauche, dans la fenêtre ; `undefined` tant qu'il n'est pas mesuré. */
  readonly position: PositionDuMenu | undefined;
  readonly surChoix: (rang: number) => void;
}

/**
 * Menu slash (F-005-AC12, AC22) : une liste d'options près du curseur. Le focus reste dans
 * l'éditeur, qui désigne la liste et l'option active ; un clic choisit sans retirer le focus. Il ne
 * porte aucune logique d'édition.
 */
export function MenuDeCommandes(props: ProprietesMenuDeCommandes): ReactElement {
  const { position } = props;
  const style = { "--menu-x": position?.gauche ?? 0, "--menu-y": position?.haut ?? 0 };
  return (
    <div
      ref={props.ref}
      className={position === undefined ? EDITION.menuEnMesure : EDITION.menu}
      style={style as CSSProperties}
    >
      <ul id={props.id} role="listbox" aria-label={props.nom} className={EDITION.listeDuMenu}>
        {props.options.map((option, rang) => (
          <li
            key={option.id}
            id={option.id}
            role="option"
            aria-selected={option.active}
            className={option.active ? EDITION.optionActive : EDITION.option}
            onMouseDown={garderLeFocus}
            onClick={() => props.surChoix(rang)}
          >
            {option.nom}
          </li>
        ))}
      </ul>
      {props.options.length === 0 && <p className={EDITION.menuVide}>{props.vide}</p>}
    </div>
  );
}

/** Classe du curseur de dépôt de l'éditeur : sa couleur vient des jetons (F-006-AC37). */
export const CLASSE_DU_CURSEUR_DE_DEPOT = EDITION.curseurDeDepot;

/**
 * Classes de rôle du bloc code (F-033-AC6, AC13, H5) : la liste fermée des sept rôles syntaxiques,
 * chacun vers la seule classe que la coloration pose pour lui. Le module d'édition, la page de
 * démonstration et les tests la lisent ici.
 */
export const CLASSES_DE_ROLE = {
  motCle: EDITION.syntaxeMotCle,
  chaine: EDITION.syntaxeChaine,
  nombre: EDITION.syntaxeNombre,
  commentaire: EDITION.syntaxeCommentaire,
  fonction: EDITION.syntaxeFonction,
  type: EDITION.syntaxeType,
  propriete: EDITION.syntaxePropriete,
} as const;

/** Un rôle syntaxique de la liste fermée (F-033 H5). */
export type RoleSyntaxique = keyof typeof CLASSES_DE_ROLE;

/** Une portion d'un texte de code : son texte, et son rôle s'il en a un. */
export interface PortionDeCode {
  readonly texte: string;
  readonly role?: RoleSyntaxique | undefined;
}

/**
 * Un bloc code coloré, tel que l'éditeur le rend (`pre` > `code`, une portion colorée par élément à
 * la classe de son rôle), pour la page de démonstration (F-033-AC14) : sans logique d'édition.
 */
export function CodeColore({
  portions,
}: {
  readonly portions: readonly PortionDeCode[];
}): ReactElement {
  return (
    <pre>
      <code>
        {portions.map((portion, rang) => (
          <Fragment key={rang}>
            {portion.role === undefined ? (
              portion.texte
            ) : (
              <span className={CLASSES_DE_ROLE[portion.role]}>{portion.texte}</span>
            )}
          </Fragment>
        ))}
      </code>
    </pre>
  );
}

interface ProprietesPoignee {
  /** Nom accessible, « Déplacer le bloc ». */
  readonly nom: string;
  /** Les raccourcis qui déplacent le bloc, pour `aria-keyshortcuts`. */
  readonly raccourcis?: string | undefined;
}

const SIGNE_DE_LA_POIGNEE = "⋮⋮";

/**
 * Poignée d'un bloc (F-006-AC14, AC28), que la poignée de l'éditeur place au survol : on la saisit
 * pour faire glisser le bloc. Hors de l'ordre de tabulation : au clavier, les raccourcis et la barre
 * de blocs déplacent le bloc.
 */
export function PoigneeDeBloc({ nom, raccourcis }: ProprietesPoignee): ReactElement {
  return (
    <button
      type="button"
      className={EDITION.poignee}
      aria-label={nom}
      aria-keyshortcuts={raccourcis}
      title={nom}
      tabIndex={-1}
      data-poignee-de-bloc=""
    >
      <span aria-hidden="true">{SIGNE_DE_LA_POIGNEE}</span>
    </button>
  );
}

/**
 * La même poignée, au bloc où se trouve le curseur, quand le pointeur n'en montre aucune
 * (F-006-AC14) : elle ne se glisse pas ; activée, elle mène aux commandes de déplacement du bloc,
 * sans que la pression du pointeur ôte le focus à la zone de saisie.
 */
export function PoigneeDuCurseur(
  props: ProprietesPoignee & {
    readonly haut: number;
    /** Ce que l'activation fait : sans elle, la poignée n'est que montrée (démonstration). */
    readonly surActivation?: (() => void) | undefined;
  },
): ReactElement {
  return (
    <button
      type="button"
      className={EDITION.poigneeDuCurseur}
      // Géométrie seule, mesurée par le module d'édition (F-006-AC37).
      style={{ top: props.haut }}
      aria-label={props.nom}
      aria-keyshortcuts={props.raccourcis}
      title={props.nom}
      tabIndex={-1}
      data-poignee-du-curseur=""
      onMouseDown={garderLeFocus}
      onClick={props.surActivation}
    >
      <span aria-hidden="true">{SIGNE_DE_LA_POIGNEE}</span>
    </button>
  );
}

interface ProprietesPanneauDeLien {
  readonly nom: string;
  readonly etiquette: string;
  readonly appliquer: string;
  readonly ouvrir: string;
  readonly retirer: string;
  readonly messageDeRefus: string;
  /** L'adresse enregistrée du lien visé : du texte, jamais interprété (F-028-AC17). */
  readonly adresseEnregistree: string;
  /**
   * Forme normalisée d'une adresse acceptée : « Ouvrir le lien » est un élément `a` aux attributs
   * imposés (F-028-AC10, AC16) ; `undefined` : la commande est indisponible.
   */
  readonly adresseAOuvrir: string | undefined;
  readonly retirable: boolean;
  /** Vrai après une adresse refusée : le message est rattaché au champ et annoncé (F-028-AC12). */
  readonly refuse: boolean;
  readonly position: PositionDeBarre;
  readonly surValidation: (saisie: string) => void;
  readonly surRetrait: () => void;
  /** Échap : le panneau se ferme sans rien modifier. */
  readonly surAbandon: () => void;
}

const ATTRIBUTS_D_OUVERTURE = { rel: "noopener noreferrer", target: "_blank" } as const;

interface ProprietesActionsDuLien {
  readonly appliquer: string;
  readonly ouvrir: string;
  readonly retirer: string;
  readonly adresseAOuvrir: string | undefined;
  readonly retirable: boolean;
  readonly surRetrait: () => void;
}

// « Ouvrir le lien » est un élément `a` : son activation, et rien d'autre, ouvre l'adresse.
function ActionsDuLien(props: ProprietesActionsDuLien): ReactElement {
  return (
    <div className={EDITION.actions}>
      <button type="submit" className={EDITION.action}>
        {props.appliquer}
      </button>
      {props.adresseAOuvrir === undefined ? (
        <button type="button" className={EDITION.action} aria-disabled="true">
          {props.ouvrir}
        </button>
      ) : (
        <a className={EDITION.action} href={props.adresseAOuvrir} {...ATTRIBUTS_D_OUVERTURE}>
          {props.ouvrir}
        </a>
      )}
      <button
        type="button"
        className={EDITION.action}
        aria-disabled={props.retirable ? undefined : "true"}
        onClick={props.retirable ? props.surRetrait : undefined}
      >
        {props.retirer}
      </button>
    </div>
  );
}

function surToucheDuPanneau(evenement: KeyboardEvent<HTMLFormElement>, surAbandon: () => void) {
  if (evenement.key === ABANDON) {
    evenement.preventDefault();
    surAbandon();
  }
}

/**
 * Panneau de lien (F-028-AC6, AC7, AC27) : affiché avec la barre de blocs, sous elle. Le champ prend
 * le focus à l'ouverture ; Entrée valide, Échap ferme. Il ne porte aucune logique d'édition.
 */
export function PanneauDeLien(props: ProprietesPanneauDeLien): ReactElement {
  const { position, refuse } = props;
  const [saisie, setSaisie] = useState(props.adresseEnregistree);
  const champ = useRef<HTMLInputElement>(null);
  const identifiant = useId();
  const [idDuChamp, idDuRefus] = [`${identifiant}-champ`, `${identifiant}-refus`];
  useEffect(() => champ.current?.focus(), []);
  const style = { "--barre-gauche": position.gauche, "--barre-haut": position.haut };
  const valider = (evenement: FormEvent<HTMLFormElement>): void => {
    evenement.preventDefault();
    props.surValidation(saisie);
  };
  return (
    <form
      className={EDITION.panneau}
      style={style as CSSProperties}
      aria-label={props.nom}
      noValidate
      onSubmit={valider}
      onKeyDown={(evenement) => surToucheDuPanneau(evenement, props.surAbandon)}
    >
      <label className={EDITION.etiquette} htmlFor={idDuChamp}>
        {props.etiquette}
      </label>
      <input
        ref={champ}
        id={idDuChamp}
        className={EDITION.champ}
        type="text"
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        value={saisie}
        aria-invalid={refuse ? true : undefined}
        aria-describedby={refuse ? idDuRefus : undefined}
        onChange={(evenement) => setSaisie(evenement.target.value)}
      />
      {refuse && (
        <p id={idDuRefus} className={EDITION.refus} role="alert">
          {props.messageDeRefus}
        </p>
      )}
      <ActionsDuLien {...props} />
    </form>
  );
}
