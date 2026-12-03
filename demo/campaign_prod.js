/**
 * Campagne de test PROD — pap-lfi.onrender.com
 *
 * Vérifie le déploiement réel : coquille PWA (modules /js/*.js + polices),
 * en-têtes de sécurité, API complète, contrôles d'accès, robustesse en écriture
 * (>100 portes), concurrence, export déchiffré, comptage du summary.
 *
 * ⚠️ Crée une action de test et y écrit ~150 portes, puis purge ces portes.
 *    L'action vide (sans données) reste en base et sera supprimée par la purge
 *    RGPD à 30 jours.
 *
 * Lancement : node demo/campaign_prod.js
 */

const BASE = process.env.PAP_BASE || 'https://pap-lfi.onrender.com';
const ACTION_NAME = 'Campagne test auto ' + new Date().toISOString().slice(0, 16).replace('T', ' ');

const results = [];
function ok(name, cond, detail = '') {
  results.push({ name, pass: !!cond, detail });
  console.log(`${cond ? '✅' : '❌'} ${name}${detail ? ' — ' + detail : ''}`);
}

async function api(path, options) {
  const res = await fetch(BASE + path, options);
  let json = null;
  try { json = await res.json(); } catch (e) { /* pas de JSON */ }
  return { status: res.status, json, headers: res.headers };
}

function post(path, body) {
  return api(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

(async () => {
  console.log('=== CAMPAGNE DE TEST PROD —', BASE, '===\n');

  // ---------------------------------------------------------------- 1. Front
  console.log('--- 1. Coquille PWA ---');
  const home = await fetch(BASE + '/');
  const html = await home.text();
  ok('GET / → 200', home.status === 200, `status ${home.status}`);
  ok('HTML sans JS inline volumineux', !html.includes('function flushQueue'), 'modules externes');
  ok('Les 11 modules sont référencés', (html.match(/\/js\/[a-z]+\.js/g) || []).length === 11);
  ok('Polices auto-hébergées (aucun Google Fonts)', !html.includes('fonts.googleapis.com') && html.includes('/fonts/anton-400-latin.woff2'));

  for (const asset of ['/js/config.js', '/js/state.js', '/js/utils.js', '/js/storage.js', '/js/api.js',
    '/js/views.js', '/js/saisie.js', '/js/stats.js', '/js/pwa.js', '/js/app.js',
    '/fonts/anton-400-latin.woff2', '/fonts/inter-400_900-latin.woff2', '/manifest.webmanifest', '/sw.js']) {
    const res = await fetch(BASE + asset);
    ok(`Asset ${asset} → 200`, res.status === 200, `status ${res.status}`);
  }

  const swText = await (await fetch(BASE + '/sw.js')).text();
  ok('sw.js versionné + polices en cache', /CACHE_VERSION = 'v20/.test(swText) && swText.includes('/fonts/'));

  const indexHeaders = home.headers;
  ok('HTML en no-store', /no-store/.test(indexHeaders.get('cache-control') || ''), indexHeaders.get('cache-control'));
  ok('CSP présente', !!indexHeaders.get('content-security-policy'));
  ok('Referrer-Policy no-referrer', indexHeaders.get('referrer-policy') === 'no-referrer', indexHeaders.get('referrer-policy'));
  ok('X-Content-Type-Options nosniff', indexHeaders.get('x-content-type-options') === 'nosniff');
  ok('X-Powered-By masqué', !indexHeaders.get('x-powered-by'));

  // ------------------------------------------------------------- 2. Sécurité
  console.log('\n--- 2. Sécurité ---');
  const dbg = await fetch(BASE + '/api/debug/ip');
  ok('debug/ip masqué (404)', dbg.status === 404, `status ${dbg.status}`);
  const badUuid = await post('/api/actions/pas-un-uuid/summary', { masterKey: 'x' });
  ok('UUID invalide → 400', badUuid.status === 400, `status ${badUuid.status}`);
  const noKey = await post('/api/actions/00000000-0000-0000-0000-000000000000/export', {});
  // Action inconnue → 404 avant même de vérifier les identifiants (pas de fuite d'existence).
  ok('Export action inconnue → 404', noKey.status === 404, `status ${noKey.status}`);
  const unknown = await post('/api/actions/00000000-0000-0000-0000-000000000000/summary', { masterKey: 'x' });
  ok('Action inconnue → 404', unknown.status === 404, `status ${unknown.status}`);

  // ------------------------------------------------------------ 3. Création
  console.log('\n--- 3. Création et liens ---');
  const created = await post('/api/actions', { name: ACTION_NAME });
  ok('POST /api/actions → 201', created.status === 201, `status ${created.status}`);
  if (created.status !== 201) return report();
  const { id, shortCode, animatorShortCode, gaShortCode } = created.json;
  ok('id UUID valide', /^[0-9a-f-]{36}$/i.test(id));
  ok('3 codes courts générés', !!shortCode && !!animatorShortCode && !!gaShortCode, `${shortCode} / ${animatorShortCode} / ${gaShortCode}`);

  const link = await api('/api/link/' + shortCode);
  const key = link.json && link.json.key;
  ok('Lien participant → 200 + clé maître', link.status === 200 && !!key, key ? key.length + ' car' : '');
  const linkAnim = await api('/api/link/' + animatorShortCode);
  ok('Lien animateur → rôle animator sans clé', linkAnim.status === 200 && linkAnim.json.role === 'animator' && linkAnim.json.key === null);
  const linkGa = await api('/api/link/' + gaShortCode);
  ok('Lien GA → rôle ga', linkGa.status === 200 && linkGa.json.role === 'ga');
  const linkBad = await api('/api/link/ZZZZZZZZZZ');
  ok('Code inconnu → 400', linkBad.status === 400);

  // ------------------------------------------------------------- 4. Écriture
  console.log('\n--- 4. Écriture des portes ---');
  const first = await post(`/api/actions/${id}/doors`, {
    cipherKey: key, building: '12 rue de la Paix', interaction: 'soutien', details: 'test', contact: true, electoral: 'inscrit-idf'
  });
  ok('POST /doors → 201', first.status === 201, `status ${first.status}`);
  const wrongKey = await post(`/api/actions/${id}/doors`, { cipherKey: 'mauvaise-cle', building: '1 rue X', interaction: 'refus' });
  ok('Mauvaise clé → 403', wrongKey.status === 403, `status ${wrongKey.status}`);
  const noBuilding = await post(`/api/actions/${id}/doors`, { cipherKey: key, building: '' });
  ok('Adresse vide → 400', noBuilding.status === 400, `status ${noBuilding.status}`);
  const noKeyDoor = await post(`/api/actions/${id}/doors`, { building: '1 rue X' });
  ok('Porte sans clé → 400', noKeyDoor.status === 400, `status ${noKeyDoor.status}`);

  console.log('\n--- 5. Charge : 110 écritures séquentielles ---');
  const codes = {};
  const t0 = Date.now();
  for (let i = 1; i <= 110; i++) {
    const res = await post(`/api/actions/${id}/doors`, {
      cipherKey: key, building: '12 rue de la Paix', interaction: 'neutre', details: 'charge ' + i
    });
    codes[res.status] = (codes[res.status] || 0) + 1;
    if (i % 25 === 0) console.log(`  ...${i}/110 ${JSON.stringify(codes)}`);
  }
  console.log(`  110 écritures en ${((Date.now() - t0) / 1000).toFixed(1)}s → ${JSON.stringify(codes)}`);
  ok('Aucun 429 sur 110 écritures', !codes['429'], JSON.stringify(codes));
  ok('110/110 acceptées', codes['201'] === 110, `${codes['201'] || 0}/110`);

  console.log('\n--- 6. Concurrence : 40 écritures parallèles ---');
  const t1 = Date.now();
  const parallel = await Promise.all(Array.from({ length: 40 }, (_, i) =>
    post(`/api/actions/${id}/doors`, {
      cipherKey: key, building: '5 avenue des Lilas', interaction: 'refus', contact: i % 10 === 0 ? true : false
    }).then((r) => r.status).catch(() => 'ERR')
  ));
  const parOk = parallel.filter((s) => s === 201).length;
  console.log(`  40 en parallèle en ${((Date.now() - t1) / 1000).toFixed(1)}s → ${parOk}/40`);
  ok('40/40 en parallèle', parOk === 40, `${parOk}/40`);

  // --------------------------------------------------------------- 7. Lecture
  console.log('\n--- 7. Export et summary ---');
  const expected = 1 + 110 + 40;
  const exp = await post(`/api/actions/${id}/export`, { masterKey: key });
  const ej = exp.json || {};
  ok('Export masterKey → 200', exp.status === 200, `status ${exp.status}`);
  ok(`Export total = ${expected}`, ej.total === expected, `total ${ej.total}`);
  ok('Nom d’action déchiffré', ej.action && ej.action.name === ACTION_NAME, ej.action && ej.action.name);
  ok('Adresse déchiffrée', ej.doors && ej.doors[0] && ej.doors[0].building === '12 rue de la Paix');

  const expAnim = await post(`/api/actions/${id}/export`, { token: animatorShortCode });
  ok('Export via lien animateur → 200', expAnim.status === 200 && expAnim.json.total === expected, `total ${expAnim.json && expAnim.json.total}`);
  const expParticipant = await post(`/api/actions/${id}/export`, { token: shortCode });
  ok('Export via lien participant → 403', expParticipant.status === 403, `status ${expParticipant.status}`);

  const sum = await post(`/api/actions/${id}/summary`, { masterKey: key });
  const sj = sum.json || {};
  ok('Summary → 200', sum.status === 200);
  ok('Summary total cohérent', sj.total === expected, `total ${sj.total}`);
  ok('Summary : les 4 catégories sont comptées',
    sj.soutien === 1 && sj.neutre === 110 && sj.refus === 40 && sj.porteFermee === 0,
    `soutien ${sj.soutien} / neutre ${sj.neutre} / refus ${sj.refus} / fermée ${sj.porteFermee}`);
  ok('Somme des catégories = total (fix « neutre »)',
    sj.soutien + sj.neutre + sj.refus + sj.porteFermee === sj.total);
  ok('Contacts comptés', sj.contacts === 5, `contacts ${sj.contacts}`);
  ok('Situation électorale comptée', sj.electoral && sj.electoral['inscrit-idf'] === 1, JSON.stringify(sj.electoral));
  ok('Créneaux horaires présents', Array.isArray(sj.creneaux15) && sj.creneaux15.length > 0);

  const sumToken = await post(`/api/actions/${id}/summary`, { token: shortCode });
  ok('Summary via lien participant → 200 (agrégats)', sumToken.status === 200 && sumToken.json.total === expected);

  // ---------------------------------------------------------------- 8. Purge
  console.log('\n--- 8. Purge RGPD ---');
  const purgeNoKey = await post(`/api/actions/${id}/purge`, {});
  ok('Purge sans clé → 400', purgeNoKey.status === 400, `status ${purgeNoKey.status}`);
  const purge = await post(`/api/actions/${id}/purge`, { masterKey: key });
  ok('Purge avec clé maître → 200', purge.status === 200, `status ${purge.status}`);
  const after = await post(`/api/actions/${id}/summary`, { masterKey: key });
  ok('Après purge : total = 0', after.json && after.json.total === 0, `total ${after.json && after.json.total}`);

  report();

  function report() {
    const pass = results.filter((r) => r.pass).length;
    console.log(`\n=== RÉSULTAT : ${pass}/${results.length} tests OK ===`);
    const failed = results.filter((r) => !r.pass);
    if (failed.length) {
      console.log('ÉCHECS :');
      failed.forEach((f) => console.log('  ❌', f.name, f.detail));
      process.exitCode = 1;
    } else {
      console.log('🎉 TOUS LES TESTS PASSENT');
    }
  }
})();
