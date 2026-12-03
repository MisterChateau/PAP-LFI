/**
 * Test d'intégration des routes serveur, sans Supabase.
 *
 * Un faux client Supabase en mémoire est injecté dans require.cache avant de
 * charger l'application : on teste donc les vraies routes, le vrai chiffrement
 * et les vrais contrôles d'accès, sans réseau ni base.
 *
 * Lancement : node demo/test_server_modules.js
 */
process.env.APP_SECRET = 'test-secret-refactor';

const path = require('path');
const ROOT = path.join(__dirname, '..');
const crypto = require('crypto');

// --- Faux Supabase ---------------------------------------------------------
const tables = { actions: [], doors: [], short_links: [] };

class Query {
  constructor(table) {
    this.table = table;
    this.filters = [];
    this.op = 'select';
    this.cols = '*';
    this.rows = null;
    this.orderBy = null;
  }
  select(cols) { this.cols = cols || '*'; return this; }
  insert(rows) { this.op = 'insert'; this.rows = rows; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(col, val) { this.filters.push([col, val]); return this; }
  lt(col, val) { this.filters.push(['lt:' + col, val]); return this; }
  in(col, vals) { this.filters.push(['in:' + col, vals]); return this; }
  order(col, opts) { this.orderBy = { col, ascending: !opts || opts.ascending !== false }; return this; }
  maybeSingle() { return this._exec(true); }
  single() { return this._exec(true); }
  then(resolve, reject) { return this._exec(false).then(resolve, reject); }

  _match(row) {
    return this.filters.every(([key, val]) => {
      if (key.startsWith('lt:')) return new Date(row[key.slice(3)]) < new Date(val);
      if (key.startsWith('in:')) return val.includes(row[key.slice(3)]);
      return row[key] === val;
    });
  }
  _pick(row) {
    if (this.cols === '*') return { ...row };
    const out = {};
    this.cols.split(',').map((c) => c.trim()).forEach((c) => { out[c] = row[c]; });
    return out;
  }
  async _exec(single) {
    const table = tables[this.table];
    if (this.op === 'insert') {
      const rows = Array.isArray(this.rows) ? this.rows : [this.rows];
      const inserted = rows.map((r) => ({ id: r.id || crypto.randomUUID(), created_at: r.created_at || new Date().toISOString(), ...r }));
      // PK collision pour short_links
      if (this.table === 'short_links') {
        for (const row of inserted) if (table.some((t) => t.code === row.code)) return { data: null, error: { message: 'duplicate key' } };
      }
      table.push(...inserted);
      return { data: single ? this._pick(inserted[0]) : inserted.map((r) => this._pick(r)), error: null };
    }
    if (this.op === 'delete') {
      const removed = table.filter((r) => this._match(r));
      tables[this.table] = table.filter((r) => !this._match(r));
      return { data: removed, error: null };
    }
    let rows = table.filter((r) => this._match(r));
    if (this.orderBy) {
      const { col, ascending } = this.orderBy;
      rows = [...rows].sort((a, b) => (a[col] < b[col] ? -1 : a[col] > b[col] ? 1 : 0) * (ascending ? 1 : -1));
    }
    const picked = rows.map((r) => this._pick(r));
    return { data: single ? picked[0] || null : picked, error: null };
  }
}

const fakeSupabase = { from: (table) => new Query(table) };

// Injection dans le cache AVANT tout require de l'app.
const dbPath = require.resolve(path.join(ROOT, 'src/db.js'));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeSupabase };

const app = require(path.join(ROOT, 'src/server.js'));

// --- Petit client HTTP -----------------------------------------------------
let server, base;
const results = [];
function check(name, ok, extra) {
  results.push({ name, ok });
  console.log((ok ? '✅' : '❌') + ' ' + name + (extra ? ' — ' + JSON.stringify(extra) : ''));
}
async function req(method, url, body) {
  const res = await fetch(base + url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
  let json = null;
  try { json = await res.json(); } catch (e) {}
  return { status: res.status, json };
}

(async () => {
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;

  // 1) création
  const create = await req('POST', '/api/actions', { name: 'Test refactor' });
  check('POST /api/actions → 201', create.status === 201, create.json);
  const { id, shortCode, animatorShortCode, token } = create.json;
  check('code court participant présent', /^[A-Za-z0-9_-]{6,14}$/.test(shortCode || ''));
  check('code court animateur présent', !!animatorShortCode);
  check('nom en clair renvoyé', create.json.name === 'Test refactor');
  check('nom chiffré en base', tables.actions[0].name !== 'Test refactor');

  // 2) résolution des liens
  const link = await req('GET', `/api/link/${shortCode}`);
  check('GET /api/link (participant) → 200 + clé', link.status === 200 && !!link.json.key, link.json);
  const linkAnim = await req('GET', `/api/link/${animatorShortCode}`);
  check('lien animateur → key null, role animator', linkAnim.status === 200 && linkAnim.json.key === null && linkAnim.json.role === 'animator');
  const linkBad = await req('GET', '/api/link/ZZZZnotexist');
  check('code inconnu → 400', linkBad.status === 400);

  // 3) écriture d'une porte
  const key = link.json.key;
  const doorOk = await req('POST', `/api/actions/${id}/doors`, {
    cipherKey: key, building: '12 rue de la Paix', interaction: 'soutien', details: 'ascenseur HS', contact: true, electoral: 'inscrit-idf'
  });
  check('POST doors (bonne clé) → 201', doorOk.status === 201, doorOk.json);
  check('adresse chiffrée en base', !JSON.stringify(tables.doors[0]).includes('rue de la Paix'));

  // Deux portes supplémentaires : vérifient que les identifiants actuels
  // (`neutre`, `porte-fermee`) sont bien classés par /summary.
  const doorNeutre = await req('POST', `/api/actions/${id}/doors`, { cipherKey: key, building: '14 rue de la Paix', interaction: 'neutre' });
  const doorFermee = await req('POST', `/api/actions/${id}/doors`, { cipherKey: key, building: '16 rue de la Paix', interaction: 'porte-fermee' });
  check('POST doors neutre + porte-fermee → 201', doorNeutre.status === 201 && doorFermee.status === 201);

  const doorBad = await req('POST', `/api/actions/${id}/doors`, { cipherKey: 'mauvaise', building: '1 rue X', interaction: 'neutre' });
  check('POST doors (mauvaise clé) → 403', doorBad.status === 403);
  const doorNoUuid = await req('POST', '/api/actions/pas-un-uuid/doors', { cipherKey: key, building: 'x' });
  check('UUID invalide → 400', doorNoUuid.status === 400);
  const doorNoBuilding = await req('POST', `/api/actions/${id}/doors`, { cipherKey: key, building: '' });
  check('adresse vide → 400', doorNoBuilding.status === 400);

  // 4) export
  const exp = await req('POST', `/api/actions/${id}/export`, { masterKey: key });
  check('export masterKey → 200, 3 portes, valeurs déchiffrées',
    exp.status === 200 && exp.json.total === 3 && exp.json.doors[0].building === '12 rue de la Paix' && exp.json.doors[0].electoral === 'inscrit-idf',
    exp.json.doors && exp.json.doors[0]);
  check('nom d’action déchiffré dans export', exp.json.action.name === 'Test refactor');

  const expAnim = await req('POST', `/api/actions/${id}/export`, { token: animatorShortCode });
  check('export via lien animateur → 200', expAnim.status === 200 && expAnim.json.total === 3, expAnim.json);
  const expParticipant = await req('POST', `/api/actions/${id}/export`, { token: shortCode });
  check('export via lien participant → 403', expParticipant.status === 403);
  const expWrong = await req('POST', `/api/actions/${id}/export`, { masterKey: 'nope' });
  check('export mauvaise clé → 403', expWrong.status === 403);

  // 5) summary
  const sum = await req('POST', `/api/actions/${id}/summary`, { masterKey: key });
  check('summary → compteurs corrects (dont neutre et porte-fermee)',
    sum.status === 200 && sum.json.total === 3 && sum.json.soutien === 1 && sum.json.neutre === 1 &&
      sum.json.porteFermee === 1 && sum.json.contacts === 1 && sum.json.electoral['inscrit-idf'] === 1,
    sum.json);
  const sumToken = await req('POST', `/api/actions/${id}/summary`, { token });
  check('summary via token participant → 200', sumToken.status === 200 && sumToken.json.total === 3);

  // 6) purge
  const noKey = await req('POST', `/api/actions/${id}/purge`, {});
  check('purge sans clé → 400', noKey.status === 400);
  const purge = await req('POST', `/api/actions/${id}/purge`, { masterKey: key });
  check('purge → 200 et portes supprimées', purge.status === 200 && tables.doors.length === 0);

  // 7) fichier statique + SPA
  const home = await fetch(base + '/');
  const html = await home.text();
  check('GET / sert le front', home.status === 200 && html.includes('js/app.js'));
  const spa = await fetch(base + '/r/abcdef1234');
  check('GET /r/<code> sert le front (SPA)', spa.status === 200);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} tests OK`);
  server.close();
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); server && server.close(); process.exit(1); });
