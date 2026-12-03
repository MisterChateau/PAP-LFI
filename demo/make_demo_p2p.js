/**
 * Crée une action de DÉMO réaliste sur la prod (ou une base locale) :
 * ~45 portes réparties sur 10 adresses, avec des profils variés
 * (favorables, neutres, hostiles, portes fermées), des contacts et des
 * situations électorales — pour visualiser les résultats et le détail par rue.
 *
 * ⚠️ Données 100 % fictives. Aucun nom, aucun numéro de téléphone.
 *
 * Lancement :
 *   node demo/make_demo_p2p.js
 *   PAP_BASE=http://127.0.0.1:3100 node demo/make_demo_p2p.js
 *
 * Sortie : liens participant / animateur + fichier demo/data/last-demo.json
 */

const fs = require('fs');
const path = require('path');

const BASE = process.env.PAP_BASE || 'https://pap-lfi.onrender.com';
const ACTION_NAME = 'Démo — Porte-à-porte Quartier Nord';

/** Portes fictives : { adresse, interaction, electoral?, contact?, details? } */
const DOORS = [
  // 12 rue de la Paix — immeuble collectif, 4 portes
  { building: '12 rue de la Paix', interaction: 'soutien', electoral: 'inscrit-idf', contact: true, details: 'Ascenseur en panne depuis 3 semaines, personne âgée au 4e.' },
  { building: '12 rue de la Paix', interaction: 'neutre', electoral: 'inscrit-idf', contact: true, details: '« Je vote mais je ne crois plus trop à la politique. »' },
  { building: '12 rue de la Paix', interaction: 'porte-fermee' },
  { building: '12 rue de la Paix', interaction: 'refus', electoral: 'non-aborde', details: 'Hostile, ne veut pas discuter. Resté poli.' },

  // 14 rue de la Paix — 3 portes
  { building: '14 rue de la Paix', interaction: 'soutien', electoral: 'inscrit-idf', contact: true, details: 'Veut rejoindre le groupe de quartier. Intéressée par la permanence.' },
  { building: '14 rue de la Paix', interaction: 'porte-fermee' },
  { building: '14 rue de la Paix', interaction: 'porte-fermee' },

  // 3 rue des Lilas — 5 portes
  { building: '3 rue des Lilas', interaction: 'neutre', electoral: 'inscrit-ailleurs', details: 'Inscrite en Bretagne, pas de procuration. À relancer.' },
  { building: '3 rue des Lilas', interaction: 'soutien', electoral: 'inscrit-idf', contact: true, details: 'Souci de propreté dans la cage d’escalier, photos montrées.' },
  { building: '3 rue des Lilas', interaction: 'porte-fermee' },
  { building: '3 rue des Lilas', interaction: 'refus', electoral: 'ne-veut-pas', details: 'Abstentionniste revendiqué, discussion courte et respectueuse.' },
  { building: '3 rue des Lilas', interaction: 'neutre', electoral: 'non-aborde', details: 'Jeune couple, surtout préoccupé par le loyer.' },

  // 5 avenue Jean Jaurès — 6 portes
  { building: '5 avenue Jean Jaurès', interaction: 'soutien', electoral: 'inscrit-idf', contact: true, details: 'Ancien syndicaliste, veut aider sur les marchés.' },
  { building: '5 avenue Jean Jaurès', interaction: 'soutien', electoral: 'inscrit-idf' },
  { building: '5 avenue Jean Jaurès', interaction: 'neutre', electoral: 'inscrit-idf', contact: true, details: 'Écoute, demande le programme sur le logement.' },
  { building: '5 avenue Jean Jaurès', interaction: 'porte-fermee' },
  { building: '5 avenue Jean Jaurès', interaction: 'porte-fermee' },
  { building: '5 avenue Jean Jaurès', interaction: 'refus', electoral: 'non-aborde' },

  // 8 place de la République — 4 portes
  { building: '8 place de la République', interaction: 'neutre', electoral: 'ne-peut-pas', details: 'Étranger non naturalisé, ne peut pas voter. Intéressé par le programme.' },
  { building: '8 place de la République', interaction: 'soutien', electoral: 'inscrit-idf', contact: true, details: 'Problème de transports : bus supprimé le dimanche.' },
  { building: '8 place de la République', interaction: 'porte-fermee' },
  { building: '8 place de la République', interaction: 'neutre', electoral: 'inscrit-idf' },

  // 21 rue Victor Hugo — 5 portes
  { building: '21 rue Victor Hugo', interaction: 'soutien', electoral: 'inscrit-idf' },
  { building: '21 rue Victor Hugo', interaction: 'neutre', electoral: 'inscrit-ailleurs', details: 'Inscrite dans le 93, demande comment faire une procuration.' },
  { building: '21 rue Victor Hugo', interaction: 'refus', electoral: 'ne-veut-pas' },
  { building: '21 rue Victor Hugo', interaction: 'porte-fermee' },
  { building: '21 rue Victor Hugo', interaction: 'soutien', electoral: 'inscrit-idf', contact: true, details: 'Veut être correspondante d’immeuble.' },

  // 2 impasse des Acacias — 3 portes (maisons)
  { building: '2 impasse des Acacias', interaction: 'porte-fermee' },
  { building: '2 impasse des Acacias', interaction: 'soutien', electoral: 'inscrit-idf', details: 'Jardin potager, discussion sur les pesticides.' },
  { building: '2 impasse des Acacias', interaction: 'neutre', electoral: 'non-aborde' },

  // 30 boulevard Voltaire — 6 portes
  { building: '30 boulevard Voltaire', interaction: 'soutien', electoral: 'inscrit-idf', contact: true, details: 'Retraitée, augmentation de la mutuelle.' },
  { building: '30 boulevard Voltaire', interaction: 'refus', electoral: 'non-aborde' },
  { building: '30 boulevard Voltaire', interaction: 'neutre', electoral: 'inscrit-idf', contact: true },
  { building: '30 boulevard Voltaire', interaction: 'porte-fermee' },
  { building: '30 boulevard Voltaire', interaction: 'porte-fermee' },
  { building: '30 boulevard Voltaire', interaction: 'soutien', electoral: 'inscrit-idf' },

  // 7 rue de la Fontaine — 5 portes
  { building: '7 rue de la Fontaine', interaction: 'neutre', electoral: 'inscrit-idf', details: 'Demande des nouvelles de la permanence.' },
  { building: '7 rue de la Fontaine', interaction: 'porte-fermee' },
  { building: '7 rue de la Fontaine', interaction: 'soutien', electoral: 'inscrit-idf', contact: true },
  { building: '7 rue de la Fontaine', interaction: 'refus', electoral: 'ne-veut-pas' },
  { building: '7 rue de la Fontaine', interaction: 'neutre', electoral: 'inscrit-ailleurs' },

  // 9 rue des Écoles — 4 portes (dont 2 anciennes pastilles pour tester la rétro-compat)
  { building: '9 rue des Écoles', interaction: 'sympa', electoral: 'inscrit-idf', details: 'Ancienne pastille « sympa » (rétro-compat).' },
  { building: '9 rue des Écoles', interaction: 'pas-reponse', details: 'Ancienne pastille « pas de réponse » (rétro-compat).' },
  { building: '9 rue des Écoles', interaction: 'porte-fermee' },
  { building: '9 rue des Écoles', interaction: 'soutien', electoral: 'inscrit-idf', contact: true, details: 'Propose d’héberger une réunion de quartier.' }
];

async function post(pathname, body) {
  const res = await fetch(BASE + pathname, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  let json = null;
  try { json = await res.json(); } catch (e) { /* pas de JSON */ }
  if (!res.ok) throw new Error(`${pathname} → ${res.status} ${JSON.stringify(json)}`);
  return json;
}

(async () => {
  console.log(`Création de la démo sur ${BASE}…`);

  const action = await post('/api/actions', { name: ACTION_NAME });
  const link = await (await fetch(BASE + '/api/link/' + action.shortCode)).json();
  const key = link.key;

  console.log(`Action ${action.id} créée — écriture de ${DOORS.length} portes…`);
  let sent = 0;
  for (const door of DOORS) {
    await post(`/api/actions/${action.id}/doors`, {
      cipherKey: key,
      building: door.building,
      interaction: door.interaction,
      details: door.details || '',
      contact: door.contact === true,
      electoral: door.electoral || null
    });
    sent++;
    process.stdout.write(`\r  ${sent}/${DOORS.length}`);
  }

  const summary = await post(`/api/actions/${action.id}/summary`, { masterKey: key });

  const participantUrl = `${BASE}/r/${action.shortCode}`;
  const animatorUrl = `${BASE}/a/${action.animatorShortCode}`;

  console.log('\n\n✅ Démo prête');
  console.log('   Portes :', summary.total);
  console.log('   Ouvertes :', summary.porteOuverte, '| Contacts :', summary.contacts);
  console.log('   Catégories : soutien', summary.soutien, '/ neutre', summary.neutre, '/ refus', summary.refus, '/ fermées', summary.porteFermee);
  console.log('\n🔗 Lien militant (saisie) :', participantUrl);
  console.log('🔗 Lien résultats (animateur) :', animatorUrl);

  const out = {
    createdAt: new Date().toISOString(),
    base: BASE,
    actionId: action.id,
    name: ACTION_NAME,
    participantUrl,
    animatorUrl,
    summary
  };
  const dir = path.join(__dirname, 'data');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'last-demo.json'), JSON.stringify(out, null, 2));
  console.log('💾 Enregistré dans demo/data/last-demo.json');
})().catch((e) => {
  console.error('\n❌', e.message);
  process.exit(1);
});
