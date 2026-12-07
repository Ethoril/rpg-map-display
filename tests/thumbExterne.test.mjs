// Lot L2 du catalogue externe, critère 6 : la vignette floue G-2 vaut aussi pour une carte d'un pack.
import test from 'node:test';
import assert from 'node:assert/strict';
import { thumbUrlForLevel } from '../js/render/layers/background.js';

test('L2-6 carte externe préparée : <base>.webp → <base>.thumb.webp', () => {
  assert.equal(
    thumbUrlForLevel({ id: 'l1', imageUrl: 'https://cartes.ethoril.party/p/9f2c/a1/b2.webp' }),
    'https://cartes.ethoril.party/p/9f2c/a1/b2.thumb.webp'
  );
});

test('L2-6 convention locale inchangée', () => {
  assert.equal(thumbUrlForLevel({ id: 'x', imageUrl: 'maps/generated/x.webp' }), 'maps/generated/x.thumb.webp');
  assert.equal(thumbUrlForLevel({ id: 'x', imageUrl: 'maps/generated/y.webp' }), null);
  assert.equal(thumbUrlForLevel({ id: 'x', imageUrl: 'maps/autre/x.webp' }), null);
});

test('L2-6 hors convention : rien', () => {
  // Fond animé : jamais de vignette, même externe.
  assert.equal(
    thumbUrlForLevel({ id: 'l1', imageUrl: 'https://cartes.ethoril.party/a.webp', videoUrl: 'https://cartes.ethoril.party/a.webm' }),
    null
  );
  // Pas un .webp, ou déjà une vignette, ou pas en https.
  assert.equal(thumbUrlForLevel({ id: 'l1', imageUrl: 'https://cartes.ethoril.party/a.png' }), null);
  assert.equal(thumbUrlForLevel({ id: 'l1', imageUrl: 'https://cartes.ethoril.party/a.thumb.webp' }), null);
  assert.equal(thumbUrlForLevel({ id: 'l1', imageUrl: 'http://cartes.ethoril.party/a.webp' }), null);
  assert.equal(thumbUrlForLevel({ id: 'l1', imageUrl: 'https://cartes.ethoril.party/a.webp?x=1' }), null);
});
