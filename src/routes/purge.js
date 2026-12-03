/**
 * PAP-LFI — Purge RGPD.
 *
 * Deux mécanismes :
 *  - manuel : POST /api/actions/:id/purge (créateur, clé maître requise) ;
 *  - automatique : suppression des actions dont la dernière activité dépasse
 *    la durée de rétention (30 jours), au démarrage puis une fois par jour.
 *
 * Motif : des données d'opinion politique + une adresse ne doivent pas être
 * conservées indéfiniment.
 */

const express = require('express');
const supabase = require('../db');
const { hashSecret, safeEqual } = require('../crypto');
const { isValidUUID } = require('../validate');

/** Durée de conservation des actions et de leurs portes. */
const RETENTION_DAYS = 30;
const RETENTION_MS = RETENTION_DAYS * 24 * 60 * 60 * 1000;

const router = express.Router();

/**
 * Supprime toutes les portes d'une action.
 * @param {string} actionId
 */
async function purgeDoors(actionId) {
  const { error } = await supabase.from('doors').delete().eq('action_id', actionId);
  if (error) throw error;
}

/**
 * Supprime les actions expirées (leurs portes suivent en cascade via la FK).
 * @returns {Promise<number>} nombre d'actions supprimées
 */
async function purgeExpiredActions() {
  const cutoff = new Date(Date.now() - RETENTION_MS).toISOString();
  const { data, error } = await supabase.from('actions').select('id').lt('created_at', cutoff);
  if (error) throw error;
  if (!data || data.length === 0) return 0;

  const ids = data.map((action) => action.id);
  const { error: deleteError } = await supabase.from('actions').delete().in('id', ids);
  if (deleteError) throw deleteError;
  return data.length;
}

/** Lance la purge automatique (démarrage + toutes les 24 h). */
function startRetentionJob() {
  const run = () =>
    purgeExpiredActions()
      .then((count) => count > 0 && console.log(`🧹 Purge RGPD : ${count} action(s) expirée(s) supprimée(s).`))
      .catch((e) => console.error('Erreur purge RGPD:', e.message));

  run();
  setInterval(run, 24 * 60 * 60 * 1000);
}

router.post('/actions/:id/purge', async (req, res) => {
  const actionId = req.params.id;
  try {
    if (!isValidUUID(actionId)) {
      return res.status(400).json({ error: "Identifiant d'action invalide." });
    }

    const { masterKey } = req.body || {};
    if (!masterKey) return res.status(400).json({ error: 'La clé maître est requise.' });

    const { data: action, error } = await supabase
      .from('actions')
      .select('master_key_hash')
      .eq('id', actionId)
      .maybeSingle();
    if (error) throw error;
    if (!action) return res.status(404).json({ error: 'Action introuvable.' });

    if (!safeEqual(hashSecret(masterKey), action.master_key_hash)) {
      return res.status(403).json({ error: 'Clé maître incorrecte.' });
    }

    await purgeDoors(actionId);
    return res.json({ message: 'Données supprimées.', deleted: true });
  } catch (e) {
    console.error('Erreur purge:', e.message);
    return res.status(500).json({ error: 'Erreur serveur lors de la purge.' });
  }
});

module.exports = { router, purgeDoors, purgeExpiredActions, startRetentionJob, RETENTION_DAYS };
