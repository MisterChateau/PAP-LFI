/**
 * PAP-LFI — Serveur Express (point d'assemblage).
 *
 * Ce fichier ne contient plus de logique métier : il monte les middlewares et
 * les routeurs, puis démarre l'écoute. Le détail est réparti ainsi :
 *
 *   middleware.js        sécurité (helmet/CSP), rate limiting, statique, SPA
 *   validate.js          assainissement des entrées
 *   linkResolver.js      codes courts / tokens opaques → { actionId, key, role }
 *   routes/links.js      GET  /api/link/:token
 *   routes/actions.js    POST /api/actions
 *   routes/doors.js      POST /api/actions/:id/doors
 *   routes/exports.js    POST /api/actions/:id/export | /summary
 *   routes/purge.js      POST /api/actions/:id/purge + purge RGPD automatique
 *
 * Données : Supabase (service_role uniquement ; RLS active sans policy publique).
 * Chiffrement : AES-256-GCM applicatif, clé maître détenue par le lien participant.
 */

const express = require('express');

const { globalLimiter, installSecurity, installDebugRoute, installStatic } = require('./middleware');
const linksRoutes = require('./routes/links');
const actionsRoutes = require('./routes/actions');
const doorsRoutes = require('./routes/doors');
const exportsRoutes = require('./routes/exports');
const { router: purgeRoutes, startRetentionJob } = require('./routes/purge');

const app = express();

// Corps JSON borné : une porte fait quelques centaines d'octets.
app.use(express.json({ limit: '1mb' }));

installSecurity(app);
app.use('/api/', globalLimiter());
installDebugRoute(app);
installStatic(app);

app.use('/api', linksRoutes);
app.use('/api', actionsRoutes);
app.use('/api', doorsRoutes);
app.use('/api', exportsRoutes);
app.use('/api', purgeRoutes);

// `require.main === module` : on n'ouvre un port que si le fichier est lancé
// directement (node src/server.js). Les tests peuvent importer `app` sans serveur.
if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`✅ PAP-LFI démarré sur http://localhost:${PORT}`);
    startRetentionJob();
  });
}

module.exports = app;
