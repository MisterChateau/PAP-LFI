/**
 * PAP-LFI — Lecture des résultats.
 *
 * Deux endpoints, deux niveaux de détail :
 *
 *  POST /api/actions/:id/export   → détail complet déchiffré (animateur / GA / créateur)
 *  POST /api/actions/:id/summary  → compteurs agrégés seulement (participant)
 *
 * 🔒 La clé maître transite toujours dans le CORPS de la requête, jamais dans
 * l'URL : elle ne fuit donc ni dans les logs Render, ni dans l'historique, ni
 * dans un proxy intermédiaire.
 *
 * Trois modes d'autorisation pour /export :
 *   1. masterKey   → déchiffrement direct (créateur / participant) ;
 *   2. animatorKey → laissez-passer animateur (actions ≥ migration 001) ;
 *   3. token       → lien animateur/GA, le serveur déchiffre avec la clé scellée.
 */

const express = require('express');
const supabase = require('../db');
const { decrypt, hashSecret, safeEqual, unsealMasterKey } = require('../crypto');
const { resolveLink } = require('../linkResolver');
const { isValidUUID } = require('../validate');

const router = express.Router();

/**
 * Charge une action ou lève une erreur HTTP-friendly.
 * @param {string} actionId
 * @returns {Promise<Object>}
 */
async function loadAction(actionId) {
  const { data, error } = await supabase.from('actions').select('*').eq('id', actionId).maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Détermine la clé maître à utiliser pour déchiffrer, selon le mode d'accès.
 * @param {Object} action Ligne `actions` complète.
 * @param {{masterKey?: string, animatorKey?: string, token?: string}} credentials
 * @returns {Promise<{key: ?string, status: number, error?: string}>} status 200 si OK
 */
async function resolveDecryptKey(action, credentials) {
  const { masterKey, animatorKey, token } = credentials;
  const providedKey = animatorKey || masterKey;

  if (!providedKey && !token) {
    return { key: null, status: 400, error: 'Clé ou lien requis pour consulter les données.' };
  }

  if (token) {
    const decoded = await resolveLink(token);
    if (!decoded) return { key: null, status: 401, error: 'Lien invalide ou expiré.' };
    if (decoded.actionId !== action.id) {
      return { key: null, status: 403, error: 'Ce lien ne concerne pas cette action.' };
    }
    if (decoded.role === 'participant') {
      return { key: null, status: 403, error: 'Ce lien ne donne pas accès aux résultats détaillés.' };
    }
    if (!action.master_key_encrypted) {
      return { key: null, status: 403, error: 'Résultats indisponibles par lien pour cette action (ancienne action : utilisez la clé maître).' };
    }
    const key = unsealMasterKey(action.master_key_encrypted);
    if (!key) return { key: null, status: 500, error: 'Déchiffrement impossible (clé scellée illisible).' };
    return { key, status: 200 };
  }

  const okAnimator = action.animator_key_hash
    ? safeEqual(hashSecret(providedKey), action.animator_key_hash)
    : false;
  const okMaster = safeEqual(hashSecret(providedKey), action.master_key_hash);

  if (!okAnimator && !okMaster) {
    return { key: null, status: 403, error: 'Clé animateur incorrecte.' };
  }
  if (okMaster) return { key: providedKey, status: 200 };

  // Clé animateur valide : déchiffrement serveur via la clé scellée (migration 002).
  if (!action.master_key_encrypted) {
    return { key: null, status: 403, error: 'Le détail nécessite la clé maître (embarquée dans le lien créateur).' };
  }
  const key = unsealMasterKey(action.master_key_encrypted);
  if (!key) return { key: null, status: 500, error: 'Déchiffrement impossible (clé scellée illisible).' };
  return { key, status: 200 };
}

/** Déchiffre une porte (ligne `doors`) avec la clé maître. */
function decryptDoor(door, key) {
  const decode = (value) => (value ? decrypt(value, key) : null);
  return {
    id: door.id,
    team: decode(door.team),
    building: decode(door.building),
    floor: decode(door.floor),
    doorNumber: decode(door.door_number),
    interaction: decode(door.interaction),
    details: decode(door.details),
    electoral: decode(door.electoral),
    contact: door.contact === true,
    createdAt: door.created_at
  };
}

router.post('/actions/:id/export', async (req, res) => {
  const actionId = req.params.id;
  try {
    if (!isValidUUID(actionId)) {
      return res.status(400).json({ error: "Identifiant d'action invalide." });
    }

    const action = await loadAction(actionId);
    if (!action) return res.status(404).json({ error: 'Action introuvable.' });

    const access = await resolveDecryptKey(action, req.body || {});
    if (access.status !== 200) return res.status(access.status).json({ error: access.error });

    const { data: doors, error } = await supabase
      .from('doors')
      .select('*')
      .eq('action_id', actionId)
      .order('created_at', { ascending: true });
    if (error) throw error;

    const decrypted = (doors || []).map((door) => decryptDoor(door, access.key));

    return res.json({
      action: {
        id: action.id,
        name: action.name ? decrypt(action.name, access.key) : null,
        createdAt: action.created_at
      },
      total: decrypted.length,
      doors: decrypted
    });
  } catch (e) {
    console.error('Erreur export:', e.message);
    return res.status(500).json({ error: "Erreur serveur lors de l'export." });
  }
});

// ---------------------------------------------------------------------------
// Summary : compteurs agrégés, sans aucune donnée nominative
// ---------------------------------------------------------------------------

/** Clé de déchiffrement pour /summary (clé maître OU jeton animateur/GA). */
async function resolveSummaryKey(action, { masterKey, token }) {
  if (!masterKey && !token) {
    return { key: null, status: 400, error: 'La clé ou un lien est requis pour consulter les statistiques.' };
  }
  if (token) {
    const decoded = await resolveLink(token);
    if (!decoded || decoded.actionId !== action.id) {
      return { key: null, status: 403, error: 'Lien invalide pour cette action.' };
    }
    if (!action.master_key_encrypted) {
      return { key: null, status: 403, error: 'Stats indisponibles par lien pour cette action (ancienne action).' };
    }
    const key = unsealMasterKey(action.master_key_encrypted);
    if (!key) return { key: null, status: 500, error: 'Déchiffrement impossible.' };
    return { key, status: 200 };
  }
  if (!safeEqual(hashSecret(masterKey), action.master_key_hash)) {
    return { key: null, status: 403, error: 'Clé incorrecte.' };
  }
  return { key: masterKey, status: 200 };
}

/**
 * Classe une interaction (texte déchiffré) dans une des 4 catégories.
 * Conserve la compatibilité avec les libellés historiques (7 pastilles).
 * @param {string} label
 * @returns {'porteFermee'|'refus'|'soutien'|'neutre'|null}
 */
function classifyInteraction(label) {
  const s = String(label || '').toLowerCase();
  if (s.includes('fermée') || s.includes('fermee') || s.includes('pas de réponse') || s.includes('pas de reponse') || s.includes('ne sonne pas')) return 'porteFermee';
  if (s.includes('refus')) return 'refus';
  if (s.includes('soutien') || s.includes('adhérent') || s.includes('adherent')) return 'soutien';
  if (s.includes('indécis') || s.includes('indecis') || s.includes('ouverte') || s.includes('sympa') || s.includes('intéress') || s.includes('interess')) return 'neutre';
  return null;
}

/** Vrai si l'interaction correspond à une porte fermée / personne absente. */
function isClosedInteraction(label) {
  return classifyInteraction(label) === 'porteFermee';
}

router.post('/actions/:id/summary', async (req, res) => {
  const actionId = req.params.id;
  try {
    if (!isValidUUID(actionId)) {
      return res.status(400).json({ error: "Identifiant d'action invalide." });
    }

    const action = await loadAction(actionId);
    if (!action) return res.status(404).json({ error: 'Action introuvable.' });

    const access = await resolveSummaryKey(action, req.body || {});
    if (access.status !== 200) return res.status(access.status).json({ error: access.error });

    const { data: doors, error } = await supabase
      .from('doors')
      .select('interaction, contact, electoral, created_at')
      .eq('action_id', actionId);
    if (error) throw error;

    const counts = { porteFermee: 0, neutre: 0, refus: 0, soutien: 0 };
    const electoral = { 'non-aborde': 0, 'inscrit-idf': 0, 'inscrit-ailleurs': 0, 'ne-peut-pas': 0, 'ne-veut-pas': 0 };
    // 🔙 Compat : anciens champs encore renvoyés (bot Telegram pas forcément redéployé).
    const legacy = { sympathique: 0, interesse: 0, adherent: 0, absent: 0, neSonnePas: 0 };
    // ⏰ Créneaux de 15 min, heure de Paris (agrégat anonyme exposable aux militants).
    const parisTime = new Intl.DateTimeFormat('fr-FR', {
      timeZone: 'Europe/Paris',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    });
    const slots = new Map();

    for (const door of doors || []) {
      if (!door.interaction) continue;
      const label = decrypt(door.interaction, access.key) || '';
      const s = label.toLowerCase();
      const category = classifyInteraction(label);
      if (category) counts[category]++;

      // Bucket horaire
      const closed = category === 'porteFermee';
      if (door.created_at) {
        const parts = parisTime.formatToParts(new Date(door.created_at));
        const hh = Number((parts.find((p) => p.type === 'hour') || {}).value || 0);
        const mm = Number((parts.find((p) => p.type === 'minute') || {}).value || 0);
        const start = Math.floor((hh * 60 + mm) / 15) * 15;
        const bucket = slots.get(start) || { total: 0, ouvertes: 0 };
        bucket.total++;
        if (!closed) bucket.ouvertes++;
        slots.set(start, bucket);
      }

      // Situation électorale : uniquement sur les portes ouvertes.
      if (!closed) {
        const value = ((door.electoral ? decrypt(door.electoral, access.key) : '') || '').toLowerCase();
        if (electoral[value] !== undefined) electoral[value]++;
      }

      // Compat anciens libellés
      if (s.includes('sympa')) legacy.sympathique++;
      else if (s.includes('intéress') || s.includes('interess')) legacy.interesse++;
      else if (s.includes('adhérent') || s.includes('adherent')) legacy.adherent++;
      else if (s.includes('pas de réponse') || s.includes('pas de reponse')) legacy.absent++;
      else if (s.includes('ne sonne pas')) legacy.neSonnePas++;
    }

    const total = (doors || []).length;
    const porteOuverte = counts.neutre + counts.refus + counts.soutien;
    const positifs = counts.neutre + counts.soutien;
    const contacts = (doors || []).filter((door) => door.contact === true).length;

    return res.json({
      total,
      ...counts,
      indecis: counts.neutre, // compat ancien bot
      porteOuverte,
      porteFermeeTotal: counts.porteFermee,
      ...legacy,
      positifs,
      pourcentage_positifs: total ? Math.round((positifs / total) * 100) : 0,
      contacts,
      electoral,
      creneaux15: [...slots.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([slot, value]) => ({ slot, total: value.total, ouvertes: value.ouvertes })),
      pourcentage_contacts: total ? Math.round((contacts / total) * 100) : 0
    });
  } catch (e) {
    console.error('Erreur summary:', e.message);
    return res.status(500).json({ error: 'Erreur serveur lors du calcul des stats.' });
  }
});

module.exports = router;
