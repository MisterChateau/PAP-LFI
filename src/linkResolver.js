/**
 * PAP-LFI — Résolution des liens d'accès (codes courts et tokens opaques).
 *
 * Un lien public peut prendre deux formes :
 *   1. code court base62 (table `short_links`) — format privilégié ;
 *   2. token opaque chiffré (rétro-compatibilité, créé avant les codes courts).
 *
 * Le rôle est porté par le lien : participant (saisie), animator ou ga (résultats).
 */

const supabase = require('./db');
const { decodeToken } = require('./link');
const { unsealMasterKey } = require('./crypto');

/** Un code court est du base62 de 6 à 14 caractères. */
const SHORT_CODE_RE = /^[A-Za-z0-9_-]{6,14}$/;

/**
 * Cherche un code court dans `short_links` et renvoie le lien résolu.
 * @param {string} code
 * @returns {Promise<?{actionId: string, key: string|null, role: string}>}
 */
async function resolveShortCode(code) {
  const { data: link, error } = await supabase
    .from('short_links')
    .select('code, action_id, role, expires_at')
    .eq('code', code)
    .maybeSingle();

  if (error || !link) return null;
  if (link.expires_at && Date.now() > new Date(link.expires_at).getTime()) return null;

  let key = null;
  if (link.role === 'participant') {
    const { data: action } = await supabase
      .from('actions')
      .select('master_key_encrypted')
      .eq('id', link.action_id)
      .maybeSingle();
    key = action && action.master_key_encrypted ? unsealMasterKey(action.master_key_encrypted) : null;
  }

  return { actionId: link.action_id, key, role: link.role || 'participant' };
}

/**
 * Résout un code court OU un token opaque.
 * @param {string} raw
 * @returns {Promise<?{actionId: string, key: string|null, role: string}>} null si invalide/expiré
 */
async function resolveLink(raw) {
  if (!raw || typeof raw !== 'string') return null;
  if (SHORT_CODE_RE.test(raw)) return resolveShortCode(raw);
  return decodeToken(raw);
}

module.exports = { resolveLink, resolveShortCode, SHORT_CODE_RE };
