/**
 * PAP-LFI — Middlewares Express : sécurité, limites de débit, fichiers statiques.
 *
 * Séparé de server.js pour que la logique métier (routes) reste lisible.
 */

const path = require('path');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

/**
 * En-têtes de sécurité (helmet) + CSP adaptée au front.
 *
 * ⚠️ `unsafe-inline` reste nécessaire pour les attributs `onclick` du HTML
 * (scriptSrcAttr). Les scripts eux-mêmes sont désormais des fichiers séparés
 * (/js/*.js), mais les handlers inline subsistent dans le markup.
 * Toutes les valeurs affichées passent par esc() côté client.
 */
function installSecurity(app) {
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          scriptSrcAttr: ["'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          // 🇫🇷 BAN (Base Adresse Nationale) : reverse-geocoding officiel, gratuit, sans clé.
          connectSrc: ["'self'", 'https://api-adresse.data.gouv.fr'],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"]
        }
      },
      referrerPolicy: { policy: 'no-referrer' }
    })
  );

  // Derrière le proxy Render : req.ip doit refléter l'IP client (X-Forwarded-For),
  // sinon tous les limiteurs par IP partagent le même seau.
  app.set('trust proxy', 1);
}

/**
 * Limiteur global anti-abus.
 *
 * Volontairement large : sur le terrain, plusieurs militants peuvent partager
 * une même IP publique (wifi de permanence, hotspot, CGNAT mobile).
 * @returns {import('express').RequestHandler}
 */
function globalLimiter() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 1000,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Trop de requêtes. Réessayez dans quelques minutes.' }
  });
}

/**
 * Limiteur strict réservé à la création d'action (seule surface de spam :
 * endpoint non authentifié qui insère en base).
 * @returns {import('express').RequestHandler}
 */
function createActionLimiter() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Trop de créations d'action. Réessayez dans quelques minutes." }
  });
}

/**
 * Route de diagnostic CGNAT (désactivée sauf DEBUG_IP=1).
 * Ne stocke rien : compteurs en mémoire, remis à zéro au redéploiement.
 * @param {import('express').Express} app
 */
function installDebugRoute(app) {
  if (process.env.DEBUG_IP !== '1') {
    app.get('/api/debug/ip', (req, res) => res.status(404).json({ error: 'Not found' }));
    return;
  }

  console.warn('🔎 DEBUG_IP activé : /api/debug/ip est exposé (à désactiver après le test).');
  const seenIps = new Map();

  app.get('/api/debug/ip', (req, res) => {
    const record = seenIps.get(req.ip) || { count: 0, firstSeen: new Date().toISOString(), uas: new Set() };
    record.count++;
    record.lastSeen = new Date().toISOString();
    const ua = String(req.headers['user-agent'] || '').slice(0, 80);
    if (record.uas.size < 20) record.uas.add(ua);
    seenIps.set(req.ip, record);

    res.json({
      seenIp: req.ip,
      xForwardedFor: req.headers['x-forwarded-for'] || null,
      distinctIpsSoFar: seenIps.size,
      ips: [...seenIps.entries()].map(([ip, value]) => ({
        ip,
        count: value.count,
        lastSeen: value.lastSeen,
        uas: [...value.uas]
      }))
    });
  });
}

/**
 * Fichiers statiques + routes SPA.
 *
 * ⚠️ sw.js doit être servi depuis la racine et ne jamais être mis en cache,
 * sinon les mises à jour du front restent bloquées sur les téléphones.
 * @param {import('express').Express} app
 */
function installStatic(app) {
  app.get('/sw.js', (req, res) => {
    res.set('Content-Type', 'application/javascript; charset=utf-8');
    res.set('Service-Worker-Allowed', '/');
    res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(path.join(PUBLIC_DIR, 'sw.js'));
  });

  app.use(
    require('express').static(PUBLIC_DIR, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.webmanifest')) {
          res.set('Content-Type', 'application/manifest+json; charset=utf-8');
        }
        // Jamais de cache HTTP pour le HTML ni le service worker : ils doivent
        // toujours être revalidés pour que les téléphones prennent la MAJ.
        if (filePath.endsWith('.html') || filePath.endsWith('sw.js')) {
          res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
        }
      }
    })
  );

  const sendApp = (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  // Toutes les entrées SPA servent la même app ; le front lit le rôle dans l'URL.
  app.get('/action/:uuid', sendApp);
  app.get('/r/:token', sendApp);
  app.get('/a/:token', sendApp);
  app.get('/g/:token', sendApp);
}

module.exports = { installSecurity, installDebugRoute, installStatic, globalLimiter, createActionLimiter };
