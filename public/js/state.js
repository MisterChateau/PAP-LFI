/**
 * PAP-LFI — État applicatif en mémoire.
 *
 * Volontairement minimal : rien n'est persisté ici (sauf le token d'action, géré
 * dans storage.js). L'état est remis à zéro par `exitAction()`.
 *
 * @typedef {Object} AppState
 * @property {?string} actionId       UUID de l'action ouverte (null = accueil).
 * @property {string}  cipherKey      Clé maître (participant uniquement ; '' pour animateur/GA).
 * @property {string}  actionName     Nom déchiffré de l'action, pour l'affichage.
 * @property {?string} selectedDoor   'porte-ouverte' | 'porte-fermee' | null.
 * @property {?string} selectedSupport 'soutien' | 'neutre' | 'refus' | null.
 * @property {string}  electoral      Valeur du menu « situation électorale ».
 * @property {boolean} contactClicked Bouton « prise de contact » basculé ?
 * @property {number}  serverTotal    Dernier total confirmé par le serveur.
 * @property {'participant'|'animator'|'ga'} role
 * @property {?string} token          Code court / token utilisé pour ouvrir l'action.
 */

/** @type {AppState} */
const state = {
  actionId: null,
  cipherKey: '',
  actionName: '',
  selectedDoor: null,
  selectedSupport: null,
  electoral: 'non-aborde',
  contactClicked: false,
  serverTotal: 0,
  role: 'participant',
  token: null,
  /** @type {Map<number,{total:number,open:number}>|null} Créneaux horaires pour l'onglet Résultats. */
  hourBuckets: null
};

/**
 * Dernières portes chargées (vue animateur/GA).
 * Sert à l'export CSV complet, indépendamment des colonnes affichées à l'écran.
 * @type {Object[]}
 */
let lastCompilDoors = [];

/** Créneau choisi pour le graphique horaire, en minutes (60 / 30 / 15). */
let hoursSlot = 30;

/** Vrai tant qu'une synchronisation de la file offline est en cours. */
let flushing = false;

/** Prompt d'installation PWA capturé par `beforeinstallprompt` (Chrome/Android). */
let deferredPrompt = null;
