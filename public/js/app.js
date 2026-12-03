/**
 * PAP-LFI — Point d'entrée du front.
 *
 * Décide de la vue initiale :
 *  - URL /r/<code>, /a/<code> ou /g/<code> → ouvre directement l'action ;
 *  - sinon, action mémorisée en localStorage → on la rouvre (F5, PWA) ;
 *  - sinon → accueil.
 *
 * ⚠️ Ce fichier doit être chargé EN DERNIER : il dépend de toutes les fonctions
 * déclarées par les autres modules.
 */

(function init() {
  const versionEl = document.getElementById('appVersion');
  if (versionEl) versionEl.textContent = 'version ' + APP_VERSION;

  // 📎 Liens courts : /r/<code> (participant), /a/<code> (animateur), /g/<code> (GA).
  // Le rôle exact est déterminé côté serveur par /api/link/:token.
  const pathMatch = window.location.pathname.match(/^\/(?:r|a|g)\/([^/]+)$/);
  if (pathMatch) {
    openToken(decodeURIComponent(pathMatch[1]));
    return;
  }

  // 💾 Résilience : on rouvre l'action mémorisée plutôt que de renvoyer à l'accueil.
  // Permet à la PWA installée de reprendre la dernière action en tapant son icône.
  let saved = null;
  try {
    saved = localStorage.getItem(STORAGE_KEYS.currentAction);
  } catch (e) {
    /* stockage indisponible */
  }

  if (saved) {
    openToken(saved);
  } else {
    history.replaceState({}, '', '/');
    show('view-home');
    maybeShowHomeAccess();
  }
})();
