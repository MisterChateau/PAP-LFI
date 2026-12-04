/**
 * PAP-LFI — Navigation entre les vues et actions transverses.
 *
 * Trois vues principales (une seule visible à la fois) :
 *   view-home    → accueil (créer / coller un lien)
 *   view-create  → formulaire de création d'action
 *   view-action  → action ouverte (onglets Saisir / Résultats / Conseils)
 */

/**
 * Affiche une vue et masque les autres.
 * @param {'view-home'|'view-create'|'view-action'} id
 */
function show(id) {
  ['view-home', 'view-create', 'view-action'].forEach((view) => {
    document.getElementById(view).classList.add('hidden');
  });
  document.getElementById(id).classList.remove('hidden');
}

/** Ouvre la vue de création (et vide un éventuel résultat précédent). */
function showCreate() {
  show('view-create');
  document.getElementById('createResult').innerHTML = '';
}

/**
 * Le bloc « coller un lien » n'apparaît qu'en mode installé (PWA) : dans un
 * onglet classique, l'utilisateur clique simplement le lien reçu.
 */
function maybeShowHomeAccess() {
  const box = document.getElementById('homeAccessBox');
  if (!box) return;
  box.classList.toggle('hidden', !isStandalone());
}

/** Valide le lien/code collé sur l'accueil et ouvre l'action correspondante. */
function accessFromHome() {
  const input = document.getElementById('homeAccessInput');
  const statusEl = document.getElementById('homeAccessStatus');
  const token = extractToken(input ? input.value : '');

  if (!token) {
    if (statusEl) {
      statusEl.textContent = 'Colle un lien ou un code valide.';
      statusEl.style.display = 'block';
    }
    return;
  }
  if (statusEl) statusEl.style.display = 'none';
  if (input) input.value = '';
  openToken(token);
}

/** Quitte l'action en cours et revient à l'accueil (efface le token mémorisé). */
function exitAction() {
  state.actionId = null;
  state.cipherKey = '';
  state.actionName = '';
  state.selectedDoor = null;
  state.selectedSupport = null;
  state.electoral = 'non-aborde';
  state.contactClicked = false;
  renderContactBtn();
  try {
    localStorage.removeItem(STORAGE_KEYS.currentAction);
  } catch (e) {
    /* stockage indisponible */
  }
  document.getElementById('action-bar').classList.add('hidden');
  document.body.classList.remove('has-action');
  history.replaceState({}, '', '/');
  show('view-home');
  maybeShowHomeAccess();
}

/**
 * Bascule entre les onglets d'une action ouverte.
 * @param {'saisie'|'compil'|'conseils'} tab
 */
function showTab(tab) {
  ['saisie', 'compil', 'conseils'].forEach((name) => {
    document.getElementById('tab-' + name).classList.toggle('active', name === tab);
    document.getElementById('sub-' + name).classList.toggle('hidden', name !== tab);
  });
  if (tab === 'compil') loadCompil();
}

/** Affiche/masque le rappel des bases du militant sur l'accueil. */
function toggleHomeGuide() {
  document.getElementById('homeGuide').classList.toggle('hidden');
}

/**
 * Adapte l'interface au rôle :
 * - participant : saisie + résultats agrégés (sans adresse ni CSV) ;
 * - animateur/GA : résultats complets (adresses, CSV, purge).
 */
function applyRole() {
  const viewer = isViewerRole();
  const compilTab = document.getElementById('tab-compil');
  if (compilTab) compilTab.classList.remove('hidden');

  ['compilAddr', 'btnExportCsv', 'btnPurge'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('hidden', !viewer);
  });

  const bar = document.getElementById('actionBarName');
  if (bar) {
    const roleLabel = viewer
      ? state.role === 'ga'
        ? ' · <span style="color:#4C0297">GA</span>'
        : ' · <span style="color:#4C0297">animateur</span>'
      : ' · <span style="color:#4C0297">militant</span>';
    bar.insertAdjacentHTML('beforeend', roleLabel);
  }
}

/**
 * Crée une action puis affiche les liens à partager.
 * (Le créateur reste sur place : il peut copier les deux liens.)
 */
async function createAction() {
  const nameInput = document.getElementById('actionName');
  const resultEl = document.getElementById('createResult');
  const name = nameInput.value.trim();

  if (!name) {
    resultEl.innerHTML = '<div class="status error">Renseignez le nom de l\'action.</div>';
    return;
  }

  try {
    const data = await apiCreateAction(name);
    const base = window.location.origin;
    // 🔗 On privilégie les codes courts (non tronqués dans Telegram/SMS).
    const link = data.shortCode ? `${base}/r/${data.shortCode}` : `${base}/r/${data.token}`;
    const animatorLink = data.animatorShortCode
      ? `${base}/a/${data.animatorShortCode}`
      : data.animatorToken
        ? `${base}/a/${data.animatorToken}`
        : null;

    const copyButton = (url, label) =>
      `<button class="copy-btn" onclick="copyLink('${url.replace(/'/g, "\\'")}')">📋 ${label}</button>`;

    resultEl.innerHTML = `
      <div class="status success">✅ Action créée !</div>
      <p style="font-size:.9rem;font-weight:600;margin-bottom:6px">📋 Lien PARTICIPANTS (à partager à l'équipe) :</p>
      <div class="link-box">${link}</div>
      ${copyButton(link, 'Copier le lien participants')}
      ${
        animatorLink
          ? `
      <p style="font-size:.9rem;font-weight:600;margin:14px 0 6px">🔒 Lien RÉSULTATS / ANIMATEUR (à garder pour vous) :</p>
      <div class="link-box">${animatorLink}</div>
      ${copyButton(animatorLink, 'Copier le lien animateur')}
      `
          : ''
      }
      <p style="font-size:.8rem;color:#8a857c;margin-top:10px">Le lien participants sert à saisir les portes. Le lien animateur donne accès aux résultats détaillés — ne le partagez qu'avec les responsables.</p>`;
  } catch (e) {
    resultEl.innerHTML = `<div class="status error">Erreur : ${esc(e.message)}</div>`;
  }
}

/**
 * Ouvre une action à partir d'un code court ou d'un token opaque.
 * Le token est mémorisé localement (jamais laissé dans l'URL) pour survivre
 * à un F5, à une MAJ du service worker ou à la réouverture de la PWA.
 * @param {string} token
 */
async function openToken(token) {
  try {
    localStorage.setItem(STORAGE_KEYS.currentAction, token);
  } catch (e) {
    /* stockage indisponible : l'action restera valable pour la session */
  }

  try {
    const data = await apiResolveLink(token);
    state.actionId = data.actionId;
    state.cipherKey = data.key || '';
    state.role = data.role || 'participant';
    state.token = token;
    // 🔒 Retire le token de l'URL : sur un téléphone partagé, le lien n'apparaît
    // ni dans la barre d'adresse ni dans l'historique.
    history.replaceState({}, '', '/');
    loadAction();
  } catch (e) {
    try {
      localStorage.removeItem(STORAGE_KEYS.currentAction);
    } catch (e2) {
      /* ignore */
    }
    alert('Lien invalide ou expiré : ' + e.message);
    show('view-home');
  }
}
