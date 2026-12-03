/**
 * Tests unitaires — regroupement d'adresses avec tolérance aux fautes.
 * (public/js/addresses.js, chargé dans un contexte vm avec utils.js)
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = vm.createContext({ URL, console });
for (const file of ['utils.js', 'config.js', 'addresses.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', file), 'utf8'), context);
}
const { groupDoorsByAddress, sameStreet, similarity, canonicalStreet } = context;

function door(building, interaction = 'neutre', contact = false) {
  return { building, interaction, contact };
}

test('regroupe les portes identiques', () => {
  const groups = groupDoorsByAddress([door('12 rue de la Paix'), door('12 rue de la Paix'), door('12 rue de la Paix')]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].total, 3);
});

test('accents : Jaurès = Jaures', () => {
  const groups = groupDoorsByAddress([door('5 avenue Jean Jaurès'), door('5 avenue Jean Jaures')]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].total, 2);
});

test('faute de frappe légère fusionnée', () => {
  assert.equal(sameStreet('avenue Jean Jaurès', 'avenu Jean Jaurés'), true);
  assert.equal(sameStreet('rue de la République', 'rue de la Republique'), true);
  assert.equal(sameStreet('boulevard Voltaire', 'bd Voltaire'), true);
  assert.equal(sameStreet('place de la Bastille', 'pl. de la Bastille'), true);
});

test('deux numéros différents ne fusionnent jamais', () => {
  const groups = groupDoorsByAddress([door('12 rue de la Paix'), door('14 rue de la Paix')]);
  assert.equal(groups.length, 2);
});

test('deux rues différentes du même numéro ne fusionnent pas', () => {
  const groups = groupDoorsByAddress([door('1 rue Victor Hugo'), door('1 rue Victorine')]);
  assert.equal(groups.length, 2, JSON.stringify(groups.map((g) => g.street)));
});

test('rues très courtes : pas de fusion approximative', () => {
  assert.equal(sameStreet('rue A', 'rue B'), false);
  assert.equal(sameStreet('rue A', 'rue A'), true);
});

test('les compteurs et contacts se cumulent après fusion', () => {
  const groups = groupDoorsByAddress([
    door('5 avenue Jean Jaurès', 'soutien', true),
    door('5 avenue Jean Jaures', 'neutre', true),
    door('5 avenue Jean Jaurés', 'porte-fermee', false),
    door('5 avenue Jean Jaurès', 'refus', false)
  ]);
  assert.equal(groups.length, 1);
  const g = groups[0];
  assert.equal(g.total, 4);
  assert.equal(g.soutien, 1);
  assert.equal(g.neutre, 1);
  assert.equal(g.refus, 1);
  assert.equal(g['porte-fermee'], 1);
  assert.equal(g.contacts, 2);
});

test('affichage : la graphie majoritaire gagne, pas la première', () => {
  const groups = groupDoorsByAddress([
    door('5 avenue Jean Jaures'), // minoritaire, rencontrée en premier
    door('5 avenue Jean Jaurès'), door('5 avenue Jean Jaurès'), door('5 avenue Jean Jaurès')
  ]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].street, 'Avenue Jean Jaurès');
});

test('similarité : bornes et symétrie', () => {
  assert.equal(similarity('rue de la paix', 'rue de la paix'), 1);
  assert.equal(similarity('', ''), 1);
  assert.ok(similarity('rue de la paix', 'boulevard voltaire') < 0.5);
  assert.equal(similarity('abc', 'abcd'), similarity('abcd', 'abc'));
});

test('canonicalStreet : abréviations et casse', () => {
  assert.equal(canonicalStreet('BD. Voltaire'), 'boulevard voltaire');
  assert.equal(canonicalStreet('Av Jean Jaurès'), 'avenue jean jaures');
  assert.equal(canonicalStreet('  Rue   des   Écoles '), 'rue des ecoles');
});

test('liste vide → aucun groupe', () => {
  assert.equal(groupDoorsByAddress([]).length, 0);
  assert.equal(groupDoorsByAddress(null).length, 0);
});

test('affichage : la graphie MAJORITAIRE gagne', () => {
  const groups = groupDoorsByAddress([
    door('5 avenue Jean Jaurès'), door('5 avenue Jean Jaurès'), door('5 avenue Jean Jaurès'),
    door('5 avenue Jean Jaures')
  ]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].street, 'Avenue Jean Jaurès');
  assert.equal(groups[0].variants.length, 1);
  assert.equal(groups[0].variants[0], 'Avenue Jean Jaures ×1');
});

test('affichage : à égalité, la graphie la plus centrale (pas la première)', () => {
  // « jean jauré » (faute) est plus proche de « jaures » que ne l'est « jean jaurès » ?
  const groups = groupDoorsByAddress([
    door('5 avenue Jean Jaurés'),
    door('5 avenue Jean Jaures'),
    door('5 avenue Jean Jauré')
  ]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].street, 'Avenue Jean Jaurés');
});

test('graphies fusionnées : la liste est exposée pour l’interface', () => {
  const groups = groupDoorsByAddress([door('12 rue de la Paix'), door('12 rue de la Pais')]);
  assert.equal(groups[0].variants.length, 1);
  assert.match(groups[0].variants[0], /Pais/);
});

test('une seule graphie → aucune variante signalée', () => {
  const groups = groupDoorsByAddress([door('7 rue de la Fontaine'), door('7 rue de la Fontaine')]);
  assert.equal(groups[0].variants.length, 0);
});
