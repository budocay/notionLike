// Ce que le module d'édition sait de la liaison Yjs de l'éditeur : reconnaître une transaction qui
// applique au document de l'éditeur ce que Yjs a reçu ou annulé. Les greffons qui n'agissent que sur
// une saisie locale l'écartent ainsi (marques, bloc code, menu slash), et arrêter la capture de
// l'historique d'annulation (déplacement de bloc, sortie du bloc code).
import type { EditorState, Transaction } from "@tiptap/pm/state";

// Clé de la liaison Yjs (`new PluginKey("y-sync")`) : une transaction qui la porte avec
// `isChangeOrigin` applique au document de l'éditeur ce que Yjs a reçu ou annulé ; elle n'inscrit
// rien de local.
const CLE_DE_LA_LIAISON = "y-sync$";

export function estAppliqueeDepuisYjs(transaction: Transaction): boolean {
  const meta: unknown = transaction.getMeta(CLE_DE_LA_LIAISON);
  return typeof meta === "object" && meta !== null && "isChangeOrigin" in meta
    ? meta.isChangeOrigin === true
    : false;
}

// Clé du greffon d'annulation de la liaison Yjs (`new PluginKey("y-undo")`) : l'état d'un greffon
// est rangé dans l'état de l'éditeur sous sa clé.
const CLE_DE_L_ANNULATION = "y-undo$";

interface GestionnaireDAnnulation {
  stopCapturing(): void;
}

/** Le gestionnaire d'annulation de la liaison Yjs, s'il est attaché à l'état de l'éditeur. */
export function gestionnaireDAnnulation(etat: EditorState): GestionnaireDAnnulation | undefined {
  const greffon: unknown = Reflect.get(etat, CLE_DE_L_ANNULATION);
  if (typeof greffon !== "object" || greffon === null || !("undoManager" in greffon)) {
    return undefined;
  }
  const gestionnaire = greffon.undoManager;
  return typeof gestionnaire === "object" &&
    gestionnaire !== null &&
    "stopCapturing" in gestionnaire &&
    typeof gestionnaire.stopCapturing === "function"
    ? (gestionnaire as GestionnaireDAnnulation)
    : undefined;
}
