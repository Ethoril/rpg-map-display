// @ts-check

/**
 * Identifiant aléatoire au format UUID v4.
 *
 * ⛔ **`crypto.randomUUID` n'existe que dans un « contexte sécurisé »** — HTTPS ou `localhost`.
 * Servi sur une IP de réseau local en clair, il est absent, et l'appel jetait
 * `crypto.randomUUID is not a function` : la vue joueurs ne démarrait pas du tout. Constaté le
 * 23/08/2026 en éprouvant une branche sur la tablette, le seul moyen de valider une tranche de
 * rendu avant publication.
 *
 * ⭐ Ce n'est pas une dégradation : `crypto.getRandomValues`, lui, **est** exposé hors contexte
 * sécurisé, et il porte la même qualité d'aléa. Le dernier repli sur `Math.random` ne sert que
 * les environnements sans Web Crypto du tout — aucun navigateur cible aujourd'hui.
 *
 * ⚠ À n'employer que pour des identités et des clés d'idempotence, **jamais pour un secret** :
 * un identifiant de pion, de client ou d'événement, comme les quatre appels d'origine.
 *
 * @returns {string}
 */
export function identifiantAleatoire() {
  const c = typeof crypto !== 'undefined' ? crypto : undefined;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();

  if (c && typeof c.getRandomValues === 'function') {
    const o = c.getRandomValues(new Uint8Array(16));
    o[6] = (o[6] & 0x0f) | 0x40; // version 4
    o[8] = (o[8] & 0x3f) | 0x80; // variante RFC 4122
    const h = Array.from(o, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  const r = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
  return `${r()}${r()}-${r()}-4${r().slice(1)}-a${r().slice(1)}-${r()}${r()}${r()}`;
}

/**
 * @typedef {import('./types.js').Campaign} Campaign
 * @typedef {import('./types.js').Level} Level
 * @typedef {import('./types.js').LevelVariant} LevelVariant
 * @typedef {import('./types.js').Token} Token
 */

import {
  STATUS_MARKER_IDS, HEALTH_STATE_IDS, VISION_MAX_RANGE_CELLS, LINKED_PLACES_MAX,
  DRAWING_MAX_POINTS, DRAWINGS_MAX_PER_LEVEL, DRAWING_WIDTH_MAX_CELLS,
} from './constants.js';

/** @typedef {import('./constants.js').StatusMarker} StatusMarker */

const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const STATUS_MARKER_SET = new Set(STATUS_MARKER_IDS);
const HEALTH_STATE_SET = new Set(HEALTH_STATE_IDS);

/**
 * Garde de type vérifiant si une valeur est un identifiant de marqueur d'état valide.
 * @type {(v: unknown) => v is StatusMarker}
 */
export function isStatusMarker(val) {
  return typeof val === 'string' && STATUS_MARKER_SET.has(/** @type {StatusMarker} */ (val));
}

/**
 * Valide si une valeur est une couleur CSS au format `#RRGGBB`.
 * @param {unknown} val
 * @returns {boolean}
 */
export function isValidHexColor(val) {
  return typeof val === 'string' && HEX_COLOR_REGEX.test(val);
}

/**
 * Normalise une chaîne de couleur héritée (ex. ARGB "ffffffff", "ffF7EAE4", "F7EAE4") vers "#RRGGBB".
 *
 * @param {unknown} rawColor
 * @returns {{ color: string, warning?: string, changed: boolean }}
 */
export function normalizeColor(rawColor) {
  if (typeof rawColor === 'string') {
    const trimmed = rawColor.trim();
    if (HEX_COLOR_REGEX.test(trimmed)) {
      return { color: trimmed, changed: false };
    }
    if (/^[0-9a-fA-F]{8}$/.test(trimmed)) {
      const alpha = trimmed.slice(0, 2);
      const rgb = trimmed.slice(2);
      const color = `#${rgb}`;
      let warning;
      if (alpha.toLowerCase() !== 'ff') {
        warning = `Conversion de la couleur ARGB "${trimmed}" en "${color}" (alpha "${alpha}" ignoré)`;
      } else {
        warning = `Normalisation de la couleur ARGB "${trimmed}" au format "#RRGGBB" ("${color}")`;
      }
      return { color, warning, changed: true };
    }
    if (/^[0-9a-fA-F]{6}$/.test(trimmed)) {
      const color = `#${trimmed}`;
      return {
        color,
        warning: `Normalisation de la couleur "${trimmed}" au format "#RRGGBB" ("${color}")`,
        changed: true,
      };
    }
  }

  const displayVal = typeof rawColor === 'string' ? `"${rawColor}"` : String(rawColor);
  return {
    color: '#ffffff',
    warning: `Couleur invalide ${displayVal}, normalisée vers "#ffffff"`,
    changed: true,
  };
}

/**
 * Normalise l'ensemble des couleurs d'un document de campagne sur les 8 chemins définis par le schéma.
 * Convertit les formats hérités (ARGB, hex sans #) vers "#RRGGBB" et signale les conversions via console.warn.
 *
 * **Fonction pure : l'entrée n'est jamais mutée.** Elle travaille sur une copie
 * et la retourne. Muter l'argument échouait sur un document gelé — et
 * `getCampaign()` en renvoie un — avec un `Cannot assign to read only property`
 * maquillé en « document invalide », soit précisément le diagnostic trompeur que
 * ce contrôle de couleurs est censé supprimer.
 *
 * @param {any} campaign
 * @returns {any} copie normalisée (ou l'entrée telle quelle si ce n'est pas un objet)
 */
export function normalizeCampaignColors(campaign) {
  if (!campaign || typeof campaign !== 'object') return campaign;

  campaign = structuredClone(campaign);

  if (Array.isArray(campaign.levels)) {
    for (const level of campaign.levels) {
      if (!level || typeof level !== 'object') continue;
      const levelId = level.id || 'inconnu';

      // 1. GridConfig.color
      if (level.grid && typeof level.grid.color === 'string' && !isValidHexColor(level.grid.color)) {
        const res = normalizeColor(level.grid.color);
        level.grid.color = res.color;
        if (res.warning) {
          console.warn(`[schema] Étage "${levelId}" grid.color : ${res.warning}`);
        }
      }

      // 2. Light.color
      if (Array.isArray(level.lights)) {
        for (const light of level.lights) {
          if (light && typeof light.color === 'string' && !isValidHexColor(light.color)) {
            const res = normalizeColor(light.color);
            light.color = res.color;
            if (res.warning) {
              console.warn(`[schema] Étage "${levelId}" lumière "${light.id || 'inconnue'}" color : ${res.warning}`);
            }
          }
        }
      }

      // 3. AmbientLight.color — ⛔ plus rien à normaliser : le champ est retiré (UX-07). Un
      //    `color` présent dans une campagne enregistrée traverse sans être touché ni relu.
    }
  }

  // 4. Token.borderColor et 5. Token.emitsLight.color
  if (Array.isArray(campaign.tokens)) {
    for (const token of campaign.tokens) {
      if (!token || typeof token !== 'object') continue;
      const tokenId = token.id || 'inconnu';

      if (typeof token.borderColor === 'string' && !isValidHexColor(token.borderColor)) {
        const res = normalizeColor(token.borderColor);
        token.borderColor = res.color;
        if (res.warning) {
          console.warn(`[schema] Pion "${tokenId}" borderColor : ${res.warning}`);
        }
      }

      if (token.emitsLight && typeof token.emitsLight.color === 'string' && !isValidHexColor(token.emitsLight.color)) {
        const res = normalizeColor(token.emitsLight.color);
        token.emitsLight.color = res.color;
        if (res.warning) {
          console.warn(`[schema] Pion "${tokenId}" emitsLight.color : ${res.warning}`);
        }
      }
    }
  }

  // 6. Template.color et normalisation L-10 (origin: Cell -> MapPoint au centre de case, directionDeg, suppression de cells)
  if (Array.isArray(campaign.templates)) {
    const levelsMap = new Map();
    if (Array.isArray(campaign.levels)) {
      for (const l of campaign.levels) {
        if (l && l.id) levelsMap.set(l.id, l);
      }
    }
    for (const template of campaign.templates) {
      if (!template || typeof template !== 'object') continue;
      const templateId = template.id || 'inconnu';
      if (typeof template.color === 'string' && !isValidHexColor(template.color)) {
        const res = normalizeColor(template.color);
        template.color = res.color;
        if (res.warning) {
          console.warn(`[schema] Gabarit "${templateId}" color : ${res.warning}`);
        }
      }

      // Normalisation L-10 : origin {a, b} -> {x, y} au centre de la case sans aucun import de grid/*
      if (template.origin && typeof template.origin === 'object') {
        const orig = /** @type {any} */ (template.origin);
        if (typeof orig.x !== 'number' && typeof orig.a === 'number' && typeof orig.b === 'number') {
          const level = levelsMap.get(template.levelId);
          const pxPerCell = level && typeof level.pxPerCell === 'number' && level.pxPerCell > 0 ? level.pxPerCell : 140;
          template.origin = {
            x: (orig.a + 0.5) * pxPerCell,
            y: (orig.b + 0.5) * pxPerCell,
          };
        }
      }

      if (typeof template.directionDeg !== 'number' || !Number.isFinite(template.directionDeg)) {
        template.directionDeg = 0;
      }

      if ('cells' in template) {
        delete template.cells;
      }
    }
  }

  // 7. TokenLibraryEntry.emitsLight.color et 8. TokenLibraryEntry.borderColor
  if (Array.isArray(campaign.tokenLibrary)) {
    for (const entry of campaign.tokenLibrary) {
      if (!entry || typeof entry !== 'object') continue;
      const entryId = entry.id || 'inconnu';

      if (typeof entry.borderColor === 'string' && !isValidHexColor(entry.borderColor)) {
        const res = normalizeColor(entry.borderColor);
        entry.borderColor = res.color;
        if (res.warning) {
          console.warn(`[schema] TokenLibrary "${entryId}" borderColor : ${res.warning}`);
        }
      }

      if (entry.emitsLight && typeof entry.emitsLight.color === 'string' && !isValidHexColor(entry.emitsLight.color)) {
        const res = normalizeColor(entry.emitsLight.color);
        entry.emitsLight.color = res.color;
        if (res.warning) {
          console.warn(`[schema] TokenLibrary "${entryId}" emitsLight.color : ${res.warning}`);
        }
      }
    }
  }

  return campaign;
}

/**
 * Normalise la structure d'un étage (portails en particulier).
 * Mute l'étage en place et le retourne.
 *
 * @param {any} level
 * @returns {any}
 */
export function normalizeLevel(level) {
  if (!level || typeof level !== 'object') return level;

  // Le corpus UVTT historique encode des intensités arbitraires (souvent 2 à
  // 5), alors que le contrat R3 les borne à 0..1. C'est une normalisation de
  // chargement uniquement : une mutation réseau hors bornes reste refusée par
  // validateCampaign.
  if (Array.isArray(level.lights)) {
    for (const light of level.lights) {
      if (!light || typeof light !== 'object') continue;
      if (Number.isFinite(light.intensity)) {
        light.intensity = Math.min(Math.max(light.intensity, 0), 1);
      }
      if (Number.isFinite(light.range)) {
        light.range = Math.min(Math.max(light.range, 0), VISION_MAX_RANGE_CELLS);
      }
      // Amendement C-2 (10/09/2026) : `Light.on` n'existait pas avant. Son absence dans une
      // scène déjà sur disque vaut ALLUMÉE — une campagne existante ne se refuse jamais, elle
      // se normalise (précédent `visionBright` et `ambient.color`). Une valeur déjà booléenne
      // n'est jamais touchée.
      if (typeof light.on !== 'boolean') {
        light.on = true;
      }
    }
  }

  if (Array.isArray(level.portals)) {
    const levelId = level.id || 'inconnu';
    for (const portal of level.portals) {
      if (!portal || typeof portal !== 'object') continue;
      if (
        portal.state === 'open' ||
        portal.state === 'closed' ||
        portal.state === 'locked'
      ) {
        continue;
      }

      if (portal.closed === true) {
        portal.state = 'closed';
      } else if (portal.closed === false) {
        portal.state = 'open';
      } else {
        portal.state = 'closed';
        console.warn(
          `[schema] Étage "${levelId}" portail "${portal.id || 'inconnu'}" : ` +
            `state invalide ou manquant (${portal.state}), 'closed' appliqué par défaut.`
        );
      }
    }
  }

  // Amendement J-1 : un étage qui porte des variantes sans `activeVariantId` explicite retrouve
  // celle qui correspond à son `imageUrl`/`videoUrl` courants. Une valeur explicite (même invalide)
  // n'est jamais écrasée ici : c'est `validateCampaign` qui tranche.
  if (Array.isArray(level.variants)) {
    if (level.activeVariantId === undefined) {
      const courante = level.variants.find(
        (/** @type {any} */ v) =>
          v &&
          typeof v === 'object' &&
          typeof v.id === 'string' &&
          v.imageUrl === level.imageUrl &&
          (v.videoUrl ?? null) === (level.videoUrl ?? null)
      );
      if (courante) {
        level.activeVariantId = courante.id;
      }
    }
    // Chantier C (Lot 2) : si une scène générée en Lot 1 porte `cutoutImageUrl` sur sa variante
    // active sans l'avoir projeté sur l'étage, le projeter ici pour une rétrocompatibilité directe.
    if (level.cutoutImageUrl === undefined && typeof level.activeVariantId === 'string') {
      const activeVar = level.variants.find(
        (/** @type {any} */ v) => v && typeof v === 'object' && v.id === level.activeVariantId
      );
      if (activeVar && typeof activeVar.cutoutImageUrl === 'string' && activeVar.cutoutImageUrl !== '') {
        level.cutoutImageUrl = activeVar.cutoutImageUrl;
      }
    }
  }

  return level;
}

/**
 * Le pion révèle-t-il le brouillard ? `visionSource` explicite (pion lié), sinon un PJ
 * (docs/CONTRAT-LIAISON-OUTIL-MJ.md §4).
 *
 * @param {any} token
 * @returns {boolean}
 */
export function isVisionSource(token) {
  return typeof token?.visionSource === 'boolean' ? token.visionSource : token?.kind === 'pc';
}

/**
 * Pion piloté par l'outil MJ (contrat §3).
 *
 * @param {any} token
 * @returns {boolean}
 */
export function isLinkedToken(token) {
  return token?.link?.source === 'outil-mj';
}

const CAMP_SET = new Set(['pj', 'allie', 'ennemi', 'neutre']);
const DEATH_CAUSE_SET = new Set(['blood', 'fire', 'magic', 'poison', 'decapitation', 'dismemberment']);

/** Liseré d'un pion créé sans couleur choisie (`createToken`). */
export const DEFAULT_TOKEN_BORDER_COLOR = '#00ff00';

/**
 * La monture fusionnée dans le pion de son cavalier (contrat §8.1) est-elle bien formée ?
 *
 * @param {any} rider
 * @returns {boolean}
 */
function isRiderOverlay(rider) {
  if (!rider || typeof rider !== 'object' || Array.isArray(rider)) return false;
  const hpOk = rider.hp === null || (
    rider.hp && typeof rider.hp === 'object' && Number.isFinite(rider.hp.current) && Number.isFinite(rider.hp.max)
  );
  const levels = rider.markerLevels;
  return typeof rider.ref === 'string' && rider.ref !== '' &&
    typeof rider.label === 'string' &&
    (rider.imageUrl === null || isTokenImageUrl(rider.imageUrl)) &&
    Boolean(hpOk) &&
    HEALTH_STATE_SET.has(rider.health) &&
    Array.isArray(rider.markers) && rider.markers.every((/** @type {any} */ m) => STATUS_MARKER_SET.has(m)) &&
    Boolean(levels) && typeof levels === 'object' && !Array.isArray(levels) &&
    Object.entries(levels).every(([id, level]) => STATUS_MARKER_SET.has(/** @type {StatusMarker} */ (id)) && Number.isInteger(level) && level >= 2);
}

/**
 * Champs optionnels d'un pion lié (contrat §4). Absents, aucune erreur : le pion ordinaire ne change pas.
 *
 * @param {any} token
 * @param {string} tokenId
 * @returns {string[]}
 */
function linkedTokenErrors(token, tokenId) {
  const errors = [];
  const at = `Pion "${tokenId}"`;
  if (
    token.link !== undefined &&
    (!token.link || token.link.source !== 'outil-mj' || typeof token.link.ref !== 'string' || token.link.ref === '')
  ) {
    errors.push(`${at} : link doit être { source: 'outil-mj', ref } avec ref non vide`);
  }
  if (token.runCells !== undefined && (!Number.isInteger(token.runCells) || token.runCells < 0)) {
    errors.push(`${at} : runCells doit être un entier >= 0`);
  }
  if (token.bondCells !== undefined && (!Number.isInteger(token.bondCells) || token.bondCells < 0)) {
    errors.push(`${at} : bondCells doit être un entier >= 0`);
  }
  if (token.visionSource !== undefined && typeof token.visionSource !== 'boolean') {
    errors.push(`${at} : visionSource doit être un booléen`);
  }
  if (token.markerLevels !== undefined) {
    const levels = token.markerLevels;
    const ok =
      levels && typeof levels === 'object' && !Array.isArray(levels) &&
      Object.entries(levels).every(([id, level]) => STATUS_MARKER_SET.has(/** @type {StatusMarker} */ (id)) && Number.isInteger(level) && level >= 2);
    if (!ok) errors.push(`${at} : markerLevels doit associer des marqueurs connus à des entiers >= 2`);
  }
  if (token.dead !== undefined && typeof token.dead !== 'boolean') {
    errors.push(`${at} : dead doit être un booléen`);
  }
  if (token.deathCause !== undefined && !DEATH_CAUSE_SET.has(token.deathCause)) {
    errors.push(`${at} : deathCause invalide "${token.deathCause}"`);
  }
  if (token.camp !== undefined && !CAMP_SET.has(token.camp)) {
    errors.push(`${at} : camp invalide "${token.camp}"`);
  }
  if (token.color !== undefined && token.color !== null && !(typeof token.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(token.color))) {
    errors.push(`${at} : color doit être une couleur #rrggbb ou null (contrat §4)`);
  }
  if (token.rider !== undefined && token.rider !== null && !isRiderOverlay(token.rider)) {
    errors.push(`${at} : rider doit être { ref, label, imageUrl, hp, health, markers, markerLevels } (contrat §8.1)`);
  }
  return errors;
}

/**
 * Une lumière de pion est-elle bien formée (`range` 0..max, `intensity` 0..1, `color` #rrggbb) ?
 *
 * @param {any} light
 * @returns {boolean}
 */
function isTokenLight(light) {
  return Boolean(light) && typeof light === 'object' && !Array.isArray(light) &&
    Number.isFinite(light.range) && light.range >= 0 && light.range <= VISION_MAX_RANGE_CELLS &&
    Number.isFinite(light.intensity) && light.intensity >= 0 && light.intensity <= 1 &&
    isValidHexColor(light.color);
}

/**
 * `lightAura` d'un pion (contrat §10.2) bien formé : `{ auraId, set, before }`, `before` pouvant être `null`.
 *
 * @param {any} value
 * @returns {boolean}
 */
export function isLightAura(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value) &&
    typeof value.auraId === 'string' && value.auraId !== '' &&
    isTokenLight(value.set) && (value.before === null || isTokenLight(value.before));
}

/**
 * Lecture tolérante de `lightAura` : un champ mal formé est écarté, sans rejeter la campagne (comme
 * `formImageUrl`) — la lumière du pion reste celle qu'il porte.
 *
 * @param {any} token
 * @returns {void}
 */
function dropMalformedLightAura(token) {
  if (!token || typeof token !== 'object' || token.lightAura === undefined) return;
  if (!isLightAura(token.lightAura)) delete token.lightAura;
}

/**
 * Normalise un pion hérité (CdC §6 & Chantier Q §1.1 / §3).
 * S'assure que markers est un tableau, et que hp, health et mounted ont des valeurs par défaut.
 *
 * @param {any} token
 * @returns {any}
 */
export function normalizeToken(token) {
  if (!token || typeof token !== 'object') return token;
  if (!Array.isArray(token.markers)) {
    token.markers = [];
  }
  if (token.hp === undefined) {
    token.hp = null;
  }
  if (token.health === undefined) {
    token.health = 'unharmed';
  }
  // Chantier C-9 : un pion enregistré avant la monture est à pied.
  if (token.mounted === undefined) {
    token.mounted = false;
  }
  // Les premières campagnes utilisaient parfois `false` pour « aucune lumière ».
  // Le contrat actuel est explicite : `null` ou un objet borné. La normalisation
  // ne rend pas les mutations réseau permissives, celles-ci repassent par la
  // validation stricte de `updateToken`.
  if (token.emitsLight === undefined || token.emitsLight === false) {
    token.emitsLight = null;
  } else if (token.emitsLight && typeof token.emitsLight === 'object' && !Array.isArray(token.emitsLight)) {
    if (Number.isFinite(token.emitsLight.range)) {
      token.emitsLight.range = Math.min(Math.max(token.emitsLight.range, 0), VISION_MAX_RANGE_CELLS);
    }
    if (Number.isFinite(token.emitsLight.intensity)) {
      token.emitsLight.intensity = Math.min(Math.max(token.emitsLight.intensity, 0), 1);
    }
  }
  return token;
}

/**
 * Normalise la campagne entière (couleurs, portails, pions).
 * Rend une copie normalisée du document.
 *
 * @param {any} campaign
 * @returns {any}
 */
export function normalizeCampaign(campaign) {
  if (!campaign || typeof campaign !== 'object') return campaign;

  const res = normalizeCampaignColors(campaign);
  // Chantier C-13 : la bibliothèque d'images de séance n'existe plus. Une campagne enregistrée
  // avant la porte encore — elle se charge, et le champ est retiré, quelle que soit sa forme.
  delete res.handoutLibrary;
  if (Array.isArray(res.levels)) {
    for (const level of res.levels) {
      normalizeLevel(level);
    }
  }
  if (Array.isArray(res.tokens)) {
    for (const token of res.tokens) {
      normalizeToken(token);
      dropMalformedLightAura(token);
    }
  }
  // La réserve ne passe pas par `normalizeToken` ; `lightAura` s'y lit pourtant aussi.
  if (Array.isArray(res.reserve)) {
    for (const token of res.reserve) dropMalformedLightAura(token);
  }
  return res;
}

/**
 * Fabrique d'une instance de campagne avec valeurs par défaut (CdC §6).
 *
 * @param {Partial<Campaign>} [overrides]
 * @returns {Campaign}
 */
export function createCampaign(overrides = {}) {
  const defaultLevel = createLevel();
  const levels = overrides.levels ?? [defaultLevel];
  return {
    schemaVersion: 2,
    campaignId: overrides.campaignId ?? 'campaign-1',
    name: overrides.name ?? 'Nouvelle campagne',
    levels,
    links: overrides.links ?? [],
    tokens: overrides.tokens ?? [],
    // ⛔ Les pions HORS du plateau (UX-14). Vide par défaut, et **jamais** balayée par la vision,
    // la lumière ou l'accessibilité : celles-ci lisent `tokens`, et c'est précisément ce qui rend
    // structurellement impossible qu'un pion rangé éclaire une pièce.
    reserve: overrides.reserve ?? [],
    templates: overrides.templates ?? [],
    // G-8 : `drawings` n'est PAS initialisé ici — facultatif, absent = vide. Un `overrides.drawings`
    // fourni est repris par l'étalement `...overrides` en fin d'objet ; aucune clé vide inventée.
    // ⛔ `settings` est un conteneur réservé, et il est **vide**. Il portait `ambientLevel`, retiré
    // le 12/08/2026 en tranchant la question n°4 du §12 : l'ambiante est **par étage**
    // (`level.ambient`), c'est elle que `fogLayer` lit, et le champ global n'était **relu par aucun
    // rendu ni aucune vision**. Un réglage écrit et jamais lu finit par piéger quelqu'un qui croit
    // le régler. Le conteneur reste pour un futur réglage de campagne qui, lui, sera lu.
    settings: {
      ...(overrides.settings ?? {}),
    },
    ...overrides,
  };
}

/**
 * Fabrique une liaison entre deux étages — Lot 3, S-03.
 *
 * Le typedef `Link` existait depuis le lot 1a, complet, et `createCampaign` initialisait `links` à
 * `[]`. Rien ne le lisait ni ne le fabriquait : le modèle était conçu, jamais câblé.
 *
 * ⚠ **Une liaison est un point à point**, pas une zone. Deux liaisons côte à côte couvrent un
 * escalier large ; une zone demanderait une géométrie de plus à éditer, synchroniser et tester.
 *
 * @param {Partial<import('./types.js').Link>} [overrides]
 * @returns {import('./types.js').Link}
 */
export function createLink(overrides = {}) {
  return {
    id: overrides.id ?? `link-${Math.random().toString(36).slice(2, 10)}`,
    kind: overrides.kind ?? 'stairs',
    label: overrides.label ?? '',
    a: overrides.a ?? { levelId: '', at: { cellX: 0, cellY: 0 } },
    b: overrides.b ?? { levelId: '', at: { cellX: 0, cellY: 0 } },
    bidirectional: overrides.bidirectional ?? true,
    gmOnly: overrides.gmOnly ?? false,
  };
}

/**
 * Une extrémité de liaison est-elle exploitable ?
 *
 * @param {any} extremite
 * @returns {boolean}
 */
function isValidLinkEndpoint(extremite) {
  return Boolean(
    extremite &&
      typeof extremite.levelId === 'string' &&
      extremite.levelId.length > 0 &&
      extremite.at &&
      Number.isInteger(extremite.at.cellX) &&
      Number.isInteger(extremite.at.cellY)
  );
}

/**
 * Valide les liaisons d'une campagne. Rend la liste des erreurs, vide si tout va bien.
 *
 * ⚠ Une liaison dont un étage n'existe pas est une **erreur**, pas un avertissement : un pion
 * téléporté vers un étage inconnu disparaîtrait de la table sans que rien ne le dise.
 *
 * @param {any} campaign
 * @returns {string[]}
 */
export function validateLinks(campaign) {
  /** @type {string[]} */
  const erreurs = [];
  const liaisons = campaign?.links;
  if (liaisons === undefined || liaisons === null) return erreurs;
  if (!Array.isArray(liaisons)) {
    erreurs.push('campaign.links doit être un tableau');
    return erreurs;
  }

  const etages = new Set((campaign.levels ?? []).map((/** @type {any} */ l) => l?.id));
  const vus = new Set();

  for (const lien of liaisons) {
    const nom = lien?.id ? `"${lien.id}"` : '(sans identifiant)';
    if (!lien || typeof lien.id !== 'string' || lien.id.length === 0) {
      erreurs.push(`Liaison ${nom} : identifiant manquant`);
      continue;
    }
    if (vus.has(lien.id)) erreurs.push(`Liaison ${nom} : identifiant en double`);
    vus.add(lien.id);

    if (!['stairs', 'elevator', 'ladder', 'hatch', 'passage'].includes(lien.kind)) {
      erreurs.push(`Liaison ${nom} : type invalide`);
    }
    if (typeof lien.label !== 'string') erreurs.push(`Liaison ${nom} : libellé invalide`);
    if (typeof lien.bidirectional !== 'boolean') erreurs.push(`Liaison ${nom} : sens invalide`);
    if (typeof lien.gmOnly !== 'boolean') erreurs.push(`Liaison ${nom} : visibilité MJ invalide`);

    for (const cote of /** @type {const} */ (['a', 'b'])) {
      if (!isValidLinkEndpoint(lien[cote])) {
        erreurs.push(`Liaison ${nom} : extrémité "${cote}" invalide`);
      } else if (etages.size > 0 && !etages.has(lien[cote].levelId)) {
        erreurs.push(`Liaison ${nom} : étage inconnu "${lien[cote].levelId}" à l'extrémité "${cote}"`);
      } else {
        const level = (campaign.levels ?? []).find((/** @type {any} */ level) => level?.id === lien[cote].levelId);
        if (
          level &&
          (lien[cote].at.cellX < 0 || lien[cote].at.cellY < 0 ||
            lien[cote].at.cellX >= level.widthCells || lien[cote].at.cellY >= level.heightCells)
        ) {
          erreurs.push(`Liaison ${nom} : extrémité "${cote}" hors limites de l'étage "${level.id}"`);
        }
      }
    }
    if (
      isValidLinkEndpoint(lien.a) &&
      isValidLinkEndpoint(lien.b) &&
      lien.a.levelId === lien.b.levelId
    ) {
      erreurs.push(`Liaison ${nom} : les extrémités doivent appartenir à deux étages distincts`);
    }
  }

  return erreurs;
}

/**
 * Fabrique d'une instance d'étage (Level) avec valeurs par défaut (CdC §6).
 *
 * @param {Partial<Omit<Level, 'grid' | 'ambient'>> & {
 *   grid?: Partial<import('./types.js').GridConfig>,
 *   ambient?: Partial<import('./types.js').AmbientLight>,
 * }} [overrides] Une grille ou une ambiante PARTIELLE est fusionnée avec ses défauts.
 * @returns {Level}
 */
export function createLevel(overrides = {}) {
  return {
    // ⛔ EN PREMIER (audit du 22/09, H3) : étalé en dernier, il écrasait les fusions de `grid` et
    // `ambient` ci-dessous — `createLevel({grid: {type: 'hex'}})` perdait offsetX, couleur,
    // opacité, et la validation échouait.
    ...overrides,
    id: overrides.id ?? 'rdc',
    name: overrides.name ?? 'Rez-de-chaussée',
    order: overrides.order ?? 0,
    imageUrl: overrides.imageUrl ?? '',
    videoUrl: overrides.videoUrl ?? null,
    animatedOverlays: overrides.animatedOverlays ?? [],
    pxPerCell: overrides.pxPerCell ?? 140,
    widthCells: overrides.widthCells ?? 40,
    heightCells: overrides.heightCells ?? 30,
    grid: {
      type: 'square',
      offsetX: 0,
      offsetY: 0,
      color: '#000000',
      opacity: 0.25,
      visible: true,
      ...(overrides.grid ?? {}),
    },
    terrainCost: overrides.terrainCost ?? null,
    walls: overrides.walls ?? [],
    portals: overrides.portals ?? [],
    lights: overrides.lights ?? [],
    ambient: {
      level: 1.0,
      baked: false,
      ...(overrides.ambient ?? {}),
    },
  };
}

/**
 * Fabrique d'une instance de jeton/pion (Token) avec valeurs par défaut (CdC §6).
 *
 * @param {Partial<Token>} [overrides]
 * @returns {Token}
 */
export function createToken(overrides = {}) {
  const kind = overrides.kind ?? 'pc';
  return {
    id: overrides.id ?? 'token-1',
    levelId: overrides.levelId ?? 'rdc',
    cell: overrides.cell ?? { a: 0, b: 0 },
    sizeCells: overrides.sizeCells ?? 1,
    kind,
    imageUrl: overrides.imageUrl ?? '',
    borderColor: overrides.borderColor ?? DEFAULT_TOKEN_BORDER_COLOR,
    label: overrides.label ?? 'Héro',
    hidden: overrides.hidden ?? false,
    // ⭐ **1, et non 12, depuis le 21/09/2026** (décision du mainteneur, D-3). Un pion créé sans
    // valeur explicite ne voit plus qu'UNE case dans le noir : juste de quoi ne pas être aveugle,
    // pas de quoi rendre l'obscurité inoffensive. À 12, tout PJ y voyait à 18 m quelle que soit sa
    // race, et les lampes du chantier C-2 ne servaient plus à grand-chose.
    // ⚠ Ne déplace RIEN dans les campagnes existantes : leurs pions portent une valeur explicite.
    visionDim: overrides.visionDim ?? 1,
    emitsLight: overrides.emitsLight ?? null,
    speedCells: overrides.speedCells ?? 6,
    playerMovable: overrides.playerMovable ?? kind === 'pc',
    locked: overrides.locked ?? false,
    elevation: overrides.elevation ?? 0,
    markers: overrides.markers ?? [],
    hp: overrides.hp !== undefined ? overrides.hp : null,
    health: overrides.health ?? 'unharmed',
    mounted: overrides.mounted ?? false,
    ...overrides,
  };
}

/**
 * Indique si une URL d'asset peut être conservée dans une campagne partagée.
 *
 * Une chaîne vide représente volontairement un asset non renseigné. Dès qu'une
 * URL est présente, seules une URL HTTPS absolue ou une URL relative sont
 * acceptées. Les URL temporaires (`data:`, `blob:`), les URL réseau sans schéma
 * et les autres protocoles sont refusés.
 *
 * @param {unknown} value
 * @returns {value is string}
 */
export function isPersistableAssetUrl(value) {
  if (typeof value !== 'string') return false;
  if (value === '') return true;
  if (value !== value.trim() || /[\u0000-\u001f\u007f]/.test(value)) return false;
  if (value.startsWith('//') || value.includes('\\')) return false;

  if (/^https:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && Boolean(url.hostname);
    } catch {
      return false;
    }
  }

  // Toute chaîne ressemblant à un protocole est absolue et donc interdite
  // ici (http:, data:, blob:, javascript:, file:, etc.).
  if (/^[a-z][a-z\d+.-]*:/i.test(value)) return false;

  try {
    const base = new URL('https://rpg-map.invalid/');
    const resolved = new URL(value, base);
    return resolved.origin === base.origin;
  } catch {
    return false;
  }
}

// ── Google Drive : le lien de partage n'est pas une image ────────────────────────────────
//
// Coller « https://drive.google.com/file/d/<ID>/view?usp=drive_link » dans un champ image
// donne une page HTML de 75 Ko, pas un fichier : la balise `<img>` affiche une icône cassée,
// et sur la vue joueurs cela se traduit par un cadre noir en pleine scène. C'est le lien que
// Drive propose par défaut au partage — l'erreur est donc la norme, pas l'exception, et la
// refuser sans la corriger reviendrait à refuser le geste naturel du MJ.
//
// Deux points d'accès servent réellement les octets d'un fichier « tous ceux qui ont le
// lien », mesurés sur un scan PNG le 30 juillet 2026 :
//   - `/uc?export=view&id=<ID>`     → l'original, redirigé vers drive.usercontent — 9,8 Mo
//   - `/thumbnail?id=<ID>&sz=w<N>`  → une version redimensionnée servie par le CDN — 4,0 Mo
//
// On retient le second : la liaison d'une tablette n'a rien à gagner à transporter un
// original que sa dalle ne peut pas afficher. Aucun des deux ne figure dans une API publiée ;
// si Google les change, c'est ici, et ici seulement, que ça se corrige.
const GOOGLE_DRIVE_HOSTS = new Set([
  'drive.google.com',
  'docs.google.com',
  'drive.usercontent.google.com',
]);
// Volontairement sans l'alternative `/d/` seule : `lh3.googleusercontent.com/d/<ID>` est déjà
// une URL directe (elle n'est pas dans les hôtes ci-dessus), et l'ajouter ferait passer un
// lien de dossier `/drive/folders/<ID>` pour un fichier.
const GOOGLE_DRIVE_FILE_ID = /(?:\/file\/d\/|[?&](?:id|docid)=)([\w-]{10,})/;

/** Largeur demandée au CDN Drive. Au-delà, on transporte des pixels qu'aucune tablette n'affiche. */
export const GOOGLE_DRIVE_IMAGE_WIDTH = 2000;

/**
 * Convertit un lien de partage Google Drive en URL d'image directement affichable.
 *
 * Toute autre URL — relative au dépôt, HTTPS quelconque, `data:` — est rendue inchangée :
 * cette fonction corrige un piège nommé, elle ne réécrit pas les adresses en général.
 *
 * @param {string} rawUrl
 * @returns {string}
 */
export function normalizeImageUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return rawUrl;
  const trimmed = rawUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) return trimmed;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    // URL absolue mais illisible : ce n'est pas ici qu'on tranche. `isPersistableAssetUrl`
    // la refusera juste après, avec son message.
    return trimmed;
  }
  if (!GOOGLE_DRIVE_HOSTS.has(parsed.hostname)) return trimmed;

  const found = GOOGLE_DRIVE_FILE_ID.exec(`${parsed.pathname}${parsed.search}`);
  if (!found) return trimmed;
  return `https://drive.google.com/thumbnail?id=${found[1]}&sz=w${GOOGLE_DRIVE_IMAGE_WIDTH}`;
}

/**
 * Indique qu'une URL pointe vers Google Drive **sans** désigner un fichier identifiable —
 * un dossier partagé, typiquement. Aucune conversion n'est alors possible, et il vaut mieux
 * le dire au MJ que révéler un cadre vide aux joueurs.
 *
 * @param {string} rawUrl
 * @returns {boolean}
 */
export function isUnusableGoogleDriveUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (!GOOGLE_DRIVE_HOSTS.has(parsed.hostname)) return false;
    return !GOOGLE_DRIVE_FILE_ID.test(`${parsed.pathname}${parsed.search}`);
  } catch {
    return false;
  }
}

/**
 * Plafond en octets d'une image de pion embarquée sous forme d'URL `data:`.
 *
 * 24 KiB de chaîne base64 valent environ 18 Ko de WebP, largement au-delà de ce
 * qu'un pion de 200 à 420 px demande : `maps/tokens/goblin.webp` pèse 2982 octets.
 * Le générateur ré-encode jusqu'à tenir sous ce plafond (`ui/gm/tokenMaker.js`),
 * il ne refuse pas l'image du MJ.
 */
export const TOKEN_IMAGE_MAX_BYTES = 24 * 1024;

/**
 * Plafond cumulé des images de pions embarquées dans une même campagne.
 *
 * C'est le plafond qui protège la contrainte réelle : `saveSnapshot` écrit la
 * campagne entière dans **un seul** document Firestore (`transport/FirebaseTransport.js`),
 * limité à 1 MiB par Firestore. Un plafond par pion ne protège pas ce document —
 * vingt-quatre pions au maximum individuel le rempliraient à moitié sans qu'aucune
 * garde ne se déclenche, et le défaut n'apparaîtrait qu'en séance.
 */
export const TOKEN_IMAGE_TOTAL_MAX_BYTES = 512 * 1024;

const IMAGE_DATA_URL = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;

/**
 * Indique si une chaîne est une image embarquée autonome et bornée.
 *
 * Contrairement à `blob:`, une URL `data:` **survit** au rechargement et voyage
 * vers un autre navigateur : elle porte ses octets avec elle. Le risque n'est donc
 * pas sa nature transitoire, c'est sa taille — la cause historique de la perte de
 * campagne était un fond de carte de plusieurs mégaoctets encodé en `data:`, puis
 * supprimé en silence à la sauvegarde (`docs/ETAT.md`). Une image bornée n'a pas
 * ce défaut.
 *
 * Volontairement `boolean` et non un prédicat `value is string` : la garde du transport
 * l'applique par la négative sur une valeur déjà connue comme `string`, et un prédicat
 * y réduirait la variable à `never` dans la branche d'erreur.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isBoundedImageDataUrl(value) {
  if (typeof value !== 'string') return false;
  if (value.length > TOKEN_IMAGE_MAX_BYTES) return false;
  return IMAGE_DATA_URL.test(value);
}

/**
 * Indique si une valeur est acceptable comme image de pion.
 *
 * Un pion accepte, **en plus** d'une URL publiée, une image embarquée bornée : il
 * doit pouvoir naître en pleine séance sans passer par un dépôt de fichier et un
 * commit. Cette tolérance est délibérément limitée aux pions — un fond d'étage
 * reste soumis à `isPersistableAssetUrl`, parce que sa taille est sans commune
 * mesure (`maps/generated/manoir-rdc.webp` pèse 4,9 Mo).
 *
 * @param {unknown} value
 * @returns {value is string}
 */
export function isTokenImageUrl(value) {
  return isPersistableAssetUrl(value) || isBoundedImageDataUrl(value);
}

/** Plafond de longueur d'un chemin d'image de bibliothèque (contrat §6). */
export const TOKEN_LIBRARY_PATH_MAX_LENGTH = 200;

/**
 * Chemin relatif d'une image de la bibliothèque de Map Display (contrat §6) : sous `maps/tokens/`,
 * sans `..`, extension d'image, 200 caractères au plus. Jamais `data:`, jamais absolu.
 *
 * @param {unknown} value
 * @returns {value is string}
 */
export function isTokenLibraryPath(value) {
  if (typeof value !== 'string' || value.length > TOKEN_LIBRARY_PATH_MAX_LENGTH) return false;
  // Jeu de caractères strict : ni `%` (un `%2e%2e` se résoudrait en `..`), ni `\`, ni espace ni accent.
  if (!/^maps\/tokens\/[A-Za-z0-9._/-]+$/.test(value) || !/\.(?:webp|png|jpe?g|gif)$/i.test(value)) return false;
  // Aucun segment vide, `.`, `..` ou caché (`.webp` seul n'a pas de nom), aucune suite `..` (même règle que l'outil MJ).
  return !value.includes('..') && value.split('/').every((segment) => segment !== '' && !segment.startsWith('.'));
}

/**
 * Image à dessiner pour un pion : `formImageUrl` (Forme bestiale, contrat §4) quand c'est un chemin
 * de bibliothèque valide, sinon `imageUrl`. Une valeur invalide est lue comme absente. Ne vaut que
 * pour le pion lui-même : l'image de la monture fusionnée (`rider.imageUrl`) ne passe pas par ici.
 *
 * @param {{ imageUrl?: string|null, formImageUrl?: unknown, link?: unknown }} token
 * @returns {string}
 */
export function displayImageUrl(token) {
  // `formImageUrl` appartient à l'outil MJ : sur un pion non lié (délié depuis), il est lu comme absent.
  const lie = /** @type {any} */ (token).link?.source === 'outil-mj';
  return lie && isTokenLibraryPath(token.formImageUrl) ? token.formImageUrl : (token.imageUrl ?? '');
}

/**
 * Valide la structure et la conformité d'un document de campagne.
 * Retourne un tableau contenant la liste des erreurs explicites (tableau vide si valide).
 *
 * Validation exigée :
 * - schemaVersion === 2
 * - Coordonnées de pion entières
 * - levelId de pion connu dans la liste des niveaux
 * - sizeCells >= 1
 *
 * @param {any} campaign
 * @returns {string[]} Liste des messages d'erreur explicites
 */
export function validateCampaign(campaign) {
  /** @type {string[]} */
  const errors = [];

  if (!campaign || typeof campaign !== 'object') {
    return ['Document de campagne invalide : objet attendu'];
  }

  if (campaign.schemaVersion !== 2) {
    errors.push(`schemaVersion doit valoir 2 (reçu ${campaign.schemaVersion})`);
  }

  if (!Array.isArray(campaign.levels)) {
    errors.push('levels doit être un tableau');
  }

  /** @type {Map<string, any>} */
  const levelsById = new Map();
  if (Array.isArray(campaign.levels)) {
    for (const level of campaign.levels) {
      if (!level || typeof level !== 'object') {
        errors.push('Objet étage invalide dans levels');
        continue;
      }
      const levelId = typeof level.id === 'string' ? level.id : '';
      if (!levelId) {
        errors.push('Étage sans identifiant valide');
      } else if (levelsById.has(levelId)) {
        errors.push(`Identifiant d'étage dupliqué "${levelId}"`);
      } else {
        levelsById.set(levelId, level);
      }
      if (!isPersistableAssetUrl(level.imageUrl)) {
        errors.push(
          `Étage "${levelId || 'inconnu'}" : imageUrl non persistable (URL relative ou HTTPS attendue ; data: et blob: interdits)`
        );
      }
      if (level.videoUrl !== null && !isPersistableAssetUrl(level.videoUrl)) {
        errors.push(
          `Étage "${levelId || 'inconnu'}" : videoUrl non persistable (URL relative ou HTTPS attendue)`
        );
      }
      // Chantier C (Lot 2) : découpe alpha et empilement multi-étages optionnels.
      if (
        level.cutoutImageUrl !== undefined &&
        level.cutoutImageUrl !== null &&
        (typeof level.cutoutImageUrl !== 'string' ||
          level.cutoutImageUrl === '' ||
          !isPersistableAssetUrl(level.cutoutImageUrl))
      ) {
        errors.push(
          `Étage "${levelId || 'inconnu'}" : cutoutImageUrl non persistable (URL relative, HTTPS ou null attendue)`
        );
      }
      if (
        level.stackOverLevelId !== undefined &&
        level.stackOverLevelId !== null &&
        (typeof level.stackOverLevelId !== 'string' || level.stackOverLevelId.trim() === '')
      ) {
        errors.push(
          `Étage "${levelId || 'inconnu'}" : stackOverLevelId doit être une chaîne non vide ou null`
        );
      }
      // Amendement J-1 : variantes visuelles optionnelles (rétrocompatible : absent = aucune variante).
      /** @type {Set<string>} */
      const knownVariantIds = new Set();
      if (level.variants !== undefined) {
        if (!Array.isArray(level.variants)) {
          errors.push(`Étage "${levelId || 'inconnu'}" : variants doit être un tableau`);
        } else {
          level.variants.forEach((/** @type {any} */ variant, /** @type {number} */ vIdx) => {
            const vPrefix = `Étage "${levelId || 'inconnu'}" : variants[${vIdx}]`;
            if (!variant || typeof variant !== 'object' || Array.isArray(variant)) {
              errors.push(`${vPrefix} doit être un objet`);
              return;
            }
            if (typeof variant.id !== 'string' || variant.id.trim() === '') {
              errors.push(`${vPrefix} : id doit être une chaîne non vide`);
            } else if (knownVariantIds.has(variant.id)) {
              errors.push(`${vPrefix} : id dupliqué "${variant.id}"`);
            } else {
              knownVariantIds.add(variant.id);
            }
            if (typeof variant.label !== 'string' || variant.label.trim() === '') {
              errors.push(`${vPrefix} : label doit être une chaîne non vide`);
            }
            if (typeof variant.imageUrl !== 'string' || variant.imageUrl === '' || !isPersistableAssetUrl(variant.imageUrl)) {
              errors.push(
                `${vPrefix} : imageUrl non persistable (URL relative ou HTTPS non vide attendue ; data: et blob: interdits)`
              );
            }
            if (
              variant.videoUrl !== undefined &&
              variant.videoUrl !== null &&
              (typeof variant.videoUrl !== 'string' || variant.videoUrl === '' || !isPersistableAssetUrl(variant.videoUrl))
            ) {
              errors.push(
                `${vPrefix} : videoUrl non persistable (URL relative, HTTPS ou null attendue)`
              );
            }
            if (
              variant.cutoutImageUrl !== undefined &&
              variant.cutoutImageUrl !== null &&
              (typeof variant.cutoutImageUrl !== 'string' ||
                variant.cutoutImageUrl === '' ||
                !isPersistableAssetUrl(variant.cutoutImageUrl))
            ) {
              errors.push(
                `${vPrefix} : cutoutImageUrl non persistable (URL relative, HTTPS ou null attendue)`
              );
            }
            for (const champ of ['overlayImageUrl', 'overlayNightImageUrl', 'roofImageUrl']) {
              const url = variant[champ];
              if (url !== undefined && url !== null && (typeof url !== 'string' || url === '' || !isPersistableAssetUrl(url))) {
                errors.push(`${vPrefix} : ${champ} non persistable (URL relative, HTTPS ou null attendue)`);
              }
            }
            if (variant.moment !== undefined && variant.moment !== 'day' && variant.moment !== 'night') {
              errors.push(`${vPrefix} : moment doit valoir "day" ou "night" (ou être absent)`);
            }
          });
        }
      }
      if (level.activeVariantId !== undefined && level.activeVariantId !== null) {
        if (typeof level.activeVariantId !== 'string' || level.activeVariantId.trim() === '') {
          errors.push(`Étage "${levelId || 'inconnu'}" : activeVariantId doit être une chaîne non vide ou null`);
        } else if (!knownVariantIds.has(level.activeVariantId)) {
          errors.push(
            `Étage "${levelId || 'inconnu'}" : activeVariantId "${level.activeVariantId}" introuvable dans variants`
          );
        }
      }
      if (!Number.isFinite(level.pxPerCell) || level.pxPerCell <= 0) {
        errors.push(`Étage "${levelId || 'inconnu'}" : pxPerCell doit être > 0`);
      }
      if (!Number.isInteger(level.widthCells) || level.widthCells < 1) {
        errors.push(`Étage "${levelId || 'inconnu'}" : widthCells doit être un entier >= 1`);
      }
      if (!Number.isInteger(level.heightCells) || level.heightCells < 1) {
        errors.push(`Étage "${levelId || 'inconnu'}" : heightCells doit être un entier >= 1`);
      }
      if (typeof level.name !== 'string' || !Number.isFinite(level.order)) {
        errors.push(`Étage "${levelId || 'inconnu'}" : name et order invalides`);
      }
      if (
        !level.grid ||
        typeof level.grid !== 'object' ||
        (level.grid.type !== 'square' && level.grid.type !== 'hex') ||
        !Number.isFinite(level.grid.offsetX) ||
        !Number.isFinite(level.grid.offsetY) ||
        // Amendement D-11 : décalage du réseau hexagonal, optionnel, en pixels carte.
        (level.grid.hexShiftX !== undefined && !Number.isFinite(level.grid.hexShiftX))
      ) {
        errors.push(`Étage "${levelId || 'inconnu'}" : configuration de grille invalide`);
      } else if (level.grid.color !== undefined && !isValidHexColor(level.grid.color)) {
        errors.push(`Étage "${levelId || 'inconnu'}" : couleur de grille invalide "${level.grid.color}" (format #RRGGBB attendu)`);
      }
      if (
        !Array.isArray(level.walls) ||
        !Array.isArray(level.portals) ||
        !Array.isArray(level.lights) ||
        !level.ambient ||
        typeof level.ambient !== 'object'
      ) {
        errors.push(`Étage "${levelId || 'inconnu'}" : structure d'étage incomplète`);
      } else {
        // Validation des polylignes de murs
        for (let wIdx = 0; wIdx < level.walls.length; wIdx++) {
          const wall = level.walls[wIdx];
          if (!Array.isArray(wall) || wall.length < 2) {
            errors.push(`Étage "${levelId || 'inconnu'}" : mur à l'index ${wIdx} doit être une polyligne d'au moins 2 sommets`);
          } else {
            for (let pIdx = 0; pIdx < wall.length; pIdx++) {
              const pt = wall[pIdx];
              if (
                !pt ||
                typeof pt !== 'object' ||
                typeof pt.cellX !== 'number' ||
                !Number.isFinite(pt.cellX) ||
                typeof pt.cellY !== 'number' ||
                !Number.isFinite(pt.cellY)
              ) {
                errors.push(`Étage "${levelId || 'inconnu'}" : mur à l'index ${wIdx} a un sommet invalide à l'index ${pIdx}`);
              }
            }
          }
        }

        // Les lumières fixes sont partagées par le réseau : valider chaque
        // propriété séparément rend le refus actionnable côté MJ.
        const knownLightIds = new Set();
        for (const light of level.lights) {
          const lightId = light?.id || 'inconnue';
          const lightPrefix = `Étage "${levelId || 'inconnu'}" : lumière "${lightId}"`;
          if (!light || typeof light !== 'object') {
            errors.push(`${lightPrefix} doit être un objet`);
            continue;
          }
          if (typeof light.id !== 'string' || light.id.trim() === '') {
            errors.push(`${lightPrefix} : id doit être une chaîne non vide`);
          } else if (knownLightIds.has(light.id)) {
            errors.push(`${lightPrefix} : id dupliqué`);
          } else {
            knownLightIds.add(light.id);
          }
          if (
            !light.at ||
            !Number.isFinite(light.at.cellX) ||
            !Number.isFinite(light.at.cellY) ||
            light.at.cellX < 0 ||
            light.at.cellX > level.widthCells ||
            light.at.cellY < 0 ||
            light.at.cellY > level.heightCells
          ) {
            errors.push(`${lightPrefix} : coordonnées hors limites de l'étage`);
          }
          if (!Number.isFinite(light.range) || light.range < 0 || light.range > VISION_MAX_RANGE_CELLS) {
            errors.push(`${lightPrefix} : range invalide (nombre entre 0 et ${VISION_MAX_RANGE_CELLS} attendu)`);
          }
          if (!Number.isFinite(light.intensity) || light.intensity < 0 || light.intensity > 1) {
            errors.push(`${lightPrefix} : intensity invalide (nombre entre 0 et 1 attendu)`);
          }
          if (!isValidHexColor(light.color)) {
            errors.push(`${lightPrefix} : color invalide "${light.color}" (format #RRGGBB attendu)`);
          }
          if (typeof light.shadows !== 'boolean') {
            errors.push(`${lightPrefix} : shadows doit être un booléen`);
          }
          if (typeof light.on !== 'boolean') {
            errors.push(`${lightPrefix} : on doit être un booléen`);
          }
        }
        // ⛔ `ambient.color` n'est plus validé, et son absence comme sa présence sont toutes
        // deux acceptées (UX-07). Aucun rendu ne l'a jamais lu ; le refuser aujourd'hui
        // rejetterait toutes les campagnes enregistrées avant son retrait.
        //
        // ⚠ `level` continue d'accepter tout l'intervalle 0..1 : c'est ce qui laisse charger une
        // campagne à 0,35. Seule l'écriture par le panneau est devenue binaire.
        if (!Number.isFinite(level.ambient.level) || level.ambient.level < 0 || level.ambient.level > 1) {
          errors.push(`Étage "${levelId || 'inconnu'}" : niveau ambiant invalide (nombre entre 0 et 1 attendu)`);
        }
        if (typeof level.ambient.baked !== 'boolean') {
          errors.push(`Étage "${levelId || 'inconnu'}" : indicateur baked ambiant invalide`);
        }
        // Validation des portails de l'étage
        for (const portal of level.portals) {
          const portalId = portal?.id || 'inconnu';
          if (
            !portal ||
            typeof portal !== 'object' ||
            typeof portal.id !== 'string' ||
            portal.id.trim() === '' ||
            !portal.a ||
            !Number.isFinite(portal.a.cellX) ||
            !Number.isFinite(portal.a.cellY) ||
            !portal.b ||
            !Number.isFinite(portal.b.cellX) ||
            !Number.isFinite(portal.b.cellY) ||
            (portal.state !== 'open' && portal.state !== 'closed' && portal.state !== 'locked') ||
            typeof portal.freestanding !== 'boolean'
          ) {
            errors.push(`Étage "${levelId || 'inconnu'}" : portail "${portalId}" invalide`);
          }
        }
      }
      if (!Array.isArray(level.animatedOverlays)) {
        errors.push(`Étage "${levelId || 'inconnu'}" : animatedOverlays doit être un tableau`);
      } else {
        level.animatedOverlays.forEach((/** @type {any} */ overlay, /** @type {number} */ index) => {
          if (!overlay || !isPersistableAssetUrl(overlay.url) || overlay.url === '') {
            errors.push(
              `Étage "${levelId || 'inconnu'}" : animatedOverlays[${index}].url non persistable`
            );
          }
        });
      }
    }

    // Chantier C (Lot 2) : cohérence référentielle et acyclicité de `stackOverLevelId`.
    for (const level of campaign.levels) {
      if (!level || typeof level !== 'object') continue;
      const levelId = typeof level.id === 'string' ? level.id : '';
      const parentId = level.stackOverLevelId;
      if (parentId === undefined || parentId === null) continue;
      if (typeof parentId !== 'string' || parentId.trim() === '') continue;
      if (parentId === levelId) {
        errors.push(`Étage "${levelId || 'inconnu'}" : stackOverLevelId ne peut pas désigner l'étage lui-même`);
        continue;
      }
      if (!levelsById.has(parentId)) {
        errors.push(`Étage "${levelId || 'inconnu'}" : stackOverLevelId "${parentId}" désigne un étage inconnu`);
        continue;
      }
      const visited = new Set([levelId]);
      let cursor = levelsById.get(parentId);
      while (cursor) {
        if (visited.has(cursor.id)) {
          errors.push(`Étage "${levelId || 'inconnu'}" : cycle détecté dans stackOverLevelId`);
          break;
        }
        visited.add(cursor.id);
        const nextId = typeof cursor.stackOverLevelId === 'string' ? cursor.stackOverLevelId : '';
        cursor = nextId ? levelsById.get(nextId) : undefined;
      }
    }
  }

  // Mémoire des cases (contrat de liaison §7, révision du 24/11/2026) : facultative, absente d'une
  // campagne ancienne. L'étage n'est pas contrôlé — il a pu être supprimé depuis, et c'est justement
  // ce que la repose vérifie. Un PJ n'y figure jamais : il n'est jamais retiré.
  if (campaign.removedLinkedPlaces !== undefined) {
    const places = campaign.removedLinkedPlaces;
    if (!Array.isArray(places)) {
      errors.push('removedLinkedPlaces doit être un tableau');
    } else {
      if (places.length > LINKED_PLACES_MAX) {
        errors.push(`removedLinkedPlaces : ${LINKED_PLACES_MAX} entrées au plus`);
      }
      const refs = new Set();
      places.forEach((/** @type {any} */ place, /** @type {number} */ index) => {
        const ok = place && typeof place === 'object' &&
          typeof place.ref === 'string' && place.ref !== '' && !place.ref.startsWith('pj:') &&
          typeof place.levelId === 'string' && place.levelId !== '' &&
          place.cell && Number.isInteger(place.cell.a) && Number.isInteger(place.cell.b) &&
          typeof place.hidden === 'boolean';
        if (!ok) {
          errors.push(`removedLinkedPlaces[${index}] invalide`);
        } else if (refs.has(place.ref)) {
          errors.push(`removedLinkedPlaces[${index}] : ref "${place.ref}" en double`);
        } else {
          refs.add(place.ref);
        }
      });
    }
  }

  // G-8 : traits à main levée du MJ. Facultatif, absent d'une campagne ancienne. Le plafond par
  // étage et celui des points gardent le document Firestore `state/current` sous 1 MiB.
  if (campaign.drawings !== undefined) {
    const drawings = /** @type {any} */ (campaign.drawings);
    if (!Array.isArray(drawings)) {
      errors.push('drawings doit être un tableau');
    } else {
      const levelIds = new Set((campaign.levels ?? []).map((/** @type {any} */ l) => l?.id));
      /** @type {Map<string, number>} */
      const parEtage = new Map();
      drawings.forEach((/** @type {any} */ drawing, /** @type {number} */ index) => {
        const nom = `drawings[${index}]`;
        if (!drawing || typeof drawing !== 'object') {
          errors.push(`${nom} invalide`);
          return;
        }
        if (typeof drawing.id !== 'string' || drawing.id === '') {
          errors.push(`${nom} : id doit être une chaîne non vide`);
        }
        if (typeof drawing.levelId !== 'string' || !levelIds.has(drawing.levelId)) {
          errors.push(`${nom} : levelId "${drawing.levelId}" ne désigne aucun étage`);
        } else {
          parEtage.set(drawing.levelId, (parEtage.get(drawing.levelId) ?? 0) + 1);
        }
        const pts = drawing.points;
        if (!Array.isArray(pts) || pts.length < 2 || pts.length > DRAWING_MAX_POINTS) {
          errors.push(`${nom} : points doit être un tableau de 2 à ${DRAWING_MAX_POINTS} points`);
        } else if (!pts.every((/** @type {any} */ p) => p && typeof p === 'object' && Number.isFinite(p.cellX) && Number.isFinite(p.cellY))) {
          errors.push(`${nom} : points doit contenir des { cellX, cellY } finis`);
        }
        if (!isValidHexColor(drawing.color)) {
          errors.push(`${nom} : color "${drawing.color}" n'est pas une couleur #RRGGBB`);
        }
        if (!Number.isFinite(drawing.width) || drawing.width <= 0 || drawing.width > DRAWING_WIDTH_MAX_CELLS) {
          errors.push(`${nom} : width doit être dans ]0, ${DRAWING_WIDTH_MAX_CELLS}] case`);
        }
      });
      for (const [levelId, nombre] of parEtage) {
        if (nombre > DRAWINGS_MAX_PER_LEVEL) {
          errors.push(`drawings : plafond de ${DRAWINGS_MAX_PER_LEVEL} traits dépassé sur l'étage "${levelId}" (${nombre})`);
        }
      }
    }
  }

  if (!Array.isArray(campaign.tokens)) {
    errors.push('tokens doit être un tableau');
  } else if (campaign.reserve !== undefined && !Array.isArray(campaign.reserve)) {
    errors.push('reserve doit être un tableau');
  } else {
    const knownTokenIds = new Set();

    // ⭐ **La réserve est validée par les MÊMES règles que le plateau** (UX-14), et parcourue
    // dans la même boucle. Deux blocs de validation pour une seule forme de pion finiraient par
    // ne plus valider pareil, et c'est un pion qui revient sur la carte qui le paierait.
    //
    // ⛔ Deux exceptions, et deux seulement : l'existence de l'étage et les bornes de la case.
    // Un pion en réserve n'est **nulle part** — son `levelId` et sa `cell` sont conservés comme
    // trace de l'endroit d'où il vient, et rien de plus. Les exiger valides rendrait une campagne
    // invalide dès qu'on supprime l'étage dont un pion en réserve venait.
    //
    // ⚠ `knownTokenIds` est **commun aux deux collections** : c'est ce qui interdit qu'un même
    // pion soit à la fois sur le plateau et en réserve, l'état incohérent le plus probable.
    const aValider = [
      ...campaign.tokens.map((/** @type {any} */ token) => ({ token, enReserve: false })),
      ...(Array.isArray(campaign.reserve)
        ? campaign.reserve.map((/** @type {any} */ token) => ({ token, enReserve: true }))
        : []),
    ];

    for (const { token, enReserve } of aValider) {
      if (!token || typeof token !== 'object') {
        errors.push(enReserve ? 'Objet token invalide dans reserve' : 'Objet token invalide dans tokens');
        continue;
      }

      const tokenId = token.id || token.label || 'inconnu';

      if (typeof token.id !== 'string' || token.id.length === 0) {
        errors.push('Pion sans identifiant valide');
      } else if (knownTokenIds.has(token.id)) {
        errors.push(`Identifiant de pion dupliqué "${token.id}"`);
      } else {
        knownTokenIds.add(token.id);
      }

      // 1. Validation du levelId — sur le plateau seulement : un pion en réserve n'est nulle
      //    part, et son levelId n'est qu'une trace de sa provenance.
      if (!enReserve && (!token.levelId || !levelsById.has(token.levelId))) {
        errors.push(`Pion "${tokenId}" : levelId inconnu "${token.levelId}"`);
      }

      // 2. Validation des coordonnées (Cell {a, b} entières)
      const cell = token.cell;
      if (!cell || typeof cell !== 'object' || !Number.isInteger(cell.a) || !Number.isInteger(cell.b)) {
        const aVal = cell?.a;
        const bVal = cell?.b;
        errors.push(`Pion "${tokenId}" : coordonnées de pion non entières (a=${aVal}, b=${bVal})`);
      }

      // 3. Validation de sizeCells < 1
      if (!Number.isInteger(token.sizeCells) || token.sizeCells < 1) {
        errors.push(`Pion "${tokenId}" : sizeCells doit être >= 1 (reçu ${token.sizeCells})`);
      }

      if (!isTokenImageUrl(token.imageUrl)) {
        const embarquee = typeof token.imageUrl === 'string' && token.imageUrl.startsWith('data:');
        errors.push(
          embarquee
            ? `Pion "${tokenId}" : image embarquée refusée (${token.imageUrl.length} octets ` +
              `pour un plafond de ${TOKEN_IMAGE_MAX_BYTES}, ou format hors png/jpeg/webp/gif)`
            : `Pion "${tokenId}" : imageUrl non persistable (URL relative, URL HTTPS ` +
              'ou image embarquée bornée attendue ; blob: interdit)'
        );
      }

      if (token.kind !== 'pc' && token.kind !== 'npc') {
        errors.push(`Pion "${tokenId}" : kind doit valoir "pc" ou "npc"`);
      }

      if (!isValidHexColor(token.borderColor)) {
        errors.push(`Pion "${tokenId}" : borderColor invalide "${token.borderColor}" (format #RRGGBB attendu)`);
      }

      if (token.emitsLight !== null) {
        const emitted = token.emitsLight;
        if (!emitted || typeof emitted !== 'object' || Array.isArray(emitted)) {
          errors.push(`Pion "${tokenId}" : emitsLight doit être null ou un objet`);
        } else {
          if (!Number.isFinite(emitted.range) || emitted.range < 0 || emitted.range > VISION_MAX_RANGE_CELLS) {
            errors.push(`Pion "${tokenId}" : emitsLight.range invalide (nombre entre 0 et ${VISION_MAX_RANGE_CELLS} attendu)`);
          }
          if (!Number.isFinite(emitted.intensity) || emitted.intensity < 0 || emitted.intensity > 1) {
            errors.push(`Pion "${tokenId}" : emitsLight.intensity invalide (nombre entre 0 et 1 attendu)`);
          }
          if (!isValidHexColor(emitted.color)) {
            errors.push(`Pion "${tokenId}" : emitsLight.color invalide "${emitted.color}" (format #RRGGBB attendu)`);
          }
        }
      }

      if (
        typeof token.borderColor !== 'string' ||
        typeof token.label !== 'string' ||
        typeof token.hidden !== 'boolean' ||
        !Number.isFinite(token.visionDim) ||
        !Number.isFinite(token.speedCells) ||
        typeof token.playerMovable !== 'boolean' ||
        typeof token.locked !== 'boolean' ||
        !Number.isFinite(token.elevation) ||
        !Array.isArray(token.markers)
      ) {
        errors.push(`Pion "${tokenId}" : objet non conforme au schéma Token`);
      } else {
        const seenMarkers = new Set();
        for (const marker of token.markers) {
          if (!isStatusMarker(marker)) {
            errors.push(`Pion "${tokenId}" : marqueur d'état inconnu "${marker}"`);
          } else if (seenMarkers.has(marker)) {
            errors.push(`Pion "${tokenId}" : marqueur d'état en doublon "${marker}"`);
          } else {
            seenMarkers.add(marker);
          }
        }
      }

      if (token.hp !== null && token.hp !== undefined) {
        if (
          typeof token.hp !== 'object' ||
          !Number.isInteger(token.hp.current) ||
          !Number.isInteger(token.hp.max) ||
          token.hp.max < 1 ||
          token.hp.current < 0 ||
          token.hp.current > token.hp.max
        ) {
          errors.push(`Pion "${tokenId}" : hp doit être null ou un objet { current, max } avec max >= 1 et 0 <= current <= max`);
        }
      }

      if (token.health !== undefined && !HEALTH_STATE_SET.has(token.health)) {
        errors.push(`Pion "${tokenId}" : health invalide "${token.health}"`);
      }

      if (token.mounted !== undefined && typeof token.mounted !== 'boolean') {
        errors.push(`Pion "${tokenId}" : mounted doit être un booléen`);
      }

      errors.push(...linkedTokenErrors(token, tokenId));

      // Exemplaires numérotés (C-15) : la provenance et le numéro, tous deux optionnels.
      if (token.libraryId !== undefined && (typeof token.libraryId !== 'string' || token.libraryId === '')) {
        errors.push(`Pion "${tokenId}" : libraryId doit être un identifiant non vide`);
      }
      if (
        token.copyNumber !== undefined &&
        token.copyNumber !== null &&
        (!Number.isInteger(token.copyNumber) || token.copyNumber < 1)
      ) {
        errors.push(`Pion "${tokenId}" : copyNumber doit être null ou un entier >= 1`);
      }

      const level = enReserve ? null : levelsById.get(token.levelId);
      if (
        level &&
        cell &&
        Number.isInteger(cell.a) &&
        Number.isInteger(cell.b) &&
        Number.isInteger(token.sizeCells) &&
        token.sizeCells >= 1 &&
        (cell.a < 0 ||
          cell.b < 0 ||
          // ⭐ Hexagonal : seul l'ANCRAGE doit être dans la carte (D-8, tranché le 23/09/2026). La
          // rosette, centrée sur lui, est rognée aux bords par `HexGrid.cellsOccupied` ; la
          // vérifier comme un bloc carré ancré en haut à gauche acceptait un débordement à gauche
          // et refusait le même à droite.
          (level.grid?.type === 'hex'
            ? cell.a >= level.widthCells || cell.b >= level.heightCells
            : cell.a + token.sizeCells > level.widthCells ||
              cell.b + token.sizeCells > level.heightCells))
      ) {
        errors.push(
          `Pion "${tokenId}" : position hors limites de l'étage "${token.levelId}"`
        );
      }
    }

    // Le plafond cumulé se vérifie sur la campagne, pas sur le pion : c'est le
    // document Firestore de 1 MiB qui est en jeu, et il n'a pas de propriétaire
    // parmi les pions.
    // ⚠ La réserve compte dans le plafond : ses pions embarquent leur image comme les autres, et
    // c'est le document Firestore de 1 MiB qui est en jeu — il ne fait pas la différence entre un
    // pion posé et un pion rangé.
    let octetsEmbarques = 0;
    let pionsEmbarques = 0;
    for (const { token } of aValider) {
      if (typeof token?.imageUrl === 'string' && token.imageUrl.startsWith('data:')) {
        octetsEmbarques += token.imageUrl.length;
        pionsEmbarques += 1;
      }
      // La monture fusionnée dans son cavalier (contrat §8.1) porte une copie de son image.
      const imageMonture = token?.rider?.imageUrl;
      if (typeof imageMonture === 'string' && imageMonture.startsWith('data:')) octetsEmbarques += imageMonture.length;
    }
    if (octetsEmbarques > TOKEN_IMAGE_TOTAL_MAX_BYTES) {
      errors.push(
        `Images de pions embarquées : ${octetsEmbarques} octets sur ${pionsEmbarques} pions, ` +
          `pour un plafond cumulé de ${TOKEN_IMAGE_TOTAL_MAX_BYTES}. Publier les images les plus ` +
          'lourdes sous maps/tokens/ et référencer leur URL.'
      );
    }
  }

  if (Array.isArray(campaign.templates)) {
    for (const template of campaign.templates) {
      if (!template || typeof template !== 'object') {
        errors.push('Gabarit invalide');
        continue;
      }
      const tId = template.id || 'inconnu';
      if (typeof template.id !== 'string' || template.id.trim() === '') {
        errors.push(`Gabarit "${tId}" : id invalide`);
      }
      if (typeof template.levelId !== 'string' || !levelsById.has(template.levelId)) {
        errors.push(`Gabarit "${tId}" : levelId invalide "${template.levelId}"`);
      }
      if (template.shape !== 'circle' && template.shape !== 'cone' && template.shape !== 'line') {
        errors.push(`Gabarit "${tId}" : shape invalide "${template.shape}"`);
      }
      if (
        !template.origin ||
        typeof template.origin !== 'object' ||
        typeof template.origin.x !== 'number' ||
        !Number.isFinite(template.origin.x) ||
        typeof template.origin.y !== 'number' ||
        !Number.isFinite(template.origin.y)
      ) {
        errors.push(`Gabarit "${tId}" : origin invalide (MapPoint {x, y} attendu)`);
      }
      if (typeof template.directionDeg !== 'number' || !Number.isFinite(template.directionDeg)) {
        errors.push(`Gabarit "${tId}" : directionDeg invalide`);
      }
      if (
        typeof template.radiusCells !== 'number' ||
        !Number.isFinite(template.radiusCells) ||
        template.radiusCells <= 0
      ) {
        errors.push(`Gabarit "${tId}" : radiusCells invalide "${template.radiusCells}"`);
      }
      // ⛔ `widthCells` est validé **quand il est présent, quelle que soit la forme**, et son
      // absence vaut 1 sans jamais faire échouer la validation : les gabarits enregistrés avant
      // UX-06 ne le portent pas, et un import qui rejetterait une campagne existante serait une
      // régression plus chère que la forme ajoutée.
      //
      // ⚠ Seul le rendu de la ligne le lit ; le cercle et le cône l'ignorent. On ne fait pas un
      // schéma par forme pour un champ.
      //
      // ⚠ `null` vaut absence **au même titre que `undefined`**, et ce n'est pas une largesse :
      // `terrainCost`, `videoUrl` et `emitsLight` emploient déjà `null` comme idiome d'absence
      // dans ce même schéma. Une campagne qu'un producteur écrirait avec `widthCells: null`
      // serait sinon rejetée **en bloc** par `loadCampaign` — exactement la régression que la
      // tolérance ci-dessus existe pour empêcher.
      if (
        template.widthCells !== undefined &&
        template.widthCells !== null &&
        (typeof template.widthCells !== 'number' ||
          !Number.isInteger(template.widthCells) ||
          template.widthCells <= 0)
      ) {
        errors.push(
          `Gabarit "${tId}" : widthCells invalide "${template.widthCells}" ` +
            '(entier strictement positif attendu ; absent vaut 1)'
        );
      }
      if (typeof template.visibleToPlayers !== 'boolean') {
        errors.push(`Gabarit "${tId}" : visibleToPlayers invalide "${template.visibleToPlayers}"`);
      }
      // G-7, lot 1 : `attachedTo` absent ou `null` = gabarit libre (données d'avant G-7). Présent, un
      // identifiant de pion, et le cercle seul : un cône ou une ligne attachés demanderaient une
      // orientation qui suive le pion, hors périmètre du cadrage (§1.5).
      // ⛔ Le pion n'a PAS à exister dans `tokens` : rangé en réserve par une fusion de monture, ou
      // pas encore reçu par la tablette, la zone attend simplement de pouvoir se dessiner.
      if (template.attachedTo !== undefined && template.attachedTo !== null) {
        if (typeof template.attachedTo !== 'string' || template.attachedTo.trim() === '') {
          errors.push(`Gabarit "${tId}" : attachedTo invalide "${template.attachedTo}" (identifiant de pion attendu)`);
        } else if (template.shape !== 'circle') {
          errors.push(`Gabarit "${tId}" : seul un cercle peut être attaché à un pion (forme "${template.shape}")`);
        }
      }
      // G-7, lot 2 : `obscures` absent ou `null` = gabarit ordinaire. Le cercle seul (choix du
      // mainteneur du 07/12/2026).
      if (template.obscures !== undefined && template.obscures !== null) {
        if (template.obscures !== 'partial' && template.obscures !== 'total') {
          errors.push(`Gabarit "${tId}" : obscures invalide "${template.obscures}" ('partial' ou 'total' attendu)`);
        } else if (template.shape !== 'circle') {
          errors.push(`Gabarit "${tId}" : seul un cercle peut porter des ténèbres (forme "${template.shape}")`);
        }
      }
      if (!isValidHexColor(template.color)) {
        errors.push(`Gabarit "${tId}" : color invalide "${template.color}" (format #RRGGBB attendu)`);
      }
    }
  }

  if (Array.isArray(campaign.tokenLibrary)) {
    for (const entry of campaign.tokenLibrary) {
      if (entry && !isValidHexColor(entry.borderColor)) {
        errors.push(`TokenLibrary "${entry.id || 'inconnu'}" : borderColor invalide "${entry.borderColor}" (format #RRGGBB attendu)`);
      }
      if (entry?.emitsLight && !isValidHexColor(entry.emitsLight.color)) {
        errors.push(`TokenLibrary "${entry.id || 'inconnu'}" : emitsLight.color invalide "${entry.emitsLight.color}" (format #RRGGBB attendu)`);
      }
    }
  }

  // ⛔ Plus de `handoutLibrary` à valider (C-13) : la bibliothèque d'images de séance est retirée,
  // et `normalizeCampaign` efface le champ d'une campagne enregistrée avant. Ne pas le revalider
  // ici : une ancienne bibliothèque mal formée ferait refuser une campagne pour un champ mort.

  // Compteurs d'exemplaires (C-15) : le dernier numéro donné, par entrée de bibliothèque. Ils
  // vivent dans `settings`, le conteneur réservé aux réglages de campagne qui sont LUS.
  const compteurs = campaign.settings?.copyCounters;
  if (compteurs !== undefined) {
    if (!compteurs || typeof compteurs !== 'object' || Array.isArray(compteurs)) {
      errors.push('settings.copyCounters doit être un objet');
    } else {
      for (const [libraryId, n] of Object.entries(compteurs)) {
        if (!Number.isInteger(n) || n < 1) {
          errors.push(`settings.copyCounters["${libraryId}"] doit être un entier >= 1`);
        }
      }
    }
  }

  errors.push(...validateLinks(campaign));

  return errors;
}

/**
 * Convertit un Record<cellKey, number> du document de campagne en Map<string, number> pour l'exécution.
 * @param {Record<string, number>|null|undefined} record
 * @returns {Map<string, number>}
 */
export function terrainCostRecordToMap(record) {
  const map = new Map();
  if (!record) return map;
  for (const [key, cost] of Object.entries(record)) {
    map.set(key, cost);
  }
  return map;
}

/**
 * Indique si deux étages partagent exactement la même géométrie de grille et peuvent s'empiler
 * sans décalage de repère (Chantier C / Lot 2).
 *
 * @param {Level|null|undefined} upper
 * @param {Level|null|undefined} lower
 * @returns {boolean}
 */
export function areLevelsStackCompatible(upper, lower) {
  if (!upper || !lower) return false;
  if (upper.widthCells !== lower.widthCells || upper.heightCells !== lower.heightCells) return false;
  if (Math.abs((upper.pxPerCell ?? 0) - (lower.pxPerCell ?? 0)) > 1e-6) return false;
  if (!upper.grid || !lower.grid) return false;
  if (upper.grid.type !== lower.grid.type) return false;
  if (Math.abs((upper.grid.offsetX ?? 0) - (lower.grid.offsetX ?? 0)) > 1e-6) return false;
  if (Math.abs((upper.grid.offsetY ?? 0) - (lower.grid.offsetY ?? 0)) > 1e-6) return false;
  if (Math.abs((upper.grid.hexShiftX ?? 0) - (lower.grid.hexShiftX ?? 0)) > 1e-6) return false;
  return true;
}

/**
 * Résout la pile d'étages à afficher du plus bas jusqu'à l'étage actif (`[L0, ..., activeLevel]`).
 *
 * Un étage s'empile au-dessus de son `stackOverLevelId` uniquement s'il possède une découpe alpha
 * (`cutoutImageUrl` non vide) ET une géométrie de grille identique à l'étage inférieur. Si une
 * condition manque, la descente s'arrête et cet étage sert de base opaque.
 *
 * @param {Campaign|null|undefined} campaign
 * @param {string|null|undefined} activeLevelId
 * @returns {Level[]}
 */
export function resolveLevelStack(campaign, activeLevelId) {
  if (!campaign || !Array.isArray(campaign.levels) || !activeLevelId) return [];
  const byId = new Map(campaign.levels.map((l) => [l.id, l]));
  const active = byId.get(activeLevelId);
  if (!active) return [];

  /** @type {Level[]} */
  const reversed = [active];
  const visited = new Set([active.id]);
  let current = active;

  while (
    typeof current.cutoutImageUrl === 'string' &&
    current.cutoutImageUrl.trim() !== '' &&
    typeof current.stackOverLevelId === 'string' &&
    current.stackOverLevelId.trim() !== ''
  ) {
    const parentId = current.stackOverLevelId;
    if (visited.has(parentId)) break;
    const parent = byId.get(parentId);
    if (!parent || !areLevelsStackCompatible(current, parent)) break;
    reversed.push(parent);
    visited.add(parent.id);
    current = parent;
  }

  return reversed.reverse();
}

// ── J-9 (15/12/2026) : ambiance commune, décor par étage ─────────────────────────────────────

/**
 * Clé d'ambiance d'une variante (`day`, `night`, `day-anim`, `night-anim`), ou `null` pour
 * un habillage propre à l'étage (variante sans `moment`).
 *
 * @param {LevelVariant|null|undefined} variant
 * @returns {string|null}
 */
export function ambianceKeyOf(variant) {
  if (!variant || (variant.moment !== 'day' && variant.moment !== 'night')) return null;
  return variant.videoUrl ? `${variant.moment}-anim` : variant.moment;
}

/**
 * ⭐ **Règle de combinaison habillage + ambiance — tranchée le 15/12/2026 (J-10), isolée ici.**
 * Choisir une ambiance met chaque étage dans sa propre variante de ce moment : l'habillage (pluie,
 * hiver…) est retiré, le MJ le remet s'il le veut. Un étage qui n'a pas cette ambiance garde la sienne.
 *
 * @param {Level} level
 * @param {string} ambianceKey
 * @returns {string|null} variante à activer, ou `null` si l'étage n'a pas cette ambiance
 */
export function variantForAmbiance(level, ambianceKey) {
  const found = (level.variants ?? []).find((v) => ambianceKeyOf(v) === ambianceKey);
  return found ? found.id : null;
}

/**
 * Superposition à poser sur le fond d'un étage (J-11, 17/12/2026) : l'intérieur du rez-de-chaussée
 * sur un habillage « toits ». Il suit l'ambiance commune : la version de nuit si l'ambiance
 * courante est la nuit et que la variante en fournit une, sinon la version de base (jour, ou
 * l'intérieur propre de l'habillage — sombre, massacre). L'ambiance courante se lit sur les autres
 * étages : un habillage ne change que l'étage affiché (J-9), les autres gardent leur ambiance.
 *
 * @param {Level|null|undefined} level
 * @param {Campaign|null|undefined} campaign
 * @returns {string|null}
 */
export function overlayImageUrlFor(level, campaign) {
  const variant = level?.variants?.find((v) => v.id === level.activeVariantId);
  const base = variant?.overlayImageUrl || null;
  if (!level || !variant || !base) return null;
  if (!variant.overlayNightImageUrl) return base;
  for (const other of campaign?.levels ?? []) {
    if (other.id === level.id) continue;
    const active = other.variants?.find((v) => v.id === other.activeVariantId);
    const key = ambianceKeyOf(active);
    if (key) return active?.moment === 'night' ? variant.overlayNightImageUrl : base;
  }
  return base;
}

/**
 * Vue « toits » de la base d'une pile (J-13, 17/12/2026) : celle de la variante active, posée par
 * le script de préparation (toits de l'ambiance pour les variantes jour / nuit, image de
 * l'habillage pour un habillage). Rien n'est deviné : sans champ, pas de toits.
 *
 * @param {Level|null|undefined} level
 * @returns {string|null}
 */
export function roofImageUrlFor(level) {
  const variant = level?.variants?.find((v) => v.id === level.activeVariantId);
  return variant?.roofImageUrl || null;
}

/**
 * Emprise des bâtiments de la base d'une pile, pour cacher sous les toits les pions qui s'y
 * trouvent (J-13) : l'alpha de la découpe de l'étage. La forme est la même pour toutes ses
 * variantes ; la première découpe déclarée est prise.
 *
 * @param {Level|null|undefined} level
 * @returns {string|null}
 */
export function roofMaskUrlFor(level) {
  return level?.variants?.find((v) => v.cutoutImageUrl)?.cutoutImageUrl || level?.cutoutImageUrl || null;
}

/**
 * Pile réduite sous les toits (J-13) : la base, peinte en vue toits, et l'étage actif seul.
 * Les étages intermédiaires disparaissent sous leurs toits. Sans pile, inchangée.
 *
 * @template T
 * @param {T[]} stack
 * @returns {T[]}
 */
export function stackUnderRoofs(stack) {
  return stack.length > 2 ? [stack[0], stack[stack.length - 1]] : stack;
}

/**
 * Variantes à activer, étage par étage, pour appliquer une ambiance à **tous les étages** de la
 * campagne (J-9). Aucun nouvel événement réseau : l'appelant publie un `level.variant` par entrée.
 *
 * @param {Campaign|null|undefined} campaign
 * @param {string} ambianceKey
 * @returns {{ levelId: string, variantId: string }[]}
 */
export function planAmbiance(campaign, ambianceKey) {
  if (!campaign || !Array.isArray(campaign.levels)) return [];
  /** @type {{ levelId: string, variantId: string }[]} */
  const plan = [];
  for (const level of campaign.levels) {
    const variantId = variantForAmbiance(level, ambianceKey);
    if (variantId && variantId !== level.activeVariantId) plan.push({ levelId: level.id, variantId });
  }
  return plan;
}
