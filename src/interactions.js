/**
 * PAP-LFI — Classification des interactions (nomenclature + rétro-compatibilité).
 *
 * Les portes ont connu plusieurs nomenclatures :
 *   - identifiants actuels (porte-fermee, neutre, refus, soutien) ;
 *   - libellés affichés (« 🚪 Toquée · personne », « 🤔 Neutre »…) ;
 *   - 7 pastilles historiques (sympa, intéressé, adhérent, pas de réponse…).
 *
 * Ce module est la SEULE source de vérité pour traduire une valeur déchiffrée en
 * catégorie de comptage. Il est pur (aucune dépendance) et donc testable seul.
 */

/** Catégories de comptage exposées par /summary. */
const CATEGORIES = ['porteFermee', 'neutre', 'refus', 'soutien'];

/** Correspondance exacte des identifiants stockés par le front actuel. */
const ID_TO_CATEGORY = {
  'porte-fermee': 'porteFermee',
  neutre: 'neutre',
  refus: 'refus',
  soutien: 'soutien'
};

/**
 * Traduit une valeur d'interaction (identifiant, libellé ou ancienne pastille)
 * en catégorie de comptage.
 * @param {string} value
 * @returns {'porteFermee'|'neutre'|'refus'|'soutien'|null}
 */
function classifyInteraction(value) {
  const s = String(value == null ? '' : value).trim().toLowerCase();
  if (!s) return null;

  // 1) Identifiant exact (cas normal depuis le 03/12/2026).
  if (ID_TO_CATEGORY[s]) return ID_TO_CATEGORY[s];

  // 2) Libellés / anciennes pastilles → recherche par mot-clé.
  if (
    s.includes('fermée') ||
    s.includes('fermee') ||
    s.includes('toquée') ||
    s.includes('toquee') ||
    s.includes('personne') ||
    s.includes('pas de réponse') ||
    s.includes('pas de reponse') ||
    s.includes('ne sonne pas')
  ) {
    return 'porteFermee';
  }
  if (s.includes('refus') || s.includes('hostile')) return 'refus';
  if (s.includes('soutien') || s.includes('adhérent') || s.includes('adherent') || s.includes('favorable')) return 'soutien';
  if (
    s.includes('indécis') ||
    s.includes('indecis') ||
    s.includes('ouverte') ||
    s.includes('sympa') ||
    s.includes('intéress') ||
    s.includes('interess') ||
    s.includes('neutre')
  ) {
    return 'neutre';
  }
  return null;
}

/**
 * Vrai si la valeur correspond à une porte fermée / personne absente.
 * @param {string} value
 * @returns {boolean}
 */
function isClosedInteraction(value) {
  return classifyInteraction(value) === 'porteFermee';
}

module.exports = { CATEGORIES, classifyInteraction, isClosedInteraction };
