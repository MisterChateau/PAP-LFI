/**
 * Tests unitaires — chiffrement AES-256-GCM (src/crypto.js).
 *
 * Lancement : npm test   (ou node --test tests/)
 */

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.APP_SECRET = 'secret-de-test-unitaire';

const {
  encrypt,
  decrypt,
  deriveKey,
  hashSecret,
  safeEqual,
  sealMasterKey,
  unsealMasterKey
} = require('../src/crypto');

const KEY_A = 'a'.repeat(64);
const KEY_B = 'b'.repeat(64);

test('encrypt/decrypt : aller-retour sur du texte accentué', () => {
  const plain = '12 rue de la Paix — ascenseur HS, « problème » récurrent';
  const encrypted = encrypt(plain, KEY_A);
  assert.equal(decrypt(encrypted, KEY_A), plain);
});

test('encrypt : deux chiffrements du même texte diffèrent (IV aléatoire)', () => {
  const first = encrypt('même texte', KEY_A);
  const second = encrypt('même texte', KEY_A);
  assert.notEqual(first, second);
});

test('encrypt : format iv:tag:ciphertext en base64', () => {
  const parts = encrypt('test', KEY_A).split(':');
  assert.equal(parts.length, 3);
  parts.forEach((part) => assert.match(part, /^[A-Za-z0-9+/=]+$/));
});

test('decrypt : mauvaise clé → null', () => {
  const encrypted = encrypt('secret', KEY_A);
  assert.equal(decrypt(encrypted, KEY_B), null);
});

test('decrypt : données altérées → null (authentification GCM)', () => {
  const encrypted = encrypt('secret', KEY_A);
  const [iv, tag, data] = encrypted.split(':');
  const tampered = [iv, tag, Buffer.from('autre chose').toString('base64')].join(':');
  assert.equal(decrypt(tampered, KEY_A), null);
});

test('decrypt : entrée malformée → null au lieu de jeter', () => {
  assert.equal(decrypt('pas-un-format', KEY_A), null);
  assert.equal(decrypt('', KEY_A), null);
});

test('decrypt : null pour une valeur vide', () => {
  assert.equal(decrypt(null, KEY_A), null);
});

test('deriveKey : déterministe et longueur 32 octets', () => {
  assert.deepEqual(deriveKey(KEY_A), deriveKey(KEY_A));
  assert.equal(deriveKey(KEY_A).length, 32);
  assert.notDeepEqual(deriveKey(KEY_A), deriveKey(KEY_B));
});

test('hashSecret : SHA-256 déterministe, 64 hex', () => {
  assert.equal(hashSecret('abc'), hashSecret('abc'));
  assert.notEqual(hashSecret('abc'), hashSecret('abd'));
  assert.match(hashSecret('abc'), /^[0-9a-f]{64}$/);
});

test('safeEqual : compare correctement et gère les longueurs différentes', () => {
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('abc', 'abcd'), false);
  assert.equal(safeEqual('', ''), true);
});

test('seal/unseal : la clé maître est retrouvée à l’identique', () => {
  const sealed = sealMasterKey(KEY_A);
  assert.notEqual(sealed, KEY_A);
  assert.equal(unsealMasterKey(sealed), KEY_A);
});

test('unseal : clé scellée altérée → null', () => {
  const sealed = sealMasterKey(KEY_A);
  assert.equal(unsealMasterKey(sealed + 'x'), null);
  assert.equal(unsealMasterKey('n’importe quoi'), null);
});
