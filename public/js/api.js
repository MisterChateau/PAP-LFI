/**
 * PAP-LFI — Couche d'accès à l'API.
 *
 * Toutes les fonctions renvoient des données brutes (objets JS) ou lèvent une
 * Error avec le message renvoyé par le serveur. Aucune ne touche au DOM :
 * c'est ce qui permet de les tester et de les réutiliser facilement.
 *
 * 🔒 Rappel sécurité : la clé maître est TOUJOURS envoyée dans le corps de la
 * requête (POST), jamais dans l'URL — pour ne pas fuiter dans les logs proxy.
 */

/**
 * Crée une action.
 * @param {string} name
 * @returns {Promise<Object>} { id, name, token, animatorToken, gaToken, shortCode, ... }
 */
async function apiCreateAction(name) {
  const res = await fetch('/api/actions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Erreur serveur');
  return data;
}

/**
 * Résout un code court ou un token opaque.
 * @param {string} token
 * @returns {Promise<{actionId: string, key: string|null, role: string}>}
 */
async function apiResolveLink(token) {
  const res = await fetch(`/api/link/${encodeURIComponent(token)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Lien invalide');
  return data;
}

/**
 * Export complet et déchiffré (animateur/GA, ou créateur avec sa clé maître).
 * @returns {Promise<Response>} réponse brute (l'appelant lit le JSON)
 */
function apiExport() {
  const body = state.cipherKey ? { masterKey: state.cipherKey } : { token: state.token };
  return fetch(`/api/actions/${state.actionId}/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

/**
 * Statistiques agrégées, accessibles à un simple participant.
 * @returns {Promise<Object>}
 */
async function apiSummary() {
  const body = state.cipherKey ? { masterKey: state.cipherKey } : { token: state.token };
  const res = await fetch(`/api/actions/${state.actionId}/summary`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Erreur serveur');
  return data;
}

/**
 * Supprime toutes les portes d'une action (RGPD). Irréversible.
 * @returns {Promise<Object>}
 */
async function apiPurge() {
  const res = await fetch(`/api/actions/${state.actionId}/purge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ masterKey: state.cipherKey })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Erreur serveur');
  return data;
}

/** Vrai si le rôle courant peut voir le détail (animateur ou GA). */
function isViewerRole() {
  return state.role === 'animator' || state.role === 'ga';
}

/**
 * Récupère le total serveur.
 * - Animateur/GA : via /export (détail complet, mais on ne garde que le total).
 * - Participant : via /summary (compteurs agrégés uniquement, aucune adresse).
 * @returns {Promise<number|null>}
 */
async function fetchServerTotal() {
  try {
    if (isViewerRole()) {
      const res = await apiExport();
      if (!res.ok) return null;
      const data = await res.json();
      return data.total || 0;
    }
    const data = await apiSummary();
    return data.total || 0;
  } catch (e) {
    return null;
  }
}
