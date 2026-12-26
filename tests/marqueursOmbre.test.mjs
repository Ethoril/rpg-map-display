// @ts-check
// Lot O0 (outil MJ, L'Ombre du Seigneur Démon) : sept afflictions du livre de base (p. 41-42)
// deviennent des marqueurs d'état de la carte. Dessins choisis par le mainteneur le 04/12/2026.
// Tests d'acceptation écrits avant le code (Claude).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import {
  STATUS_MARKER_IDS, STATUS_MARKER_CATEGORY, STATUS_MARKER_LABEL_FR,
} from '../js/core/constants.js';
import { MARQUEURS, EXEMPLES, validerMessage } from './contratLiaisonExemples.mjs';
import { ICONS, assertPaintsWhiteOnly } from '../scripts/install-status-icons.mjs';

const NOUVEAUX = {
  weakened: { label: 'Affaibli', category: 'control', source: 'lorc/broken-bone' },
  charmed: { label: 'Charmé', category: 'mind', source: 'lorc/charm' },
  compelled: { label: 'Contraint', category: 'mind', source: 'lorc/puppet' },
  diseased: { label: 'Malade', category: 'damage', source: 'lorc/vomiting' },
  slowed: { label: 'Ralenti', category: 'control', source: 'lorc/snail' },
  dazed: { label: 'Stupéfait', category: 'control', source: 'lorc/brain-freeze' },
  defenseless: { label: 'Vulnérable', category: 'control', source: 'lorc/broken-shield' },
};
const ANCIENS = ['unconscious', 'prone', 'stunned', 'entangled', 'terror', 'fear', 'blinded', 'deafened',
  'broken', 'frenzy', 'fatigued', 'ablaze', 'bleeding', 'poisoned', 'tainted', 'surprised'];

/** Imperium Maledictum (26/12/2026). Mourant passe devant Inconscient, qu'il remplaçait à l'envoi : la troncature ne doit pas le cacher. */
const IMPERIUM = {
  dying: { label: 'Mourant', category: 'damage', source: 'delapouite/half-dead' },
  incapacitated: { label: 'Neutralisé', category: 'control', source: 'lorc/imprisoned' },
  overloaded: { label: 'Surchargé', category: 'control', source: 'delapouite/weight' },
};

test('vingt-six marqueurs : l’ordre des anciens ne bouge pas, Mourant d’abord', () => {
  assert.equal(STATUS_MARKER_IDS.length, 26);
  assert.equal(STATUS_MARKER_IDS[0], 'dying');
  const sans = STATUS_MARKER_IDS.filter((id) => !Object.hasOwn(IMPERIUM, id));
  assert.deepEqual(sans.slice(0, 16), ANCIENS);
  assert.deepEqual([...sans.slice(16)].sort(), Object.keys(NOUVEAUX).sort());
});

test('O0 : libellé français, catégorie et icône de chaque nouveau marqueur', () => {
  for (const [id, attendu] of Object.entries({ ...NOUVEAUX, ...IMPERIUM })) {
    assert.equal(/** @type {Record<string, string>} */ (STATUS_MARKER_LABEL_FR)[id], attendu.label, id);
    assert.equal(/** @type {Record<string, string>} */ (STATUS_MARKER_CATEGORY)[id], attendu.category, id);
    assert.equal(ICONS[id]?.source, attendu.source, id);
    const fichier = new URL(`../assets/icons/status/${id}.svg`, import.meta.url);
    assert.ok(existsSync(fichier), `${id}.svg installé`);
    assertPaintsWhiteOnly(readFileSync(fichier, 'utf8'), id);
  }
});

test('O0 : provenance et attribution des sept icônes (SOURCES.md, attributions.html)', () => {
  const sources = readFileSync(new URL('../assets/icons/status/SOURCES.md', import.meta.url), 'utf8');
  const attributions = readFileSync(new URL('../attributions.html', import.meta.url), 'utf8');
  for (const [id, attendu] of Object.entries({ ...NOUVEAUX, ...IMPERIUM })) {
    assert.ok(sources.includes(`\`${id}\``) && sources.includes(attendu.source), `SOURCES.md : ${id}`);
    assert.ok(attributions.includes(`${attendu.source}.html`), `attributions.html : ${id}`);
  }
  assert.ok(attributions.includes('vingt-six icônes'), 'attributions.html compte vingt-six icônes');
});

test('O0 : le contrat de liaison (§5) et ses exemples connaissent les sept marqueurs ; un inconnu reste refusé', () => {
  assert.equal(MARQUEURS.length, 26);
  for (const id of Object.keys({ ...NOUVEAUX, ...IMPERIUM })) assert.ok(MARQUEURS.includes(id), id);
  const contrat = readFileSync(new URL('../docs/CONTRAT-LIAISON-OUTIL-MJ.md', import.meta.url), 'utf8');
  const section5 = contrat.slice(contrat.indexOf('## 5.'), contrat.indexOf('## 6.'));
  for (const [id, attendu] of Object.entries({ ...NOUVEAUX, ...IMPERIUM })) {
    assert.ok(section5.includes(`\`${id}\``) && section5.includes(attendu.label), `contrat §5 : ${id}`);
  }
  const exemple = EXEMPLES.find(e => e.nom.startsWith('token.state : PNJ blessé'));
  assert.ok(exemple);
  const base = exemple.message;
  /** @param {string[]} markers */
  const etat = (markers) => ({ ...base, payload: { ...base.payload, markers, markerLevels: {} } });
  assert.deepEqual(validerMessage(etat(['weakened', 'defenseless', 'charmed', 'compelled', 'diseased', 'slowed', 'dazed'])), []);
  assert.ok(validerMessage(etat(['sidere'])).length > 0, 'marqueur inconnu refusé');
  assert.ok(EXEMPLES.some(e => e.message.type === 'token.state' && e.message.payload.markers?.includes('defenseless')),
    'un exemple conforme du contrat porte un marqueur de L’Ombre');
});
