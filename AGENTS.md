# AGENTS.md — PAP-LFI (notes techniques pour les agents)

Ce fichier documente l'architecture, les conventions et les pièges du projet **PAP-LFI**
(application de porte-à-porte LFI). À lire avant toute modification.

> Pour la présentation fonctionnelle, voir `README.md`.

---

## 🗂️ Structure

```
PAP-LFI/
├── src/
│   ├── server.js       # Point d'assemblage : middlewares + routeurs + écoute
│   ├── middleware.js   # helmet/CSP, rate limiting, statique, routes SPA
│   ├── validate.js     # sanitizeInput / sanitizeCode / isValidUUID
│   ├── linkResolver.js # Codes courts + tokens opaques → { actionId, key, role }
│   ├── db.js           # Client Supabase (service_role prioritaire, fallback anon)
│   ├── crypto.js       # AES-256-GCM : encrypt/decrypt, hash, scellement clé maître
│   ├── link.js         # Génération/décodage des tokens opaques + codes courts
│   └── routes/
│       ├── links.js    # GET  /api/link/:token
│       ├── actions.js  # POST /api/actions
│       ├── doors.js    # POST /api/actions/:id/doors
│       ├── exports.js  # POST /api/actions/:id/export | /summary
│       └── purge.js    # POST /api/actions/:id/purge + purge RGPD auto
├── public/
│   ├── index.html      # Structure HTML uniquement (CSS + balises <script>)
│   ├── sw.js           # Service worker (coquille, réseau d'abord)
│   └── js/             # modules front : config, state, utils, storage, api,
│                       #                     views, saisie, stats, pwa, app
├── demo/
│   ├── server.js       # Serveur de démo local (fichier JSON, sans Supabase)
│   └── test_server_modules.js  # 25 assertions serveur (faux Supabase en mémoire)
├── supabase_schema.sql  # Schéma BDD (tables actions + doors)
├── render.yaml     # Blueprint Render
└── .env.example
```

---

## 🗄️ Modèle de données (Supabase)

**`actions`** (campagnes) : `id` (uuid), `name` (chiffré), `master_key_hash`, `animator_key_hash`, `created_at`
- `master_key_hash` = clé **PARTICIPANT** (chiffre les données + accès à la saisie).
- `animator_key_hash` = clé **ANIMATEUR** (déverrouille la vue détail/export ; `NULL` = action créée avant la migration 001 → rétro-compat, clé maître = contrôle total).
- **Migration** : `migrations/001_add_animator_key.sql` (non destructive).

**`doors`** (portes visitées) : `id`, `action_id`, `team`, `building`, `floor`,
`door_number`, `interaction`, `details`, `created_at`
- **Toutes les colonnes de contenu sont chiffrées AES-256-GCM** côté serveur avant insert.
- RLS activée, **aucune policy publique** : seul le `service_role` (utilisé côté serveur) accède.

### ⚠️ Convention clé : la colonne `building`
- `building` stocke l'adresse au format uniforme **`"<n° de rue> <rue>"`** (ex : `"12 rue de la Paix"`).
- C'est **volontaire** : on réutilise la colonne existante pour éviter toute migration Supabase en prod.
- Le front **parse** `building` au tri via `parseAddr()` (regex `^(\d+)\s*[\s,]*\s*(.*)$`).
- Si un jour on veut des colonnes séparées (`street_number`, `street`), **prévoir une migration**
  et garder la rétrocompat de lecture des anciennes lignes.

---

## 🚪 Formulaire de saisie (public/index.html)

Champs actuels (ordre) :
1. **`N° rue`** (`#streetNumber`) — **OBLIGATOIRE**, `inputmode=numeric`
2. **`Rue`** (`#street`) — **OBLIGATOIRE**, pré-remplie par GPS, corrigeable
3. Bouton **📍 GPS (optionnel)** (`#gpsBtn`) → `fillFromGPS()`
4. `Étage` (`#floor`) — optionnel
5. `N° porte` (`#doorNumber`) — optionnel (appartement/porte, **≠ n° de rue**)
6. `Interaction` — obligatoire (un des codes d'`INTERACTIONS`)
7. `Équipe` (`#team`) — optionnel
8. `Détails` (`#details`) — optionnel

### ⚠️ Ne pas confondre
- **N° de rue** (`streetNumber`) : numéro dans l'adresse → sert au **regroupement du siège**.
- **N° porte** (`doorNumber`) : appartement/porte dans l'immeuble → suivi terrain.

### Persistance à la saisie
- À la validation, on **ne vide PAS** `streetNumber` ni `street` : la rue reste pré-remplie
  pour la porte suivante (même immeuble/rue). On vide seulement `floor`, `doorNumber`, `details`.
- `resetForm()` (changement d'action) vide tout, y compris la rue.
- Il n'y a **pas** de localStorage : la persistance est purement « valeur du champ non réinitialisée ».

---

## 📍 Aide GPS (optionnelle, jamais bloquante)

- `fillFromGPS()` : `navigator.geolocation` → reverse-geocoding **Nominatim (OpenStreetMap)**
  → pré-remplit `#street` (+ ville entre parenthèses) et `#streetNumber` si `house_number` dispo.
- **Anti-écrasement** : si `#street` contient déjà du texte, `confirm()` avant remplacement.
- **Timeouts courts** (6 s) : si échec/refus/hors-ligne → message clair, **la saisie manuelle reste disponible**.
- 🔒 **Aucune coordonnée GPS n'est stockée** : seul le texte corrigé par le militant part en BDD.

### ⚠️ CSP — piège à connaître
La CSP est configurée dans `src/middleware.js` (helmet). Elle **doit** autoriser Nominatim :
```js
connectSrc: ["'self'", "https://nominatim.openstreetmap.org"]
```
**Si on ajoute un autre service externe (autre géocodeur, etc.), il FAUT l'ajouter ici**, sinon
le `fetch()` est silencieusement bloqué par le navigateur.

---

## 📊 Compilation & tri (loadCompil)

- Récupère via `POST /api/actions/:id/export` (clé maître dans le **corps**, jamais dans l'URL).
- **Tri (tableau ET CSV)** : `parseAddr()` → **rue (alpha, localeCompare fr) → n° de rue (numérique) → date**.
  - ⚠️ Tri numérique obligatoire : sinon `"10"` passerait avant `"2"`.
  - Les adresses **sans numéro** sont reléguées en fin de groupe (`num: Infinity`).
- Colonnes du tableau/CSV : `Rue; N°; Étage; N° porte; Interaction; Détails; Équipe; Heure`.
- `exportCsv()` lit **les lignes du tableau déjà triées** → le CSV hérite du tri.

---

## 🔐 Sécurité — invariants à ne jamais casser

- **`APP_SECRET`** : ne **jamais** changer en prod → invaliderait tous les liens `/r/<token>` partagés.
- La **clé maître** circule dans le **corps** des POST (jamais en query string → pas de fuite logs/historique).
- Les valeurs affichées via `innerHTML` passent **toujours** par `esc()` (anti-XSS).
- `Referrer-Policy: no-referrer` : empêche la fuite de l'UUID/clé via le Referrer.
- Rate-limit : `limiter` global sur `/api/`, `writeLimiter` plus strict sur les écritures.

---

## 📜 RGPD — arbitrage de Chapi (2026-09-21)

**Décision product owner** : pas de contrainte RGPD lourde **tant qu'on ne note pas le nom
des locataires**. Les locataires restent **anonymes** (pas de nom, pas d'identité).
Cet arbitrage est volontaire : **ne pas re-rajouter de prudence RGPD non demandée**.

Points de vigilance conservés (compatibles avec l'arbitrage) :
- ⚠️ Le champ **`Détails` est libre** → consigne terrain : **NE JAMAIS y écrire de nom de locataire**.
  C'est la seule fuite possible vers des données nominatives.
- La **purge automatique à 30 jours** (`RETENTION_DAYS`) reste en place : durée limitée = posture solide.
- L'adresse + le type d'interaction constituent une donnée d'opinion politique ; c'est le
  **croisement** qui est sensible, pas le nom. Une donnée **non nominative** + **purge 30 j** = défendable.
- Ne jamais logger l'adresse en clair côté serveur.

---

## 🚀 Déploiement

- Prod : **Render** → `pap-lfi.onrender.com` (repo `MisterChateau/PAP-LFI`, branche `main`).
- **Tout push sur `main` déclenche un redéploiement automatique.**
- Variables d'env Render : `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_SECRET`.

### Test local
```bash
npm install
# créer .env (voir .env.example)
npm start          # ou npm run dev
# → http://localhost:3000 (ou PORT choisi)
```

### 🔄 Livraison d'une nouvelle version (PWA) — à faire à CHAQUE release

La PWA met à jour toute seule, mais **2 bumps sont obligatoires** sinon les téléphones
restent bloqués sur l'ancienne version :

1. **`CACHE_VERSION`** dans `public/sw.js` (ex. `v2026-10-11f`) → purge l'ancien cache à l'activation.
2. **`APP_VERSION`** dans `public/js/config.js` → version visible en pied de page (vérif de déploiement).

Ce qui est **déjà géré automatiquement** (ne pas casser) :
- `sw.js` servi en `no-cache, no-store` (détection des MAJ) — voir `src/middleware.js`.
- HTML en `no-store` + **réseau d'abord** dans le `fetch` du SW.
- `skipWaiting()` + `clients.claim()` → nouvelle version active immédiatement.
- Reload auto **uniquement s'il y avait déjà un contrôleur** (vraie MAJ) + vérif au retour au premier plan.
- L'action en cours est mémorisée en `localStorage` (persistant, effacé par « ✕ Exit ») → un F5,
  le reload de MAJ, ou la **réouverture de l'appli installée** rouvrent l'action (jamais de token dans l'URL).

> Vérif post-déploiement : `curl -s https://pap-lfi.onrender.com/ | grep APP_VERSION` doit
> afficher la nouvelle version.

---

## ✅ Checklist avant commit

- [ ] `for f in src/*.js src/routes/*.js public/js/*.js; do node --check "$f"; done` passe
- [ ] `npm run test:all` → tests unitaires 51/51 + intégration 25/25
- [ ] Si nouvel appel externe → **ajouté à `connectSrc`** dans la CSP
- [ ] Les valeurs affichées via `innerHTML` sont `esc()`-ées
- [ ] Pas de n° de rue / n° de porte confondus
- [ ] Testé le tri (rue → n° → date) si touché à la compilation
- [ ] **Release PWA** : `CACHE_VERSION` (sw.js) **et** `APP_VERSION` bumpés
- [ ] **Tags git** : taguer la version livrée (ex. `v1.2.x-…`)

---

## 🕓 Journal des changements notables

### 2026-09-21 — Adresse obligatoire + GPS + tri par n° de rue- **Demande terrain** : les militants ne saisissaient pas l'adresse (optionnelle) → données
  inexploitables pour l'organisateur. L'organisateur veut **regrouper par n° de rue**
  (le siège a une app à remplir par numéro de rue, et une équipe couvre plusieurs n° d'une rue).
- **Ajouté** : champs `N° rue` + `Rue` **obligatoires** (remplace l'ancien champ unique « Immeuble / rue »).
- **Ajouté** : bouton **GPS optionnel** (Nominatim) pour **uniformiser** la donnée d'adresse.
- **Ajouté** : tri **rue → n° de rue → date** dans le tableau et le CSV.
- **Technique** : colonne DB `building` réutilisée au format `"<n°> <rue>"` → **pas de migration**.
- Fichiers touchés : `public/index.html`, `src/server.js`.
