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
    }),
    element: Object.freeze({ fire: 'Feu', cold: 'Froid', poison: 'Poison', corrosion: 'Corrosion', lightning: 'Foudre', smoke: 'Fumée' }),
    move: Object.freeze({ charge: 'Charge', sweep: 'Tourbillon' }),
    mishap: Object.freeze({ fumble: 'Maladresse', explosion: 'Arme qui explose' }),
  }),
  /** Mort (§9.2). */
  'fx.death': Object.freeze({
    cause: Object.freeze({
      blood: 'Effondrement', fire: 'Calcination', magic: 'Dissipation', poison: 'Empoisonnement', decapitation: 'Décapitation',
      dismemberment: 'Démembrement', banished: 'Renvoi par une faille',
    }),
  }),
  /** Sort (§9.4). */
  'fx.spell': Object.freeze({
    outcome: Object.freeze({ cast: 'Sort lancé', failed: 'Sort raté', dispelled: 'Sort dissipé' }),
    domain: Object.freeze({
      petty: 'Magie mineure', fire: 'Feu', heavens: 'Cieux', metal: 'Métal', beasts: 'Bêtes', life: 'Vie', light: 'Lumière', death: 'Mort', shadow: 'Ombres',
      high: 'Haute magie', sea: 'Mer', elven: 'Magie elfique', witchcraft: 'Sorcellerie', hedgecraft: 'Magie de village',
      necromancy: 'Nécromancie', daemonology: 'Démonologie', nurgle: 'Nurgle', slaanesh: 'Slaanesh', tzeentch: 'Tzeentch', waaagh: 'Waaagh', maw: 'Gueule',
    }),
    form: Object.freeze({
      channel: 'Focalisation', missile: 'Projectile magique', area: 'Zone', wall: 'Mur', vortex: 'Vortex', ward: 'Protection', boon: 'Bienfait',
      curse: 'Malédiction', heal: 'Soin', teleport: 'Téléportation', summon: 'Invocation',
    }),
    mishap: Object.freeze({ minor: 'Incident mineur', major: 'Incident majeur' }),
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
    trait: Object.freeze({ regeneration: 'Régénération', corrosive: 'Sang corrosif', split: 'Scission', phoenix: 'Renaissance du phénix', venom: 'Venin', drain: 'Soif de sang' }),
  }),
  /** Point gagné, perdu ou dépensé (§9.7). */
  'fx.point': Object.freeze({
    point: Object.freeze({
      fortune: 'Chance dépensée', fate: 'Destin dépensé', momentum: 'Élan gagné', 'momentum-lost': 'Élan perdu', rally: 'Ralliement', corruption: 'Corruption gagnée',
    }),
  }),
  /** Action sans coup porté (§9.9). */
  'fx.action': Object.freeze({
    action: Object.freeze({
      aim: 'Visée', reload: 'Rechargement', cover: 'Mise à couvert', pavise: 'Pavois planté', guard: 'Posture défensive', disengage: 'Désengagement',
      flee: 'Fuite', intimidate: 'Intimidation',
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
