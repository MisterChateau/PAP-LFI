/**
 * PAP-LFI — Petits utilitaires sans dépendance.
 *
 * Règle : tout ce qui est affiché via innerHTML passe par `esc()` (anti-XSS).
 */

/**
 * Échappe une valeur pour insertion sûre dans du HTML.
 * @param {*} value
 * @returns {string}
 */
function esc(value) {
  return String(value == null ? '' : value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
}

/**
 * Décompose une adresse « 12 rue de la Paix » en numéro + rue.
 * Les adresses sans numéro sont classées en fin de liste (num = Infinity).
 * @param {string} building
 * @returns {{num: number, numRaw: string, street: string}}
 */
function parseAddr(building) {
  const s = String(building == null ? '' : building).trim();
  const m = s.match(/^(\d+)\s*[\s,]*\s*(.*)$/);
  if (m) return { num: parseInt(m[1], 10), numRaw: m[1], street: (m[2] || '').trim() };
  return { num: Infinity, numRaw: '', street: s };
}

/**
 * Normalise une chaîne pour comparer des adresses saisies à la main :
 * minuscules, sans accents, espaces réduits. Sert UNIQUEMENT aux clés de
 * regroupement (l'affichage garde la saisie d'origine).
 * Ex. « 5 avenue Jean Jaurès » et « 5 avenue Jean Jaures » → même adresse.
 * @param {string} value
 * @returns {string}
 */
function normalizeKey(value) {
  return String(value == null ? '' : value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Formate un créneau en minutes depuis minuit → « 18h30 ».
 * @param {number} mins
 * @returns {string}
 */
function fmtSlot(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h + 'h' + (m ? String(m).padStart(2, '0') : '');
}

/**
 * Extrait le token d'un lien collé : URL complète, URL préfixée ou code brut.
 * Accepte /r/, /a/ et /g/ (participant, animateur, GA).
 * @param {string} str
 * @returns {string} token ou code, '' si vide
 */
function extractToken(str) {
  let s = String(str || '').trim();
  if (!s) return '';
  try {
    if (/^https?:\/\//i.test(s)) {
      const u = new URL(s);
      const m = u.pathname.match(/^\/(?:r|a|g)\/([^/]+)\/?$/);
      if (m) return decodeURIComponent(m[1]);
      const seg = u.pathname.split('/').filter(Boolean);
      return seg.length ? decodeURIComponent(seg[seg.length - 1]) : '';
    }
  } catch (e) {
    /* URL malformée → on tente le repli ci-dessous */
  }
  const m2 = s.match(/^(?:.*\/)?(?:r|a|g)\/([^/]+)\/?$/);
  if (m2) return decodeURIComponent(m2[1]);
  return s;
}

/**
 * Copie un lien dans le presse-papiers (API moderne + repli textarea).
 * @param {string} link
 */
function copyLink(link) {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(link).then(() => alert('Lien copié !'));
    return;
  }
  const t = document.createElement('textarea');
  t.value = link;
  document.body.appendChild(t);
  t.select();
  document.execCommand('copy');
  document.body.removeChild(t);
  alert('Lien copié !');
}

/**
 * Affiche un message dans la barre de statut de la saisie.
 * @param {'success'|'error'|'info'} type
 * @param {string} msg
 */
function showStatus(type, msg) {
  const el = document.getElementById('status');
  if (!el) return;
  el.className = 'status ' + type;
  el.textContent = msg;
}

/** Efface la barre de statut. */
function hideStatus() {
  const el = document.getElementById('status');
  if (!el) return;
  el.className = 'status';
  el.textContent = '';
}

/** Vrai si l'app tourne en mode installé (PWA), et non dans un onglet de navigateur. */
function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

/** Détection iOS/iPadOS (pas de beforeinstallprompt : instructions manuelles). */
function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

/** Petit délai réutilisable (backoff, animations). @param {number} ms */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
