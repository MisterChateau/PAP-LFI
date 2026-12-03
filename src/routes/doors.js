/**
 * PAP-LFI — Enregistrement d'une porte toquée.
 *
 * POST /api/actions/:id/doors
 * Body : { teamCode, cipherKey, building, floor, doorNumber, interaction, details, contact, electoral }
 *
 * Tous les champs textuels sont chiffrés côté serveur (AES-256-GCM) avec la clé
 * maître fournie par le client. Seuls `contact` (booléen agrégé) et `created_at`
 * restent en clair : ce ne sont pas des données personnelles.
 *
 * 🔒 L'écriture exige la clé maître exacte : connaître l'UUID de l'action ne
 * suffit pas à injecter des lignes.
 */

const express = require('express');
const supabase = require('../db');
const { encrypt, hashSecret, safeEqual } = require('../crypto');
const { sanitizeInput, sanitizeCode, isValidUUID } = require('../validate');

const router = express.Router();

router.post('/actions/:id/doors', async (req, res) => {
  try {
    const actionId = req.params.id;
    if (!isValidUUID(actionId)) {
      return res.status(400).json({ error: "Identifiant d'action invalide." });
    }

    const { teamCode, cipherKey, building, floor, doorNumber, interaction, details, contact, electoral } =
      req.body || {};

    // Valeurs nettoyées avant chiffrement.
    const cleanTeam = sanitizeCode(teamCode, 50);
    const cleanBuilding = sanitizeInput(building, 200);
    const cleanFloor = sanitizeCode(floor, 20);
    const cleanDoor = sanitizeCode(doorNumber, 20);
    const cleanInteraction = sanitizeCode(interaction, 50);
    const cleanDetails = sanitizeInput(details, 1000);
    const cleanElectoral = sanitizeCode(electoral, 40);

    const { data: action, error: actionError } = await supabase
      .from('actions')
      .select('id, master_key_hash')
      .eq('id', actionId)
      .maybeSingle();

    if (actionError) throw actionError;
    if (!action) return res.status(404).json({ error: 'Action introuvable.' });

    if (!cipherKey || cipherKey.length < 4) {
      return res.status(400).json({ error: 'La clé de chiffrement est requise.' });
    }
    // Comparaison à temps constant : pas de fuite par timing.
    if (!safeEqual(hashSecret(cipherKey), action.master_key_hash)) {
      return res.status(403).json({ error: 'Clé de chiffrement invalide.' });
    }
    if (!cleanBuilding) {
      return res.status(400).json({ error: 'Le numéro et la rue sont obligatoires.' });
    }

    // Étage et n° de porte sont optionnels (maisons individuelles, portes simples).
    const { error } = await supabase.from('doors').insert({
      action_id: actionId,
      // Chiffrés (pas hachés) : le créateur peut les relire dans la compilation,
      // mais ils restent illisibles en base.
      team: cleanTeam ? encrypt(cleanTeam, cipherKey) : null,
      building: encrypt(cleanBuilding, cipherKey),
      floor: encrypt(cleanFloor, cipherKey),
      door_number: encrypt(cleanDoor, cipherKey),
      interaction: cleanInteraction ? encrypt(cleanInteraction, cipherKey) : null,
      details: cleanDetails ? encrypt(cleanDetails, cipherKey) : null,
      electoral: cleanElectoral ? encrypt(cleanElectoral, cipherKey) : null,
      contact: contact === true
    });

    if (error) throw error;
    return res.status(201).json({ message: 'Porte enregistrée.' });
  } catch (e) {
    console.error('Erreur enregistrement porte:', e.message);
    return res.status(500).json({ error: "Erreur serveur lors de l'enregistrement." });
  }
});

module.exports = router;
