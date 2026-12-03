/**
 * PAP-LFI — Routes de résolution des liens.
 *
 * GET /api/link/:token  →  { actionId, key, role }
 *
 * Accepte un code court (table short_links) ou un token opaque (rétro-compat).
 * 🔑 Pour un participant, la clé maître déscellée est renvoyée : le front en a
 * besoin pour chiffrer les portes. Pour animateur/GA, key = null (le serveur
 * déchiffre à leur place).
 */

const express = require('express');
const supabase = require('../db');
const { unsealMasterKey } = require('../crypto');
const { resolveLink, SHORT_CODE_RE } = require('../linkResolver');

const router = express.Router();

router.get('/link/:token', async (req, res) => {
  const raw = req.params.token;

  try {
    if (SHORT_CODE_RE.test(raw)) {
      const { data: link, error } = await supabase
        .from('short_links')
        .select('code, action_id, role, expires_at')
        .eq('code', raw)
        .maybeSingle();

      if (error) throw error;
      if (!link) return res.status(400).json({ error: 'Lien invalide ou expiré.' });
      if (link.expires_at && Date.now() > new Date(link.expires_at).getTime()) {
        return res.status(400).json({ error: 'Lien expiré.' });
      }

      let key = null;
      if (link.role === 'participant') {
        const { data: action } = await supabase
          .from('actions')
          .select('master_key_encrypted')
          .eq('id', link.action_id)
          .maybeSingle();
        key = action && action.master_key_encrypted ? unsealMasterKey(action.master_key_encrypted) : null;
        // Action créée avant la migration 002 : la clé n'a pas été scellée.
        if (!key) return res.status(409).json({ error: 'Ancienne action : utilisez le lien complet.' });
      }

      return res.json({ actionId: link.action_id, key, role: link.role || 'participant' });
    }

    const decoded = await resolveLink(raw);
    if (!decoded) return res.status(400).json({ error: 'Lien invalide ou expiré.' });
    return res.json(decoded);
  } catch (e) {
    console.error('Erreur résolution lien:', e.message);
    return res.status(500).json({ error: 'Erreur serveur lors de la résolution du lien.' });
  }
});

module.exports = router;
