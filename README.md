# ✊ PAP-LFI — Porte-à-Porte LFI

Application web de **porte-à-porte** pour les actions militantes de La France Insoumise.

## Problème résolu
Aujourd'hui, le porte-à-porte se fait sur **papier** : chaque équipe note étage, numéro et interaction, puis le créateur de l'action compile tout à la main dans un document.

**PAP-LFI numérise ce processus** : saisie rapide sur téléphone + compilation automatique.

## Fonctionnalités
- 📱 **Saisie mobile ultra-rapide** : gros boutons, peu de champs, pensée pour le terrain
- 🚪 Chaque porte : **n° de rue + rue (obligatoires)**, étage, n° de porte, type d'interaction, notes
- 📍 **Aide GPS optionnelle** : bouton pour pré-remplir la rue depuis la position (reverse-geocoding Nominatim/OSM), jamais bloquant
- 🔐 **Chiffrement AES-256-GCM** : les données sont chiffrées avec la clé maître, illisibles même si la BDD est volée
- 📊 **Compilation automatique** : tableau + export CSV, **triés par rue → n° de rue → date**
- 🕵️ **Anonymat des militants** : pas de compte, pas d'info perso, juste un code d'équipe (hashé)

## Types d'interaction
| Code | Libellé |
|------|---------|
| `pas-reponse` | 📬 Pas de réponse |
| `sympa` | 😊 Sympathique |
| `interesse` | 🤝 Intéressé·e |
| `adherent` | ❤️ Adhérent·e |
| `indecis` | 🗳️ Indécis·e |
| `refus` | 🙅 Refus / hostile |
| `ne-sonne-pas` | ♿ Ne sonne pas |

## Sécurité
- **Chiffrement applicatif** : AES-256-GCM, clé AES dérivée de la clé maître par **HKDF** (clé maître aléatoire 256 bits, pas un mot de passe : PBKDF2 serait inutilement lent). Format stocké : `iv:tag:ciphertext` en base64.
- **Clé maître créateur** : seule clé capable de déchiffrer toutes les données
- **Rôle animateur / GA** : une **clé animateur** dédiée (`animator_key_hash`) et un **lien dédié** (`/a/…` animateur, `/g/…` GA) déverrouillent la vue détail/export ; les participants ne voient que la saisie et les agrégats. Le serveur déchiffre pour les animateurs via la **clé maître scellée** (`master_key_encrypted`, chiffrée avec `APP_SECRET`) : l'animateur n'a jamais la clé maître. Migrations : `migrations/001_add_animator_key.sql` puis `002_master_key_encrypted.sql`.
- **Codes d'équipe** : chiffrés comme les autres champs (le créateur peut les relire, la base non)
- **Même si la base Supabase est compromise, rien n'est exploitable** sans la clé maître

## Techno
- **Back** : Node.js + Express
- **BDD** : **Supabase** (PostgreSQL hébergé, gratuit + persistant)
- **Front** : HTML/JS vanilla, mobile-first (aucun framework lourd)
- **Hébergement** : Render (gratuit)

## Organisation du code

```
src/
  server.js          point d'assemblage : middlewares + routeurs + écoute
  middleware.js      sécurité (helmet/CSP), rate limiting, statique, routes SPA
  validate.js        assainissement des entrées (longueur, HTML, caractères de contrôle)
  linkResolver.js    codes courts / tokens opaques → { actionId, key, role }
  crypto.js          AES-256-GCM : encrypt/decrypt, hash, scellement de la clé maître
  link.js            génération/décodage des tokens opaques + codes courts
  db.js              client Supabase (service_role)
  routes/
    links.js         GET  /api/link/:token
    actions.js       POST /api/actions
    doors.js         POST /api/actions/:id/doors
    exports.js       POST /api/actions/:id/export | /summary
    purge.js         POST /api/actions/:id/purge + purge RGPD automatique

public/
  index.html         structure HTML uniquement (plus de JS inline volumineux)
  sw.js              service worker (cache coquille, réseau d'abord)
  js/
    config.js        constantes métier (états, libellés, clés localStorage)
    state.js         état applicatif en mémoire
    utils.js         esc, adresses, formatage, presse-papiers
    storage.js       file offline + dernière adresse + badge de synchro
    api.js           appels HTTP (aucun accès au DOM)
    views.js         navigation entre vues, création d'action, ouverture d'un lien
    saisie.js        formulaire terrain, compteur, GPS
    addresses.js     regroupement par adresse (tolérant aux fautes de frappe)
    stats.js         résultats, graphiques SVG, horaires, CSV, purge
    pwa.js           installation PWA + mises à jour du service worker
    app.js           point d'entrée (chargé en dernier)
```

**Tests** :

```bash
npm test                  # tests unitaires (node:test) : crypto, liens, validation, interactions, utils front
npm run test:integration  # 25 assertions serveur (faux Supabase en mémoire, aucun réseau)
npm run test:all          # les deux
```

## Installation locale
```bash
npm install

# Créer un fichier .env avec :
# SUPABASE_URL=https://VOTRE-PROJET.supabase.co
# SUPABASE_SERVICE_ROLE_KEY=votre-clé-service-role

npm start   # ou : npm run dev
# → http://localhost:3000
```

## Configuration Supabase
1. Créez un projet sur [supabase.com](https://supabase.com) (gratuit)
2. Dans le **SQL Editor**, exécutez le contenu de `supabase_schema.sql`
   - Base existante ? Exécutez aussi les migrations de `migrations/` dans l'ordre (ex. `001_add_animator_key.sql`, `002_master_key_encrypted.sql`)
3. Récupérez dans **Settings → API** : l'URL et la clé `service_role`
4. Configurez ces valeurs en variables d'environnement (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`)

> 🔒 **Sécurité** : le serveur utilise la clé `service_role` (contourne la RLS).
> La clé `anon` publique n'est plus utilisée : les policies d'accès public ont été retirées.
> Si la clé `anon` fuit, elle ne donne accès à rien.

## Déploiement Render
1. Connectez votre repo GitHub `MisterChateau/PAP-LFI` sur Render
2. Render détecte `render.yaml` (Blueprint) → déploie `pap-lfi`
3. Dans le Dashboard Render → Service → Environment, ajoutez :
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `APP_SECRET`

## Utilisation
1. **Créateur** : entre un **nom d'action** → obtient un **lien opaque** `/r/<token>` à partager
2. **Équipes** : ouvrent le lien → arrivent **directement sur la saisie + compilation** (aucun UUID ni clé visible dans l'URL)
3. **Exit** : bouton dans la barre noire pour revenir à l'écran "Créer une action"

> 🔑 **Aucune clé à retenir** : la clé de chiffrement est **générée automatiquement** par le serveur (aléatoire, 64 caractères) et embarquée dans le lien opaque. L'utilisateur ne saisit que le nom de l'action.

## Sécurité du lien
- Le lien opaque `/r/<token>` contient l'UUID + la clé **chiffrés** avec le secret serveur (`APP_SECRET`)
- L'UUID et la clé ne sont **jamais visibles dans l'URL**
- La clé aléatoire est générée par le serveur, elle n'est jamais renvoyée en clair au navigateur (seulement dans le token)
- `APP_SECRET` doit être une longue chaîne aléatoire (voir `.env.example`)
- Les données restent chiffrées AES-256 en BDD même si le serveur est compromis

## Conformité RGPD
- **Anonymat des locataires** : aucune identité/nom n'est saisi (arbitrage : pas de nom = pas de contrainte lourde).
- ⚠️ **Ne jamais écrire de nom de locataire** dans le champ « Détails » (champ libre).
- **Rétention limitée** : les données (opinion politique + adresse) sont automatiquement purgées **30 jours** après la création de l'action (`src/routes/purge.js` → `RETENTION_DAYS`)
- **Purge automatique** : exécutée au démarrage du serveur + quotidiennement (pas besoin de cron externe)
- **Droit à l'effacement** : bouton « 🗑️ Supprimer les données » dans la compilation (avec double confirmation) pour effacer immédiatement toutes les portes d'une action

---
*Fait avec ✊ pour les camarades de terrain.*
