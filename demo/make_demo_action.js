/**
 * Crée une action de DÉMO sur la PROD pap-lfi.onrender.com, y injecte des
 * données de test réalistes, puis affiche les liens courts (participant/animateur/GA).
 */
const BASE = 'https://pap-lfi.onrender.com';

const ACTION_NAME = process.env.DEMO_NAME || 'Démo PAP-LFI (données de test)';

// Jeu de données de test : rues/numéros/étages/portes + interactions variées
const DOORS = [
  { team: 'Équipe A', building: '12 rue de la Paix',               floor: '0', doorNumber: '',  interaction: 'sympa',      details: 'Contact très chaleureux, intéressé par le programme.' },
  { team: 'Équipe A', building: '12 rue de la Paix',               floor: '1', doorNumber: '2', interaction: 'interesse',  details: 'Veut des précisions sur la santé.' },
  { team: 'Équipe A', building: '14 rue de la Paix',               floor: '2', doorNumber: '5', interaction: 'adherent',   details: 'A déjà voté LFI, prêt à adhérer.' },
  { team: 'Équipe A', building: '14 rue de la Paix',               floor: '2', doorNumber: '6', interaction: 'pas-reponse',details: '' },
  { team: 'Équipe B', building: '3 avenue des Lilas',              floor: '3', doorNumber: '12', interaction: 'indecis',   details: 'Hésite, à revoir avant le scrutin.' },
  { team: 'Équipe B', building: '3 avenue des Lilas',              floor: '3', doorNumber: '13', interaction: 'refus',     details: 'Pas de temps, plutôt hostile.' },
  { team: 'Équipe B', building: '7 avenue des Lilas',              floor: '0', doorNumber: '',  interaction: 'sympa',      details: 'Maison individuelle, discussion de 10 min.' },
  { team: 'Équipe B', building: '25 boulevard Voltaire',           floor: '4', doorNumber: '41', interaction: 'interesse',  details: 'Problème de logement, très concerné.' },
  { team: 'Équipe C', building: '25 boulevard Voltaire',           floor: '4', doorNumber: '42', interaction: 'ne-sonne-pas', details: '' },
  { team: 'Équipe C', building: '25 boulevard Voltaire',           floor: '5', doorNumber: '51', interaction: 'adherent',   details: 'Militant·e déjà actif·ve, rejoint le groupe.' },
  { team: 'Équipe C', building: '8 rue Jean Jaurès',               floor: '1', doorNumber: '3', interaction: 'sympa',      details: 'Demande à être recontacté·e.' },
  { team: 'Équipe C', building: '8 rue Jean Jaurès',               floor: '2', doorNumber: '4', interaction: 'indecis',    details: '' },
  { team: 'Équipe A', building: '30 rue de la République',         floor: '0', doorNumber: '',  interaction: 'sympa',      details: 'Commerce, affiche acceptée en vitrine.' },
  { team: 'Équipe B', building: '52 rue Gambetta',                 floor: '6', doorNumber: '61', interaction: 'pas-reponse',details: '' },
  { team: 'Équipe C', building: '52 rue Gambetta',                 floor: '6', doorNumber: '62', interaction: 'interesse',  details: 'Intéressé par les questions écologiques.' },
];

function ok(name, cond, detail = '') { console.log(`${cond ? '✅' : '❌'} ${name}${detail ? ' — ' + detail : ''}`); return cond; }

(async () => {
  console.log(`=== CRÉATION ACTION DÉMO — ${BASE} ===\n`);

  // 1) Créer l'action
  const cr = await fetch(BASE + '/api/actions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: ACTION_NAME })
  });
  const cj = await cr.json();
  if (!ok('POST /api/actions → 201', cr.status === 201, `status ${cr.status} ${cr.status !== 201 ? JSON.stringify(cj) : ''}`)) {
    console.log('STOP: création impossible'); process.exit(1);
  }
  const { id, token, shortCode, animatorShortCode, gaShortCode } = cj;
  ok('id UUID valide', /^[0-9a-f-]{36}$/i.test(id), id);

  // 2) Récupérer la clé maître via le token long (pas exposée directement par /actions)
  const lk = await fetch(BASE + '/api/link/' + encodeURIComponent(token));
  const lj = await lk.json();
  const key = lj.key;
  ok('Clé maître récupérée', key && key.length >= 60, `${key ? key.length : 0} car`);
  if (!key) { console.log('STOP: pas de clé'); process.exit(1); }

  // 3) Injecter les portes de démo
  let okCount = 0;
  for (const d of DOORS) {
    const r = await fetch(`${BASE}/api/actions/${id}/doors`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ teamCode: d.team, cipherKey: key, building: d.building, floor: d.floor, doorNumber: d.doorNumber, interaction: d.interaction, details: d.details })
    });
    if (r.status === 201) okCount++;
    else console.log(`  ⚠️ ${d.building} → status ${r.status}`);
  }
  ok(`Portes injectées (${okCount}/${DOORS.length})`, okCount === DOORS.length);

  // 4) Vérifier l'export
  const exp = await fetch(`${BASE}/api/actions/${id}/export`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ masterKey: key })
  });
  const ej = await exp.json();
  ok(`Export total = ${DOORS.length}`, ej.total === DOORS.length, `total ${ej.total}`);

  // 5) Liens
  const base = BASE;
  console.log('\n=== LIENS DE LA DÉMO ===');
  console.log(`PARTICIPANT : ${base}/r/${shortCode}`);
  console.log(`ANIMATEUR   : ${base}/a/${animatorShortCode}`);
  console.log(`GA          : ${base}/g/${gaShortCode}`);
  console.log(`(rétro-compat longue) ${base}/r/${token}`);
  console.log('\nJSON_LINKS=' + JSON.stringify({ name: ACTION_NAME, id, participant: `${base}/r/${shortCode}`, animateur: `${base}/a/${animatorShortCode}`, ga: `${base}/g/${gaShortCode}`, token }));
})().catch(e => { console.error('ERREUR:', e.message); process.exit(1); });
