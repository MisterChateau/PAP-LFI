/**
 * PAP-LFI — Regroupement des portes par adresse (avec tolérance aux fautes).
 *
 * Problème terrain : l'adresse est saisie à la main, souvent vite, parfois avec
 * une faute (« Jean Jaures », « République » sans accent, « bd Voltaire »).
 * Sans tolérance, la même rue apparaît en plusieurs blocs dans les résultats.
 *
 * Stratégie (volontairement prudente) :
 *  1. normalisation : minuscules, sans accents, abréviations développées ;
 *  2. regroupement exact sur (n° + rue normalisée) ;
 *  3. fusion des groupes voisins de MÊME NUMÉRO dont la rue est similaire
 *     (distance de Levenshtein ≥ 84 %) — on ne fusionne jamais deux numéros
 *     différents, ni deux rues courtes et éloignées.
 *
 * Le libellé affiché reste la première orthographe rencontrée.
 */

/** Seuil de similarité pour fusionner deux graphies d'une même rue. */
const ADDRESS_FUZZY_THRESHOLD = 0.84;

/** Longueur minimale d'une rue pour autoriser une fusion approximative. */
const ADDRESS_FUZZY_MIN_LEN = 6;

/** Abréviations courantes développées avant comparaison. */
const STREET_ABBREVIATIONS = [
  // ⚠️ Le point OU un espace est obligatoire : sinon « av » remplacerait le
  // début de « avenue » (et « boul » celui de « boulevard »).
  [/\br\.\s*/g, 'rue '],
  [/\bav\.?\s+/g, 'avenue '],
  [/\bbd\.?\s+/g, 'boulevard '],
  [/\bboul\.?\s+/g, 'boulevard '],
  [/\bpl\.?\s+/g, 'place '],
  [/\bimp\.?\s+/g, 'impasse '],
  [/\ball\.?\s+/g, 'allee '],
  [/\bche\.?\s+/g, 'chemin ']
];

/**
 * Forme canonique d'un nom de rue, utilisée uniquement pour comparer.
 * @param {string} street
 * @returns {string}
 */
function canonicalStreet(street) {
  let value = String(street == null ? '' : street)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  STREET_ABBREVIATIONS.forEach(([pattern, replacement]) => {
    value = value.replace(pattern, replacement);
  });
  return value.replace(/\s+/g, ' ').trim();
}

/**
 * Distance de Levenshtein entre deux chaînes (itérative, O(n·m)).
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    previous = current;
  }
  return previous[b.length];
}

/**
 * Similarité entre deux chaînes, de 0 (différentes) à 1 (identiques).
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function similarity(a, b) {
  const longest = Math.max(a.length, b.length);
  if (longest === 0) return 1;
  return 1 - levenshtein(a, b) / longest;
}

/**
 * Deux rues désignent-elles probablement la même voie ?
 * @param {string} streetA
 * @param {string} streetB
 * @returns {boolean}
 */
function sameStreet(streetA, streetB) {
  const a = canonicalStreet(streetA);
  const b = canonicalStreet(streetB);
  if (!a || !b) return a === b;
  if (a === b) return true;
  if (Math.min(a.length, b.length) < ADDRESS_FUZZY_MIN_LEN) return false;
  return similarity(a, b) >= ADDRESS_FUZZY_THRESHOLD;
}

/**
 * Majuscule initiale pour l'affichage (« rue de la paix » → « Rue de la paix »).
 * N'altère pas les sigles ni les accents déjà saisis.
 * @param {string} value
 * @returns {string}
 */
function tidyCase(value) {
  const s = String(value || '').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/**
 * Choisit la graphie à afficher pour une adresse fusionnée.
 *
 * Trois critères, dans cet ordre :
 *  1. la plus FRÉQUENTE (le terrain a écrit 8 fois « Jean Jaurès » et 1 fois
 *     « Jean Jaures » → on garde la majorité) ;
 *  2. à égalité, la plus « centrale » (celle qui minimise la distance cumulée
 *     aux autres graphies — un médian, pas un choix arbitraire) ;
 *  3. à égalité parfaite, la première rencontrée (ordre chronologique).
 *
 * @param {{label:string, count:number, firstSeen:number}[]} variants
 * @returns {{label:string, variants:string[]}}
 */
function pickLabel(variants) {
  if (variants.length === 1) return { label: variants[0].label, variants: [] };

  const scored = variants.map((variant) => {
    const canonical = canonicalStreet(variant.label);
    const distance = variants.reduce((sum, other) => {
      if (other === variant) return sum;
      return sum + levenshtein(canonical, canonicalStreet(other.label));
    }, 0);
    return { ...variant, centrality: distance };
  });

  scored.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;          // 1. fréquence
    if (a.centrality !== b.centrality) return a.centrality - b.centrality; // 2. médian
    return a.firstSeen - b.firstSeen;                            // 3. chronologie
  });

  return {
    label: tidyCase(scored[0].label),
    // Autres graphies, pour information (title de la carte).
    variants: scored.slice(1).map((variant) => `${tidyCase(variant.label)} ×${variant.count}`)
  };
}

/**
 * Regroupe des portes par adresse, en fusionnant les graphies proches.
 * @param {Object[]} doors portes déchiffrées ({ building, interaction, contact })
 * @returns {{street:string, num:number, numRaw:string, total:number,
 *   'porte-fermee':number, neutre:number, refus:number, soutien:number,
 *   contacts:number, variants:string[]}[]}
 */
function groupDoorsByAddress(doors) {
  const groups = [];
  let seen = 0;

  (doors || []).forEach((door) => {
    const addr = parseAddr(door.building);
    const numRaw = addr.numRaw;

    // On cherche un groupe existant : même numéro + rue identique OU très proche.
    let group = groups.find((candidate) => candidate.numRaw === numRaw && sameStreet(candidate.street, addr.street));

    if (!group) {
      group = {
        street: addr.street,
        num: addr.num,
        numRaw,
        total: 0,
        'porte-fermee': 0,
        neutre: 0,
        refus: 0,
        soutien: 0,
        contacts: 0,
        // Graphies rencontrées pour cette adresse (affichage + diagnostic).
        spellings: new Map()
      };
      groups.push(group);
    }

    group.total++;
    const interaction = normInteraction(door.interaction);
    if (group[interaction] !== undefined) group[interaction]++;
    if (door.contact === true) group.contacts++;

    const rawStreet = String(addr.street || '').trim();
    if (rawStreet) {
      const entry = group.spellings.get(rawStreet);
      if (entry) entry.count++;
      else group.spellings.set(rawStreet, { label: rawStreet, count: 1, firstSeen: seen });
    }
    seen++;
  });

  return groups
    .map((group) => {
      const chosen = pickLabel([...group.spellings.values()]);
      const { spellings, ...rest } = group;
      return { ...rest, street: chosen.label || group.street, variants: chosen.variants };
    })
    .sort((a, b) => {
      const cmp = a.street.localeCompare(b.street, 'fr', { sensitivity: 'base' });
      return cmp !== 0 ? cmp : a.num - b.num;
    });
}
