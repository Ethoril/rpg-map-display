// Effets montrés sur la carte, communs aux quatre jeux (contrat de liaison §9.2 à §9.7 et §9.9).
// SOURCE UNIQUE : dépôt « Outil MJ Warhammer », js/data/effets-communs.js. RPG Map Display en a une copie identique,
// js/core/effets-communs.js, produite par `node tools/recopier-donnees-communes.mjs` (dépôt de l'outil MJ) ; `--check` échoue
// si elle a dérivé. Ne modifiez jamais la copie. Module pur, sans import, lisible par le navigateur et par Node.
//
// Ajouter un effet : son identifiant et son nom ici, son dessin dans la carte, sa ligne dans le contrat et dans ses messages
// exemples. Les listes fermées de l'outil et de la carte se lisent ici ; les tests signalent ce qui manque.

/**
 * Pour chaque message, ses précisions : identifiant de l'effet → nom français. L'ordre des lignes est celui du contrat.
 * `true` au lieu d'une liste : simple drapeau, dont la seule valeur est `true`.
 */
export const EFFETS_COMMUNS = Object.freeze({
  /** Coup porté ou manqué (§9.3). */
  'fx.attack': Object.freeze({
    outcome: Object.freeze({ hit: 'Coup qui porte', miss: 'Coup manqué', critical: 'Coup critique', parried: 'Coup paré', dodged: 'Coup esquivé' }),
    weapon: Object.freeze({
      arrow: 'Flèche ou carreau', powder: 'Arme à poudre', thrown: 'Arme de jet', bomb: 'Explosif', net: 'Filet', brawl: 'Mains nues ou lutte',
      breath: 'Souffle', gaze: 'Regard pétrifiant', web: 'Toile', vomit: 'Vomissement', howl: 'Hurlement fantomatique', tentacles: 'Tentacules',
      sling: 'Fronde', blowpipe: 'Sarbacane', whip: 'Fouet ou langue', scatter: 'Arme à dispersion', repeater: 'Arbalète à répétition',
      volley: 'Arme à feu à répétition', cannon: 'Canon', ballista: 'Baliste', catapult: 'Catapulte', flamethrower: 'Lance-feu à malepierre',
      claws: 'Griffes', bite: 'Morsure', horns: 'Cornes', tail: 'Coup de queue', chill: 'Étreinte glaciale', engulf: 'Engloutissement',
      laser: 'Laser', bolter: 'Bolter', slugs: 'Balles', burst: 'Rafale', sniper: 'Fusil de précision', plasma: 'Plasma', overcharge: 'Plasma surchargé',
      melta: 'Fuseur', flamer: 'Lance-flammes', needles: 'Aiguilles et fléchettes', graviton: 'Graviton', shuriken: 'Shuriken', pulse: 'Arme à impulsions',
      arc: 'Arc électrique', phosphor: 'Phosphore', radium: 'Radium', rocket: 'Missile ou roquette', volkite: 'Rayon d’éradication',
      chain: 'Arme tronçonneuse', power: 'Arme de pouvoir', force: 'Arme de force', shock: 'Arme électrique', yith: 'Arme à foudre de Yith',
    }),
    element: Object.freeze({ fire: 'Feu', cold: 'Froid', poison: 'Poison', corrosion: 'Corrosion', lightning: 'Foudre', smoke: 'Fumée' }),
    move: Object.freeze({ charge: 'Charge', sweep: 'Tourbillon' }),
    mishap: Object.freeze({ fumble: 'Maladresse', explosion: 'Arme qui explose', jam: 'Arme enrayée', melt: 'Arme qui fond' }),
    defence: Object.freeze({
      field: 'Champ de force', 'field-overload': 'Champ de force surchargé', 'field-flash': 'Éclair du champ de conversion', 'shield-broken': 'Bouclier brisé',
      cover: 'Abri',
    }),
    impale: true,
    grave: true,
  }),
  /** Mort (§9.2). */
  'fx.death': Object.freeze({
    cause: Object.freeze({
      blood: 'Effondrement', fire: 'Calcination', magic: 'Dissipation', poison: 'Empoisonnement', decapitation: 'Décapitation',
      dismemberment: 'Démembrement', banished: 'Renvoi par une faille', explosion: 'Mort explosive',
    }),
  }),
  /** Sort (§9.4). */
  'fx.spell': Object.freeze({
    outcome: Object.freeze({ cast: 'Sort lancé', failed: 'Sort raté', dispelled: 'Sort dissipé' }),
    domain: Object.freeze({
      petty: 'Magie mineure', fire: 'Feu', heavens: 'Cieux', metal: 'Métal', beasts: 'Bêtes', life: 'Vie', light: 'Lumière', death: 'Mort', shadow: 'Ombres',
      high: 'Haute magie', sea: 'Mer', elven: 'Magie elfique', witchcraft: 'Sorcellerie', hedgecraft: 'Magie de village',
      necromancy: 'Nécromancie', daemonology: 'Démonologie', nurgle: 'Nurgle', slaanesh: 'Slaanesh', tzeentch: 'Tzeentch', waaagh: 'Waaagh', maw: 'Gueule',
      psychic: 'Pouvoir psychique mineur', biomancy: 'Biomancie', divination: 'Divination', pyromancy: 'Pyromancie', telekinesis: 'Télékinésie', telepathy: 'Télépathie',
      air: 'Air', alteration: 'Altération', arcana: 'Magie arcanique', song: 'Chant', chaos: 'Chaos', battle: 'Combat', destruction: 'Destruction',
      foresight: 'Présages', enchantment: 'Enchantement', illusion: 'Illusion', forbidden: 'Magie interdite', conjuration: 'Invocation de créatures', hex: 'Maléfice',
      protection: 'Magie de protection', runes: 'Magie runique', technomancy: 'Technomancie', mindspeech: 'Lien des esprits', teleportation: 'Magie de téléportation',
      time: 'Temps', earth: 'Terre', theurgy: 'Théurgie', transformation: 'Transformation', vitality: 'Force vitale', alchemy: 'Alchimie', soul: 'Âme',
      convocation: 'Convocation', madness: 'Démence', faerie: 'Féérie', order: 'Ordre', spiritualism: 'Spiritualisme', levitation: 'Lévitation', blood: 'Sang',
      mythos: 'Magie du Mythe',
    }),
    form: Object.freeze({
      channel: 'Focalisation', missile: 'Projectile magique', area: 'Zone', wall: 'Mur', vortex: 'Vortex', ward: 'Protection', boon: 'Bienfait',
      curse: 'Malédiction', heal: 'Soin', teleport: 'Téléportation', summon: 'Invocation', sustain: 'Pouvoir maintenu', purge: 'Purge du Warp',
      concentrate: 'Concentration maintenue', 'concentrate-broken': 'Concentration rompue',
    }),
    mishap: Object.freeze({ minor: 'Incident mineur', major: 'Incident majeur' }),
    push: true,
    phenomenon: Object.freeze({
      frost: 'Givre', banshee: 'Hurlement de banshee', 'blood-tears': 'Larmes de sang', 'breath-leech': 'Sangsue respiratoire', omen: 'Sombre présage',
      reflection: 'Reflet distordu', 'upward-fall': 'Chute vers le haut', 'deep-cold': 'Froid glacial', 'memory-worm': 'Ver de mémoire',
      paranoia: 'Paranoïa montante', rot: 'Pourriture et décomposition', gloom: 'Voile de ténèbres', echoes: 'Échos du Warp',
    }),
    peril: Object.freeze({
      surge: 'Péril sans dessin propre', warplight: 'Cascade de warplight', backlash: 'Retour de flamme', 'locked-in': 'Enfermé', shockwave: 'Onde de choc',
      'blood-rain': 'Pluie de sang', timeslip: 'Glissement temporel', emergence: 'Émergence démoniaque', cataclysm: 'Décharge cataclysmique',
      daemonhost: 'Hôte de démon', 'eye-of-terror': 'Œil de la Terreur',
    }),
  }),
  /** Prière (§9.5). */
  'fx.prayer': Object.freeze({
    outcome: Object.freeze({ granted: 'Prière exaucée', unanswered: 'Prière sans réponse' }),
    god: Object.freeze({
      sigmar: 'Sigmar', ulric: 'Ulric', shallya: 'Shallya', morr: 'Morr', manann: 'Manann', myrmidia: 'Myrmidia', rhya: 'Rhya', taal: 'Taal',
      verena: 'Verena', ranald: 'Ranald', handrich: 'Handrich', solkan: 'Solkan', stromfels: 'Stromfels', mathlann: 'Mathlann',
    }),
    rite: Object.freeze({ blessing: 'Bénédiction', miracle: 'Miracle' }),
    wrath: true,
  }),
  /** Trait de créature (§9.6). */
  'fx.trait': Object.freeze({
    trait: Object.freeze({
      regeneration: 'Régénération', corrosive: 'Sang corrosif', split: 'Scission', phoenix: 'Renaissance du phénix', venom: 'Venin', drain: 'Soif de sang',
      mutation: 'Mutation', possession: 'Possession', exorcism: 'Exorcisme', reveal: 'Apparition', vanish: 'Disparition dans l’ombre',
      sunburn: 'Brûlure du soleil', 'void-step': 'Pas du Vide', manifest: 'Manifestation', unseen: 'Invisibilité', intangible: 'Intangible',
      trample: 'Piétinement', swallow: 'Proie avalée', gust: 'Bourrasque', shapeshift: 'Métamorphose', 'mind-assault': 'Assaut mental',
    }),
  }),
  /** Point gagné, perdu ou dépensé (§9.7). */
  'fx.point': Object.freeze({
    point: Object.freeze({
      fortune: 'Chance dépensée', fate: 'Destin dépensé', momentum: 'Élan gagné', 'momentum-lost': 'Élan perdu', rally: 'Ralliement', corruption: 'Corruption gagnée',
      destiny: 'Destin dépensé (pièce)', 'destiny-burnt': 'Destin brûlé',
      madness: 'Folie gagnée', 'madness-death': 'Démence : mort', 'madness-catatonia': 'Démence : catatonie', 'madness-self-harm': 'Démence : automutilation',
      'madness-horror': 'Démence : horreur', 'madness-disgust': 'Démence : écœurement', 'madness-visions': 'Démence : hallucinations',
      'madness-violence': 'Démence : violence', 'madness-panic': 'Démence : panique', 'madness-confusion': 'Démence : confusion', 'madness-rage': 'Démence : rage',
      'madness-resolve': 'Démence : résolution', 'madness-revelation': 'Démence : révélation',
      blight: 'Souillure gagnée', 'dark-mark': 'Marque des ténèbres',
      'doom-death': 'Destinée : mort', 'doom-dying': 'Destinée : agonie', 'doom-recovered': 'Destinée : rétabli',
      sanity: 'Santé mentale perdue', 'sanity-major': 'Santé mentale : perte lourde', 'insanity-temporary': 'Folie temporaire',
      'insanity-indefinite': 'Folie persistante', 'insanity-permanent': 'Folie permanente',
    }),
  }),
  /** Action sans coup porté (§9.9). */
  'fx.action': Object.freeze({
    action: Object.freeze({
      aim: 'Visée', reload: 'Rechargement', cover: 'Mise à couvert', pavise: 'Pavois planté', guard: 'Posture défensive', disengage: 'Désengagement',
      flee: 'Fuite', intimidate: 'Intimidation',
      aid: 'Aide à un allié', initiative: 'Prise d’initiative', 'first-aid': 'Premiers soins', rite: 'Rite binaire', noosphere: 'Noosphère',
      epic: 'Action épique', 'reload-bolt': 'Rechargement d’un carreau',
    }),
    facing: Object.freeze({ north: 'Nord', south: 'Sud', east: 'Est', west: 'Ouest' }),
  }),
});

/**
 * Listes fermées d'un message : `{ [précision]: valeurs admises }`.
 * @param {keyof typeof EFFETS_COMMUNS} message @returns {Readonly<Record<string, readonly (string|boolean)[]>>}
 */
export function listesDe(message) {
  return Object.freeze(Object.fromEntries(Object.entries(EFFETS_COMMUNS[message])
    .map(([precision, effets]) => [precision, Object.freeze(effets === true ? [true] : Object.keys(effets))])));
}
