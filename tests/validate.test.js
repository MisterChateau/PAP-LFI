/**
 * Tests unitaires — validation et assainissement (src/validate.js).
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { isValidUUID, sanitizeInput, sanitizeCode } = require('../src/validate');

test('isValidUUID : accepte un UUID valide (casse indifférente)', () => {
  assert.equal(isValidUUID('11111111-2222-3333-4444-555555555555'), true);
  assert.equal(isValidUUID('AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE'), true);
});

test('isValidUUID : refuse tout le reste', () => {
  ['', null, undefined, 42, 'pas-un-uuid', '1111-2222', '11111111222233334444555555555555'].forEach((value) => {
    assert.equal(isValidUUID(value), false, `devrait refuser ${value}`);
  });
});

test('sanitizeInput : retire les balises HTML', () => {
  assert.equal(sanitizeInput('<script>alert(1)</script>rue de la Paix'), 'alert(1)rue de la Paix');
  assert.equal(sanitizeInput('12 <b>rue</b>'), '12 rue');
});

test('sanitizeInput : retire les caractères de contrôle mais garde les espaces', () => {
  assert.equal(sanitizeInput('a\u0000b\u0007c'), 'abc');
  assert.equal(sanitizeInput('  deux   espaces  '), 'deux espaces');
});

test('sanitizeInput : tronque à la longueur demandée', () => {
  assert.equal(sanitizeInput('abcdefghij', 5), 'abcde');
  assert.equal(sanitizeInput('abcdefghij', 0), '');
});

test('sanitizeInput : types non-string → chaîne vide', () => {
  [null, undefined, 12, {}, []].forEach((value) => assert.equal(sanitizeInput(value), ''));
});

test('sanitizeCode : garde accents, lettres, chiffres, espaces et tirets', () => {
  assert.equal(sanitizeCode('étage 2'), 'étage 2');
  assert.equal(sanitizeCode('12-bis_A'), '12-bis_A');
});

test('sanitizeCode : retire ponctuation et symboles', () => {
  assert.equal(sanitizeCode('3e <script>; DROP TABLE'), '3e script DROP TABLE');
  assert.equal(sanitizeCode('inscrit-idf'), 'inscrit-idf');
});

test('sanitizeCode : tronque', () => {
  assert.equal(sanitizeCode('abcdefghij', 4), 'abcd');
});

test('sanitizeCode : types non-string → chaîne vide', () => {
  [null, undefined, 1, []].forEach((value) => assert.equal(sanitizeCode(value), ''));
});
