// @ts-check
// Messages exemples de la liaison outil MJ Warhammer ↔ RPG Map Display (contrat de liaison, version 3) et leur validation
// de forme. Un décalage entre émetteur et récepteur doit se voir aux tests unitaires, pas à la table :
// - chaque dépôt vérifie que ce qu'émettent ses producteurs réels passe `validerMessage` ;
// - chaque dépôt vérifie que son récepteur traite chaque exemple de l'autre sens, avec l'effet attendu.
//
// SOURCE UNIQUE : dépôt « Outil MJ Warhammer », tests/fixtures/liaison-carte-exemples.mjs.
// RPG Map Display en a une copie identique (tests/contratLiaisonExemples.mjs), produite par
// `node tools/recopier-donnees-communes.mjs` (dépôt de l'outil MJ) ; `--check` échoue si elle a dérivé. Ne modifiez jamais
// la copie : modifiez la source, puis relancez le script. Module pur, sans import, lu par les tests des deux dépôts.
//
// Un message ajouté ou changé au contrat se reporte ici d'abord (exemple et règle de forme), puis dans les deux dépôts.
// Deux silences du contrat suivent le code des deux côtés (décision du MJ, 02/12/2026) : `sizeCells`, `speedCells`,
// `runCells` et `visionDim` peuvent valoir `null` (Cthulhu, Imperium : la carte garde sa valeur), et `fx.attack` admet
// `damage: 0` (la carte ne chiffre alors rien).
// Ajout compatible du 06/12/2026 (version 3 inchangée) : `mj.turn` admet deux champs facultatifs, `order` (liste sans
// doublon des `ref` de l’ordre du tour) et `round` (entier ≥ 1) ; absents, la carte n’affiche aucune frise.
// Ajout compatible du 23/12/2026 (§10.2, version 3 inchangée) : `mj.aura` et `mj.auraEnd` (auras autour d’un pion) ;
// `mj.snapshot` gagne `auras`, facultatif (liste complète des auras en cours, chacune comme un `mj.aura`).
// Ajouts compatibles du 26/12/2026 (version 3 inchangée) : `fx.undo` (§9.8), les traces d’un coup ou d’un sort annulé ; `fx.action` (§9.9),
// les actions sans coup porté ; armes et Traits de plus (§9.3, §9.6).

/** Version du contrat que ces exemples décrivent (contrat §2.3, `LIAISON_CARTE.version`). */
export const VERSION_LIAISON = 3;

/** Types émis par l'outil MJ (`from: 'outil-mj'`) et reçus par la carte. */
export const TYPES_OUTIL_VERS_CARTE = Object.freeze([
  'mj.hello', 'mj.ping', 'mj.snapshot', 'mj.roster', 'mj.engagements', 'mj.turn',
  'token.add', 'token.state', 'token.remove', 'fx.wound', 'fx.death', 'fx.attack', 'fx.spell', 'fx.prayer', 'fx.trait', 'fx.point', 'fx.action', 'fx.undo',
  'mount.split', 'mount.request', 'mj.distanceQuery', 'mj.impactQuery', 'mj.impactCancel', 'mj.aura', 'mj.auraEnd'
]);

/** Types émis par la carte (`from: 'map'`) et reçus par l'outil MJ. */
export const TYPES_CARTE_VERS_OUTIL = Object.freeze([
  'map.hello', 'map.ping', 'map.placed', 'map.unplaced', 'map.adjacency', 'map.distance', 'map.ran', 'map.turnReset',
  'map.impact', 'mount.accepted', 'mount.refused'
]);

/** Les 26 marqueurs du contrat (§5). */
export const MARQUEURS = Object.freeze(['prone', 'stunned', 'unconscious', 'blinded', 'deafened', 'bleeding', 'surprised',
  'entangled', 'ablaze', 'broken', 'poisoned', 'fatigued', 'tainted', 'fear', 'terror', 'frenzy',
  'weakened', 'charmed', 'compelled', 'diseased', 'slowed', 'dazed', 'defenseless',
  'incapacitated', 'overloaded', 'dying']);
/** Causes de mort (§9.2). */
export const CAUSES_MORT = Object.freeze(['blood', 'fire', 'magic', 'poison', 'decapitation', 'dismemberment', 'banished', 'explosion']);
/** Issues d'une attaque (§9.3), liste fermée : pas de `fumble`. */
export const ISSUES_ATTAQUE = Object.freeze(['hit', 'miss', 'critical', 'parried', 'dodged']);
/** Précisions facultatives de `fx.attack` (§9.3, révision du 23/12/2026), listes fermées. */
export const PRECISIONS_ATTAQUE = geler({
  weapon: ['arrow', 'powder', 'thrown', 'bomb', 'net', 'brawl', 'breath', 'gaze', 'web', 'vomit', 'howl', 'tentacles', 'sling', 'blowpipe', 'whip', 'scatter',
    'repeater', 'volley', 'cannon', 'ballista', 'catapult', 'flamethrower', 'claws', 'bite', 'horns', 'tail', 'chill', 'engulf',
    'laser', 'bolter', 'slugs', 'burst', 'sniper', 'plasma', 'overcharge', 'melta', 'flamer', 'needles', 'graviton', 'shuriken', 'pulse', 'arc',
    'phosphor', 'radium', 'rocket', 'volkite', 'chain', 'power', 'force', 'shock', 'yith'],
  element: ['fire', 'cold', 'poison', 'corrosion', 'lightning', 'smoke'],
  move: ['charge', 'sweep'],
  mishap: ['fumble', 'explosion', 'jam', 'melt'],
  defence: ['field', 'field-overload', 'field-flash', 'shield-broken', 'cover'],
  impale: [true],
  grave: [true],
});
/** Précisions de `fx.spell` (§9.4), listes fermées. */
export const PRECISIONS_SORT = geler({
  outcome: ['cast', 'failed', 'dispelled'],
  domain: ['petty', 'fire', 'heavens', 'metal', 'beasts', 'life', 'light', 'death', 'shadow', 'high', 'sea', 'elven', 'witchcraft', 'hedgecraft',
    'necromancy', 'daemonology', 'nurgle', 'slaanesh', 'tzeentch', 'waaagh', 'maw',
    'psychic', 'biomancy', 'divination', 'pyromancy', 'telekinesis', 'telepathy',
    'air', 'alteration', 'arcana', 'song', 'chaos', 'battle', 'destruction', 'foresight', 'enchantment', 'illusion', 'forbidden', 'conjuration', 'hex',
    'protection', 'runes', 'technomancy', 'mindspeech', 'teleportation', 'time', 'earth', 'theurgy', 'transformation', 'vitality', 'alchemy', 'soul',
    'convocation', 'madness', 'faerie', 'order', 'spiritualism', 'levitation', 'blood', 'mythos'],
  form: ['channel', 'missile', 'area', 'wall', 'vortex', 'ward', 'boon', 'curse', 'heal', 'teleport', 'summon', 'sustain', 'purge', 'concentrate', 'concentrate-broken'],
  mishap: ['minor', 'major'],
  push: [true],
  phenomenon: ['frost', 'banshee', 'blood-tears', 'breath-leech', 'omen', 'reflection', 'upward-fall',
    'deep-cold', 'memory-worm', 'paranoia', 'rot', 'gloom', 'echoes'],
  peril: ['surge', 'warplight', 'backlash', 'locked-in', 'shockwave', 'blood-rain', 'timeslip', 'emergence',
    'cataclysm', 'daemonhost', 'eye-of-terror'],
});
/** Précisions de `fx.prayer` (§9.5), `fx.trait` (§9.6) et `fx.point` (§9.7), listes fermées. */
export const PRECISIONS_PRIERE = geler({
  outcome: ['granted', 'unanswered'],
  god: ['sigmar', 'ulric', 'shallya', 'morr', 'manann', 'myrmidia', 'rhya', 'taal', 'verena', 'ranald', 'handrich', 'solkan', 'stromfels', 'mathlann'],
  rite: ['blessing', 'miracle'],
  wrath: [true],
});
export const PRECISIONS_TRAIT = geler({ trait: ['regeneration', 'corrosive', 'split', 'phoenix', 'venom', 'drain', 'mutation', 'possession', 'exorcism', 'reveal', 'vanish',
  'sunburn', 'void-step', 'manifest', 'unseen', 'intangible', 'trample', 'swallow', 'gust', 'shapeshift', 'mind-assault'] });
export const PRECISIONS_POINT = geler({ point: ['fortune', 'fate', 'momentum', 'momentum-lost', 'rally', 'corruption', 'destiny', 'destiny-burnt',
  'madness', 'madness-death', 'madness-catatonia', 'madness-self-harm', 'madness-horror', 'madness-disgust', 'madness-visions', 'madness-violence',
  'madness-panic', 'madness-confusion', 'madness-rage', 'madness-resolve', 'madness-revelation', 'blight', 'dark-mark', 'doom-death', 'doom-dying', 'doom-recovered',
  'sanity', 'sanity-major', 'insanity-temporary', 'insanity-indefinite', 'insanity-permanent'] });
/** Précisions de `fx.action` (§9.9), listes fermées. */
export const PRECISIONS_ACTION = geler({
  action: ['aim', 'reload', 'cover', 'pavise', 'guard', 'disengage', 'flee', 'intimidate', 'aid', 'initiative', 'first-aid', 'rite', 'noosphere', 'epic', 'reload-bolt'],
  facing: ['north', 'south', 'east', 'west'],
});
/** Cibles d’un même pouvoir (§9.4) : 24 au plus. */
export const CIBLES_POUVOIR_MAX = 24;
export const CAMPS = Object.freeze(['pj', 'allie', 'ennemi', 'neutre']);
export const SANTES = Object.freeze(['unharmed', 'wounded', 'critical']);
/** `label` de `mj.impactQuery` : 40 caractères au plus (§10.1). */
export const LABEL_IMPACT_MAX = 40;
/** `label` de `mj.aura` : 40 caractères au plus (§10.2). */
export const LABEL_AURA_MAX = 40;
/** Natures d’une aura (§10.2) et obscurité des ténèbres. */
export const NATURES_AURA = Object.freeze(['zone', 'light', 'darkness']);
export const OBSCURITES_AURA = Object.freeze(['partial', 'total']);
/** Image embarquée `data:` : 24 Kio au plus (§4, §6). */
export const IMAGE_EMBARQUEE_MAX = 24 * 1024;
/** Chemin d'image de la bibliothèque : 200 caractères au plus (§6). */
export const CHEMIN_BIBLIOTHEQUE_MAX = 200;

/** Champs de `token.state` (§4) ; tous obligatoires sauf `bondCells`. */
const CHAMPS_PION = Object.freeze(['ref', 'label', 'camp', 'kind', 'visionSource', 'imageUrl', 'formImageUrl', 'color', 'sizeCells',
  'speedCells', 'runCells', 'bondCells', 'visionDim', 'hp', 'health', 'markers', 'markerLevels', 'mounted', 'rider', 'dead', 'deathCause']);
const CHAMPS_PION_FACULTATIFS = Object.freeze(['bondCells']);
/** Champs de la monture fusionnée (RiderOverlay, §8.1), tous obligatoires. */
const CHAMPS_MONTURE = Object.freeze(['ref', 'label', 'imageUrl', 'hp', 'health', 'markers', 'markerLevels']);

// ---------------------------------------------------------------------------------------------------------------------
// Validation de forme
// ---------------------------------------------------------------------------------------------------------------------

/** @param {unknown} v @returns {v is Record<string, any>} */
const estObjet = v => v !== null && typeof v === 'object' && !Array.isArray(v);
/** `ref` d'un pion lié (§3) : `pj:<id>` ou `p:<id>`, identifiant non vide. @param {unknown} v */
const estRef = v => typeof v === 'string' && /^(?:pj|p):./.test(v);
/** @param {unknown} v @param {number} min */
const estEntier = (v, min) => typeof v === 'number' && Number.isInteger(v) && v >= min;
/** @param {unknown} v @param {number} min */
const estNombre = (v, min) => typeof v === 'number' && Number.isFinite(v) && v >= min;
/** @param {unknown} v */
const estTexteNonVide = v => typeof v === 'string' && v !== '';
/** `queryId` : texte non vide ou nombre fini (§10, §10.1). @param {unknown} v */
const estQueryId = v => estTexteNonVide(v) || (typeof v === 'number' && Number.isFinite(v));

/**
 * Chemin d'image de la bibliothèque de Map Display (§6) : sous `maps/tokens/`, caractères `A-Z a-z 0-9 . _ - /` seulement,
 * sans segment vide, `.`, `..` ni suite `..`, extension d'image, 200 caractères au plus.
 * @param {unknown} v @returns {boolean}
 */
export function estCheminBibliotheque(v) {
  if (typeof v !== 'string' || v.length > CHEMIN_BIBLIOTHEQUE_MAX) return false;
  if (!/^maps\/tokens\/[A-Za-z0-9._/-]+$/.test(v) || !/\.(?:webp|png|jpe?g|gif)$/i.test(v)) return false;
  return !v.includes('..') && v.split('/').every(segment => segment !== '' && !segment.startsWith('.'));
}

/** Image d'un pion lié (§4, §6) : `null`, chemin de bibliothèque ou `data:` d'image de 24 Kio au plus. @param {unknown} v */
const estImage = v => v === null || estCheminBibliotheque(v) || (typeof v === 'string' && v.length <= IMAGE_EMBARQUEE_MAX &&
  /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(v));

/**
 * @typedef {(chemin: string, ok: boolean, attendu: string) => boolean} Controle
 * @typedef {{ c: Controle, inconnus: (chemin: string, objet: Record<string, any>, champs: readonly string[]) => void }} Outils
 */

/** @param {Outils} o @param {string} chemin @param {any} hp */
function verifierPv(o, chemin, hp) {
  if (!o.c(chemin, estObjet(hp), 'un objet { current, max } (jamais null sur un pion lié, §4)')) return;
  o.inconnus(chemin, hp, ['current', 'max']);
  o.c(`${chemin}.max`, estEntier(hp.max, 1), `un entier ≥ 1, reçu ${JSON.stringify(hp.max)}`);
  o.c(`${chemin}.current`, estEntier(hp.current, 0) && (!Number.isInteger(hp.max) || hp.current <= hp.max),
    `un entier entre 0 et max, reçu ${JSON.stringify(hp.current)}`);
}

/** Marqueurs et niveaux (§4, §5), pion ou monture fusionnée. @param {Outils} o @param {string} chemin @param {any} porteur */
function verifierMarqueurs(o, chemin, porteur) {
  const markers = porteur.markers;
  if (o.c(`${chemin}.markers`, Array.isArray(markers), 'une liste de marqueurs')) {
    markers.forEach((/** @type {unknown} */ m, /** @type {number} */ i) =>
      o.c(`${chemin}.markers[${i}]`, MARQUEURS.includes(/** @type {string} */ (m)), `un des 26 marqueurs du contrat (§5), reçu ${JSON.stringify(m)}`));
    o.c(`${chemin}.markers`, new Set(markers).size === markers.length, 'une liste sans doublon');
  }
  const levels = porteur.markerLevels;
  if (!o.c(`${chemin}.markerLevels`, estObjet(levels), 'un objet { marqueur: niveau }')) return;
  for (const [marqueur, niveau] of Object.entries(levels)) {
    o.c(`${chemin}.markerLevels.${marqueur}`, Array.isArray(markers) && markers.includes(marqueur), 'le niveau d’un marqueur présent dans markers');
    o.c(`${chemin}.markerLevels.${marqueur}`, estEntier(niveau, 2), `un entier ≥ 2 (§4 : niveau dès 2), reçu ${JSON.stringify(niveau)}`);
  }
}

/** Monture fusionnée (RiderOverlay, §8.1). @param {Outils} o @param {string} chemin @param {any} rider */
function verifierMonture(o, chemin, rider) {
  if (!o.c(chemin, estObjet(rider), 'un objet RiderOverlay (§8.1)')) return;
  o.inconnus(chemin, rider, CHAMPS_MONTURE);
  for (const champ of CHAMPS_MONTURE) o.c(`${chemin}.${champ}`, champ in rider, 'présent (§8.1)');
  o.c(`${chemin}.ref`, estRef(rider.ref), `une ref de pion lié, reçu ${JSON.stringify(rider.ref)}`);
  o.c(`${chemin}.label`, typeof rider.label === 'string', 'un texte');
  o.c(`${chemin}.imageUrl`, estImage(rider.imageUrl), 'null, un chemin sous maps/tokens/ ou une image data: de 24 Kio au plus (§6)');
  verifierPv(o, `${chemin}.hp`, rider.hp);
  o.c(`${chemin}.health`, SANTES.includes(rider.health), `une santé du contrat (${SANTES.join(', ')})`);
  verifierMarqueurs(o, chemin, rider);
}

/** État d'un pion lié (`token.add`, `token.state`, ligne de `mj.snapshot`, §4). @param {Outils} o @param {string} chemin @param {any} etat */
function verifierPion(o, chemin, etat) {
  if (!o.c(chemin, estObjet(etat), 'un état de pion (§4)')) return;
  o.inconnus(chemin, etat, CHAMPS_PION);
  for (const champ of CHAMPS_PION) if (!CHAMPS_PION_FACULTATIFS.includes(champ)) o.c(`${chemin}.${champ}`, champ in etat, 'présent (§4)');
  o.c(`${chemin}.ref`, estRef(etat.ref), `une ref pj:<id> ou p:<id> (§3), reçu ${JSON.stringify(etat.ref)}`);
  o.c(`${chemin}.label`, typeof etat.label === 'string', 'un texte');
  o.c(`${chemin}.camp`, CAMPS.includes(etat.camp), `un camp du contrat (${CAMPS.join(', ')}), reçu ${JSON.stringify(etat.camp)}`);
  o.c(`${chemin}.kind`, etat.kind === 'pc' || etat.kind === 'npc', `'pc' ou 'npc', reçu ${JSON.stringify(etat.kind)}`);
  o.c(`${chemin}.visionSource`, typeof etat.visionSource === 'boolean', 'un booléen');
  o.c(`${chemin}.imageUrl`, estImage(etat.imageUrl), 'null, un chemin sous maps/tokens/ ou une image data: de 24 Kio au plus (§6)');
  o.c(`${chemin}.formImageUrl`, etat.formImageUrl === null || estCheminBibliotheque(etat.formImageUrl), 'null ou un chemin sous maps/tokens/ (§6)');
  o.c(`${chemin}.color`, etat.color === null || (typeof etat.color === 'string' && /^#[0-9a-f]{6}$/.test(etat.color)),
    `null ou une couleur #rrggbb en minuscules (§4), reçu ${JSON.stringify(etat.color)}`);
  o.c(`${chemin}.sizeCells`, etat.sizeCells === null || estEntier(etat.sizeCells, 1), `null ou un entier ≥ 1, reçu ${JSON.stringify(etat.sizeCells)}`);
  o.c(`${chemin}.speedCells`, etat.speedCells === null || estNombre(etat.speedCells, 0), `null ou un nombre ≥ 0, reçu ${JSON.stringify(etat.speedCells)}`);
  o.c(`${chemin}.runCells`, etat.runCells === null || estEntier(etat.runCells, 0), `null ou un entier ≥ 0, reçu ${JSON.stringify(etat.runCells)}`);
  if ('bondCells' in etat) o.c(`${chemin}.bondCells`, estEntier(etat.bondCells, 0), `un entier ≥ 0 s’il est présent (absent = pas de Bond, §4), reçu ${JSON.stringify(etat.bondCells)}`);
  o.c(`${chemin}.visionDim`, etat.visionDim === null || estNombre(etat.visionDim, 0), `null ou un nombre ≥ 0, reçu ${JSON.stringify(etat.visionDim)}`);
  verifierPv(o, `${chemin}.hp`, etat.hp);
  o.c(`${chemin}.health`, SANTES.includes(etat.health), `une santé du contrat (${SANTES.join(', ')}), reçu ${JSON.stringify(etat.health)}`);
  verifierMarqueurs(o, chemin, etat);
  o.c(`${chemin}.mounted`, typeof etat.mounted === 'boolean', 'un booléen');
  if (etat.rider !== null) verifierMonture(o, `${chemin}.rider`, etat.rider);
  if (etat.mounted === true) o.c(`${chemin}.rider`, estObjet(etat.rider), 'la monture fusionnée d’un pion monté (§8.1)');
  o.c(`${chemin}.dead`, typeof etat.dead === 'boolean', 'un booléen');
  o.c(`${chemin}.deathCause`, etat.deathCause === null || CAUSES_MORT.includes(etat.deathCause),
    `null ou une cause du contrat (§9.2), reçu ${JSON.stringify(etat.deathCause)}`);
}

/** Paires d'engagement ou d'adjacence : `[[refA, refB], …]`, deux ref distinctes. @param {Outils} o @param {string} chemin @param {any} pairs */
function verifierPaires(o, chemin, pairs) {
  if (!o.c(chemin, Array.isArray(pairs), 'une liste de paires [refA, refB] (vide comprise)')) return;
  pairs.forEach((/** @type {any} */ paire, /** @type {number} */ i) => o.c(`${chemin}[${i}]`,
    Array.isArray(paire) && paire.length === 2 && estRef(paire[0]) && estRef(paire[1]) && paire[0] !== paire[1], 'une paire de deux ref distinctes'));
}

/**
 * Charge de `mj.aura` (§10.2), aussi celle de chaque entrée de `mj.snapshot.auras`.
 * @param {Outils} o @param {string} chemin @param {any} aura
 */
function verifierAura(o, chemin, aura) {
  if (!o.c(chemin, estObjet(aura), 'une charge { auraId, ref, label, radiusCells, kind, obscures?, fixed? }')) return;
  o.inconnus(chemin, aura, ['auraId', 'ref', 'label', 'radiusCells', 'kind', 'obscures', 'fixed']);
  o.c(`${chemin}.auraId`, estTexteNonVide(aura.auraId), 'un texte non vide, unique et stable pour cette aura (§10.2)');
  o.c(`${chemin}.ref`, estRef(aura.ref), 'la ref du participant porteur');
  o.c(`${chemin}.label`, typeof aura.label === 'string' && [...aura.label].length <= LABEL_AURA_MAX, `un texte de ${LABEL_AURA_MAX} caractères au plus (§10.2)`);
  o.c(`${chemin}.radiusCells`, estNombre(aura.radiusCells, 0) && aura.radiusCells > 0, `un nombre > 0 (rayon en cases, §10.2), reçu ${JSON.stringify(aura.radiusCells)}`);
  o.c(`${chemin}.kind`, NATURES_AURA.includes(aura.kind), `une nature du contrat (${NATURES_AURA.join(', ')}, §10.2), reçu ${JSON.stringify(aura.kind)}`);
  if ('obscures' in aura) o.c(`${chemin}.obscures`, OBSCURITES_AURA.includes(aura.obscures), `'partial' ou 'total' s’il est présent (§10.2), reçu ${JSON.stringify(aura.obscures)}`);
  if ('fixed' in aura) o.c(`${chemin}.fixed`, aura.fixed === true, 'true s’il est présent, absent sinon (§10.2)');
}

/** Cibles d’un pouvoir (§9.4). @param {Outils} o @param {any} targets */
function verifierCibles(o, targets) {
  if (!o.c('payload.targets', Array.isArray(targets) && targets.length > 0 && targets.length <= CIBLES_POUVOIR_MAX, `une liste de 1 à ${CIBLES_POUVOIR_MAX} { ref, damage? }`)) return;
  targets.forEach((/** @type {any} */ row, /** @type {number} */ i) => {
    if (!o.c(`payload.targets[${i}]`, estObjet(row), 'un objet { ref, damage? }')) return;
    o.inconnus(`payload.targets[${i}]`, row, ['ref', 'damage']);
    o.c(`payload.targets[${i}].ref`, estRef(row.ref), 'une ref de pion lié');
    if ('damage' in row) o.c(`payload.targets[${i}].damage`, estNombre(row.damage, 0), 'un nombre ≥ 0 s’il est présent');
  });
  o.c('payload.targets', new Set(targets.map((/** @type {any} */ row) => row?.ref)).size === targets.length, 'une liste sans ref en double');
}

/** Charge d'un pouvoir (§9.5 à §9.7) : auteur, précision obligatoire, listes fermées, cibles. @param {string} auteur @param {string} requis @param {Readonly<Record<string, readonly any[]>>} precisions */
const chargePouvoir = (auteur, requis, precisions) => (/** @type {Record<string, any>} */ p, /** @type {Outils} */ o) => {
  o.inconnus('payload', p, [auteur, ...Object.keys(precisions), 'targets']);
  o.c(`payload.${auteur}`, estRef(p[auteur]), 'une ref de pion lié');
  o.c(`payload.${requis}`, requis in p, 'présent');
  for (const [champ, valeurs] of Object.entries(precisions)) {
    if (champ in p) o.c(`payload.${champ}`, valeurs.includes(p[champ]), `une valeur de la liste fermée (${valeurs.join(', ')}), reçu ${JSON.stringify(p[champ])}`);
  }
  if ('targets' in p) verifierCibles(o, p.targets);
};

/** @type {Readonly<Record<string, (p: Record<string, any>, o: Outils) => void>>} */
const CHARGES = Object.freeze({
  'mj.hello': (p, o) => o.inconnus('payload', p, []),
  'mj.ping': (p, o) => o.inconnus('payload', p, []),
  'mj.snapshot': (p, o) => {
    o.inconnus('payload', p, ['tokens', 'auras']);
    if (!o.c('payload.tokens', Array.isArray(p.tokens), 'la liste des états de pion')) return;
    p.tokens.forEach((/** @type {any} */ etat, /** @type {number} */ i) => verifierPion(o, `payload.tokens[${i}]`, etat));
    const refs = p.tokens.map((/** @type {any} */ etat) => etat?.ref);
    o.c('payload.tokens', new Set(refs).size === refs.length, 'une liste sans ref en double');
    if ('auras' in p && o.c('payload.auras', Array.isArray(p.auras), 'la liste complète des auras en cours, vide comprise (§10.2)')) {
      p.auras.forEach((/** @type {any} */ aura, /** @type {number} */ i) => verifierAura(o, `payload.auras[${i}]`, aura));
      const ids = p.auras.map((/** @type {any} */ aura) => aura?.auraId);
      o.c('payload.auras', new Set(ids).size === ids.length, 'une liste sans auraId en double (§10.2)');
    }
  },
  'mj.aura': (p, o) => verifierAura(o, 'payload', p),
  'mj.auraEnd': (p, o) => { o.inconnus('payload', p, ['auraId']); o.c('payload.auraId', estTexteNonVide(p.auraId), 'l’auraId d’une aura posée (§10.2)'); },
  'mj.roster': (p, o) => {
    o.inconnus('payload', p, ['characters']);
    if (!o.c('payload.characters', Array.isArray(p.characters), 'la liste des PJ [{ ref, label }]')) return;
    p.characters.forEach((/** @type {any} */ pj, /** @type {number} */ i) => {
      if (!o.c(`payload.characters[${i}]`, estObjet(pj), 'un objet { ref, label }')) return;
      o.inconnus(`payload.characters[${i}]`, pj, ['ref', 'label']);
      o.c(`payload.characters[${i}].ref`, typeof pj.ref === 'string' && /^pj:./.test(pj.ref), 'une ref de PJ pj:<id> (§3)');
      o.c(`payload.characters[${i}].label`, typeof pj.label === 'string', 'un texte');
    });
    const labels = p.characters.map((/** @type {any} */ pj) => String(pj?.label ?? ''));
    o.c('payload.characters', labels.every((/** @type {string} */ label, /** @type {number} */ i) => i === 0 || labels[i - 1].localeCompare(label, 'fr') <= 0),
      'triée par nom (§3)');
  },
  'mj.engagements': (p, o) => { o.inconnus('payload', p, ['pairs']); verifierPaires(o, 'payload.pairs', p.pairs); },
  'mj.turn': (p, o) => {
    o.inconnus('payload', p, ['ref', 'order', 'round']);
    o.c('payload.ref', 'ref' in p && (p.ref === null || estRef(p.ref)), 'la ref du participant actif, ou null hors tour (§10)');
    if ('order' in p && o.c('payload.order', Array.isArray(p.order), 'la liste des ref de l’ordre du tour, vide comprise (§10)')) {
      p.order.forEach((/** @type {any} */ ref, /** @type {number} */ i) => o.c(`payload.order[${i}]`, estRef(ref), 'une ref de pion lié (§10)'));
      o.c('payload.order', new Set(p.order).size === p.order.length, 'une liste sans doublon (§10)');
    }
    if ('round' in p) o.c('payload.round', estEntier(p.round, 1), `un entier ≥ 1 s’il est présent (§10), reçu ${JSON.stringify(p.round)}`);
  },
  'token.add': (p, o) => verifierPion(o, 'payload', p),
  'token.state': (p, o) => verifierPion(o, 'payload', p),
  'token.remove': (p, o) => {
    o.inconnus('payload', p, ['ref']);
    o.c('payload.ref', estRef(p.ref) && !String(p.ref).startsWith('pj:'), 'la ref d’un pion non PJ (un PJ n’est jamais retiré, §7)');
  },
  'fx.wound': (p, o) => {
    o.inconnus('payload', p, ['ref', 'hpLost', 'maxHp', 'target']);
    o.c('payload.ref', estRef(p.ref), 'une ref de pion lié');
    o.c('payload.hpLost', estNombre(p.hpLost, 0) && p.hpLost > 0, `un nombre > 0, reçu ${JSON.stringify(p.hpLost)}`);
    o.c('payload.maxHp', estEntier(p.maxHp, 1), `un entier ≥ 1, reçu ${JSON.stringify(p.maxHp)}`);
    o.c('payload.target', p.target === 'self' || p.target === 'mount', `'self' ou 'mount' (§9.1), reçu ${JSON.stringify(p.target)}`);
  },
  'fx.death': (p, o) => {
    o.inconnus('payload', p, ['ref', 'cause']);
    o.c('payload.ref', estRef(p.ref), 'une ref de pion lié');
    o.c('payload.cause', CAUSES_MORT.includes(p.cause), `une cause du contrat (§9.2), reçu ${JSON.stringify(p.cause)}`);
  },
  'fx.attack': (p, o) => {
    o.inconnus('payload', p, ['attackerRef', 'targetRef', 'outcome', 'damage', 'weapon', 'element', 'move', 'mishap', 'defence', 'impale', 'grave', 'others']);
    o.c('payload.attackerRef', estRef(p.attackerRef), 'une ref de pion lié');
    o.c('payload.targetRef', estRef(p.targetRef), 'une ref de pion lié');
    o.c('payload.outcome', ISSUES_ATTAQUE.includes(p.outcome), `une des cinq issues (${ISSUES_ATTAQUE.join(', ')}, §9.3), reçu ${JSON.stringify(p.outcome)}`);
    if ('damage' in p) o.c('payload.damage', estNombre(p.damage, 0), `un nombre ≥ 0 s’il est présent (§9.3), reçu ${JSON.stringify(p.damage)}`);
    for (const [champ, valeurs] of Object.entries(/** @type {Record<string, readonly any[]>} */ (PRECISIONS_ATTAQUE))) {
      if (champ in p) o.c(`payload.${champ}`, valeurs.includes(p[champ]), `une valeur de la liste fermée (${valeurs.join(', ')}, §9.3), reçu ${JSON.stringify(p[champ])}`);
    }
    if ('others' in p) {
      o.c('payload.others', Array.isArray(p.others) && p.others.length > 0 && p.others.length <= 12 &&
        p.others.every((/** @type {any} */ r) => r && estRef(r.ref) && (!('damage' in r) || estNombre(r.damage, 0)) && (!('defence' in r) || /** @type {readonly string[]} */ (PRECISIONS_ATTAQUE.defence).includes(r.defence)) && Object.keys(r).every((k) => ['ref', 'damage', 'defence'].includes(k))),
      `une liste de 1 à 12 { ref, damage?, defence? } (§9.3), reçu ${JSON.stringify(p.others)}`);
    }
  },
  'fx.spell': (p, o) => {
    o.inconnus('payload', p, ['casterRef', 'outcome', 'domain', 'form', 'mishap', 'push', 'phenomenon', 'peril', 'targets', 'impactId']);
    o.c('payload.casterRef', estRef(p.casterRef), 'une ref de pion lié');
    o.c('payload.outcome', 'outcome' in p, 'présent (§9.4)');
    for (const [champ, valeurs] of Object.entries(/** @type {Record<string, readonly any[]>} */ (PRECISIONS_SORT))) {
      if (champ in p) o.c(`payload.${champ}`, valeurs.includes(p[champ]), `une valeur de la liste fermée (${valeurs.join(', ')}, §9.4), reçu ${JSON.stringify(p[champ])}`);
    }
    if ('targets' in p) verifierCibles(o, p.targets);
    if ('impactId' in p) o.c('payload.impactId', estQueryId(p.impactId), 'le queryId d’un point d’impact (§9.4)');
  },
  'fx.prayer': chargePouvoir('casterRef', 'outcome', PRECISIONS_PRIERE),
  'fx.trait': chargePouvoir('ref', 'trait', PRECISIONS_TRAIT),
  'fx.point': chargePouvoir('ref', 'point', PRECISIONS_POINT),
  'fx.action': (p, o) => {
    const { progress, ...reste } = p;
    chargePouvoir('ref', 'action', PRECISIONS_ACTION)(reste, o);
    if (!('progress' in p)) return;
    o.c('payload.progress', p.action === 'reload' && estObjet(progress) && Object.keys(progress).length === 3 && estEntier(progress.before, 0) &&
      estEntier(progress.gain, 0) && estEntier(progress.total, 1) && progress.before + progress.gain <= progress.total,
    `une recharge { before, gain, total } en entiers, sans dépasser le total (§9.9), reçu ${JSON.stringify(progress)}`);
  },
  'fx.undo': (p, o) => {
    o.inconnus('payload', p, ['wounds', 'deaths', 'impactId']);
    o.c('payload', Object.keys(p).length > 0, 'au moins une trace à effacer (§9.8)');
    if ('wounds' in p) {
      o.c('payload.wounds', Array.isArray(p.wounds) && p.wounds.length > 0 && p.wounds.every((/** @type {any} */ row) => estObjet(row) && estRef(row.ref) &&
        estNombre(row.hpLost, 0) && row.hpLost > 0 && Object.keys(row).length === 2), `une liste non vide de { ref, hpLost } (§9.8), reçu ${JSON.stringify(p.wounds)}`);
    }
    if ('deaths' in p) o.c('payload.deaths', Array.isArray(p.deaths) && p.deaths.length > 0 && p.deaths.every(estRef), 'une liste non vide de ref (§9.8)');
    if ('impactId' in p) o.c('payload.impactId', estQueryId(p.impactId), 'le queryId d’un point d’impact (§9.8)');
  },
  'mount.split': (p, o) => {
    o.inconnus('payload', p, ['riderRef', 'mountRef']);
    o.c('payload.riderRef', estRef(p.riderRef), 'la ref du cavalier');
    o.c('payload.mountRef', estRef(p.mountRef), 'la ref de la monture');
  },
  'mount.request': (p, o) => {
    o.inconnus('payload', p, ['riderRef', 'mountRef']);
    o.c('payload.riderRef', estRef(p.riderRef), 'la ref du cavalier');
    o.c('payload.mountRef', estRef(p.mountRef), 'la ref de la monture');
  },
  'mj.distanceQuery': (p, o) => {
    o.inconnus('payload', p, ['fromRef', 'toRef', 'queryId']);
    o.c('payload.fromRef', estRef(p.fromRef), 'une ref de pion lié');
    o.c('payload.toRef', estRef(p.toRef), 'une ref de pion lié');
    o.c('payload.queryId', estQueryId(p.queryId), 'un texte non vide ou un nombre');
  },
  'mj.impactQuery': (p, o) => {
    o.inconnus('payload', p, ['queryId', 'label', 'radiusCells', 'casterRef']);
    o.c('payload.queryId', estQueryId(p.queryId), 'un texte non vide ou un nombre');
    o.c('payload.label', typeof p.label === 'string' && p.label.length <= LABEL_IMPACT_MAX, `un texte de ${LABEL_IMPACT_MAX} caractères au plus (§10.1)`);
    o.c('payload.radiusCells', estNombre(p.radiusCells, 0), `un nombre ≥ 0 (§10.1), reçu ${JSON.stringify(p.radiusCells)}`);
    o.c('payload.casterRef', 'casterRef' in p && (p.casterRef === null || estRef(p.casterRef)), 'la ref du lanceur ou null (§10.1)');
  },
  'mj.impactCancel': (p, o) => { o.inconnus('payload', p, ['queryId']); o.c('payload.queryId', estQueryId(p.queryId), 'un texte non vide ou un nombre'); },
  'map.hello': (p, o) => {
    o.inconnus('payload', p, ['v', 'sessionId']);
    o.c('payload.v', p.v === VERSION_LIAISON, `la version ${VERSION_LIAISON} du contrat (§2.3)`);
    o.c('payload.sessionId', estTexteNonVide(p.sessionId), 'un identifiant de session non vide');
  },
  'map.ping': (p, o) => o.inconnus('payload', p, []),
  'map.placed': (p, o) => {
    o.inconnus('payload', p, ['ref', 'levelId']);
    o.c('payload.ref', estRef(p.ref), 'une ref de pion lié');
    o.c('payload.levelId', estTexteNonVide(p.levelId), 'un identifiant d’étage');
  },
  'map.unplaced': (p, o) => {
    o.inconnus('payload', p, ['ref', 'levelId']);
    o.c('payload.ref', estRef(p.ref), 'une ref de pion lié');
    o.c('payload.levelId', estTexteNonVide(p.levelId), 'un identifiant d’étage');
  },
  'map.adjacency': (p, o) => { o.inconnus('payload', p, ['pairs']); verifierPaires(o, 'payload.pairs', p.pairs); },
  'map.distance': (p, o) => {
    o.inconnus('payload', p, ['queryId', 'cells']);
    o.c('payload.queryId', estQueryId(p.queryId), 'le queryId de la demande');
    o.c('payload.cells', 'cells' in p && (p.cells === null || estNombre(p.cells, 0)), 'un nombre de cases ≥ 0 (demi-cases admises) ou null (§10)');
  },
  'map.ran': (p, o) => { o.inconnus('payload', p, ['ref']); o.c('payload.ref', estRef(p.ref), 'une ref de pion lié'); },
  'map.turnReset': (p, o) => { o.inconnus('payload', p, ['ref']); o.c('payload.ref', estRef(p.ref), 'une ref de pion lié'); },
  'map.impact': (p, o) => {
    o.c('payload.queryId', estQueryId(p.queryId), 'le queryId de la demande');
    if ('cancelled' in p) {
      o.inconnus('payload', p, ['queryId', 'cancelled']);
      o.c('payload.cancelled', p.cancelled === true, 'true (abandon, §10.1)');
      return;
    }
    o.inconnus('payload', p, ['queryId', 'levelId', 'cell', 'refs']);
    o.c('payload.levelId', estTexteNonVide(p.levelId), 'un identifiant d’étage');
    o.c('payload.cell', estObjet(p.cell), 'la case du centre (opaque pour l’outil MJ, §10.1)');
    if (o.c('payload.refs', Array.isArray(p.refs), 'la liste des ref prises dans le rayon (vide comprise)')) {
      p.refs.forEach((/** @type {unknown} */ ref, /** @type {number} */ i) => o.c(`payload.refs[${i}]`, estRef(ref), 'une ref de pion lié'));
      o.c('payload.refs', new Set(p.refs).size === p.refs.length, 'une liste sans doublon (§10.1)');
    }
  },
  'mount.accepted': (p, o) => {
    o.inconnus('payload', p, ['riderRef', 'mountRef']);
    o.c('payload.riderRef', estRef(p.riderRef), 'la ref du cavalier');
    o.c('payload.mountRef', estRef(p.mountRef), 'la ref de la monture');
  },
  'mount.refused': (p, o) => {
    o.inconnus('payload', p, ['riderRef', 'mountRef', 'reason']);
    o.c('payload.riderRef', estRef(p.riderRef), 'la ref du cavalier');
    o.c('payload.mountRef', estRef(p.mountRef), 'la ref de la monture');
    o.c('payload.reason', p.reason === 'not-adjacent', `'not-adjacent' (§8.2), reçu ${JSON.stringify(p.reason)}`);
  }
});

/**
 * Erreurs de forme d'un message de la liaison (enveloppe §2.2 et charge de son type), en français ; `[]` s'il est conforme.
 * Un champ que le contrat ne connaît pas est une erreur : un ajout au protocole passe d'abord par ce module.
 * @param {unknown} message
 * @returns {string[]}
 */
export function validerMessage(message) {
  if (!estObjet(message)) return ['message : un objet { v, type, seq, at, from, payload } est attendu (§2.2)'];
  const type = typeof message.type === 'string' ? message.type : String(message.type);
  /** @type {string[]} */
  const erreurs = [];
  /** @type {Outils} */
  const o = {
    c: (chemin, ok, attendu) => { if (!ok) erreurs.push(`${type} : ${chemin} doit être ${attendu}`); return ok; },
    inconnus: (chemin, objet, champs) => {
      for (const champ of Object.keys(objet)) if (!champs.includes(champ)) erreurs.push(`${type} : ${chemin}.${champ} est un champ inconnu du contrat`);
    }
  };
  o.inconnus('enveloppe', message, ['v', 'type', 'seq', 'at', 'from', 'payload']);
  const sens = TYPES_OUTIL_VERS_CARTE.includes(type) ? 'outil-mj' : TYPES_CARTE_VERS_OUTIL.includes(type) ? 'map' : null;
  if (!sens) return [...erreurs, `${type} : type inconnu du contrat`];
  o.c('v', message.v === VERSION_LIAISON, `la version ${VERSION_LIAISON} du contrat (§2.3), reçu ${JSON.stringify(message.v)}`);
  o.c('from', message.from === sens, `'${sens}' pour ce type, reçu ${JSON.stringify(message.from)}`);
  o.c('seq', estEntier(message.seq, 0), 'un entier ≥ 0');
  o.c('at', estNombre(message.at, 0), 'un horodatage en millisecondes');
  if (o.c('payload', estObjet(message.payload), 'un objet')) CHARGES[type](message.payload, o);
  return erreurs;
}

// ---------------------------------------------------------------------------------------------------------------------
// Exemples
// ---------------------------------------------------------------------------------------------------------------------

/**
 * @typedef {{ nom: string, effet: string, message: Readonly<Record<string, any>> }} Exemple
 * @typedef {{ nom: string, erreur: string, message: Readonly<Record<string, any>> }} ExempleInvalide
 */

/** Gel profond : un test qui modifierait un exemple partagé échoue au lieu de fausser les suivants. @template T @param {T} valeur @returns {T} */
function geler(valeur) {
  if (valeur && typeof valeur === 'object') { for (const v of Object.values(valeur)) geler(v); Object.freeze(valeur); }
  return valeur;
}

/** Horodatage du premier exemple ; chaque exemple a le sien, croissant de 1 s. */
export const AT_EXEMPLES = 1_764_000_000_000;
let seqOutil = 0;
let seqCarte = 0;
let instant = AT_EXEMPLES;
/** @param {string} type @param {Record<string, any>} payload */
const deLOutil = (type, payload) => ({ v: VERSION_LIAISON, type, seq: ++seqOutil, at: (instant += 1000), from: 'outil-mj', payload });
/** @param {string} type @param {Record<string, any>} payload */
const deLaCarte = (type, payload) => ({ v: VERSION_LIAISON, type, seq: ++seqCarte, at: (instant += 1000), from: 'map', payload });

// Distribution : Renaut (PJ, pj:c1) et son Destrier (p:h), un Orc (p:o), un Gnoblar sauteur porteur de Bond (p:g),
// un Profond d'un jeu sans taille ni portée (p:k). Étage de la carte : `rdc`.
/** @param {Record<string, any>} champs */
const pion = champs => ({
  ref: '', label: '', camp: 'ennemi', kind: 'npc', visionSource: false, imageUrl: null, formImageUrl: null, color: null,
  sizeCells: 1, speedCells: 4, runCells: 8, visionDim: 1, hp: { current: 10, max: 10 }, health: 'unharmed', markers: [], markerLevels: {},
  mounted: false, rider: null, dead: false, deathCause: null, ...champs
});
const renaut = pion({ ref: 'pj:c1', label: 'Renaut', camp: 'pj', kind: 'pc', visionSource: true, color: '#aa3322', hp: { current: 12, max: 12 } });
const orc = pion({ ref: 'p:o', label: 'Orc', imageUrl: 'maps/tokens/orc.webp' });
const destrier = pion({ ref: 'p:h', label: 'Destrier', camp: 'pj', kind: 'pc', imageUrl: 'maps/tokens/destrier.webp', color: '#aa3322',
  sizeCells: 2, speedCells: 8, runCells: 16, hp: { current: 20, max: 22 }, health: 'wounded' });

/** Messages conformes, au moins un par type de chaque sens (contrat version 3). */
export const EXEMPLES = geler(/** @type {Exemple[]} */ ([
  // --- Outil MJ → carte -------------------------------------------------------------------------------------------
  { nom: 'mj.hello : démarrage de l’outil MJ', effet: 'la carte répond par map.hello (§2.3)', message: deLOutil('mj.hello', {}) },
  { nom: 'mj.ping : battement', effet: 'la carte se dit connectée et répond au battement si elle n’a pas battu depuis 4 s (§2.3)',
    message: deLOutil('mj.ping', {}) },
  { nom: 'mj.snapshot : instantané de la scène', effet: 'la carte met à jour chaque pion lié et retire les pions non PJ absents (§2.3, §10)',
    message: deLOutil('mj.snapshot', { tokens: [renaut, orc, destrier] }) },
  { nom: 'mj.snapshot : instantané avec une aura en cours', effet: 'la carte pose les auras qui manquent et retire celles qui ne sont plus dans la liste (§10.2)',
    message: deLOutil('mj.snapshot', { tokens: [renaut, orc], auras: [{ auraId: 'aura-1', ref: 'p:o', label: 'Frisson du givre', radiusCells: 3, kind: 'zone', fixed: true }] }) },
  { nom: 'mj.snapshot : instantané sans aura en cours', effet: 'la carte retire toute aura qu’elle aurait encore (finie pendant qu’elle était fermée, §10.2)',
    message: deLOutil('mj.snapshot', { tokens: [renaut, orc], auras: [] }) },
  { nom: 'mj.aura : zone qui suit son porteur', effet: 'la carte pose un gabarit cercle aura:<auraId> attaché au pion (§10.2)',
    message: deLOutil('mj.aura', { auraId: 'aura-1', ref: 'p:o', label: 'Chant de séduction', radiusCells: 20, kind: 'zone' }) },
  { nom: 'mj.aura : zone laissée sur place', effet: 'la carte pose le gabarit libre au centre du pion, il ne bouge plus (§10.2)',
    message: deLOutil('mj.aura', { auraId: 'aura-2', ref: 'p:o', label: 'Frisson du givre', radiusCells: 2.5, kind: 'zone', fixed: true }) },
  { nom: 'mj.aura : lumière', effet: 'la carte règle emitsLight sur le pion et retient la lumière d’avant (§10.2)',
    message: deLOutil('mj.aura', { auraId: 'aura-3', ref: 'pj:c1', label: 'Éclat intérieur', radiusCells: 6, kind: 'light' }) },
  { nom: 'mj.aura : ténèbres partielles', effet: 'la carte pose un gabarit qui obscurcit partiellement (§10.2)',
    message: deLOutil('mj.aura', { auraId: 'aura-4', ref: 'pj:c1', label: 'Nuée de projectiles', radiusCells: 1, kind: 'darkness', obscures: 'partial' }) },
  { nom: 'mj.auraEnd : l’aura est finie', effet: 'la carte retire ce qu’elle a posé pour cet auraId (§10.2)', message: deLOutil('mj.auraEnd', { auraId: 'aura-1' }) },
  { nom: 'mj.roster : liste des PJ', effet: 'la carte propose ces PJ à « Lier à un PJ de l’outil MJ » (§3)',
    message: deLOutil('mj.roster', { characters: [{ ref: 'pj:c2', label: 'Elsa' }, { ref: 'pj:c1', label: 'Renaut' }] }) },
  { nom: 'mj.engagements : une paire engagée', effet: 'la carte trace l’engagement sur l’écran MJ seulement (§10)',
    message: deLOutil('mj.engagements', { pairs: [['pj:c1', 'p:o']] }) },
  { nom: 'mj.engagements : aucun engagement', effet: 'la carte efface les traits périmés (§10)', message: deLOutil('mj.engagements', { pairs: [] }) },
  { nom: 'mj.turn : participant actif', effet: 'la carte cerne le pion actif sur l’écran MJ et republie turn.select (§10)',
    message: deLOutil('mj.turn', { ref: 'pj:c1', order: ['pj:c1', 'p:o', 'p:h'], round: 1 }) },
  { nom: 'mj.turn : ordre du tour, acteur hors scène', effet: 'la carte affiche la frise du round sans entourer aucun pion (§10)',
    message: deLOutil('mj.turn', { ref: null, order: ['p:o', 'p:g'], round: 2 }) },
  { nom: 'mj.turn : hors tour', effet: 'la carte n’entoure plus aucun pion (§10)', message: deLOutil('mj.turn', { ref: null }) },
  { nom: 'token.add : PNJ qui entre en scène', effet: 'la carte crée le pion lié dans la réserve (§7)',
    message: deLOutil('token.add', pion({ ref: 'p:g', label: 'Gnoblar sauteur', speedCells: 3, runCells: 6, bondCells: 12, markers: ['prone'], hp: { current: 6, max: 6 } })) },
  { nom: 'token.state : PNJ blessé et sonné', effet: 'la carte met à jour PV, santé, marqueurs et niveaux du pion (§4)',
    message: deLOutil('token.state', { ...orc, hp: { current: 6, max: 10 }, health: 'wounded', markers: ['stunned', 'prone'], markerLevels: { stunned: 2 } }) },
  { nom: 'token.state : créature de L’Ombre affaiblie et vulnérable', effet: 'la carte affiche les marqueurs des afflictions de L’Ombre du Seigneur Démon (§5)',
    message: deLOutil('token.state', { ...orc, hp: { current: 4, max: 10 }, health: 'critical', markers: ['weakened', 'defenseless'], markerLevels: {} }) },
  { nom: 'token.state : PJ monté sur son destrier', effet: 'la carte fusionne le cavalier et sa monture en un pion à deux anneaux (§8.1)',
    message: deLOutil('token.state', { ...renaut, sizeCells: 2, speedCells: 8, runCells: 16, mounted: true,
      rider: { ref: 'p:h', label: 'Destrier', imageUrl: 'maps/tokens/destrier.webp', hp: { current: 20, max: 22 }, health: 'wounded', markers: [], markerLevels: {} } }) },
  { nom: 'token.state : PJ en Forme bestiale', effet: 'la carte affiche l’image de forme à la place de l’image du pion (§6)',
    message: deLOutil('token.state', { ...renaut, formImageUrl: 'maps/tokens/loup.webp', hp: { current: 9, max: 12 }, health: 'wounded' }) },
  { nom: 'token.state : PNJ mort par le feu', effet: 'la carte garde le pion sur sa case avec le rendu « mort » (§7)',
    message: deLOutil('token.state', { ...orc, hp: { current: 0, max: 10 }, health: 'critical', dead: true, deathCause: 'fire' }) },
  { nom: 'token.state : jeu sans taille, portée ni vision', effet: 'la carte garde la taille, les portées et la vision du pion (code des deux côtés, §4)',
    message: deLOutil('token.state', pion({ ref: 'p:k', label: 'Profond', sizeCells: null, speedCells: null, runCells: null, visionDim: null, hp: { current: 4, max: 9 }, health: 'wounded' })) },
  { nom: 'token.remove : PNJ retiré de la scène', effet: 'la carte retire le pion lié et retient sa case (§7)', message: deLOutil('token.remove', { ref: 'p:o' }) },
  { nom: 'fx.wound : blessure', effet: 'la carte joue la gerbe de sang sur le pion (§9.1)',
    message: deLOutil('fx.wound', { ref: 'p:o', hpLost: 4, maxHp: 10, target: 'self' }) },
  { nom: 'fx.death : mort par le feu', effet: 'la carte joue l’animation de mort de cette cause (§9.2)', message: deLOutil('fx.death', { ref: 'p:o', cause: 'fire' }) },
  { nom: 'fx.attack : coup qui porte, dégâts chiffrés', effet: 'la carte trace l’attaque de l’attaquant à la cible et chiffre les dégâts (§9.3)',
    message: deLOutil('fx.attack', { attackerRef: 'pj:c1', targetRef: 'p:o', outcome: 'hit', damage: 4 }) },
  { nom: 'fx.attack : coup paré, sans dégâts', effet: 'la carte trace l’attaque parée, sans chiffre (§9.3)',
    message: deLOutil('fx.attack', { attackerRef: 'p:o', targetRef: 'pj:c1', outcome: 'parried' }) },
  { nom: 'fx.attack : tourbillon, deux cibles', effet: 'la tablette montre le balayage et la seconde cible (§9.3)',
    message: deLOutil('fx.attack', { attackerRef: 'pj:c1', targetRef: 'p:o', outcome: 'hit', damage: 4, move: 'sweep', others: [{ ref: 'p:h', damage: 2 }] }) },
  { nom: 'fx.attack : arme à poudre qui explose', effet: 'la tablette montre l’arme qui éclate dans les mains du tireur (§9.3)',
    message: deLOutil('fx.attack', { attackerRef: 'p:o', targetRef: 'pj:c1', outcome: 'miss', weapon: 'powder', mishap: 'explosion' }) },
  { nom: 'fx.spell : projectile magique', effet: 'la tablette montre le sort du lanceur à la cible (§9.4)',
    message: deLOutil('fx.spell', { casterRef: 'pj:c1', outcome: 'cast', domain: 'fire', form: 'missile', targets: [{ ref: 'p:o', damage: 6 }] }) },
  { nom: 'fx.spell : focalisation, incident mineur', effet: 'la tablette montre la focalisation et l’incident sur le lanceur (§9.4)',
    message: deLOutil('fx.spell', { casterRef: 'pj:c1', outcome: 'cast', form: 'channel', mishap: 'minor' }) },
  { nom: 'fx.attack : souffle de feu', effet: 'la tablette montre le cône de flammes (§9.3)',
    message: deLOutil('fx.attack', { attackerRef: 'p:o', targetRef: 'pj:c1', outcome: 'hit', damage: 9, weapon: 'breath', element: 'fire' }) },
  { nom: 'fx.prayer : bénédiction', effet: 'la tablette montre la lumière du dieu sur le béni (§9.5)',
    message: deLOutil('fx.prayer', { casterRef: 'pj:c1', outcome: 'granted', god: 'sigmar', rite: 'blessing', targets: [{ ref: 'p:o' }] }) },
  { nom: 'fx.prayer : sans réponse, courroux', effet: 'la tablette montre le Courroux sur le prêtre (§9.5)',
    message: deLOutil('fx.prayer', { casterRef: 'pj:c1', outcome: 'unanswered', god: 'ulric', rite: 'miracle', wrath: true }) },
  { nom: 'fx.trait : régénération', effet: 'la tablette montre les plaies qui se referment (§9.6)', message: deLOutil('fx.trait', { ref: 'p:o', trait: 'regeneration' }) },
  { nom: 'fx.point : ralliement', effet: 'la tablette montre l’onde du meneur vers l’allié (§9.7)',
    message: deLOutil('fx.point', { ref: 'pj:c1', point: 'rally', targets: [{ ref: 'p:o' }] }) },
  { nom: 'fx.action : Test de recharge', effet: 'la tablette montre la jauge qui se remplit (§9.9)',
    message: deLOutil('fx.action', { ref: 'pj:c1', action: 'reload', progress: { before: 2, gain: 1, total: 4 } }) },
  { nom: 'fx.action : visée', effet: 'la tablette montre le réticule sur la cible (§9.9)', message: deLOutil('fx.action', { ref: 'pj:c1', action: 'aim', targets: [{ ref: 'p:o' }] }) },
  { nom: 'fx.action : pavois planté au nord', effet: 'la tablette montre le bouclier du côté protégé (§9.9)', message: deLOutil('fx.action', { ref: 'p:o', action: 'pavise', facing: 'north' }) },
  { nom: 'fx.attack : lance-flammes, trois cibles, un champ de force', effet: 'la tablette montre le cône et chaque pion touché (§9.3)',
    message: deLOutil('fx.attack', { attackerRef: 'pj:c1', targetRef: 'p:o', outcome: 'hit', damage: 5, weapon: 'flamer', others: [{ ref: 'p:h', damage: 3 }, { ref: 'p:k', damage: 0, defence: 'field' }] }) },
  { nom: 'fx.spell : télékinésie poussée, péril du Warp', effet: 'la tablette montre le pouvoir, puis l’onde de choc (§9.4)',
    message: deLOutil('fx.spell', { casterRef: 'pj:c1', outcome: 'cast', domain: 'telekinesis', push: true, peril: 'shockwave', targets: [{ ref: 'p:o', damage: 4 }] }) },
  { nom: 'fx.spell : purge du Warp, phénomène psychique', effet: 'la tablette montre la charge qui s’échappe, puis le givre (§9.4)',
    message: deLOutil('fx.spell', { casterRef: 'pj:c1', outcome: 'cast', form: 'purge', phenomenon: 'frost' }) },
  { nom: 'fx.point : Destin brûlé', effet: 'la tablette montre la pièce qui s’enflamme (§9.7)', message: deLOutil('fx.point', { ref: 'pj:c1', point: 'destiny-burnt' }) },
  { nom: 'fx.action : premiers soins', effet: 'la tablette montre les bandages sur le blessé (§9.9)', message: deLOutil('fx.action', { ref: 'pj:c1', action: 'first-aid', targets: [{ ref: 'p:o' }] }) },
  { nom: 'fx.attack : tir arrêté par un abri', effet: 'la tablette montre le muret devant la cible (§9.3)',
    message: deLOutil('fx.attack', { attackerRef: 'pj:c1', targetRef: 'p:o', outcome: 'miss', weapon: 'arrow', defence: 'cover' }) },
  { nom: 'fx.spell : tradition des Runes', effet: 'la tablette montre le dessin de la tradition (§9.4)',
    message: deLOutil('fx.spell', { casterRef: 'pj:c1', outcome: 'cast', domain: 'runes', targets: [{ ref: 'p:o' }] }) },
  { nom: 'fx.spell : concentration rompue', effet: 'la tablette montre le fil qui se brise (§9.4)',
    message: deLOutil('fx.spell', { casterRef: 'pj:c1', outcome: 'cast', domain: 'air', form: 'concentrate-broken' }) },
  { nom: 'fx.trait : piétinement', effet: 'la tablette montre la bête qui se cabre et retombe sur sa proie (§9.6)', message: deLOutil('fx.trait', { ref: 'p:o', trait: 'trample', targets: [{ ref: 'pj:c1' }] }) },
  { nom: 'fx.point : démence, panique', effet: 'la tablette montre le résultat de la table de démence (§9.7)', message: deLOutil('fx.point', { ref: 'pj:c1', point: 'madness-panic' }) },
  { nom: 'fx.attack : tir de Yith, empalement et blessure grave', effet: 'la tablette montre l’arc bleu, la gerbe et la plaie (§9.3)',
    message: deLOutil('fx.attack', { attackerRef: 'pj:c1', targetRef: 'p:o', outcome: 'hit', damage: 9, weapon: 'yith', impale: true, grave: true }) },
  { nom: 'fx.spell : magie du Mythe', effet: 'la tablette montre les volutes qui avalent la cible (§9.4)',
    message: deLOutil('fx.spell', { casterRef: 'pj:c1', outcome: 'cast', domain: 'mythos', targets: [{ ref: 'p:o' }] }) },
  { nom: 'fx.trait : assaut mental', effet: 'la tablette montre les anneaux qui serrent l’esprit de la victime (§9.6)', message: deLOutil('fx.trait', { ref: 'p:o', trait: 'mind-assault', targets: [{ ref: 'pj:c1' }] }) },
  { nom: 'fx.point : folie permanente', effet: 'la tablette montre la spirale et les yeux autour de l’investigateur (§9.7)', message: deLOutil('fx.point', { ref: 'pj:c1', point: 'insanity-permanent' }) },
  { nom: 'fx.undo : coup annulé', effet: 'le sang du coup s’efface des deux écrans (§9.8)',
    message: deLOutil('fx.undo', { wounds: [{ ref: 'p:o', hpLost: 4 }] }) },
  { nom: 'fx.undo : mort et sort de zone annulés', effet: 'la flaque et le cercle du sort s’effacent (§9.8)',
    message: deLOutil('fx.undo', { deaths: ['p:o'], impactId: 'iq-1' }) },
  { nom: 'mount.request : demande de remonte', effet: 'la carte répond mount.accepted ou mount.refused selon l’adjacence (§8.2)',
    message: deLOutil('mount.request', { riderRef: 'pj:c1', mountRef: 'p:h' }) },
  { nom: 'mount.split : démontage', effet: 'la carte sépare le pion fusionné, la monture reste sur la case (§8.2)',
    message: deLOutil('mount.split', { riderRef: 'pj:c1', mountRef: 'p:h' }) },
  { nom: 'mj.distanceQuery : distance entre deux pions', effet: 'la carte répond map.distance en cases (§10)',
    message: deLOutil('mj.distanceQuery', { fromRef: 'pj:c1', toRef: 'p:o', queryId: 'dq-1' }) },
  { nom: 'mj.impactQuery : point d’impact d’un sort de zone', effet: 'l’écran MJ passe en mode « point d’impact » (§10.1)',
    message: deLOutil('mj.impactQuery', { queryId: 'iq-1', label: 'Boule de feu', radiusCells: 3, casterRef: 'pj:c1' }) },
  { nom: 'mj.impactCancel : l’outil n’attend plus', effet: 'la carte quitte le mode « point d’impact » sans répondre (§10.1)',
    message: deLOutil('mj.impactCancel', { queryId: 'iq-1' }) },
  // --- Carte → outil MJ -------------------------------------------------------------------------------------------
  { nom: 'map.hello : ouverture de la carte', effet: 'l’outil MJ répond par l’instantané complet (§2.3)',
    message: deLaCarte('map.hello', { v: VERSION_LIAISON, sessionId: 's1' }) },
  { nom: 'map.ping : battement', effet: 'l’outil MJ se dit connecté et répond au battement s’il n’a pas battu depuis 4 s (§2.3)',
    message: deLaCarte('map.ping', {}) },
  { nom: 'map.placed : pion posé', effet: 'l’outil MJ marque le participant « posé » (§10)', message: deLaCarte('map.placed', { ref: 'p:o', levelId: 'rdc' }) },
  { nom: 'map.unplaced : pion retiré du plateau', effet: 'l’outil MJ remet le participant dans la liste « à poser » (§10)',
    message: deLaCarte('map.unplaced', { ref: 'p:o', levelId: 'rdc' }) },
  { nom: 'map.adjacency : pions au contact', effet: 'l’outil MJ suggère l’engagement, sans l’appliquer (§10)',
    message: deLaCarte('map.adjacency', { pairs: [['pj:c1', 'p:o']] }) },
  { nom: 'map.distance : distance mesurée', effet: 'l’outil MJ préremplit la portée (§10)', message: deLaCarte('map.distance', { queryId: 'dq-1', cells: 4.5 }) },
  { nom: 'map.distance : distance non mesurable', effet: 'l’outil MJ laisse la saisie au MJ (§10)', message: deLaCarte('map.distance', { queryId: 'dq-1', cells: null }) },
  { nom: 'map.ran : le pion a couru', effet: 'l’outil MJ note l’Action du Tour utilisée pour courir (§10)', message: deLaCarte('map.ran', { ref: 'pj:c1' }) },
  { nom: 'map.turnReset : mouvement du tour annulé', effet: 'l’outil MJ rend l’Action dépensée par la Course signalée (§10)',
    message: deLaCarte('map.turnReset', { ref: 'pj:c1' }) },
  { nom: 'map.impact : point d’impact validé', effet: 'l’outil MJ précoche les participants pris dans le rayon (§10.1)',
    message: deLaCarte('map.impact', { queryId: 'iq-1', levelId: 'rdc', cell: { a: 4, b: 5 }, refs: ['p:o', 'pj:c1'] }) },
  { nom: 'map.impact : abandon', effet: 'l’outil MJ revient au choix manuel des cibles (§10.1)', message: deLaCarte('map.impact', { queryId: 'iq-1', cancelled: true }) },
  { nom: 'mount.accepted : remonte acceptée', effet: 'l’outil MJ applique la mise en selle (§8.2)',
    message: deLaCarte('mount.accepted', { riderRef: 'pj:c1', mountRef: 'p:h' }) },
  { nom: 'mount.refused : pions pas adjacents', effet: 'l’outil MJ n’applique pas la bascule et affiche « Rapprochez le cavalier de sa monture sur la carte » (§8.2)',
    message: deLaCarte('mount.refused', { riderRef: 'pj:c1', mountRef: 'p:h', reason: 'not-adjacent' }) }
]));

/** @param {Record<string, any>} message @param {Record<string, any>} remplacement */
const avec = (message, remplacement) => ({ ...message, ...remplacement });
/** @param {string} nom */
const exemple = nom => {
  const trouve = EXEMPLES.find(e => e.nom === nom);
  if (!trouve) throw new Error(`Exemple de liaison inconnu : ${nom}`);
  return trouve.message;
};
const pnjBlesse = exemple('token.state : PNJ blessé et sonné');

/** Messages non conformes et un fragment de l'erreur attendue : ils prouvent que la validation mord. */
export const EXEMPLES_INVALIDES = geler(/** @type {ExempleInvalide[]} */ ([
  { nom: 'type inconnu', erreur: 'type inconnu du contrat', message: avec(exemple('fx.wound : blessure'), { type: 'fx.fumble' }) },
  { nom: 'autre version du contrat', erreur: 'v doit être la version 3', message: avec(exemple('mj.ping : battement'), { v: 2 }) },
  { nom: 'mauvais émetteur', erreur: "from doit être 'outil-mj'", message: avec(pnjBlesse, { from: 'map' }) },
  { nom: 'champ d’enveloppe inconnu', erreur: 'enveloppe.ts est un champ inconnu', message: avec(exemple('mj.ping : battement'), { ts: 1 }) },
  { nom: 'charge absente', erreur: 'payload doit être un objet', message: avec(exemple('map.ping : battement'), { payload: null }) },
  { nom: 'issue d’attaque hors contrat', erreur: 'payload.outcome doit être une des cinq issues',
    message: avec(exemple('fx.attack : coup paré, sans dégâts'), { payload: { attackerRef: 'p:o', targetRef: 'pj:c1', outcome: 'fumble' } }) },
  { nom: 'famille d’arme hors contrat', erreur: 'payload.weapon doit être une valeur de la liste fermée',
    message: avec(exemple('fx.attack : coup paré, sans dégâts'), { payload: { attackerRef: 'p:o', targetRef: 'pj:c1', outcome: 'hit', weapon: 'Arc long' } }) },
  { nom: 'fx.spell avec un nom de Vent au lieu du domaine', erreur: 'fx.spell : payload.domain',
    message: avec(exemple('fx.spell : projectile magique'), { payload: { casterRef: 'pj:c1', outcome: 'cast', domain: 'Aqshy' } }) },
  { nom: 'fx.trait sans trait', erreur: 'fx.trait : payload.trait doit être présent', message: avec(exemple('fx.trait : régénération'), { payload: { ref: 'p:o' } }) },
  { nom: 'fx.undo sans rien à effacer', erreur: 'fx.undo : payload doit être au moins une trace', message: avec(exemple('fx.undo : coup annulé'), { payload: {} }) },
  { nom: 'niveau de marqueur 1', erreur: 'payload.markerLevels.ablaze doit être un entier ≥ 2',
    message: avec(pnjBlesse, { payload: { ...pnjBlesse.payload, markers: ['ablaze'], markerLevels: { ablaze: 1 } } }) },
  { nom: 'marqueur inconnu', erreur: 'payload.markers[0] doit être un des 26 marqueurs',
    message: avec(pnjBlesse, { payload: { ...pnjBlesse.payload, markers: ['sidere'], markerLevels: {} } }) },
  { nom: 'PV absents', erreur: 'payload.hp doit être un objet', message: avec(pnjBlesse, { payload: { ...pnjBlesse.payload, hp: null } }) },
  { nom: 'champ de pion inconnu', erreur: 'payload.bondcells est un champ inconnu', message: avec(pnjBlesse, { payload: { ...pnjBlesse.payload, bondcells: 12 } }) },
  { nom: 'champ de pion manquant', erreur: 'payload.color doit être présent',
    message: avec(pnjBlesse, { payload: Object.fromEntries(Object.entries(pnjBlesse.payload).filter(([cle]) => cle !== 'color')) }) },
  { nom: 'pion monté sans monture', erreur: 'payload.rider doit être la monture fusionnée',
    message: avec(pnjBlesse, { payload: { ...pnjBlesse.payload, mounted: true, rider: null } }) },
  { nom: 'tour sur une ref non textuelle', erreur: 'payload.ref doit être la ref du participant actif', message: avec(exemple('mj.turn : participant actif'), { payload: { ref: 42 } }) },
  { nom: 'round de tour à 0', erreur: 'payload.round doit être un entier ≥ 1',
    message: avec(exemple('mj.turn : participant actif'), { payload: { ref: 'pj:c1', round: 0 } }) },
  { nom: 'ordre du tour avec ref en double', erreur: 'payload.order doit être une liste sans doublon',
    message: avec(exemple('mj.turn : participant actif'), { payload: { ref: 'pj:c1', order: ['p:o', 'p:o'] } }) },
  { nom: 'ordre du tour hors refs de pions liés', erreur: 'payload.order[1] doit être une ref de pion lié',
    message: avec(exemple('mj.turn : participant actif'), { payload: { ref: 'pj:c1', order: ['pj:c1', 7] } }) },
  { nom: 'PJ retiré', erreur: 'payload.ref doit être la ref d’un pion non PJ', message: avec(exemple('token.remove : PNJ retiré de la scène'), { payload: { ref: 'pj:c1' } }) },
  { nom: 'recharge au-delà du total', erreur: 'payload.progress doit être une recharge { before, gain, total }',
    message: avec(exemple('fx.action : Test de recharge'), { payload: { ref: 'pj:c1', action: 'reload', progress: { before: 3, gain: 2, total: 4 } } }) },
  { nom: 'jauge sur une autre action', erreur: 'payload.progress doit être une recharge',
    message: avec(exemple('fx.action : Test de recharge'), { payload: { ref: 'pj:c1', action: 'aim', progress: { before: 0, gain: 1, total: 4 } } }) },
  { nom: 'libellé de point d’impact trop long', erreur: 'payload.label doit être un texte de 40 caractères au plus',
    message: avec(exemple('mj.impactQuery : point d’impact d’un sort de zone'), { payload: { queryId: 'iq-1', label: 'x'.repeat(41), radiusCells: 3, casterRef: null } }) },
  { nom: 'point d’impact avec ref en double', erreur: 'payload.refs doit être une liste sans doublon',
    message: avec(exemple('map.impact : point d’impact validé'), { payload: { queryId: 'iq-1', levelId: 'rdc', cell: { a: 4, b: 5 }, refs: ['p:o', 'p:o'] } }) },
  { nom: 'aura sans auraId', erreur: 'payload.auraId doit être un texte non vide',
    message: avec(exemple('mj.aura : zone qui suit son porteur'), { payload: { ref: 'p:o', label: 'Brume', radiusCells: 3, kind: 'zone' } }) },
  { nom: 'aura sans ref de porteur', erreur: 'payload.ref doit être la ref du participant porteur',
    message: avec(exemple('mj.aura : zone qui suit son porteur'), { payload: { auraId: 'aura-1', ref: 'orc', label: 'Brume', radiusCells: 3, kind: 'zone' } }) },
  { nom: 'libellé d’aura trop long', erreur: 'payload.label doit être un texte de 40 caractères au plus',
    message: avec(exemple('mj.aura : zone qui suit son porteur'), { payload: { auraId: 'aura-1', ref: 'p:o', label: 'x'.repeat(41), radiusCells: 3, kind: 'zone' } }) },
  { nom: 'aura de rayon nul', erreur: 'payload.radiusCells doit être un nombre > 0',
    message: avec(exemple('mj.aura : zone qui suit son porteur'), { payload: { auraId: 'aura-1', ref: 'p:o', label: 'Brume', radiusCells: 0, kind: 'zone' } }) },
  { nom: 'aura de nature inconnue', erreur: 'payload.kind doit être une nature du contrat',
    message: avec(exemple('mj.aura : zone qui suit son porteur'), { payload: { auraId: 'aura-1', ref: 'p:o', label: 'Brume', radiusCells: 3, kind: 'sphere' } }) },
  { nom: 'ténèbres ni partielles ni totales', erreur: 'payload.obscures doit être \'partial\' ou \'total\'',
    message: avec(exemple('mj.aura : ténèbres partielles'), { payload: { auraId: 'aura-4', ref: 'pj:c1', label: 'Nuit', radiusCells: 1, kind: 'darkness', obscures: 'half' } }) },
  { nom: 'aura « fixed: false »', erreur: 'payload.fixed doit être true s’il est présent',
    message: avec(exemple('mj.aura : zone laissée sur place'), { payload: { auraId: 'aura-2', ref: 'p:o', label: 'Brume', radiusCells: 2, kind: 'zone', fixed: false } }) },
  { nom: 'champ d’aura inconnu', erreur: 'payload.rounds est un champ inconnu',
    message: avec(exemple('mj.aura : zone qui suit son porteur'), { payload: { auraId: 'aura-1', ref: 'p:o', label: 'Brume', radiusCells: 3, kind: 'zone', rounds: 3 } }) },
  { nom: 'fin d’aura sans auraId', erreur: 'payload.auraId doit être l’auraId d’une aura posée',
    message: avec(exemple('mj.auraEnd : l’aura est finie'), { payload: {} }) },
  { nom: 'instantané dont les auras ne sont pas une liste', erreur: 'payload.auras doit être la liste complète des auras en cours',
    message: avec(exemple('mj.snapshot : instantané sans aura en cours'), { payload: { tokens: [], auras: null } }) },
  { nom: 'instantané avec une aura mal formée', erreur: 'payload.auras[0].radiusCells doit être un nombre > 0',
    message: avec(exemple('mj.snapshot : instantané sans aura en cours'), { payload: { tokens: [], auras: [{ auraId: 'a', ref: 'p:o', label: 'x', radiusCells: -1, kind: 'zone' }] } }) },
  { nom: 'instantané avec deux auras de même auraId', erreur: 'payload.auras doit être une liste sans auraId en double',
    message: avec(exemple('mj.snapshot : instantané sans aura en cours'), { payload: { tokens: [], auras: [
      { auraId: 'a', ref: 'p:o', label: 'x', radiusCells: 1, kind: 'zone' }, { auraId: 'a', ref: 'p:o', label: 'y', radiusCells: 2, kind: 'zone' }] } }) },
  { nom: 'instantané avec un champ inconnu', erreur: 'payload.aura est un champ inconnu',
    message: avec(exemple('mj.snapshot : instantané sans aura en cours'), { payload: { tokens: [], aura: [] } }) },
  { nom: 'refus de remonte sans raison du contrat', erreur: "payload.reason doit être 'not-adjacent'",
    message: avec(exemple('mount.refused : pions pas adjacents'), { payload: { riderRef: 'pj:c1', mountRef: 'p:h', reason: 'loin' } }) }
]));
