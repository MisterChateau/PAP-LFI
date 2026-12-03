/**
 * Tests unitaires — liens opaques et codes courts (src/link.js).
 */

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.APP_SECRET = 'secret-de-test-unitaire';

const { createToken, decodeToken, generateShortCode, DEFAULT_EXPIRES_DAYS } = require('../src/link');

const ACTION_ID = '11111111-2222-3333-4444-555555555555';
const KEY = 'c'.repeat(64);

test('token participant : contient la clé et le rôle', () => {
  const token = createToken(ACTION_ID, KEY);
  const decoded = decodeToken(token);
  assert.equal(decoded.actionId, ACTION_ID);
  assert.equal(decoded.key, KEY);
  assert.equal(decoded.role, 'participant');
});

test('token animateur : pas de clé, rôle conservé', () => {
  const decoded = decodeToken(createToken(ACTION_ID, null, undefined, 'animator'));
  assert.equal(decoded.role, 'animator');
  assert.equal(decoded.key, null);
});

test('token GA : rôle conservé', () => {
  assert.equal(decodeToken(createToken(ACTION_ID, null, undefined, 'ga')).role, 'ga');
});

test('rôle inconnu → participant par défaut', () => {
  const decoded = decodeToken(createToken(ACTION_ID, KEY, undefined, 'pirate'));
  assert.equal(decoded.role, 'participant');
});

test('token participant sans clé → refusé', () => {
  assert.equal(decodeToken(createToken(ACTION_ID, null)), null);
});

test('token altéré → null', () => {
  const token = createToken(ACTION_ID, KEY);
  assert.equal(decodeToken(token.slice(0, -3) + 'abc'), null);
  assert.equal(decodeToken(token + '.extra'), null);
  assert.equal(decodeToken(''), null);
  assert.equal(decodeToken(null), null);
});

test('durée négative → aucune expiration (convention documentée)', () => {
  // createToken : expiresInDays <= 0 signifie « pas d'expiration ».
  assert.notEqual(decodeToken(createToken(ACTION_ID, KEY, -1)), null);
});

test('token sans expiration (expiresInDays = 0) → valide', () => {
  assert.notEqual(decodeToken(createToken(ACTION_ID, KEY, 0)), null);
});

test('durée par défaut : 30 jours', () => {
  assert.equal(DEFAULT_EXPIRES_DAYS, 30);
});

test('code court : longueur 10, base62, non déterministe', () => {
  const a = generateShortCode();
  const b = generateShortCode();
  assert.equal(a.length, 10);
  assert.match(a, /^[A-Za-z0-9]{10}$/);
  assert.notEqual(a, b);
});

test('code court : longueur personnalisée', () => {
  assert.equal(generateShortCode(6).length, 6);
  assert.equal(generateShortCode(14).length, 14);
});

test('sans APP_SECRET : createToken jette une erreur explicite', () => {
  const saved = process.env.APP_SECRET;
  delete process.env.APP_SECRET;
  try {
    assert.throws(() => createToken(ACTION_ID, KEY), /APP_SECRET/);
  } finally {
    process.env.APP_SECRET = saved;
  }
});
