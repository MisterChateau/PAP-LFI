/**
 * PAP-LFI — Constantes métier du front.
 *
 * Ce module ne contient AUCUNE logique : uniquement les valeurs de référence
 * partagées par les autres scripts (états de porte, libellés, clés localStorage).
 * Il est chargé en premier (voir l'ordre des <script> dans index.html).
 */

/** Version affichée dans le footer — sert à vérifier qu'un téléphone a bien reçu la dernière MAJ. */
const APP_VERSION = '2026-12-03.15';

/** Objectif indicatif de portes pour la barre de progression (purement visuel). */
const PROGRESS_TARGET = 100;

/** Préfixe des files d'attente offline, une par action : pap_lfi_queue_<actionId>. */
const QUEUE_PREFIX = 'pap_lfi_queue_';

/** Nombre de tentatives avant de considérer un envoi comme « bloqué » (la porte reste en file). */
const MAX_TRIES = 8;

/** Clés localStorage (une seule source de vérité pour éviter les fautes de frappe). */
const STORAGE_KEYS = {
  currentAction: 'pap_current_action',
  lastAddress: 'pap_last_addr',
  pwaDismissed: 'pap_lfi_pwa_dismissed'
};

/**
 * Étape 1 de la saisie : état de la porte.
 * @type {{id: string, label: string}[]}
 */
const DOOR_STATES = [
  { id: 'porte-ouverte', label: '🔓 Porte ouverte' },
  { id: 'porte-fermee', label: '🚪 Toquée · personne' }
];

/**
 * Étape 2 (porte ouverte uniquement) : niveau de soutien déclaré.
 * @type {{id: string, label: string}[]}
 */
const SUPPORTS = [
  { id: 'soutien', label: '❤️ Favorable' },
  { id: 'neutre', label: '🤔 Neutre' },
  { id: 'refus', label: '🙅 Hostile' }
];

/**
 * Valeurs finales stockées en base dans `doors.interaction` (4 valeurs).
 * Une porte fermée n'a pas de niveau de soutien : `porte-fermee` est donc
 * à la fois un état d'étape 1 et une valeur d'interaction.
 * @type {{id: string, label: string}[]}
 */
const INTERACTIONS = [
  { id: 'porte-fermee', label: '🚪 Toquée · personne' },
  { id: 'neutre', label: '🤔 Neutre' },
  { id: 'refus', label: '🙅 Hostile' },
  { id: 'soutien', label: '❤️ Favorable' }
];

/**
 * Anciennes pastilles (avant le 03/12/2026) → nouvelle nomenclature à 4 choix.
 * Conservé pour que les portes déjà saisies restent lisibles et correctement comptées.
 * @type {Record<string, string>}
 */
const LEGACY_INTERACTIONS = {
  'pas-reponse': 'porte-fermee',
  'ne-sonne-pas': 'porte-fermee',
  sympa: 'neutre',
  interesse: 'neutre',
  'porte-ouverte': 'neutre',
  indecis: 'neutre',
  adherent: 'soutien'
};

/**
 * Normalise une valeur d'interaction (ancienne ou courante) vers la nomenclature actuelle.
 * @param {string} id
 * @returns {string}
 */
function normInteraction(id) {
  return LEGACY_INTERACTIONS[id] || id;
}

/**
 * Libellé lisible d'une interaction (emoji inclus), avec repli sur la valeur brute.
 * @param {string} id
 * @returns {string}
 */
function interLabel(id) {
  const found = INTERACTIONS.find((i) => i.id === normInteraction(id));
  return (found && found.label) || id || '';
}

/** Couleurs des graphiques (charte LFI + gris neutres). */
const CHART_COLORS = {
  neutre: '#F2C230',
  soutien: '#E1000F',
  'porte-fermee': '#9a9a9a',
  refus: '#101014'
};

/**
 * Situations électorales — ordre et couleurs du camembert.
 * Les identifiants correspondent aux valeurs stockées dans `doors.electoral`.
 * @type {{id: string, label: string, color: string}[]}
 */
const ELECTORAL_STATES = [
  { id: 'inscrit-idf', label: 'Inscrit·e à Paris / en Île-de-France', color: '#6C3BD1' },
  { id: 'non-aborde', label: 'Non abordé', color: '#D22B2B' },
  { id: 'ne-peut-pas', label: 'Ne peut pas voter', color: '#2E8B57' },
  { id: 'inscrit-ailleurs', label: 'Inscrit·e ailleurs', color: '#B36B00' },
  { id: 'ne-veut-pas', label: 'Ne veut pas voter', color: '#1F7A8C' }
];

/** Compteurs électoraux à zéro (clé = valeur stockée en base). */
function emptyElectoralCounts() {
  return { 'non-aborde': 0, 'inscrit-idf': 0, 'inscrit-ailleurs': 0, 'ne-peut-pas': 0, 'ne-veut-pas': 0 };
}
