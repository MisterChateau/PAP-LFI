/**
 * PAP-LFI — Onglet SAISIE : formulaire terrain, compteur et GPS.
 *
 * Parcours d'une porte :
 *   1. adresse (n° + rue, GPS facultatif) ;
 *   2. porte ouverte / fermée ;
 *   3. si ouverte : niveau de soutien + situation électorale ;
 *   4. prise de contact (bouton indépendant) + note ;
 *   5. enregistrement → file locale (offline-first) puis envoi réseau.
 */

/**
 * Charge l'action ouverte : barre du haut, formulaire, compteur, file offline.
 * Appelée par openToken() (views.js).
 */
async function loadAction() {
  document.getElementById('action-bar').classList.remove('hidden');
  document.body.classList.add('has-action');
  show('view-action');
  showTab(state.role === 'participant' ? 'saisie' : 'compil');

  try {
    const res = await apiExport();
    if (res.ok) {
      const data = await res.json();
      state.actionName = data.action.name;
      document.getElementById('actionBarName').innerHTML =
        '<span class="dot">●</span> ' + esc(data.action.name);
    }
  } catch (e) {
    /* le nom reste « Action en cours » si l'export échoue */
  }

  state.selectedDoor = null;
  state.selectedSupport = null;
  state.electoral = 'non-aborde';
  const electoralEl = document.getElementById('electoral');
  if (electoralEl) electoralEl.value = 'non-aborde';
  resetContact();

  // 📌 On ne vide PAS la rue : elle est restaurée depuis la dernière saisie
  // (un rechargement de la PWA ne doit pas faire perdre l'adresse en cours).
  document.getElementById('details').value = '';
  restoreLastAddress();

  hideStatus();
  renderInteractions();
  updateCounter();
  updateSyncBadge();
  applyRole();
  maybeAutoGps();

  // 🔌 Au retour sur l'appli : on vide ce qui restait en attente d'une session précédente.
  if (navigator.onLine) flushQueue();
}

// ---------------------------------------------------------------------------
// Formulaire : états de la porte
// ---------------------------------------------------------------------------

/** (Re)dessine les pastilles « porte ouverte / fermée » et « niveau de soutien ». */
function renderInteractions() {
  const doorBox = document.getElementById('doorBox');
  doorBox.innerHTML = '';

  DOOR_STATES.forEach((door) => {
    const el = document.createElement('div');
    el.className = 'interaction' + (state.selectedDoor === door.id ? ' selected' : '');
    el.textContent = door.label;
    el.onclick = () => {
      state.selectedDoor = door.id;
      state.selectedSupport = null; // on repose la question du soutien
      renderInteractions();
    };
    doorBox.appendChild(el);
  });

  const step = document.getElementById('supportStep');
  const supportBox = document.getElementById('supportBox');
  const isOpen = state.selectedDoor === 'porte-ouverte';
  supportBox.innerHTML = '';
  step.classList.toggle('hidden', !isOpen);

  if (isOpen) {
    SUPPORTS.forEach((support) => {
      const el = document.createElement('div');
      el.className = 'interaction' + (state.selectedSupport === support.id ? ' selected' : '');
      el.textContent = support.label;
      el.onclick = () => {
        state.selectedSupport = support.id;
        renderInteractions();
      };
      supportBox.appendChild(el);
    });
  }
}

// ---------------------------------------------------------------------------
// Prise de contact (Action Populaire)
// ---------------------------------------------------------------------------

/** Met à jour l'apparence du bouton « prise de contact » (coché ou non). */
function renderContactBtn() {
  const btn = document.getElementById('contactBtn');
  if (!btn) return;
  const on = state.contactClicked === true;
  btn.classList.toggle('done', on);
  btn.innerHTML = on ? '✅ Contact pris · appuyer pour annuler' : '📇 Prise de contact';
}

/**
 * 1er clic : ouvre le formulaire Action Populaire et coche « contact pris ».
 * 2e clic : annule la coche sans ouvrir de page (rattrapage d'un misclick).
 * @param {MouseEvent} event
 * @returns {boolean} false pour empêcher la navigation au 2e clic
 */
function onContactClick(event) {
  if (state.contactClicked === true) {
    event.preventDefault();
    state.contactClicked = false;
    renderContactBtn();
    return false;
  }
  state.contactClicked = true;
  renderContactBtn();
  return true;
}

/** Remet la prise de contact à zéro (nouvelle porte). */
function resetContact() {
  state.contactClicked = false;
  renderContactBtn();
}

// ---------------------------------------------------------------------------
// Compteur de portes
// ---------------------------------------------------------------------------

/** Recharge le total serveur et redessine le compteur. */
async function updateCounter() {
  if (!state.actionId || (!state.cipherKey && !state.token)) return;
  const total = await fetchServerTotal();
  if (total != null) state.serverTotal = total;
  renderCounter();
}

/** Rafraîchit uniquement le total serveur (appelé au clic sur le compteur). */
async function refreshServerTotal() {
  if (!state.actionId || (!state.cipherKey && !state.token)) return;
  const total = await fetchServerTotal();
  if (total != null) {
    state.serverTotal = total;
    renderCounter();
  }
}

/**
 * ⚡ Compteur optimiste : total confirmé serveur + portes encore en file locale.
 * Un militant qui vient de saisir doit voir le compteur s'incrémenter immédiatement,
 * même hors-ligne — sinon il croit que sa saisie est perdue.
 */
function renderCounter() {
  const el = document.getElementById('counter');
  if (!el || !state.actionId) return;
  const pending = readQueue().length;
  const total = (state.serverTotal || 0) + pending;
  el.innerHTML =
    `<div class="nums"><span>${total}</span></div>` +
    `<div class="label">portes toquées${pending > 0 ? ' · ' + pending + ' en attente' : ''}</div>`;
  const pct = Math.min(100, Math.round((total / PROGRESS_TARGET) * 100));
  document.getElementById('progressFill').style.width = (total === 0 ? 0 : pct) + '%';
}

// ---------------------------------------------------------------------------
// GPS (facultatif) — reverse-geocoding via la BAN
// ---------------------------------------------------------------------------
// Service officiel français, gratuit et sans clé. Aucune coordonnée n'est
// stockée : seul le texte corrigé par le militant est enregistré. Jamais bloquant.

/**
 * Pré-remplit la rue en silence, uniquement si l'autorisation GPS est DÉJÀ
 * accordée (aucun prompt automatique) et qu'aucune adresse n'est en cours.
 */
function maybeAutoGps() {
  if (state.role !== 'participant') return;
  if (!('geolocation' in navigator) || !navigator.permissions) return;
  const streetEl = document.getElementById('street');
  if (!streetEl || streetEl.value.trim()) return;
  if (loadLastAddress()) return; // une adresse mémorisée ne doit pas être écrasée
  try {
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((permission) => {
        if (permission.state === 'granted') fillFromGPS();
      })
      .catch(() => {});
  } catch (e) {
    /* API Permissions non supportée */
  }
}

/** Bouton 📍 : remplit n° + rue depuis la position courante. */
async function fillFromGPS() {
  const btn = document.getElementById('gpsBtn');
  const streetEl = document.getElementById('street');
  const numEl = document.getElementById('streetNumber');

  if (streetEl.value.trim() && !confirm('Remplacer la rue déjà saisie par la position GPS ?')) return;
  if (!('geolocation' in navigator)) {
    showStatus('error', 'Géolocalisation non supportée. Saisissez la rue à la main.');
    return;
  }

  btn.disabled = true;
  const fail = (msg) => {
    showStatus('error', msg);
    btn.disabled = false;
  };

  navigator.geolocation.getCurrentPosition(
    async (position) => {
      try {
        const { latitude: lat, longitude: lon } = position.coords;
        // Timeout court : service tiers optionnel → ne jamais faire attendre longtemps.
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6000);
        let data;
        try {
          const res = await fetch(`https://api-adresse.data.gouv.fr/reverse/?lat=${lat}&lon=${lon}`, {
            headers: { Accept: 'application/json' },
            signal: controller.signal
          });
          data = await res.json();
        } finally {
          clearTimeout(timer);
        }

        const feature = (data.features || [])[0];
        const props = (feature && feature.properties) || {};
        const num = props.housenumber || '';
        const street = props.street || props.name || '';
        const city = props.city || '';

        if (!street) return fail('Rue introuvable au point GPS. Saisissez-la à la main.');
        streetEl.value = city ? `${street} (${city})` : street;
        if (num) numEl.value = num;
        showStatus('success', `📍 Adresse pré-remplie${num ? '' : ' (n° à compléter)'}.`);
      } catch (e) {
        fail('GPS indisponible. Saisissez la rue à la main.');
      } finally {
        btn.disabled = false;
      }
    },
    (err) => {
      fail(
        err.code === 1
          ? 'Position refusée. Saisissez la rue à la main.'
          : 'Position indisponible. Saisissez la rue à la main.'
      );
    },
    { enableHighAccuracy: false, timeout: 6000, maximumAge: 120000 }
  );
}

// ---------------------------------------------------------------------------
// Enregistrement d'une porte
// ---------------------------------------------------------------------------

/** Valide le formulaire, met la porte en file locale et déclenche l'envoi. */
async function submitDoor() {
  const contact = state.contactClicked === true;
  const streetNumber = document.getElementById('streetNumber').value.trim();
  const street = document.getElementById('street').value.trim();
  const details = document.getElementById('details').value.trim();

  // Une porte fermée n'a pas de niveau de soutien : l'interaction est directe.
  const interaction = state.selectedDoor === 'porte-fermee' ? 'porte-fermee' : state.selectedSupport;

  if (!streetNumber) return showStatus('error', 'Le N° de rue est obligatoire.');
  if (!street) return showStatus('error', 'La rue est obligatoire.');
  if (!state.selectedDoor) return showStatus('error', 'Indiquez si la porte était ouverte ou fermée.');
  if (!interaction) return showStatus('error', 'Précisez le niveau de soutien.');

  // Le champ historique `building` reste la colonne d'adresse en base,
  // au format uniforme « <n°> <rue> » (regroupement par numéro de rue).
  const building = `${streetNumber} ${street}`;
  const electoral =
    state.selectedDoor === 'porte-ouverte'
      ? (document.getElementById('electoral') || {}).value || 'non-aborde'
      : null;

  const payload = {
    actionId: state.actionId,
    cipherKey: state.cipherKey,
    teamCode: null,
    building,
    floor: '',
    doorNumber: '',
    interaction,
    details,
    contact,
    electoral
  };

  // 🔌 Offline-first : écriture locale d'abord, réseau ensuite.
  enqueueDoor(payload);
  saveLastAddress();
  clearFormKeepStreet();

  if (navigator.onLine) {
    showStatus('success', '✅ Porte toquée enregistrée !');
    flushQueue();
  } else {
    showStatus('success', '📥 Hors-ligne : porte sauvegardée, envoi dès le retour du réseau.');
  }
}

/**
 * Vide la porte et les détails, mais GARDE l'adresse : on enchaîne souvent
 * plusieurs portes dans le même immeuble.
 */
function clearFormKeepStreet() {
  document.getElementById('details').value = '';
  state.selectedDoor = null;
  state.selectedSupport = null;
  state.electoral = 'non-aborde';
  const electoralEl = document.getElementById('electoral');
  if (electoralEl) electoralEl.value = 'non-aborde';
  renderInteractions();
  resetContact();
}
