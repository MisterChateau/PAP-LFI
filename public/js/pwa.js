/**
 * PAP-LFI — PWA : installation sur l'écran d'accueil et mises à jour du front.
 *
 * Deux mécanismes distincts :
 *  1. `beforeinstallprompt` (Chrome/Android) ou instructions manuelles (iOS) ;
 *  2. service worker : réseau d'abord, cache en secours, rechargement automatique
 *     quand une nouvelle version est activée.
 */

/** Vrai si l'utilisateur a déjà fermé la bannière d'installation. */
function pwaDismissed() {
  try {
    return localStorage.getItem(STORAGE_KEYS.pwaDismissed) === '1';
  } catch (e) {
    return false;
  }
}

/** Affiche la bannière d'installation si elle a du sens (pas installée, pas refusée). */
function maybeShowPwa() {
  if (isStandalone() || pwaDismissed()) return;

  const banner = document.getElementById('pwaBanner');

  if (isIos()) {
    // iOS : pas de beforeinstallprompt → on explique la procédure Safari.
    document.getElementById('pwaTitle').textContent = "Installer l'appli sur iPhone";
    document.getElementById('pwaMsg').innerHTML =
      'Dans <b>Safari</b> : bouton Partager <b>⎋</b> puis <b>« Sur l\'écran d\'accueil »</b>.';
    document.getElementById('pwaInstall').textContent = '📲 Comment faire';
    banner.classList.remove('hidden');
    return;
  }

  // Android/desktop : on attend que le prompt natif soit disponible.
  if (deferredPrompt) banner.classList.remove('hidden');
}

/** Déclenche l'installation (ou affiche les instructions sur iOS). */
async function installPwa() {
  if (isIos()) {
    alert(
      'Sur iPhone/iPad (Safari) :\n\n1. Touchez le bouton Partager (carré avec flèche)\n2. Faites défiler et choisissez « Sur l\'écran d\'accueil »\n3. Touchez « Ajouter »'
    );
    return;
  }
  if (!deferredPrompt) return;

  deferredPrompt.prompt();
  try {
    await deferredPrompt.userChoice;
  } catch (e) {
    /* l'utilisateur a fermé le prompt */
  }
  deferredPrompt = null;
  hidePwa();
}

/** Ferme la bannière et mémorise le refus. */
function dismissPwa() {
  hidePwa();
  try {
    localStorage.setItem(STORAGE_KEYS.pwaDismissed, '1');
  } catch (e) {
    /* stockage indisponible */
  }
}

/** Masque simplement la bannière (sans mémoriser de refus). */
function hidePwa() {
  document.getElementById('pwaBanner').classList.add('hidden');
}

/** Raccourci global utilisé par les scripts inline de la page. */
window.maybeShowPwa = maybeShowPwa;
window.installPwa = installPwa;
window.dismissPwa = dismissPwa;

// --- Branchements navigateur -------------------------------------------------

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredPrompt = event;
  maybeShowPwa();
});

window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  hidePwa();
});

// Affichage différé (4 s) pour ne pas agresser à l'ouverture.
setTimeout(maybeShowPwa, 4000);

// Enregistrement du service worker (indispensable pour proposer l'installation).
// ⚠️ On ne recharge QUE s'il y avait déjà un contrôleur (vraie mise à jour) :
// sinon on ferait perdre le lien d'action en cours (URL déjà nettoyée).
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const hadController = !!navigator.serviceWorker.controller;

    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'activated' && hadController && navigator.serviceWorker.controller) {
              location.reload();
            }
          });
        });

        // Vérifie les MAJ quand l'appli revient au premier plan (PWA laissée ouverte).
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) {
            try {
              registration.update();
            } catch (e) {
              /* hors-ligne */
            }
          }
        });
      })
      .catch(() => {});
  });
}
