/**
 * PAP-LFI — Création d'une action de porte-à-porte.
 *
 * POST /api/actions  { name }
 *
 * Le serveur génère lui-même :
 *  - la clé maître (64 hex) : chiffre les portes, embarquée dans le lien participant ;
 *  - une clé animateur (laissez-passer pour les résultats détaillés) ;
 *  - des codes courts par rôle (/r/, /a/, /g/), plus robustes que les longs tokens
 *    (qui se font tronquer dans Telegram/SMS).
 */

const express = require('express');
const crypto = require('crypto');
const supabase = require('../db');
const { encrypt, hashSecret, sealMasterKey } = require('../crypto');
const { createToken, generateShortCode, DEFAULT_EXPIRES_DAYS } = require('../link');
const { sanitizeInput } = require('../validate');
const { createActionLimiter } = require('../middleware');

const router = express.Router();

/**
 * Crée un code court unique pour un rôle donné.
 * @param {string} actionId
 * @param {'participant'|'animator'|'ga'} role
 * @param {string} expiresAt ISO
 * @returns {Promise<string|null>} code créé, ou null si la table short_links est indisponible
 */
async function createShortLink(actionId, role, expiresAt) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateShortCode();
    const { error } = await supabase.from('short_links').insert({ code, action_id: actionId, role, expires_at: expiresAt });
    if (!error) return code; // sinon collision de PK → on retente
  }
  return null;
}

router.post('/actions', createActionLimiter(), async (req, res) => {
  try {
    const { name } = req.body || {};
    const cleanName = sanitizeInput(name, 150);
    if (!cleanName) return res.status(400).json({ error: "Le nom de l'action est requis." });

    const masterKey = crypto.randomBytes(32).toString('hex');
    const animatorKey = crypto.randomBytes(32).toString('hex');

    // 🔒 Le nom de l'action est chiffré : une fuite Supabase ne révèle pas
    // où et quand le parti fait du terrain.
    const { data: action, error } = await supabase
      .from('actions')
      .insert({
        name: encrypt(cleanName, masterKey),
        master_key_hash: hashSecret(masterKey),
        // Copie scellée avec APP_SECRET : permet au serveur de déchiffrer pour
        // un animateur légitime sans lui transmettre la clé maître.
        master_key_encrypted: sealMasterKey(masterKey),
        animator_key_hash: hashSecret(animatorKey)
      })
      .select()
      .single();

    if (error) throw error;

    // 🔗 Codes courts par rôle. Si la migration 003 n'est pas passée, on continue
    // avec les tokens longs : le service reste fonctionnel.
    const short = {};
    try {
      const expiresAt = new Date(Date.now() + DEFAULT_EXPIRES_DAYS * 24 * 60 * 60 * 1000).toISOString();
      for (const role of ['participant', 'animator', 'ga']) {
        const code = await createShortLink(action.id, role, expiresAt);
        if (code) short[role] = code;
      }
    } catch (e) {
      console.warn('short_links indisponible (migration 003 non passée ?):', e.message);
    }

    return res.status(201).json({
      id: action.id,
      name: cleanName,
      token: createToken(action.id, masterKey),
      animatorToken: createToken(action.id, null, undefined, 'animator'),
      gaToken: createToken(action.id, null, undefined, 'ga'),
      shortCode: short.participant || null,
      animatorShortCode: short.animator || null,
      gaShortCode: short.ga || null,
      message:
        "Action créée. Partagez le lien participants aux équipes, gardez le lien résultats pour l'animateur."
    });
  } catch (e) {
    console.error('Erreur création action:', e.message);
    return res.status(500).json({ error: 'Erreur serveur lors de la création.' });
  }
});

module.exports = router;
