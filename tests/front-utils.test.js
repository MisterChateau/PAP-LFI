/**
 * Tests unitaires — utilitaires front purs (public/js/utils.js).
 *
 * Les fichiers du front sont des scripts classiques (pas des modules ES) :
 * on les évalue dans un contexte `vm` isolé pour récupérer leurs fonctions.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'utils.js'), 'utf8');
const context = vm.createContext({ URL, console });
vm.runInContext(source, context);

const { esc, parseAddr, fmtSlot, extractToken, normalizeKey } = context;

test('esc : échappe les caractères HTML dangereux', () => {
  assert.equal(esc('<script>'), '&lt;script&gt;');
  assert.equal(esc('a & b'), 'a &amp; b');
  assert.equal(esc('"guillemets" et \'apostrophes\''), '&quot;guillemets&quot; et &#39;apostrophes&#39;');
});

test('esc : null/undefined → chaîne vide', () => {
  assert.equal(esc(null), '');
  assert.equal(esc(undefined), '');
  assert.equal(esc(0), '0');
});

/** Les objets créés dans un autre realm n'ont pas le prototype d'Object : on compare les champs. */
function addrShape(value) {
  return { num: value.num, numRaw: value.numRaw, street: value.street };
}

test('parseAddr : numéro + rue', () => {
  assert.deepEqual(addrShape(parseAddr('12 rue de la Paix')), { num: 12, numRaw: '12', street: 'rue de la Paix' });
  // Quirk assumé : « 8bis » est lu comme n° 8 + « bis avenue… » (regroupement stable).
  assert.deepEqual(addrShape(parseAddr('8bis avenue Jean Jaurès')), { num: 8, numRaw: '8', street: 'bis avenue Jean Jaurès' });
});

test('parseAddr : sans numéro classé en fin de liste', () => {
  assert.equal(parseAddr('rue sans numéro').num, Infinity);
  assert.equal(parseAddr('').street, '');
  assert.equal(parseAddr(null).num, Infinity);
});

test('parseAddr : tolère virgule et espaces multiples', () => {
  assert.deepEqual(addrShape(parseAddr('5, rue Victor Hugo')), { num: 5, numRaw: '5', street: 'rue Victor Hugo' });
});

test('extractToken : URL complète /r/, /a/, /g/', () => {
  assert.equal(extractToken('https://pap-lfi.onrender.com/r/AbC123'), 'AbC123');
  assert.equal(extractToken('https://pap-lfi.onrender.com/a/AbC123'), 'AbC123');
  assert.equal(extractToken('https://pap-lfi.onrender.com/g/AbC123'), 'AbC123');
});

test('extractToken : URL avec query string et slash final', () => {
  assert.equal(extractToken('https://x.fr/r/AbC123/?utm=1'), 'AbC123');
});

test('extractToken : code brut conservé', () => {
  assert.equal(extractToken('  AbC123  '), 'AbC123');
  assert.equal(extractToken(''), '');
  assert.equal(extractToken(null), '');
});

test('extractToken : token long opaque avec points', () => {
  const token = 'aaa.bbb.ccc';
  assert.equal(extractToken(token), token);
});

test('normalizeKey : accents, casse et espaces ignorés', () => {
  assert.equal(normalizeKey('5 avenue Jean Jaurès'), '5 avenue jean jaures');
  assert.equal(normalizeKey('  5   AVENUE  jean jaures '), '5 avenue jean jaures');
  assert.equal(normalizeKey('Rue des Écoles'), normalizeKey('rue des ecoles'));
  assert.equal(normalizeKey(null), '');
});

test('fmtSlot : minutes → heures lisibles', () => {
  assert.equal(fmtSlot(0), '0h');
  assert.equal(fmtSlot(60), '1h');
  assert.equal(fmtSlot(75), '1h15');
  assert.equal(fmtSlot(1110), '18h30');
  assert.equal(fmtSlot(1425), '23h45');
});
