/**
 * PAP-LFI — Validation et assainissement des entrées HTTP.
 *
 * Toutes les valeurs venant du client passent par ces helpers AVANT d'être
 * chiffrées ou stockées. Objectif : longueur bornée, pas de caractères de
 * contrôle, pas de balises HTML.
 */

/** Format UUID v4-ish accepté par la base (actions.id). */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Vrai si la valeur est un UUID syntaxiquement valide.
 * @param {*} value
 * @returns {boolean}
 */
function isValidUUID(value) {
  return typeof value === 'string' && UUID_RE.test(value);
}

/**
 * Nettoie un texte libre : retire les caractères de contrôle, les balises HTML,
 * normalise les espaces et tronque à `maxLen`.
 * @param {*} value
 * @param {number} [maxLen=200]
 * @returns {string}
 */
function sanitizeInput(value, maxLen = 200) {
  if (typeof value !== 'string') return '';
  let cleaned = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  cleaned = cleaned.replace(/<[^>]*>/g, '');
  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  if (cleaned.length > maxLen) cleaned = cleaned.slice(0, maxLen);
  return cleaned;
}

/**
 * Nettoie un identifiant court (étage, n° de porte, code équipe, valeur d'enum) :
 * alphanumériques, accents, espaces, tirets et underscores uniquement.
 * @param {*} value
 * @param {number} [maxLen=50]
 * @returns {string}
 */
function sanitizeCode(value, maxLen = 50) {
  if (typeof value !== 'string') return '';
  let cleaned = value.replace(/[^\w\-\u00C0-\u017F\s]/g, '');
  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  if (cleaned.length > maxLen) cleaned = cleaned.slice(0, maxLen);
  return cleaned;
}

module.exports = { UUID_RE, isValidUUID, sanitizeInput, sanitizeCode };
