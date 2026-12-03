/**
 * Keepalive Supabase — campagne de test hebdomadaire PAP-LFI (PROD).
 *
 * But : générer une activité réelle en base (écriture + lecture + suppression)
 * pour éviter la mise en pause automatique des projets Supabase gratuits
 * après ~7 jours d'inactivité.
 *
 * Déroulé :
 *   1. crée une action de test
 *   2. récupère la clé via le lien participant
 *   3. écrit une porte de test
 *   4. lit l'export (vérifie le déchiffrement)
 *   5. purge les portes
 *
 * L'action de test reste ensuite supprimée automatiquement par la purge RGPD
 * (rétention 30 jours) — aucune donnée personnelle n'est utilisée.
 */
const BASE = process.env.PAP_BASE || 'https://pap-lfi.onrender.com';

function ok(name, cond, detail = '') {
  console.log(`${cond ? '✅' : '❌'} ${name}${detail ? ' — ' + detail : ''}`);
  return cond;
}

(async () => {
  const startedAt = new Date().toISOString();
  let actionId = null, key = null;

  // 1) Création de l'action de test
  const cr = await fetch(BASE + '/api/actions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Keepalive Supabase — test automatique' }),
  });
  const cj = await cr.json();
  if (!ok('Création action', cr.status === 201, `HTTP ${cr.status}`)) process.exit(2);
  actionId = cj.id;

  // 2) Récupération de la clé maître
  const lk = await fetch(BASE + '/api/link/' + encodeURIComponent(cj.token));
  const lj = await lk.json();
  key = lj.key;
  if (!ok('Récupération clé', !!key)) process.exit(3);

  // 3) Écriture d'une porte de test
  const door = await fetch(`${BASE}/api/actions/${actionId}/doors`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      cipherKey: key,
      building: '1 rue du Test',
      floor: '0',
      doorNumber: 'keepalive',
      interaction: 'sympa',
      details: 'Écriture automatique de maintien en activité — aucune donnée réelle.',
    }),
  });
  if (!ok('Écriture porte', door.status === 201, `HTTP ${door.status}`)) process.exit(4);

  // 4) Lecture (export déchiffré)
  const exp = await fetch(`${BASE}/api/actions/${actionId}/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ masterKey: key }),
  });
  const ej = await exp.json();
  if (!ok('Lecture export', exp.status === 200 && ej.total >= 1, `total=${ej.total}`)) process.exit(5);

  // 5) Purge des données de test
  const pg = await fetch(`${BASE}/api/actions/${actionId}/purge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ masterKey: key }),
  });
  if (!ok('Purge portes', pg.status === 200, `HTTP ${pg.status}`)) process.exit(6);

  console.log(JSON.stringify({
    status: 'ok',
    base: BASE,
    actionId,
    doorsRead: ej.total,
    startedAt,
    finishedAt: new Date().toISOString(),
  }));
})().catch((e) => {
  console.error('❌ ERREUR keepalive:', e.message);
  process.exit(1);
});
