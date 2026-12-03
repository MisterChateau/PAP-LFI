/**
 * PAP-LFI — Persistance locale : file d'attente offline + adresse courante.
 *
 * ⚠️ Principe offline-first : chaque porte est écrite dans localStorage AVANT
 * tout appel réseau. Le formulaire n'est donc jamais bloqué par une coupure
 * (cave, cage d'escalier) et aucune saisie de terrain n'est perdue.
 * Un « worker » (`flushQueue`) renvoie les portes dès que le réseau revient.
 */

// ---------------------------------------------------------------------------
// File d'attente des portes (une file par action)
// ---------------------------------------------------------------------------

/** Clé localStorage de la file de l'action courante. */
function queueKey() {
  return QUEUE_PREFIX + (state.actionId || 'none');
}

/**
 * Lit la file de l'action courante.
 * @returns {{id: string, payload: Object, tries: number, addedAt: number}[]}
 */
function readQueue() {
  try {
    return JSON.parse(localStorage.getItem(queueKey()) || '[]');
  } catch (e) {
    return [];
  }
}

/**
 * Écrit la file et rafraîchit les indicateurs (badge + compteur optimiste).
 * @param {Object[]} queue
 */
function writeQueue(queue) {
  try {
    localStorage.setItem(queueKey(), JSON.stringify(queue));
  } catch (e) {
    /* quota dépassé / mode privé : on ne bloque pas la saisie */
  }
  updateSyncBadge();
  renderCounter();
}

/**
 * Ajoute une porte à la file locale (elle sera envoyée par flushQueue).
 * @param {Object} payload Corps exact attendu par POST /api/actions/:id/doors
 */
function enqueueDoor(payload) {
  const queue = readQueue();
  const id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random();
  queue.push({ id, payload, tries: 0, addedAt: Date.now() });
  writeQueue(queue);
}

/**
 * Retire une porte de la file (après envoi réussi ou rejet définitif).
 * @param {string} id
 */
function removeFromQueue(id) {
  writeQueue(readQueue().filter((item) => item.id !== id));
}

/**
 * Incrémente le compteur d'essais d'une porte et applique un petit backoff.
 * La porte n'est JAMAIS supprimée : au-delà de MAX_TRIES elle reste en file
 * (affichée comme bloquée) pour ne pas perdre une saisie de terrain.
 * @param {{id: string}} item
 */
async function bumpTries(item) {
  const queue = readQueue();
  const entry = queue.find((x) => x.id === item.id);
  if (!entry) return;
  entry.tries = (entry.tries || 0) + 1;
  writeQueue(queue);
  await sleep(800);
}

/**
 * Vide la file vers le serveur, du plus ancien au plus récent.
 * - 2xx : enregistré → on retire.
 * - 4xx : rejet définitif → on retire (sauf 429, temporaire).
 * - 5xx / réseau : on garde et on retentera plus tard.
 */
async function flushQueue() {
  if (flushing || !state.actionId) return;
  if (readQueue().length === 0) {
    updateSyncBadge();
    return;
  }
  flushing = true;
  updateSyncBadge();

  let anySent = false;
  // On relit la file à chaque tour : de nouvelles portes peuvent arriver pendant l'envoi.
  for (let guard = 0; guard < 200; guard++) {
    const queue = readQueue();
    if (queue.length === 0) break;
    const item = queue[0];
    try {
      const res = await fetch(`/api/actions/${item.payload.actionId}/doors`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item.payload)
      });
      if (res.ok || (res.status >= 400 && res.status < 500)) {
        if (res.status === 429) {
          await bumpTries(item);
          break;
        }
        if (res.ok) anySent = true;
        removeFromQueue(item.id);
      } else {
        await bumpTries(item);
        break;
      }
    } catch (e) {
      // Réseau coupé → on s'arrête, on retentera plus tard.
      await bumpTries(item);
      break;
    }
  }

  flushing = false;
  updateSyncBadge();
  if (anySent) refreshServerTotal();
}

/**
 * Met à jour le bandeau de synchronisation (tout est envoyé / en attente / hors-ligne).
 */
function updateSyncBadge() {
  const el = document.getElementById('syncBadge');
  if (!el) return;
  const pending = readQueue().length;
  const online = navigator.onLine;

  if (pending === 0 && online) {
    el.className = 'sync-badge ok';
    el.innerHTML = '✅ Tout est synchronisé';
    return;
  }
  if (!online) {
    el.className = 'sync-badge offline';
    el.innerHTML = `📴 Hors-ligne — ${pending} porte${pending > 1 ? 's' : ''} en attente d'envoi`;
    return;
  }
  el.className = 'sync-badge pending';
  el.innerHTML =
    `${flushing ? '<span class="spin">🔄</span>' : '⏳'} ${pending} porte${pending > 1 ? 's' : ''} en attente de synchronisation` +
    ` <button class="retry-link" onclick="flushQueue()">Réessayer</button>`;
}

// Déclencheurs du worker : retour du réseau, retour sur l'appli, filet périodique.
window.addEventListener('online', () => {
  updateSyncBadge();
  flushQueue();
});
window.addEventListener('offline', updateSyncBadge);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) flushQueue();
});
setInterval(() => flushQueue(), 15000);

// ---------------------------------------------------------------------------
// Dernière adresse saisie (n° + rue)
// ---------------------------------------------------------------------------
// Motif : après un enregistrement, un rechargement de la PWA (mise à jour du
// service worker, retour au premier plan, réouverture) ne doit PAS perdre la rue
// en cours ni la remplacer par la position GPS courante.

/** Mémorise l'adresse en cours de saisie. */
function saveLastAddress() {
  const numEl = document.getElementById('streetNumber');
  const streetEl = document.getElementById('street');
  if (!numEl || !streetEl) return;
  const num = numEl.value.trim();
  const street = streetEl.value.trim();
  if (!num && !street) return;
  try {
    localStorage.setItem(STORAGE_KEYS.lastAddress, JSON.stringify({ num, street }));
  } catch (e) {
    /* stockage indisponible : sans gravité */
  }
}

/**
 * Lit la dernière adresse mémorisée.
 * @returns {?{num: string, street: string}}
 */
function loadLastAddress() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.lastAddress) || 'null');
  } catch (e) {
    return null;
  }
}

/**
 * Restaure la dernière adresse dans le formulaire.
 * @returns {boolean} true si au moins un champ a été rempli
 */
function restoreLastAddress() {
  const addr = loadLastAddress();
  if (!addr) return false;
  const numEl = document.getElementById('streetNumber');
  const streetEl = document.getElementById('street');
  if (numEl && addr.num) numEl.value = addr.num;
  if (streetEl && addr.street) streetEl.value = addr.street;
  return !!(addr.num || addr.street);
}
