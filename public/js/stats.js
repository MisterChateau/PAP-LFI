/**
 * PAP-LFI — Onglet RÉSULTATS : statistiques, graphiques, horaires, export, purge.
 *
 * Deux niveaux d'accès :
 *  - participant        → compteurs agrégés (aucune adresse, pas de CSV) ;
 *  - animateur / GA     → détail complet, répartition par adresse, CSV, purge.
 *
 * Les graphiques sont en SVG pur : aucune dépendance externe, donc fonctionnent
 * hors-ligne et ne chargent aucun script tiers.
 */

/** Compteurs d'interaction à zéro (clés = valeurs stockées en base). */
function emptyCounts() {
  return { 'porte-fermee': 0, 'neutre': 0, 'refus': 0, 'soutien': 0 };
}

/**
 * Charge les données de compilation selon le rôle et met à jour l'écran.
 */
async function loadCompil() {
  if (!state.actionId || (!state.cipherKey && !state.token)) return;

  const statsEl = document.getElementById('compilStats');
  const chartsEl = document.getElementById('compilCharts');
  statsEl.innerHTML = '<p class="muted">Chargement...</p>';
  if (chartsEl) chartsEl.innerHTML = '';

  try {
    const data = isViewerRole() ? await fetchCompilationDetail() : await fetchCompilationSummary();

    renderCompilationSummary(statsEl, data);
    renderCharts(data.total, data.counts, data.electoralCounts, data.actionName);
    renderHours();

    if (isViewerRole()) renderAddressList(data.doors);
  } catch (e) {
    statsEl.innerHTML = `<div class="status error">Erreur : ${esc(e.message)}${e.message.includes('incorrecte') ? ' — vérifiez la clé.' : ''}</div>`;
  }
}

/**
 * Vue animateur/GA : export complet, détail par porte.
 * @returns {Promise<{total:number,counts:Object,contacts:number,electoralCounts:Object,doors:Object[],actionName:string}>}
 */
async function fetchCompilationDetail() {
  const res = await apiExport();
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Erreur');

  const doors = data.doors || [];
  const counts = emptyCounts();
  const electoralCounts = emptyElectoralCounts();
  let contacts = 0;

  doors.forEach((door) => {
    const key = normInteraction(door.interaction);
    if (counts[key] !== undefined) counts[key]++;
    if (door.contact === true) contacts++;
    // La situation électorale n'est renseignée que sur les portes ouvertes.
    if (key !== 'porte-fermee' && door.electoral && electoralCounts[door.electoral] !== undefined) {
      electoralCounts[door.electoral]++;
    }
  });

  lastCompilDoors = doors; // pour l'export CSV complet
  state.hourBuckets = slotBucketsFromDoors(doors);

  return {
    total: typeof data.total === 'number' ? data.total : doors.length,
    counts,
    contacts,
    electoralCounts,
    doors,
    actionName: (data.action && data.action.name) || state.actionName || 'Action'
  };
}

/**
 * Vue participant : uniquement des compteurs agrégés (le serveur ne renvoie
 * ni adresse ni détail nominatif).
 */
async function fetchCompilationSummary() {
  const summary = await apiSummary();
  state.hourBuckets = slotBucketsFromServer(summary.creneaux15);

  return {
    total: summary.total || 0,
    contacts: summary.contacts || 0,
    counts: {
      'porte-fermee': summary.porteFermee || 0,
      neutre: (summary.neutre != null ? summary.neutre : summary.indecis) || 0,
      refus: summary.refus || 0,
      soutien: summary.soutien || 0
    },
    electoralCounts: Object.assign(emptyElectoralCounts(), summary.electoral || {}),
    doors: [],
    actionName: state.actionName || 'Action'
  };
}

/**
 * Affiche le trio « façon Canvass » : portes toquées / ouvertes / contacts.
 * @param {HTMLElement} el
 * @param {{total:number,counts:Object,contacts:number,actionName:string}} data
 */
function renderCompilationSummary(el, data) {
  const { total, counts, contacts, actionName } = data;
  // Porte ouverte = quelqu'un a répondu (neutre + refus + soutien).
  const ouvertes = counts.neutre + counts.refus + counts.soutien;
  const fermees = Math.max(0, total - ouvertes);
  const pct = (n) => (total ? Math.round((n / total) * 100) : 0);
  const mini = (icon, value, label) =>
    `<div class="stat-mini"><div class="mini-big">${icon} ${value}</div><div class="mini-label">${label}</div></div>`;

  el.innerHTML = `
    <div class="stats-box">
      <div class="label">${esc(actionName)}</div>
      <div class="big">${total}</div>
      <div class="label">portes toquées</div>
    </div>
    <div class="stat-row">
      ${mini('🔓', ouvertes, 'portes ouvertes · ' + pct(ouvertes) + '%')}
      ${mini('📇', contacts, 'contacts pris · ' + pct(contacts) + '%')}
    </div>
    <p class="muted" style="font-size:.84rem;margin:6px 0 0">dont ${fermees} portes fermées (${pct(fermees)} %)</p>`;

  if (total > 0) {
    let chips = '<div class="chip-row">';
    ['neutre', 'refus', 'soutien'].forEach((key) => {
      chips += `<span class="chip">${interLabel(key)} : ${counts[key]} <span class="muted">(${pct(counts[key])}%)</span></span> `;
    });
    chips += '</div>';
    el.innerHTML += chips;
  }
}

/**
 * Répartition par adresse (animateur/GA) : regroupe les portes par rue + numéro.
 * @param {Object[]} doors
 */
function renderAddressList(doors) {
  const groups = new Map();

  doors.forEach((door) => {
    const addr = parseAddr(door.building);
    // Clé insensible aux accents/majuscules : « Jean Jaures » = « Jean Jaurès ».
    const key = normalizeKey(addr.street) + '|' + addr.numRaw;
    let group = groups.get(key);

    if (!group) {
      group = {
        street: addr.street,
        num: addr.num,
        numRaw: addr.numRaw,
        total: 0,
        'porte-fermee': 0,
        neutre: 0,
        refus: 0,
        soutien: 0,
        contacts: 0
      };
      groups.set(key, group);
    }

    group.total++;
    const interaction = normInteraction(door.interaction);
    if (group[interaction] !== undefined) group[interaction]++;
    if (door.contact === true) group.contacts++;
  });

  const sorted = [...groups.values()].sort((a, b) => {
    const cmp = a.street.localeCompare(b.street, 'fr', { sensitivity: 'base' });
    return cmp !== 0 ? cmp : a.num - b.num;
  });

  const listEl = document.getElementById('addrList');
  if (!listEl) return;
  listEl.innerHTML = '';

  sorted.forEach((group) => {
    const ouvertes = group.neutre + group.refus + group.soutien;
    const fermees = Math.max(0, group.total - ouvertes);
    const rate = group.total ? Math.round((ouvertes / group.total) * 100) : 0;
    const address = group.numRaw ? `${group.numRaw} ${group.street}` : group.street;

    const metric = (label, value, className) =>
      `<div class="am ${className}${value === 0 ? ' is-zero' : ''}">
        <span class="am-label">${label}</span>
        <span class="am-value">${value}</span>
      </div>`;

    const el = document.createElement('div');
    el.className = 'addr-card';
    el.innerHTML =
      `<div class="addr-head"><b>${esc(address)}</b><span class="addr-total">${group.total} porte${group.total > 1 ? 's' : ''} · ${rate} % ouvertes</span></div>` +
      `<div class="addr-bar"><span style="width:${rate}%"></span></div>` +
      `<div class="addr-metrics">` +
      metric('Ouvertes', ouvertes, 'am-open') +
      metric('Fermées', fermees, 'am-closed') +
      metric('Favorables', group.soutien, 'am-fav') +
      metric('Neutres', group.neutre, 'am-neu') +
      metric('Hostiles', group.refus, 'am-hos') +
      `</div>` +
      (group.contacts ? `<div class="addr-foot">📇 ${group.contacts} contact${group.contacts > 1 ? 's' : ''} pris</div>` : '');
    listEl.appendChild(el);
  });
}

// ---------------------------------------------------------------------------
// Horaires : taux d'ouverture par créneau (1h / 30 min / 15 min)
// ---------------------------------------------------------------------------

/**
 * Agrège les portes en créneaux de 15 minutes.
 * @param {Object[]} doors
 * @returns {Map<number,{total:number,open:number}>}
 */
function slotBucketsFromDoors(doors) {
  const buckets = new Map();
  (doors || []).forEach((door) => {
    if (!door.createdAt) return;
    const date = new Date(door.createdAt);
    const start = Math.floor((date.getHours() * 60 + date.getMinutes()) / 15) * 15;
    const bucket = buckets.get(start) || { total: 0, open: 0 };
    bucket.total++;
    if (normInteraction(door.interaction) !== 'porte-fermee') bucket.open++;
    buckets.set(start, bucket);
  });
  return buckets;
}

/**
 * Convertit les créneaux renvoyés par /summary en Map.
 * @param {{slot:number,total:number,ouvertes:number}[]} list
 * @returns {Map<number,{total:number,open:number}>}
 */
function slotBucketsFromServer(list) {
  const buckets = new Map();
  (list || []).forEach((entry) => buckets.set(entry.slot, { total: entry.total, open: entry.ouvertes }));
  return buckets;
}

/**
 * Change la granularité du graphique horaire.
 * @param {60|30|15} minutes
 */
function setHoursSlot(minutes) {
  hoursSlot = minutes;
  document.querySelectorAll('.slot-btn').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.slot) === minutes);
  });
  renderHours();
}

/** Affiche le meilleur créneau et les barres horaires (animateur/GA uniquement). */
function renderHours() {
  const card = document.getElementById('hoursCard');
  const barsEl = document.getElementById('hoursBars');
  const bestEl = document.getElementById('bestSlot');
  if (!card) return;

  if (!isViewerRole()) {
    card.classList.add('hidden');
    return;
  }
  const raw = state.hourBuckets || new Map();
  if (!raw.size) {
    card.classList.add('hidden');
    return;
  }

  card.classList.remove('hidden');
  barsEl.innerHTML = '';
  bestEl.textContent = '';

  // Agrège les buckets de 15 min vers le créneau choisi.
  const buckets = new Map();
  [...raw.entries()].forEach(([start, bucket]) => {
    const slotStart = Math.floor(start / hoursSlot) * hoursSlot;
    const acc = buckets.get(slotStart) || { total: 0, open: 0 };
    acc.total += bucket.total;
    acc.open += bucket.open;
    buckets.set(slotStart, acc);
  });

  const rows = [...buckets.entries()]
    .map(([start, bucket]) => ({
      start,
      total: bucket.total,
      open: bucket.open,
      rate: Math.round((bucket.open / bucket.total) * 100)
    }))
    .sort((a, b) => a.start - b.start);

  if (!rows.length) {
    card.classList.add('hidden');
    return;
  }

  const eligible = rows.filter((row) => row.total >= 2);
  const best = eligible.length
    ? eligible.reduce((a, b) => (b.rate > a.rate || (b.rate === a.rate && b.total > a.total) ? b : a))
    : null;

  if (best) {
    bestEl.innerHTML = `Meilleur créneau : <b>${fmtSlot(best.start)}–${fmtSlot(best.start + hoursSlot)}</b> — ${best.rate}% d'ouverture (sur ${best.total} portes).`;
  } else {
    bestEl.innerHTML = '<span class="muted">Pas encore assez de portes par créneau pour conclure.</span>';
  }

  rows.forEach((row) => {
    const col = document.createElement('div');
    col.className = 'hour-col' + (best && row.start === best.start ? ' best' : '');
    col.innerHTML =
      `<div class="hour-rate">${row.rate}%</div>` +
      `<div class="hour-bar" style="height:${Math.max(2, Math.round(row.rate * 1.1))}px"></div>` +
      `<div class="hour-time">${fmtSlot(row.start)}</div>`;
    barsEl.appendChild(col);
  });
}

// ---------------------------------------------------------------------------
// Graphiques SVG
// ---------------------------------------------------------------------------

/**
 * Construit un donut SVG + sa légende.
 * @param {{label:string,value:number,color:string}[]} entries
 * @param {number|string} centerValue
 * @param {string} centerLabel
 * @returns {string} HTML
 */
function donutSvg(entries, centerValue, centerLabel) {
  const radius = 70;
  const center = 90;
  const circumference = 2 * Math.PI * radius;
  const base = entries.reduce((sum, entry) => sum + entry.value, 0);

  let offset = 0;
  let slices = '';
  let legend = '';

  entries.forEach((entry) => {
    if (!entry.value) return;
    const fraction = entry.value / base;
    const length = fraction * circumference;
    slices += `<circle r="${radius}" cx="${center}" cy="${center}" fill="none" stroke="${entry.color}" stroke-width="28"
      stroke-dasharray="${length} ${circumference - length}" stroke-dashoffset="${-offset}"
      transform="rotate(-90 ${center} ${center})"></circle>`;
    legend += `<div class="lg-item"><span class="lg-dot" style="background:${entry.color}"></span>${esc(entry.label)} <b>${entry.value}</b> <span class="muted">(${Math.round(fraction * 100)}%)</span></div>`;
    offset += length;
  });

  return `<div class="donut-wrap">
      <svg viewBox="0 0 ${center * 2} ${center * 2}" width="180" height="180">
        <circle r="${radius}" cx="${center}" cy="${center}" fill="none" stroke="#eee" stroke-width="28"></circle>
        ${slices}
        <text x="${center}" y="${center - 4}" text-anchor="middle" font-size="22" font-weight="700" fill="#101014">${centerValue}</text>
        <text x="${center}" y="${center + 14}" text-anchor="middle" font-size="10" fill="#8a857c">${centerLabel}</text>
      </svg>
      <div class="lg">${legend}</div>
    </div>`;
}

/**
 * Dessine les 4 blocs graphiques de l'onglet Résultats.
 * @param {number} total
 * @param {Object} counts
 * @param {Object} electoralCounts
 * @param {string} actionName
 */
function renderCharts(total, counts, electoralCounts, actionName) {
  const wrap = document.getElementById('compilCharts');
  if (!wrap) return;
  if (!total) {
    wrap.innerHTML = '';
    return;
  }

  const ouvertes = counts.neutre + counts.refus + counts.soutien;
  const fermees = Math.max(0, total - ouvertes);

  const chartDoor = `
    <div class="chart-card">
      <div class="chart-title">🚪 Répartition ouvertes / fermées</div>
      ${donutSvg(
        [
          { label: 'Porte ouverte', value: ouvertes, color: '#2E8B57' },
          { label: 'Portes fermées', value: fermees, color: '#B3000C' }
        ],
        total,
        'portes'
      )}
    </div>`;

  // Le niveau de soutien ne se calcule que sur les portes ouvertes.
  let chartSupport = '';
  if (ouvertes > 0) {
    chartSupport = `
      <div class="chart-card">
        <div class="chart-title">❤️ Niveau de soutien</div>
        <p class="muted" style="font-size:.76rem;margin:-6px 0 10px">Sur les ${ouvertes} portes ouvertes uniquement (les portes fermées ne sont pas comptées).</p>
        ${donutSvg(
          [
            { label: 'Favorable', value: counts.soutien, color: '#2E8B57' },
            { label: 'Neutre', value: counts.neutre, color: '#9a9a9a' },
            { label: 'Hostile', value: counts.refus, color: '#E1000F' }
          ],
          ouvertes,
          ouvertes > 1 ? 'ouvertes' : 'ouverte'
        )}
      </div>`;
  }

  const chartElectoral = buildElectoralChart(electoralCounts);
  const chartBars = buildCategoryBars(counts);

  wrap.innerHTML = chartDoor + chartSupport + chartElectoral + chartBars;
}

/**
 * Camembert de la situation électorale (portes ouvertes renseignées).
 * @param {Object} electoralCounts
 * @returns {string}
 */
function buildElectoralChart(electoralCounts) {
  const sum = ELECTORAL_STATES.reduce((acc, entry) => acc + (electoralCounts[entry.id] || 0), 0);
  if (sum === 0) return '';

  return `
    <div class="chart-card">
      <div class="chart-title">🗳️ Situation électorale</div>
      <p class="muted" style="font-size:.76rem;margin:-6px 0 10px">Sur les ${sum} portes ouvertes renseignées uniquement.</p>
      ${donutSvg(
        ELECTORAL_STATES.map((entry) => ({
          label: entry.label,
          value: electoralCounts[entry.id] || 0,
          color: entry.color
        })),
        sum,
        'ouvertes'
      )}
    </div>`;
}

/**
 * Barres horizontales : volume par catégorie d'interaction.
 * @param {Object} counts
 * @returns {string}
 */
function buildCategoryBars(counts) {
  const order = ['soutien', 'neutre', 'refus', 'porte-fermee'];
  const max = Math.max(1, ...order.map((key) => counts[key] || 0));

  const bars = order
    .map((key) => {
      const value = counts[key] || 0;
      const label = interLabel(key);
      return `<div class="bar-row">
        <div class="bar-label">${esc(label)}</div>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.round((value / max) * 100)}%;background:${CHART_COLORS[key] || '#888'}"></div></div>
        <div class="bar-val">${value}</div>
      </div>`;
    })
    .join('');

  return `
    <div class="chart-card">
      <div class="chart-title">📊 Nombre de portes par catégorie</div>
      <div class="bars">${bars}</div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Export CSV et purge RGPD
// ---------------------------------------------------------------------------

/**
 * Exporte toutes les portes chargées en CSV (séparateur « ; », BOM UTF-8 pour Excel).
 * Le CSV est reconstruit depuis les données, jamais depuis le tableau affiché.
 */
function exportCsv() {
  const rows = lastCompilDoors || [];
  const csvCell = (value) => '"' + String(value == null ? '' : value).replace(/"/g, '""') + '"';

  let csv = 'Rue;N°;Interaction;Contact;Note;Heure\n';
  rows.forEach((door) => {
    const addr = parseAddr(door.building);
    const time = door.createdAt
      ? new Date(door.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
      : '';
    csv +=
      [addr.street, addr.numRaw, interLabel(door.interaction), door.contact === true ? 'Oui' : 'Non', door.details, time]
        .map(csvCell)
        .join(';') + '\n';
  });

  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'pap-lfi-compilation.csv';
  link.click();
}

/**
 * Supprime toutes les portes de l'action (droit à l'effacement RGPD).
 * Double confirmation explicite, car l'opération est irréversible.
 */
async function purgeData() {
  if (!state.actionId || !state.cipherKey) return;

  const first = confirm(
    '⚠️ Supprimer TOUTES les portes toquées pour cette action ?\n\nCette action est irréversible : les adresses et interactions saisies seront définitivement effacées.'
  );
  if (!first) return;

  const second = confirm(
    '❌ Êtes-vous VRAIMENT sûr ?\n\nIl n\'existe aucun moyen de récupérer ces données une fois supprimées. Les équipes devront ressaisir depuis zéro.'
  );
  if (!second) return;

  try {
    await apiPurge();
    await loadCompil();
    await updateCounter();
    writeQueue([]); // purge de la file locale (les autres appareils se videront à leur tour)
    showStatus('success', '✅ Toutes les données ont été supprimées.');
  } catch (e) {
    showStatus('error', 'Erreur : ' + e.message);
  }
}
