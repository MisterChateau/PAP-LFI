/**
 * Tests unitaires — classification des interactions (src/interactions.js).
 *
 * Ce module décide dans quelle case tombe une porte dans les statistiques :
 * une régression ici fausse silencieusement tous les chiffres.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { classifyInteraction, isClosedInteraction, CATEGORIES } = require('../src/interactions');

test('nomenclature actuelle', () => {
  assert.equal(classifyInteraction('porte-fermee'), 'porteFermee');
  assert.equal(classifyInteraction('neutre'), 'neutre');
  assert.equal(classifyInteraction('refus'), 'refus');
  assert.equal(classifyInteraction('soutien'), 'soutien');
});

test('libellés avec emoji (tels que stockés historiquement)', () => {
  assert.equal(classifyInteraction('🚪 Toquée · personne'), 'porteFermee');
  assert.equal(classifyInteraction('🤔 Neutre'), 'neutre');
  assert.equal(classifyInteraction('🙅 Hostile refus'), 'refus');
  assert.equal(classifyInteraction('❤️ Favorable soutien'), 'soutien');
});

test('ancienne nomenclature (7 pastilles) reste correctement comptée', () => {
  const cases = {
    'pas de réponse': 'porteFermee',
    'pas de reponse': 'porteFermee',
    'ne sonne pas': 'porteFermee',
    sympa: 'neutre',
    interesse: 'neutre',
    'porte-ouverte': 'neutre',
    indecis: 'neutre',
    intéressé: 'neutre',
    adhérent: 'soutien',
    adherent: 'soutien',
    'refus poli': 'refus'
  };
  Object.entries(cases).forEach(([label, expected]) => {
    assert.equal(classifyInteraction(label), expected, `« ${label} »`);
  });
});

test('casse et accents : insensible', () => {
  assert.equal(classifyInteraction('PORTE FERMÉE'), 'porteFermee');
  assert.equal(classifyInteraction('Soutien'), 'soutien');
});

test('valeur inconnue ou vide → null (non comptée)', () => {
  [null, undefined, '', 'on ne sait pas', 42].forEach((value) => {
    assert.equal(classifyInteraction(value), null);
  });
});

test('isClosedInteraction : seulement pour les portes fermées', () => {
  assert.equal(isClosedInteraction('porte-fermee'), true);
  assert.equal(isClosedInteraction('pas de réponse'), true);
  assert.equal(isClosedInteraction('soutien'), false);
  assert.equal(isClosedInteraction('inconnu'), false);
});

test('CATEGORIES : les 4 catégories exposées par /summary', () => {
  assert.deepEqual(CATEGORIES, ['porteFermee', 'neutre', 'refus', 'soutien']);
});
