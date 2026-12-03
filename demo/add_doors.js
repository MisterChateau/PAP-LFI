/**
 * Ajoute des portes à une action existante (utilitaire de démo).
 * Usage : node demo/add_doors.js <codeParticipant> '<jsonPortes>'
 * Exemple : node demo/add_doors.js iYUAjgUxVT '[{"building":"12 rue de la Paix","interaction":"neutre","contact":true}]'
 */

const BASE = process.env.PAP_BASE || 'https://pap-lfi.onrender.com';
const code = process.argv[2];
const doors = JSON.parse(process.argv[3] || '[]');

(async () => {
  const link = await (await fetch(`${BASE}/api/link/${code}`)).json();
  if (!link.key) throw new Error('Lien participant invalide (clé absente).');

  for (const door of doors) {
    const res = await fetch(`${BASE}/api/actions/${link.actionId}/doors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cipherKey: link.key,
        building: door.building,
        interaction: door.interaction,
        details: door.details || '',
        contact: door.contact === true,
        electoral: door.electoral || null
      })
    });
    if (!res.ok) throw new Error(`échec ${res.status} pour ${door.building}`);
    console.log('✅', door.building, door.interaction, door.contact ? '📇' : '');
  }

  const summary = await (await fetch(`${BASE}/api/actions/${link.actionId}/summary`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ masterKey: link.key })
  })).json();
  console.log(`Total ${summary.total} · contacts ${summary.contacts}`);
})().catch((e) => { console.error('❌', e.message); process.exit(1); });
