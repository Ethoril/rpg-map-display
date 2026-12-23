// @ts-check
import { test, expect } from '@playwright/test';
import { waitForApp, installBrowserTransport, waitForPlayerVision } from './browserTestTransport.mjs';

test.describe('Tranche L-10 — Gabarits libres (E2E)', () => {
  test('1. Panneau MJ : Onglet "📐 Gabarits" présent, cône disponible et armement interactif', async ({ page }) => {
    const sessionId = `test-template-e2e-1-${Date.now()}`;
    await installBrowserTransport(page, sessionId, null);
    await page.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(page);

    // Clic sur l'onglet Gabarits
    const tabButton = page.locator('#gm-rail-template-tools');
    await expect(tabButton).toBeVisible();
    await tabButton.click();

    const pane = page.locator('#palette-template-tools');
    await expect(pane).toBeVisible();

    // Vérifier l'option cône
    const selectShape = page.locator('#tpl-shape');
    await expect(selectShape).toBeVisible();
    await selectShape.selectOption('cone');

    const armBtn = page.locator('#tpl-toggle-arm');
    await expect(armBtn).toBeVisible();
    await expect(armBtn).toHaveText(/Poser un gabarit/i);

    // Activer l'outil
    await armBtn.click();
    await expect(armBtn).toHaveText(/ARMÉ/i);

    const isArmed = await page.evaluate(async () => {
      const w = /** @type {any} */ (window);
      return w.__RPG_APP__?.gmPanel?.templateTools?.isArmed() ?? false;
    });
    expect(isArmed).toBe(true);
  });

  test('La liste sélectionne un gabarit et sa poignée passe devant un pion au vrai glisser', async ({ page }) => {
    const sessionId = `test-template-handle-${Date.now()}`;
    await installBrowserTransport(page, sessionId, null);
    await page.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(page);

    await page.evaluate(async () => {
      const [store, schema] = await Promise.all([
        import('../js/state/store.js'),
        import('../js/core/schema.js'),
      ]);
      const level = schema.createLevel({
        id: 'level-handle', name: 'Étage poignée', widthCells: 8, heightCells: 8, pxPerCell: 140,
      });
      const token = schema.createToken({
        id: 'token-sous-poignee', levelId: level.id, cell: { a: 1, b: 1 }, kind: 'pc',
        visionDim: 10,
      });
      store.loadCampaign(schema.createCampaign({ levels: [level], tokens: [token] }));
      store.placeTemplate({
        id: 'template-poignee', levelId: level.id, shape: 'circle',
        origin: { x: 210, y: 210 }, radiusCells: 2, directionDeg: 0, widthCells: 1,
        color: '#ef4444', visibleToPlayers: true,
      });
    });
    // La poignée est rendue au-dessus du pion puis sous le fog MJ. Révéler cette zone réelle
    // garantit que la sonde mesure le rendu prévu, sans neutraliser la couche de brouillard.
    await page.click('#gm-rail-fog-tools');
    await page.click('#fog-btn-reveal-all');
    await expect(page.locator('#fog-btn-undo')).toHaveText(/Annuler \((?!0\))\d+\)/);
    await page.click('#gm-rail-fog-tools');
    await page.click('#gm-rail-template-tools');
    await page.click('#gm-ping-arm');
    expect(await page.evaluate(() =>
      /** @type {any} */ (window).__RPG_APP__.gmPanel.getActiveToolName()
    )).toBe('ping');
    await page.locator('.tpl-select[data-template-id="template-poignee"]').click();
    await expect(page.locator('.tpl-select[data-template-id="template-poignee"]')).toHaveAttribute('aria-pressed', 'true');
    const selectionState = await page.evaluate(() => {
      const panel = /** @type {any} */ (window).__RPG_APP__.gmPanel;
      return { templateId: panel.templateTools.getSelectedTemplateId(), activeTool: panel.getActiveToolName() };
    });
    expect(selectionState).toEqual({ templateId: 'template-poignee', activeTool: 'none' });

    // Réactiver la sélection après l'armement d'un outil doit également rendre la poignée active.
    await page.click('#gm-ping-arm');
    await expect(page.locator('#gm-ping-arm')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('.tpl-select[data-template-id="template-poignee"]').click();
    expect(await page.evaluate(() =>
      /** @type {any} */ (window).__RPG_APP__.gmPanel.getActiveToolName()
    )).toBe('none');
    /** @returns {Promise<number>} Pixels blancs dans la couronne écran réelle de la poignée. */
    const whiteHandlePixels = async () => page.evaluate(async () => {
      const app = /** @type {any} */ (window).__RPG_APP__;
      const store = await import('../js/state/store.js');
      const { getTemplateHandleRadiusMap } = await import('../js/input/templateHit.js');
      const level = store.getState().activeLevel;
      if (!level) return 0;
      const radiusMap = level.pxPerCell * 2;
      const handleRadiusScreen = getTemplateHandleRadiusMap(radiusMap, app.camera.zoom) * app.camera.zoom;
      const canvas = /** @type {HTMLCanvasElement} */ (app.canvas);
      const rect = canvas.getBoundingClientRect();
      const scale = canvas.width / rect.width;
      const center = app.camera.mapToScreen({ x: 210, y: 210 });
      const cx = Math.round(center.screenX * scale);
      const cy = Math.round(center.screenY * scale);
      const ctx = /** @type {CanvasRenderingContext2D} */ (app.context);
      const extent = Math.ceil((handleRadiusScreen + 2) * scale);
      const left = Math.max(0, cx - extent);
      const top = Math.max(0, cy - extent);
      const right = Math.min(canvas.width, cx + extent + 1);
      const bottom = Math.min(canvas.height, cy + extent + 1);
      const image = ctx.getImageData(left, top, right - left, bottom - top);
      let white = 0;
      for (let dy = top - cy; dy < bottom - cy; dy++) {
        for (let dx = left - cx; dx < right - cx; dx++) {
          const r = Math.hypot(dx / scale, dy / scale);
          if (r < handleRadiusScreen - 1 || r > handleRadiusScreen + 1) continue;
          const index = ((dy + cy - top) * (right - left) + dx + cx - left) * 4;
          const pixel = image.data;
          if (pixel[index] > 220 && pixel[index + 1] > 220 && pixel[index + 2] > 220 && pixel[index + 3] > 200) white++;
        }
      }
      return white;
    });
    const waitForCanvasFrames = () => page.evaluate(() => new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    }));
    await page.evaluate(() => {
      /** @type {any} */ (window).__RPG_APP__.gmPanel.templateTools.clearSelection();
    });
    await expect(page.locator('.tpl-select[data-template-id="template-poignee"]')).toHaveAttribute('aria-pressed', 'false');
    await waitForCanvasFrames();
    const whitePixelsBefore = await whiteHandlePixels();
    await page.locator('.tpl-select[data-template-id="template-poignee"]').click();
    await expect(page.locator('.tpl-select[data-template-id="template-poignee"]')).toHaveAttribute('aria-pressed', 'true');
    await waitForCanvasFrames();
    await expect.poll(whiteHandlePixels).toBeGreaterThan(whitePixelsBefore + 20);

    // La palette est une surcouche dans l'angle de la carte; on la ferme avant de saisir la
    // poignée, ce qui teste bien le canvas sous le pion et non un bouton interceptant le pointeur.
    await page.click('#gm-rail-template-tools');
    await expect(page.locator('#palette-template-tools')).toBeHidden();

    const coords = await page.evaluate(() => {
      const app = /** @type {any} */ (window).__RPG_APP__;
      const rect = app.canvas.getBoundingClientRect();
      const start = app.camera.mapToScreen({ x: 210, y: 210 });
      const end = app.camera.mapToScreen({ x: 420, y: 210 });
      return {
        start: { x: rect.left + start.screenX, y: rect.top + start.screenY },
        end: { x: rect.left + end.screenX, y: rect.top + end.screenY },
      };
    });
    await page.mouse.move(coords.start.x, coords.start.y);
    await page.mouse.down();
    // Le déplacement d'un gabarit conserve son seuil d'appui maintenu historique.
    await page.waitForTimeout(180);
    await page.mouse.move(coords.end.x, coords.end.y, { steps: 5 });
    await page.mouse.up();

    await expect.poll(() => page.evaluate(async () => {
      const store = await import('../js/state/store.js');
      return store.getState().campaign?.templates.find((t) => t.id === 'template-poignee')?.origin;
    })).toEqual({ x: 420, y: 210 });
    const final = await page.evaluate(async () => {
      const store = await import('../js/state/store.js');
      const state = store.getState();
      return {
        tokenCell: state.campaign?.tokens.find((t) => t.id === 'token-sous-poignee')?.cell,
        selectedTokenId: state.selectedToken?.id ?? null,
      };
    });
    expect(final.tokenCell).toEqual({ a: 1, b: 1 });
    expect(final.selectedTokenId).toBeNull();
  });

  test('2. Exclusivité mutuelle : Armer les gabarits désarme le fog et l\'éditeur de murs', async ({ page }) => {
    const sessionId = `test-template-e2e-2-${Date.now()}`;
    await installBrowserTransport(page, sessionId, null);
    await page.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(page);

    await page.evaluate(async () => {
      const [store, schema] = await Promise.all([
        import('../js/state/store.js'),
        import('../js/core/schema.js'),
      ]);

      const level = schema.createLevel({
        id: 'level-1',
        name: 'Étage Test',
        widthCells: 10,
        heightCells: 10,
      });

      const campaign = schema.createCampaign({ levels: [level] });
      store.loadCampaign(campaign);
    });

    // Armer l'éditeur de murs
    await page.click('#gm-mode-prep');
    await page.click('#gm-rail-wall-editor');
    await page.click('#wall-btn-arm');

    let wallArmed = await page.evaluate(async () => {
      const w = /** @type {any} */ (window);
      return w.__RPG_APP__?.gmPanel?.wallEditor?.isArmed() ?? false;
    });
    expect(wallArmed).toBe(true);

    // Basculer sur le mode Jouer, puis sur Gabarits et armer les gabarits
    await page.click('#gm-mode-play');
    await page.click('#gm-rail-template-tools');
    await page.click('#tpl-toggle-arm');

    const templateArmed = await page.evaluate(async () => {
      const w = /** @type {any} */ (window);
      return w.__RPG_APP__?.gmPanel?.templateTools?.isArmed() ?? false;
    });
    expect(templateArmed).toBe(true);

    // Vérifier que l'éditeur de murs a été désarmé
    wallArmed = await page.evaluate(async () => {
      const w = /** @type {any} */ (window);
      return w.__RPG_APP__?.gmPanel?.wallEditor?.isArmed() ?? false;
    });
    expect(wallArmed).toBe(false);
  });

  test('3. Pose, déplacement et pivot de cône (origin MapPoint et pointe-ancre)', async ({ page }) => {
    const sessionId = `test-template-e2e-3-${Date.now()}`;
    await installBrowserTransport(page, sessionId, null);
    await page.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(page);

    await page.evaluate(async () => {
      const [store, schema] = await Promise.all([
        import('../js/state/store.js'),
        import('../js/core/schema.js'),
      ]);

      const level = schema.createLevel({
        id: 'level-1',
        name: 'Étage Test',
        widthCells: 10,
        heightCells: 10,
        pxPerCell: 140,
      });

      const campaign = schema.createCampaign({ levels: [level] });
      store.loadCampaign(campaign);
    });

    await page.click('#gm-rail-template-tools');
    await page.selectOption('#tpl-shape', 'cone');
    await page.click('#tpl-toggle-arm');

    // Pose par tap à la position {x: 250, y: 250}
    await page.evaluate(async () => {
      const w = /** @type {any} */ (window);
      if (w.__RPG_APP__?.pointerInput) {
        w.__RPG_APP__.pointerInput.onIntention({
          type: 'tap',
          mapPos: { x: 250, y: 250 },
          screenPos: { x: 250, y: 250 },
        });
      }
    });

    // Vérifier la présence du gabarit et son origine MapPoint
    const tplState = await page.evaluate(async () => {
      const store = await import('../js/state/store.js');
      const templates = store.getState().campaign?.templates || [];
      if (templates.length === 0) return null;
      return { origin: templates[0].origin, directionDeg: templates[0].directionDeg, shape: templates[0].shape };
    });
    expect(tplState).not.toBeNull();
    expect(tplState?.shape).toBe('cone');
    expect(tplState?.origin).toEqual({ x: 250, y: 250 });

    // Pivot du cône autour de sa pointe (origin ne doit pas bouger)
    await page.evaluate(async () => {
      const store = await import('../js/state/store.js');
      const t = store.getState().campaign?.templates[0];
      if (t) store.moveTemplate(t.id, t.origin, 90);
    });

    const tplAfterRotate = await page.evaluate(async () => {
      const store = await import('../js/state/store.js');
      const t = store.getState().campaign?.templates[0];
      return { origin: t?.origin, directionDeg: t?.directionDeg };
    });
    expect(tplAfterRotate.origin).toEqual({ x: 250, y: 250 });
    expect(tplAfterRotate.directionDeg).toBe(90);

    // Effacement des gabarits de l'étage
    await page.click('#tpl-clear-level');

    const templatesAfterClear = await page.evaluate(async () => {
      const store = await import('../js/state/store.js');
      return store.getState().campaign?.templates.length ?? 0;
    });
    expect(templatesAfterClear).toBe(0);
  });

  /**
   * Réglages du panneau des gabarits — la moitié du composant que rien ne touchait.
   *
   * `#tpl-shape`, `#tpl-toggle-arm` et `#tpl-clear-level` sont couverts par les scénarios 1 à 3,
   * et le geste réel d'armement par `tests/manuel/gmToolDisarmGeste.spec.mjs`. Mais **aucun test
   * ne touchait `#tpl-radius`, `.tpl-rad-preset`, `#tpl-color` ni `#tpl-visible`** : le rayon, la
   * couleur et la visibilité joueurs pouvaient cesser d'atteindre le gabarit posé sans qu'une
   * seule assertion bouge.
   *
   * ⭐ Le dernier est un risque de fuite, pas un confort : la vue joueurs filtre bien sur
   * `visibleToPlayers` (couvert par `templates.test.mjs` et `templateHit.test.mjs`), mais ce qui
   * n'était pas couvert est que **décocher la case produise réellement `false`**. Un filtre
   * correct alimenté par un drapeau toujours vrai montre tout aux joueurs.
   */
  test('5. Rayon, couleur et visibilité joueurs atteignent le gabarit posé', async ({ page }) => {
    const sessionId = `test-template-e2e-5-${Date.now()}`;
    await installBrowserTransport(page, sessionId, null);
    await page.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(page);

    await page.evaluate(async () => {
      const [store, schema] = await Promise.all([
        import('../js/state/store.js'),
        import('../js/core/schema.js'),
      ]);
      const level = schema.createLevel({
        id: 'level-1', name: 'Étage Test', widthCells: 10, heightCells: 10, pxPerCell: 140,
      });
      store.loadCampaign(schema.createCampaign({ levels: [level] }));
    });

    await page.click('#gm-rail-template-tools');

    // Les trois réglages jamais éprouvés, chacun par son vrai contrôle.
    await page.fill('#tpl-radius', '7');
    await page.click('.tpl-color-preset[data-color="#10b981"]');
    await page.uncheck('#tpl-visible');

    await page.click('#tpl-toggle-arm');
    await page.evaluate(() => {
      /** @type {any} */ (window).__RPG_APP__.pointerInput.onIntention({
        type: 'tap',
        mapPos: { x: 250, y: 250 },
        screenPos: { x: 250, y: 250 },
      });
    });

    const pose = await page.evaluate(async () => {
      const store = await import('../js/state/store.js');
      const t = store.getState().campaign?.templates?.[0];
      return t ? { radiusCells: t.radiusCells, color: t.color, visibleToPlayers: t.visibleToPlayers } : null;
    });

    expect(pose, 'aucun gabarit posé : le reste du test ne prouverait rien').not.toBeNull();
    expect(pose?.radiusCells, 'le rayon saisi n’atteint pas le gabarit').toBe(7);
    expect(pose?.color, 'la pastille de couleur n’atteint pas le gabarit').toBe('#10b981');
    expect(
      pose?.visibleToPlayers,
      'la case décochée n’atteint pas le gabarit : il serait montré aux joueurs'
    ).toBe(false);
  });

  test('6. Pastilles de rayon et bornage de la saisie', async ({ page }) => {
    const sessionId = `test-template-e2e-6-${Date.now()}`;
    await installBrowserTransport(page, sessionId, null);
    await page.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(page);
    await page.click('#gm-rail-template-tools');

    const config = () =>
      page.evaluate(() => /** @type {any} */ (window).__RPG_APP__.gmPanel.templateTools.getConfig());

    // Une pastille doit écraser la saisie ET réécrire le champ, sinon l'affichage mentirait
    // sur ce qui sera posé.
    await page.fill('#tpl-radius', '3');
    await page.click('.tpl-rad-preset[data-rad="6"]');
    expect((await config()).radiusCells).toBe(6);
    expect(await page.inputValue('#tpl-radius')).toBe('6');

    // Saisie invalide : le composant retombe sur 1 plutôt que de propager NaN, qui ferait
    // échouer la validation du schéma à l'enregistrement de la campagne.
    //
    // ⛔ Pas de cas « abc » ici, et ce n'est pas un oubli : un `input[type=number]` ne peut pas
    // porter de texte non numérique — le navigateur l'assainit en chaîne vide, que Playwright
    // refuse d'ailleurs d'écrire. Le cas réellement atteignable est donc la chaîne vide, et
    // c'est elle que le `|| 1` du composant rattrape.
    for (const brut of ['0', '-4', '']) {
      await page.fill('#tpl-radius', brut);
      await page.dispatchEvent('#tpl-radius', 'change');
      expect((await config()).radiusCells, `saisie « ${brut} »`).toBe(1);
    }

    // Le champ déclare max="20" et le composant borne la saisie à 20 (G-02c).
    expect(await page.getAttribute('#tpl-radius', 'max')).toBe('20');
    await page.fill('#tpl-radius', '20');
    await page.dispatchEvent('#tpl-radius', 'change');
    expect((await config()).radiusCells).toBe(20);
    await page.fill('#tpl-radius', '999');
    await page.dispatchEvent('#tpl-radius', 'change');
    expect((await config()).radiusCells).toBe(20);
  });

  /**
   * UX-05 — le retrait d'un gabarit, par le doigt et par la liste.
   *
   * Le seul retrait possible était « Effacer les gabarits de l'étage » : retirer le cône d'un
   * sort résolu effaçait aussi la zone de ténèbres posée deux tours plus tôt.
   *
   * ⚠ **Deux gabarits dans chaque scénario, jamais un seul.** Un test à un gabarit ne peut pas
   * distinguer « retire le désigné » de « retire le premier du tableau », et c'est précisément la
   * faute que le brief demande de rendre impossible.
   */
  const NIVEAU_UX05 = {
    id: 'lvl-ux05',
    name: 'Étage UX-05',
    order: 0,
    imageUrl: 'maps/minimal.webp',
    videoUrl: null,
    animatedOverlays: [],
    pxPerCell: 140,
    widthCells: 12,
    heightCells: 8,
    grid: { type: /** @type {const} */ ('square'), offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.25, visible: false },
    terrainCost: null,
    walls: [],
    portals: [],
    lights: [],
    ambient: { level: 1, baked: false },
  };

  /**
   * @param {string} id
   * @param {{x: number, y: number}} origin
   * @param {string} color
   */
  const gabaritUX05 = (id, origin, color) => ({
    id,
    levelId: 'lvl-ux05',
    shape: /** @type {const} */ ('circle'),
    origin,
    radiusCells: 1, // 140 px : les deux gabarits ne se recouvrent pas
    directionDeg: 0,
    widthCells: 1,
    color,
    visibleToPlayers: true,
  });

  /** @param {any[]} templates @param {any[]} [portals] */
  const snapshotUX05 = (templates, portals = []) => ({
    campaign: {
      schemaVersion: 2,
      campaignId: 'cmp-ux05',
      name: 'Campagne UX-05',
      levels: [{ ...NIVEAU_UX05, portals }],
      links: [],
      tokens: [],
      templates,
      settings: {},
    },
    activeLevelId: 'lvl-ux05',
    selectedTokenId: null,
  });

  /** @param {import('@playwright/test').Page} page */
  const idsDesGabarits = (page) =>
    page.evaluate(async () => {
      const store = await import('../js/state/store.js');
      return (store.getState().campaign?.templates ?? []).map((t) => t.id);
    });

  test('7. Critères 1 et 3 : l\'appui long retire le gabarit désigné, lui seul, et le retrait atteint les joueurs', async ({ context }) => {
    const sessionId = `test-template-ux05-longpress-${Date.now()}`;
    const snapshot = snapshotUX05([
      gabaritUX05('tpl-garde', { x: 210, y: 350 }, '#3b82f6'),
      gabaritUX05('tpl-cible', { x: 1050, y: 350 }, '#ef4444'),
    ]);

    const pageGM = await context.newPage();
    await installBrowserTransport(pageGM, sessionId, snapshot);
    await pageGM.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(pageGM);

    const pagePlayer = await context.newPage();
    await installBrowserTransport(pagePlayer, sessionId, snapshot);
    await pagePlayer.goto(`/player.html?session=${sessionId}`);
    await waitForApp(pagePlayer);

    expect(await idsDesGabarits(pagePlayer)).toEqual(['tpl-garde', 'tpl-cible']);

    // Appui long sur l'origine de `tpl-cible`, qui n'est PAS le premier du tableau.
    await pageGM.evaluate(() => {
      /** @type {any} */ (window).__RPG_APP__.pointerInput.onIntention({
        type: 'longPress',
        mapPos: { x: 1050, y: 350 },
        screenPos: { x: 400, y: 300 },
      });
    });

    expect(
      await idsDesGabarits(pageGM),
      'le MJ doit avoir perdu le gabarit désigné, et lui seul'
    ).toEqual(['tpl-garde']);

    // ⭐ Le critère 3 se lit chez les joueurs, pas sur l'écran du MJ : un retrait local qui ne
    // publierait rien laisserait la table avec un cône fantôme sous les yeux.
    await expect.poll(() => idsDesGabarits(pagePlayer)).toEqual(['tpl-garde']);

    const publies = await pageGM.evaluate(() =>
      /** @type {any} */ (window).__RPG_TEST_WIRE__.published
        .filter((/** @type {any} */ e) => e.type === 'template.remove')
        .map((/** @type {any} */ e) => e.payload)
    );
    expect(publies, 'un seul retrait publié, portant l\'identifiant désigné').toEqual([
      { templateId: 'tpl-cible' },
    ]);

    // Rejeu du même événement chez les joueurs : sans effet, et sans emporter le réducteur.
    const rejeu = await pagePlayer.evaluate(async () => {
      const net = await import('../js/app/networkEvents.js');
      const store = await import('../js/state/store.js');
      const mute = net.applyNetworkEvent({
        type: 'template.remove',
        payload: { templateId: 'tpl-cible' },
        at: Date.now(),
        by: 'gm',
      });
      return { mute, ids: (store.getState().campaign?.templates ?? []).map((t) => t.id) };
    });
    expect(rejeu.mute, 'un rejeu ne doit pas se déclarer mutant').toBe(false);
    expect(rejeu.ids).toEqual(['tpl-garde']);
  });

  test('8. Critère 2 : le bouton de la liste retire le même gabarit, et la liste suit le store', async ({ page }) => {
    const sessionId = `test-template-ux05-liste-${Date.now()}`;
    await installBrowserTransport(
      page,
      sessionId,
      snapshotUX05([
        gabaritUX05('tpl-garde', { x: 210, y: 350 }, '#3b82f6'),
        gabaritUX05('tpl-cible', { x: 1050, y: 350 }, '#ef4444'),
      ])
    );
    await page.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(page);

    await page.click('#gm-rail-template-tools');
    await expect(page.locator('#tpl-list .tpl-row')).toHaveCount(2);

    await page.click('.tpl-remove[data-template-id="tpl-cible"]');

    expect(await idsDesGabarits(page)).toEqual(['tpl-garde']);
    // La liste se rafraîchit sur la mutation du store, sans qu'on rouvre l'onglet.
    await expect(page.locator('#tpl-list .tpl-row')).toHaveCount(1);
    await expect(page.locator('#tpl-list .tpl-row')).toHaveAttribute('data-template-id', 'tpl-garde');

    const publies = await page.evaluate(() =>
      /** @type {any} */ (window).__RPG_TEST_WIRE__.published
        .filter((/** @type {any} */ e) => e.type === 'template.remove')
        .map((/** @type {any} */ e) => e.payload)
    );
    expect(publies).toEqual([{ templateId: 'tpl-cible' }]);
  });

  test('9. Critère 4 : un gabarit posé sur une porte — l\'appui long verrouille la porte, pas le gabarit', async ({ page }) => {
    const sessionId = `test-template-ux05-porte-${Date.now()}`;
    // La porte occupe l'arête verticale de la case (3, 2) à (3, 3) : son milieu carte est
    // {x: 420, y: 350}. Le gabarit y est posé par-dessus, exactement là où le doigt tombera.
    const porte = {
      id: 'porte-ux05',
      a: { cellX: 3, cellY: 2 },
      b: { cellX: 3, cellY: 3 },
      state: /** @type {const} */ ('closed'),
      freestanding: false,
    };
    await installBrowserTransport(
      page,
      sessionId,
      snapshotUX05([gabaritUX05('tpl-sur-la-porte', { x: 420, y: 350 }, '#ef4444')], [porte])
    );
    await page.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(page);

    await page.evaluate(() => {
      /** @type {any} */ (window).__RPG_APP__.pointerInput.onIntention({
        type: 'longPress',
        mapPos: { x: 420, y: 350 },
        screenPos: { x: 400, y: 300 },
      });
    });

    const etat = await page.evaluate(async () => {
      const store = await import('../js/state/store.js');
      const campaign = store.getState().campaign;
      return {
        porte: campaign?.levels[0].portals[0].state,
        gabarits: (campaign?.templates ?? []).map((t) => t.id),
      };
    });

    expect(etat.porte, 'la porte doit gagner l\'arbitrage de l\'appui long').toBe('locked');
    expect(etat.gabarits, 'le gabarit sous la porte ne doit pas avoir été retiré').toEqual([
      'tpl-sur-la-porte',
    ]);
  });

  /**
   * UX-06 — la forme « ligne ».
   *
   * ⭐ La seule fonctionnalité neuve du lot, et la seule qui touche au schéma : `widthCells`
   * traverse `core/schema.js`, `core/types.js`, l'événement `template.place` et la persistance.
   */
  const NIVEAU_LIGNE = {
    ...NIVEAU_UX05,
    id: 'lvl-ligne',
    name: 'Étage Ligne',
    // Mur vertical entre les colonnes 3 et 4, de y = 0 à y = 6 cases — le mur du scénario 4.
    walls: [[{ cellX: 3, cellY: 0 }, { cellX: 3, cellY: 6 }]],
  };

  /** @param {any[]} templates @param {any[]} [tokens] @param {any[]} [walls] */
  const snapshotLigne = (templates, tokens = [], walls = NIVEAU_LIGNE.walls) => ({
    campaign: {
      schemaVersion: 2,
      campaignId: 'cmp-ligne',
      name: 'Campagne Ligne',
      levels: [{ ...NIVEAU_LIGNE, walls }],
      links: [],
      tokens,
      templates,
      settings: {},
    },
    activeLevelId: 'lvl-ligne',
    selectedTokenId: null,
  });

  /**
   * Lève le brouillard, fixe la caméra, et rend une frame. Protocole du scénario 4, extrait
   * pour que les sondes de la ligne le partagent mot pour mot.
   *
   * @param {import('@playwright/test').Page} page
   */
  async function preparerSonde(page) {
    await page.setViewportSize({ width: 900, height: 900 });
    await page.click('#gm-rail-fog-tools');
    await page.click('#fog-btn-reveal-all');
    await expect(page.locator('#fog-btn-undo')).toHaveText(/Annuler \((?!0\))\d+\)/);
    await page.evaluate(async () => {
      const app = /** @type {any} */ (window).__RPG_APP__;
      await new Promise((resolve) => {
        const premier = () => {
          app.frameLoop.removeListener(premier);
          app.camera.setPan(3 * 140, 3 * 140);
          app.camera.setZoom(1);
          const second = () => {
            app.frameLoop.removeListener(second);
            resolve(null);
          };
          app.frameLoop.addListener(second);
          app.frameLoop.requestFrame();
        };
        app.frameLoop.addListener(premier);
        app.frameLoop.requestFrame();
      });
    });
  }

  /**
   * Dominance rouge (R − (G+B)/2) moyennée sur 10 × 10 px écran autour de chaque MapPoint,
   * après une frame fraîche. Rend aussi la vérification que les points sont bien dans le canvas :
   * une sonde hors cadre mesurerait du vide et se tairait.
   *
   * @param {import('@playwright/test').Page} page
   * @param {{x: number, y: number}[]} points
   * @returns {Promise<{dansLeCanvas: boolean, dominances: number[]}>}
   */
  function mesurerRouge(page, points) {
    return page.evaluate(async (pts) => {
      const app = /** @type {any} */ (window).__RPG_APP__;
      await new Promise((resolve) => {
        const l = () => {
          app.frameLoop.removeListener(l);
          resolve(null);
        };
        app.frameLoop.addListener(l);
        app.frameLoop.requestFrame();
      });

      const res = app.stage?.resolution ?? 1;
      const marge = 30;
      /** @param {{x: number, y: number}} pt */
      const dansLeCanvas = (pt) => {
        const p = app.camera.mapToScreen(pt);
        return (
          p.screenX > marge &&
          p.screenY > marge &&
          p.screenX < app.canvas.width / res - marge &&
          p.screenY < app.canvas.height / res - marge
        );
      };
      /** @param {{x: number, y: number}} pt */
      const dominance = (pt) => {
        const p = app.camera.mapToScreen(pt);
        const d = app.context.getImageData(
          Math.round((p.screenX - 5) * res),
          Math.round((p.screenY - 5) * res),
          Math.round(10 * res),
          Math.round(10 * res)
        ).data;
        let somme = 0;
        for (let i = 0; i < d.length; i += 4) somme += d[i] - (d[i + 1] + d[i + 2]) / 2;
        return somme / (d.length / 4);
      };

      return {
        dansLeCanvas: pts.every(dansLeCanvas),
        dominances: pts.map(dominance),
      };
    }, points);
  }

  test('10. Critères 1 et 3 : la ligne n\'est plus grisée, se pose avec sa largeur, se déplace et pivote', async ({ page }) => {
    const sessionId = `test-template-ux06-pose-${Date.now()}`;
    await installBrowserTransport(page, sessionId, snapshotLigne([], [], []));
    await page.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(page);
    await page.click('#gm-rail-template-tools');

    // L'option était grisée depuis le lot 2 : « Ligne (bientôt) ».
    await expect(page.locator('#tpl-shape option[value="line"]')).not.toBeDisabled();

    // La largeur ne concerne que la ligne, et ne s'affiche que pour elle.
    await expect(page.locator('#tpl-width-row')).toBeHidden();
    await page.selectOption('#tpl-shape', 'line');
    await expect(page.locator('#tpl-width-row')).toBeVisible();

    await page.fill('#tpl-radius', '4');
    await page.dispatchEvent('#tpl-radius', 'change');
    await page.click('.tpl-width-preset[data-width="3"]');
    await page.click('.tpl-color-preset[data-color="#f59e0b"]');
    await page.uncheck('#tpl-visible');

    await page.click('#tpl-toggle-arm');
    await page.evaluate(() => {
      /** @type {any} */ (window).__RPG_APP__.pointerInput.onIntention({
        type: 'tap',
        mapPos: { x: 350, y: 420 },
        screenPos: { x: 300, y: 300 },
      });
    });

    const pose = await page.evaluate(async () => {
      const store = await import('../js/state/store.js');
      const t = store.getState().campaign?.templates?.[0];
      return t
        ? {
            shape: t.shape,
            origin: t.origin,
            radiusCells: t.radiusCells,
            widthCells: t.widthCells,
            color: t.color,
            visibleToPlayers: t.visibleToPlayers,
            directionDeg: t.directionDeg,
          }
        : null;
    });
    expect(pose, 'aucune ligne posée : le reste ne prouverait rien').not.toBeNull();
    expect(pose?.shape).toBe('line');
    expect(pose?.origin).toEqual({ x: 350, y: 420 });
    expect(pose?.radiusCells).toBe(4);
    expect(pose?.widthCells, 'la largeur saisie n\'atteint pas le gabarit').toBe(3);
    expect(pose?.color).toBe('#f59e0b');
    expect(pose?.visibleToPlayers).toBe(false);

    // ⭐ Le champ voyage bien dans `template.place`, et pas seulement dans le store local.
    const publie = await page.evaluate(() =>
      /** @type {any} */ (window).__RPG_TEST_WIRE__.published
        .filter((/** @type {any} */ e) => e.type === 'template.place')
        .map((/** @type {any} */ e) => ({
          shape: e.payload.template.shape,
          widthCells: e.payload.template.widthCells,
        }))
    );
    expect(publie).toEqual([{ shape: 'line', widthCells: 3 }]);

    // Déplacement et pivot, comme le cône.
    const apres = await page.evaluate(async () => {
      const store = await import('../js/state/store.js');
      const t = store.getState().campaign?.templates[0];
      if (!t) throw new Error('aucun gabarit à déplacer');
      store.moveTemplate(t.id, { x: 700, y: 700 }, 90);
      const apresMove = store.getState().campaign?.templates[0];
      return { origin: apresMove?.origin, directionDeg: apresMove?.directionDeg, widthCells: apresMove?.widthCells };
    });
    expect(apres.origin).toEqual({ x: 700, y: 700 });
    expect(apres.directionDeg).toBe(90);
    expect(apres.widthCells, 'template.move ne doit pas toucher à la largeur').toBe(3);
  });

  test('11. Critère 2 : la ligne est découpée par les murs (sonde de pixels, comme le cône)', async ({ page }) => {
    const sessionId = `test-template-ux06-occlusion-${Date.now()}`;
    // Ligne partant de {x: 350, y: 420}, vers l'Est, 3 cases de long (420 px, donc jusqu'à
    // x = 770 sans mur) et 1 case de large. Le mur est à x = 3 × 140 = 420.
    const ligne = {
      id: 'tpl-ligne-clip',
      levelId: 'lvl-ligne',
      shape: /** @type {const} */ ('line'),
      origin: { x: 2.5 * 140, y: 3 * 140 },
      radiusCells: 3,
      directionDeg: 0,
      widthCells: 1,
      color: '#ef4444',
      visibleToPlayers: true,
    };
    await installBrowserTransport(page, sessionId, snapshotLigne([ligne]));
    await page.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(page);
    await preparerSonde(page);

    // Contrôle : sur l'axe, entre l'origine et le mur. Assertion : 14 px après le mur, à
    // l'abscisse 3,1 case dont le scénario 4 a établi que le fond y est clair — plus loin, le
    // fond verdit et la dominance rouge n'y distingue plus rien.
    const { dansLeCanvas, dominances } = await mesurerRouge(page, [
      { x: 2.7 * 140, y: 3 * 140 },
      { x: 3.1 * 140, y: 3 * 140 },
    ]);
    const [avantLeMur, derriereLeMur] = dominances;
    const contexte = `avant ${avantLeMur.toFixed(2)}, derrière ${derriereLeMur.toFixed(2)}`;

    expect(dansLeCanvas, `${contexte} : les échantillons sont hors du canvas`).toBe(true);
    expect(avantLeMur, `${contexte} : la ligne n'est pas peinte devant le mur`).toBeGreaterThan(40);
    expect(
      derriereLeMur,
      `${contexte} : la ligne a débordé derrière le mur (défaut de ctx.clip)`
    ).toBeLessThan(20);
  });

  test('12. Critère 3 : la largeur s\'applique au rendu, et pas seulement au schéma', async ({ page }) => {
    const sessionId = `test-template-ux06-largeur-${Date.now()}`;
    const ligne = {
      id: 'tpl-ligne-largeur',
      levelId: 'lvl-ligne',
      shape: /** @type {const} */ ('line'),
      origin: { x: 2.5 * 140, y: 3 * 140 },
      // 2 cases et non 3 : le coin avant doit tenir dans le canvas, que le panneau MJ réduit à
      // 540 px de large. Une sonde hors cadre mesurerait du vide et se tairait.
      radiusCells: 2,
      directionDeg: 0,
      widthCells: 1,
      color: '#ef4444',
      visibleToPlayers: true,
    };
    // Sans mur : ce scénario mesure la largeur, pas l'occlusion.
    await installBrowserTransport(page, sessionId, snapshotLigne([ligne], [], []));
    await page.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(page);
    await preparerSonde(page);

    // Sur l'axe : peint dans les deux cas — c'est le témoin que la sonde regarde bien un rendu
    // vivant. À une case sous l'axe : hors de la bande à largeur 1 (± 70 px), dedans à
    // largeur 3 (± 210 px).
    //
    // ⚠ **Un point de chaque côté, et c'est indispensable.** Une revue à contexte neuf a montré
    // qu'avec la seule sonde du dessous, un rendu traçant la bande *entièrement d'un côté de
    // l'axe* — deux fois trop étroite, et décentrée — passait au vert. Une seule sonde prouve
    // « élargir peint plus loin », pas « la bande est symétrique », et c'est la symétrie qui est
    // la décision du 16/08.
    const surLAxe = { x: 2.7 * 140, y: 3 * 140 };
    const uneCaseSousLAxe = { x: 2.7 * 140, y: 4 * 140 };
    const uneCaseSurLAxe = { x: 2.7 * 140, y: 2 * 140 };
    // Coin avant du rectangle, à `hypot(longueur, demi-largeur)` de l'origine : au-delà du
    // disque de sweep si son rayon n'est pas élargi. Sans mur ici, donc rien ne doit le rogner.
    const coinAvant = { x: 2.5 * 140 + 2 * 140 - 8, y: 3 * 140 + 210 - 8 };

    const etroite = await mesurerRouge(page, [surLAxe, uneCaseSousLAxe, uneCaseSurLAxe, coinAvant]);
    expect(etroite.dansLeCanvas).toBe(true);

    await page.evaluate(async () => {
      const store = await import('../js/state/store.js');
      const t = store.getState().campaign?.templates[0];
      if (!t) throw new Error('aucune ligne à élargir');
      store.placeTemplate({ ...t, widthCells: 3 });
    });

    const large = await mesurerRouge(page, [surLAxe, uneCaseSousLAxe, uneCaseSurLAxe, coinAvant]);

    const contexte =
      `axe ${etroite.dominances[0].toFixed(2)} → ${large.dominances[0].toFixed(2)}, ` +
      `dessous ${etroite.dominances[1].toFixed(2)} → ${large.dominances[1].toFixed(2)}, ` +
      `dessus ${etroite.dominances[2].toFixed(2)} → ${large.dominances[2].toFixed(2)}, ` +
      `coin ${etroite.dominances[3].toFixed(2)} → ${large.dominances[3].toFixed(2)}`;

    // ⭐ La comparaison porte sur le MÊME point avant et après l'élargissement : elle ne dépend
    // donc d'aucune hypothèse sur la couleur du fond à cet endroit, et un rendu qui ignorerait
    // `widthCells` rendrait les deux mesures identiques.
    expect(etroite.dominances[0], `${contexte} : la ligne étroite n'est pas peinte sur son axe`).toBeGreaterThan(40);
    expect(large.dominances[0], `${contexte} : la ligne large n'est plus peinte sur son axe`).toBeGreaterThan(40);
    expect(
      large.dominances[1] - etroite.dominances[1],
      `${contexte} : élargir la ligne n'a rien peint à une case SOUS l'axe`
    ).toBeGreaterThan(25);
    expect(
      large.dominances[2] - etroite.dominances[2],
      `${contexte} : élargir la ligne n'a rien peint à une case AU-DESSUS de l'axe — la bande ` +
        'n\'est pas centrée sur l\'axe'
    ).toBeGreaterThan(25);

    // ⭐ Le coin avant : il n'est atteint que si le rayon du sweep couvre `hypot(longueur,
    // demi-largeur)`. Avec le rayon d'avant — la longueur seule — le disque le rognait, et
    // aucune sonde ne le voyait.
    expect(
      large.dominances[3],
      `${contexte} : le coin avant de la ligne large n'est pas peint — le disque de sweep le rogne`
    ).toBeGreaterThan(40);
  });

  test('13. Critère 4 : la ligne part du centre du pion touché, et du doigt sur une case vide', async ({ page }) => {
    const sessionId = `test-template-ux06-ancrage-${Date.now()}`;
    // Pion 2 × 2 sur les cases (2,2) à (3,3) : son rectangle carte va de (280, 280) à
    // (560, 560), donc son centre est en (420, 420).
    const pion = {
      id: 'pj-ancrage',
      levelId: 'lvl-ligne',
      cell: { a: 2, b: 2 },
      sizeCells: 2,
      kind: /** @type {const} */ ('pc'),
      imageUrl: '',
      borderColor: '#000000',
      label: 'Souffleur',
      hidden: false,
      visionBright: 10,
      visionDim: 10,
      emitsLight: null,
      speedCells: 6,
      playerMovable: true,
      locked: false,
      elevation: 0,
      markers: [],
      hp: { current: 10, max: 10 },
      health: /** @type {const} */ ('unharmed'),
    };
    await installBrowserTransport(page, sessionId, snapshotLigne([], [pion], []));
    await page.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(page);
    await page.click('#gm-rail-template-tools');
    await page.selectOption('#tpl-shape', 'line');

    /** @param {{x: number, y: number}} mapPos */
    const poserEn = async (mapPos) => {
      await page.click('#tpl-toggle-arm');
      await page.evaluate((pos) => {
        /** @type {any} */ (window).__RPG_APP__.pointerInput.onIntention({
          type: 'tap',
          mapPos: pos,
          screenPos: { x: 300, y: 300 },
        });
      }, mapPos);
    };

    // Tap dans le pion, mais franchement décentré : l'origine doit s'accrocher au centre.
    await poserEn({ x: 300, y: 310 });
    // Tap sur une case vide, loin du pion : l'origine reste sous le doigt.
    await poserEn({ x: 1120, y: 210 });
    // ⭐ Tap dans la case **voisine** du pion, à 20 px de son bord : l'origine ne doit PAS
    // sauter dessus. Une revue à contexte neuf a montré que `findHitToken` — la désignation —
    // applique une marge de 24 px écran, plafonnée à 0,75 case : indulgente pour *viser* un
    // pion, elle est fausse pour *ancrer* une ligne, et faisait partir un mur de feu un
    // demi-pas trop tôt. L'ancrage exige la case, pas le voisinage.
    await poserEn({ x: 580, y: 420 });

    const origines = await page.evaluate(async () => {
      const store = await import('../js/state/store.js');
      return (store.getState().campaign?.templates ?? []).map((t) => t.origin);
    });

    expect(origines.length, 'les trois poses doivent avoir produit trois gabarits').toBe(3);
    expect(origines[0], 'posée sur un pion, l\'origine doit être le centre du pion').toEqual({
      x: 420,
      y: 420,
    });
    expect(origines[1], 'posée sur une case vide, l\'origine reste sous le doigt').toEqual({
      x: 1120,
      y: 210,
    });
    expect(
      origines[2],
      'posée dans la case voisine du pion, l\'origine ne doit pas sauter sur le pion'
    ).toEqual({ x: 580, y: 420 });

    // ⛔ **Le cercle est libre, par définition.** Décision du mainteneur du 17/08 : un cône part
    // d'une gueule et une ligne d'un tireur — leur origine EST un personnage. Un disque, lui, se
    // centre sur un point du terrain qu'on choisit, et le faire sauter sur un pion retirerait au
    // MJ le seul geste qui compte pour cette forme. Même tap que la première pose de ce test,
    // autre forme, résultat opposé — et c'est bien ce contraste qui est la règle.
    await page.selectOption('#tpl-shape', 'circle');
    await poserEn({ x: 300, y: 310 });

    const apresCercle = await page.evaluate(async () => {
      const store = await import('../js/state/store.js');
      const tpl = store.getState().campaign?.templates ?? [];
      const dernier = tpl[tpl.length - 1];
      return dernier ? { shape: dernier.shape, origin: dernier.origin } : null;
    });
    expect(apresCercle?.shape).toBe('circle');
    expect(
      apresCercle?.origin,
      'un cercle posé sur un pion garde son origine sous le doigt : il est libre par définition'
    ).toEqual({ x: 300, y: 310 });
  });

  test('4. Rendu visuel & occlusion : découpe stricte par les murs (ctx.clip)', async ({ page }) => {
    const sessionId = `test-template-e2e-4-${Date.now()}`;
    const levelWithWall = {
      id: 'lvl-clip',
      name: 'Étage Mur',
      order: 0,
      imageUrl: 'maps/minimal.webp',
      videoUrl: null,
      animatedOverlays: [],
      pxPerCell: 140,
      widthCells: 10,
      heightCells: 8,
      grid: { type: /** @type {const} */ ('square'), offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.25, visible: false },
      terrainCost: null,
      walls: [
        // Mur vertical entre la colonne 3 et 4 (de y=0 à y=6*140)
        [ { cellX: 3, cellY: 0 }, { cellX: 3, cellY: 6 } ]
      ],
      portals: [],
      lights: [],
      ambient: { level: 1, baked: false },
    };

    const templateRed = {
      id: 'tpl-red-clip',
      levelId: 'lvl-clip',
      shape: /** @type {const} */ ('circle'),
      origin: { x: 2.5 * 140, y: 3 * 140 }, // { x: 350, y: 420 }
      radiusCells: 3, // Rayon 420 px -> atteindrait x = 770 px sans mur
      directionDeg: 0,
      widthCells: 1,
      color: '#ef4444', // Rouge très marqué
      visibleToPlayers: true,
    };

    const snapshot = {
      campaign: {
        schemaVersion: 2,
        campaignId: 'cmp-clip',
        name: 'Campagne Clip',
        levels: [levelWithWall],
        links: [],
        tokens: [],
        templates: [templateRed],
        settings: {},
      },
      activeLevelId: 'lvl-clip',
      selectedTokenId: null,
    };

    await installBrowserTransport(page, sessionId, snapshot);
    await page.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(page);
    await page.setViewportSize({ width: 900, height: 900 });

    // 1. Révéler le fog pour lever la brume (protocole portalIndicator.spec.mjs)
    await page.click('#gm-rail-fog-tools');
    await page.click('#fog-btn-reveal-all');
    await expect(page.locator('#fog-btn-undo')).toHaveText(/Annuler \((?!0\))\d+\)/);

    // 2. Mesure d'échantillons sur le canvas avec préconditions (protocole portalIndicator.spec.mjs)
    const mesure = await page.evaluate(async () => {
      const app = /** @type {any} */ (window).__RPG_APP__;

      // Attendre que fitActiveLevel s'exécute une première fois, puis fixer la caméra pour la frame suivante
      await new Promise((resolve) => {
        const listener = () => {
          app.frameLoop.removeListener(listener);
          app.camera.setPan(3 * 140, 3 * 140);
          app.camera.setZoom(1);
          const listener2 = () => {
            app.frameLoop.removeListener(listener2);
            resolve(null);
          };
          app.frameLoop.addListener(listener2);
          app.frameLoop.requestFrame();
        };
        app.frameLoop.addListener(listener);
        app.frameLoop.requestFrame();
      });

      const res = app.stage?.resolution ?? 1;

      const marge = 30;
      /** @param {number} mapX @param {number} mapY */
      const dansLeCanvas = (mapX, mapY) => {
        const p = app.camera.mapToScreen({ x: mapX, y: mapY });
        return (
          p.screenX > marge &&
          p.screenY > marge &&
          p.screenX < app.canvas.width / res - marge &&
          p.screenY < app.canvas.height / res - marge
        );
      };

      // Contrôle de clarté du fond (le fog est levé)
      const pFond = app.camera.mapToScreen({ x: 2.5 * 140, y: 3 * 140 });
      const dFond = app.context.getImageData(
        Math.round(pFond.screenX * res),
        Math.round(pFond.screenY * res),
        Math.round(6 * res),
        Math.round(6 * res)
      ).data;
      let sommeFond = 0;
      for (let i = 0; i < dFond.length; i += 4) sommeFond += (dFond[i] + dFond[i + 1] + dFond[i + 2]) / 3;
      const clarteDuFond = sommeFond / (dFond.length / 4);

      // Mesure de la teinte rouge (R - (G+B)/2) sur une zone de 10x10 px autour d'un MapPoint
      /** @param {number} mapX @param {number} mapY */
      const mesureDominanceRouge = (mapX, mapY) => {
        const p = app.camera.mapToScreen({ x: mapX, y: mapY });
        const d = app.context.getImageData(
          Math.round((p.screenX - 5) * res),
          Math.round((p.screenY - 5) * res),
          Math.round(10 * res),
          Math.round(10 * res)
        ).data;
        let sumRedDom = 0;
        const count = d.length / 4;
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i];
          const g = d[i + 1];
          const b = d[i + 2];
          sumRedDom += r - (g + b) / 2;
        }
        return sumRedDom / count;
      };

      /** @param {number} mapX @param {number} mapY */
      const sampleRGB = (mapX, mapY) => {
        const p = app.camera.mapToScreen({ x: mapX, y: mapY });
        const d = app.context.getImageData(
          Math.round(p.screenX * res),
          Math.round(p.screenY * res),
          1,
          1
        ).data;
        return [d[0], d[1], d[2]];
      };

      // Échantillon 1 (Contrôle) : du côté de l'origine {x: 2.1 * 140, y: 3 * 140} (dans le gabarit, sans mur)
      const pControl = { x: 2.1 * 140, y: 3 * 140 };
      // Échantillon 2 (Assertion) : derrière le mur {x: 3.1 * 140, y: 3 * 140} (14 px après le mur x = 3*140)
      // ⚠ 3,1 case et pas plus loin : à cette abscisse le fond de `minimal.webp` est CLAIR, ce qui
      // laisse la dominance rouge monter franchement. Plus loin sur cette ligne le fond devient
      // verdâtre, et une dominance `r − max(g, b)` n'y distingue plus « pas de rouge peint » de
      // « rouge peint sur du vert » — mesuré le 05/08 : 12 dans les deux cas. Déplacer cet
      // échantillon désarmerait donc le test en silence, sans rien faire rougir.
      const pBehind = { x: 3.1 * 140, y: 3 * 140 };

      return {
        zoomEffectif: app.camera.zoom,
        canvas: `${app.canvas.width}x${app.canvas.height}@${res}`,
        samplesDansLeCanvas: dansLeCanvas(pControl.x, pControl.y) && dansLeCanvas(pBehind.x, pBehind.y),
        clarteDuFond,
        redDomControl: mesureDominanceRouge(pControl.x, pControl.y),
        redDomBehind: mesureDominanceRouge(pBehind.x, pBehind.y),
      };
    });

    const contexte = `zoom ${mesure.zoomEffectif}, canvas ${mesure.canvas}, ctrl ${mesure.redDomControl.toFixed(2)}, behind ${mesure.redDomBehind.toFixed(2)}`;
    expect(mesure.samplesDansLeCanvas, `${contexte} : les échantillons sont hors du canvas`).toBe(true);
    expect(mesure.clarteDuFond, `${contexte} : le canvas est sombre, le fog n'est pas levé`).toBeGreaterThan(8);

    // Échantillon 1 (contrôle) : teinté en rouge par le gabarit (> 40)
    expect(mesure.redDomControl, `${contexte} : l'échantillon de contrôle n'est pas teinté par le gabarit`).toBeGreaterThan(40);

    // Échantillon 2 (assertion) : derrière le mur, découpé par ctx.clip() (< 20, carte seule ~12)
    expect(mesure.redDomBehind, `${contexte} : le gabarit a débordé derrière le mur (défaut de ctx.clip)`).toBeLessThan(20);
  });

// ─────────────────────────────────────────────────────────────────────────────
// B4 (audit du 22/09/2026) — le glisser de gabarit n'est qu'un APERÇU tant que le doigt est
// posé : ni store, ni réseau. Le `end` commet et publie la pose FINALE, telle quelle ; un
// `cancel` (second doigt, pointercancel) ne laisse aucune trace. Avant le correctif, le store
// bougeait à chaque `move`, et le `end` publiait l'avant-dernière position.
// ─────────────────────────────────────────────────────────────────────────────
  // B8 (audit du 22/09/2026) — le panneau se rafraîchit à CHAQUE notification du store, fog et
  // vision compris. La liste des gabarits était reconstruite à chaque fois : le bouton
  // « Retirer » changeait sous le doigt et le clic se perdait. Et la liste des liaisons, elle,
  // n'était jamais rafraîchie : un étage ajouté n'y apparaissait pas.
  test('B8 : une notification étrangère garde les boutons de la liste, et un étage ajouté rejoint les liaisons', async ({ page }) => {
    const sessionId = `test-b8-${Date.now()}`;
    const gabarit = {
      id: 'tpl-b8', levelId: 'lvl-ligne', shape: /** @type {const} */ ('circle'),
      origin: { x: 350, y: 420 }, radiusCells: 2, directionDeg: 0, color: '#ef4444', visibleToPlayers: true,
    };
    await installBrowserTransport(page, sessionId, snapshotLigne([gabarit]));
    await page.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(page);

    const res = await page.evaluate(async () => {
      const store = await import('../js/state/store.js');
      const { createLevel } = await import('../js/core/schema.js');
      const ligne = /** @type {any} */ (document.querySelector('[data-template-id="tpl-b8"]'));
      if (!ligne) throw new Error('la liste des gabarits ne montre pas tpl-b8');
      ligne.__marque = true;
      // Notification sans rapport avec les gabarits : l'étage change de nom.
      let notifie = false;
      const stop = store.subscribe(() => { notifie = true; });
      store.updateLevel('lvl-ligne', { name: 'Renommé B8' });
      stop();
      if (!notifie) throw new Error('aucune notification : le test ne prouverait rien');
      const memeLigne = /** @type {any} */ (document.querySelector('[data-template-id="tpl-b8"]'))?.__marque === true;

      const statut = /** @type {HTMLElement} */ (document.querySelector('#token-maker-status'));
      statut.textContent = 'Pion posé (message à garder)';
      store.updateLevel('lvl-ligne', { name: 'Renommé encore' });
      const statutGarde = statut.textContent;

      // Armer l'arrivée fait lister les étages où elle peut se poser : c'est là, depuis la
      // refonte du 19/11/2026, que l'éditeur relit les étages du store — le menu « Étage B » a
      // disparu avec la seconde source de vérité qu'il constituait.
      /** @type {HTMLButtonElement} */ (document.querySelector('#link-pick-b')).click();
      store.addLevel(createLevel({ id: 'cave-b8', name: 'Cave B8' }));
      const options = [...document.querySelectorAll('#link-level-choices button')]
        .map((b) => /** @type {HTMLElement} */ (b).dataset.levelId ?? '');
      return { memeLigne, options, statutGarde };
    });
    expect(res.memeLigne, 'la ligne du gabarit a été reconstruite par une notification étrangère').toBe(true);
    expect(res.options).toContain('cave-b8');
    expect(res.statutGarde, 'le statut du créateur de pions est écrasé par une notification').toBe('Pion posé (message à garder)');
  });

test.describe('B4 — glisser de gabarit : aperçu, pose finale, annulation', () => {
  const ligneB4 = {
    id: 'tpl-b4',
    levelId: 'lvl-ligne',
    shape: /** @type {const} */ ('line'),
    origin: { x: 350, y: 420 },
    radiusCells: 3,
    directionDeg: 0,
    widthCells: 1,
    color: '#ef4444',
    visibleToPlayers: true,
  };

  for (const vue of /** @type {const} */ (['gm', 'player'])) {
    test(`${vue} : le store et le réseau ne voient que la pose finale, et rien après une annulation`, async ({ page }) => {
      const sessionId = `test-b4-${vue}-${Date.now()}`;
      await installBrowserTransport(page, sessionId, snapshotLigne([ligneB4]));
      await page.goto(`/${vue}.html?session=${sessionId}`);
      await waitForApp(page);

      /** @param {'start'|'move'|'end'|'cancel'} phase @param {number} x */
      const glisser = (phase, x) =>
        page.evaluate(([ph, mx]) => {
          /** @type {any} */ (window).__RPG_APP__.pointerInput.onIntention({
            type: 'dragTemplate', templateId: 'tpl-b4', dragMode: 'move', phase: ph,
            mapPos: { x: mx, y: 420 }, screenPos: { screenX: 0, screenY: 0 },
          });
        }, /** @type {const} */ ([phase, x]));
      const origine = () =>
        page.evaluate(async () => {
          const store = await import('../js/state/store.js');
          return store.getState().campaign?.templates.find((t) => t.id === 'tpl-b4')?.origin;
        });
      const publies = () =>
        page.evaluate(() =>
          /** @type {any} */ (window).__RPG_TEST_WIRE__.published
            .filter((/** @type {any} */ e) => e.type === 'template.move')
            .map((/** @type {any} */ e) => e.payload.origin)
        );

      await glisser('start', 350);
      await glisser('move', 400);
      await glisser('move', 450);
      expect(await origine(), 'pendant le geste, le store ne bouge pas').toEqual({ x: 350, y: 420 });
      expect(await publies(), 'pendant le geste, rien ne part').toEqual([]);

      await glisser('end', 500);
      expect(await origine()).toEqual({ x: 500, y: 420 });
      expect(await publies(), 'la pose FINALE, pas l’avant-dernière').toEqual([{ x: 500, y: 420 }]);

      await glisser('start', 500);
      await glisser('move', 600);
      await glisser('cancel', 600);
      expect(await origine(), 'annulé : le gabarit reste où il était').toEqual({ x: 500, y: 420 });
      expect(await publies(), 'annulé : rien de plus ne part').toEqual([{ x: 500, y: 420 }]);
    });
  }
});
});

/**
 * G-7, lot 1 — zones attachées à un pion (docs/CADRAGE-G7-G8-2026-12-04.md §1.6).
 *
 * ⭐ Ce qui est observé est la pose que reçoit la couche de dessin (`TemplatesLayer.render`), sur
 * les DEUX pages : c'est là que la zone se recentre. Un drapeau `attachedTo` correct dans le store
 * ne prouverait rien — muter le recentrage (`resolveAttachedTemplates`) doit faire rougir ce test.
 */
test.describe('G-7 — zones attachées à un pion', () => {
  const NIVEAU = {
    id: 'lvl-g7', name: 'Étage G-7', order: 0, imageUrl: 'maps/minimal.webp', videoUrl: null,
    animatedOverlays: [], pxPerCell: 140, widthCells: 12, heightCells: 8,
    grid: { type: /** @type {const} */ ('square'), offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.25, visible: false },
    terrainCost: null, walls: [], portals: [], lights: [], ambient: { level: 1, baked: false },
  };
  /** @param {string} id @param {{a: number, b: number}} cell @param {'pc'|'npc'} kind @param {boolean} hidden */
  const pion = (id, cell, kind, hidden) => ({
    id, levelId: 'lvl-g7', cell, sizeCells: 1, kind, imageUrl: '', borderColor: '#000000', label: id,
    hidden, visionDim: 12, emitsLight: null, speedCells: 6, playerMovable: true, locked: false,
    elevation: 0, markers: [], hp: null, health: /** @type {const} */ ('unharmed'),
  });
  /** @param {string} id @param {{x: number, y: number}} origin @param {string|undefined} attachedTo */
  const cercle = (id, origin, attachedTo) => ({
    id, levelId: 'lvl-g7', shape: /** @type {const} */ ('circle'), origin, radiusCells: 2,
    directionDeg: 0, widthCells: 1, color: '#ef4444', visibleToPlayers: true,
    ...(attachedTo ? { attachedTo } : {}),
  });
  const snapshot = {
    campaign: {
      schemaVersion: 2, campaignId: 'cmp-g7', name: 'Campagne G-7', levels: [NIVEAU], links: [],
      tokens: [pion('pj', { a: 2, b: 2 }, 'pc', false), pion('pnj-cache', { a: 8, b: 2 }, 'npc', true)],
      // ⚠ Traces volontairement FAUSSES pour les zones attachées : seule la position du pion compte.
      templates: [
        cercle('z-pj', { x: 10, y: 10 }, 'pj'),
        cercle('z-cache', { x: 10, y: 10 }, 'pnj-cache'),
        cercle('libre', { x: 1050, y: 910 }, undefined),
      ],
      settings: {},
    },
    activeLevelId: 'lvl-g7',
    selectedTokenId: null,
  };

  /** Branche l'espion sur la couche de dessin et force une image. @param {import('@playwright/test').Page} page */
  const espionner = (page) => page.evaluate(async () => {
    const w = /** @type {any} */ (window);
    const mod = await import('../js/render/layers/templates.js');
    const proto = /** @type {any} */ (mod.TemplatesLayer.prototype);
    if (!proto.__g7) {
      const render = proto.render;
      proto.__g7 = true;
      proto.render = function (/** @type {any[]} */ ...args) {
        const [, , level, templates] = args;
        w.__G7_POSES__ = Object.fromEntries(
          (templates ?? []).filter((/** @type {any} */ t) => t.levelId === level?.id)
            .map((/** @type {any} */ t) => [t.id, { x: Math.round(t.origin.x), y: Math.round(t.origin.y) }])
        );
        return render.apply(this, args);
      };
    }
    w.__RPG_APP__.frameLoop.requestFrame();
  });
  /** @param {import('@playwright/test').Page} page */
  const poses = (page) => page.evaluate(() => {
    /** @type {any} */ (window).__RPG_APP__.frameLoop.requestFrame();
    return /** @type {any} */ (window).__G7_POSES__ ?? null;
  });
  /** @param {import('@playwright/test').Page} page */
  const gabarits = (page) => page.evaluate(async () => {
    const store = await import('../js/state/store.js');
    return Object.fromEntries((store.getState().campaign?.templates ?? [])
      .map((t) => [t.id, { attachedTo: t.attachedTo ?? null, origin: t.origin }]));
  });
  /** @param {import('@playwright/test').Page} page */
  const publiesGabarits = (page) => page.evaluate(() =>
    /** @type {any} */ (window).__RPG_TEST_WIRE__.published
      .filter((/** @type {any} */ e) => e.type.startsWith('template.'))
      .map((/** @type {any} */ e) => e.type));
  /** @param {import('@playwright/test').Page} page @param {string} tokenId @param {{x: number, y: number}} mapPos */
  const glisserPion = (page, tokenId, mapPos) => page.evaluate(([id, pos]) => {
    /** @type {any} */ (window).__RPG_APP__.pointerInput.onIntention({
      type: 'dragToken', phase: 'end', tokenId: id, mapPos: pos, screenPos: { x: 0, y: 0 },
    });
  }, /** @type {const} */ ([tokenId, mapPos]));

  test('suit le pion sur les deux écrans sans rien publier, se détache sur place, se cache avec un pion caché', async ({ context }) => {
    const sessionId = `test-g7-suivi-${Date.now()}`;
    const gm = await context.newPage();
    await installBrowserTransport(gm, sessionId, snapshot);
    await gm.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(gm);
    const player = await context.newPage();
    await installBrowserTransport(player, sessionId, snapshot);
    await player.goto(`/player.html?session=${sessionId}`);
    await waitForApp(player);
    await waitForPlayerVision(player);
    await espionner(gm);
    await espionner(player);

    // Centre de la case (2,2) : (350, 350). La trace (10, 10) est ignorée.
    await expect.poll(() => poses(gm)).toEqual({
      'z-pj': { x: 350, y: 350 }, 'z-cache': { x: 1190, y: 350 }, libre: { x: 1050, y: 910 },
    });
    // ⭐ Tablette : la zone du pion caché n'est pas dessinée, les deux autres si.
    await expect.poll(() => poses(player)).toEqual({ 'z-pj': { x: 350, y: 350 }, libre: { x: 1050, y: 910 } });

    // Le MJ déplace le pion en (5,4) : la zone le suit sur les deux écrans, et rien de `template.*` ne part.
    await glisserPion(gm, 'pj', { x: 770, y: 630 });
    await expect.poll(() => poses(gm).then((p) => p?.['z-pj'])).toEqual({ x: 770, y: 630 });
    await expect.poll(() => poses(player).then((p) => p?.['z-pj'])).toEqual({ x: 770, y: 630 });
    expect(await publiesGabarits(gm), 'le déplacement du pion ne publie aucun gabarit').toEqual([]);

    // Détacher : le cercle reste EXACTEMENT où il est, chez le MJ et à la table.
    await gm.click('#gm-rail-template-tools');
    await gm.locator('.tpl-attach[data-template-id="z-pj"]').click();
    await expect.poll(async () => (await gabarits(player))['z-pj']).toEqual({ attachedTo: null, origin: { x: 770, y: 630 } });
    expect((await gabarits(gm))['z-pj']).toEqual({ attachedTo: null, origin: { x: 770, y: 630 } });
    await glisserPion(gm, 'pj', { x: 350, y: 350 });
    await expect.poll(() => player.evaluate(async () =>
      (await import('../js/state/store.js')).getState().campaign?.tokens.find((t) => t.id === 'pj')?.cell
    )).toEqual({ a: 2, b: 2 });
    expect((await poses(gm))?.['z-pj'], 'détachée, la zone ne suit plus le pion').toEqual({ x: 770, y: 630 });
    expect((await poses(player))?.['z-pj']).toEqual({ x: 770, y: 630 });
  });

  test('pose attachée par la case à cocher, refus hors pion ; réserve et suppression retirent la zone ; F5 la retrouve', async ({ context }) => {
    const sessionId = `test-g7-pose-${Date.now()}`;
    const gm = await context.newPage();
    gm.on('dialog', (dialog) => void dialog.accept());
    await installBrowserTransport(gm, sessionId, { ...snapshot, campaign: { ...snapshot.campaign, templates: [] } });
    await gm.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(gm);
    const player = await context.newPage();
    await installBrowserTransport(player, sessionId, { ...snapshot, campaign: { ...snapshot.campaign, templates: [] } });
    await player.goto(`/player.html?session=${sessionId}`);
    await waitForApp(player);

    await gm.click('#gm-rail-template-tools');
    /** @param {{x: number, y: number}} mapPos */
    const poser = async (mapPos) => {
      await gm.click('#tpl-toggle-arm');
      await gm.evaluate((pos) => {
        /** @type {any} */ (window).__RPG_APP__.pointerInput.onIntention({ type: 'tap', mapPos: pos, screenPos: { x: 300, y: 300 } });
      }, mapPos);
    };

    // Par défaut le cercle est FIXE (arbitrage 2 du 04/12) : posé sur le pion, il ne s'y attache pas.
    await poser({ x: 300, y: 310 });
    expect(Object.values(await gabarits(gm)).map((t) => t.attachedTo)).toEqual([null]);

    await gm.check('#tpl-attach');
    // Hors pion : rien n'est posé, l'outil reste armé, un message le dit.
    await poser({ x: 1120, y: 210 });
    expect(Object.keys(await gabarits(gm)).length).toBe(1);
    await expect(gm.locator('#tpl-hint')).toHaveText(/Touchez un pion/);
    await gm.click('#tpl-toggle-arm'); // désarme
    // Sur le pion : attachée, centrée sur lui, et la tablette la reçoit telle quelle.
    await poser({ x: 300, y: 310 });
    const attachee = Object.entries(await gabarits(gm)).find(([, t]) => t.attachedTo === 'pj');
    expect(attachee?.[1].origin).toEqual({ x: 350, y: 350 });
    await expect.poll(async () => (await gabarits(player))[attachee?.[0] ?? '']?.attachedTo).toBe('pj');
    // Une deuxième zone, sur le pion caché : la suppression du pion doit l'emporter.
    await poser({ x: 1190, y: 350 });
    expect(Object.values(await gabarits(gm)).filter((t) => t.attachedTo === 'pnj-cache').length).toBe(1);

    // F5 du MJ : la zone est retrouvée attachée.
    await expect.poll(() => gm.evaluate(() => {
      const saved = /** @type {any} */ (window).__RPG_TEST_WIRE__.savedSnapshot;
      return saved ? JSON.parse(saved).campaign.templates.filter((/** @type {any} */ t) => t.attachedTo).length : 0;
    })).toBe(2);
    const sauve = await gm.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.savedSnapshot);
    await gm.addInitScript((json) => { /** @type {any} */ (window).__RPG_TEST_WIRE__.snapshot = JSON.parse(json); }, sauve);
    await gm.reload();
    await waitForApp(gm);
    expect(Object.values(await gabarits(gm)).map((t) => t.attachedTo).sort()).toEqual([null, 'pj', 'pnj-cache']);

    // Réserve (geste MJ) : la zone du pion part, sur les deux écrans ; le cercle fixe reste.
    await gm.evaluate(async () => (await import('../js/state/store.js')).setSelection('pj'));
    await gm.evaluate(() => /** @type {HTMLButtonElement} */ (document.querySelector('#btn-reserve-token')).click());
    await expect.poll(async () => Object.values(await gabarits(player)).map((t) => t.attachedTo).sort()).toEqual([null, 'pnj-cache']);
    expect(Object.values(await gabarits(gm)).map((t) => t.attachedTo).sort()).toEqual([null, 'pnj-cache']);

    // Suppression : la zone du pion caché part avec lui, sur les deux écrans.
    await gm.evaluate(async () => (await import('../js/state/store.js')).setSelection('pnj-cache'));
    await gm.evaluate(() => /** @type {HTMLButtonElement} */ (document.querySelector('#btn-delete-token')).click());
    await expect.poll(async () => Object.values(await gabarits(player)).map((t) => t.attachedTo)).toEqual([null]);
    expect(Object.values(await gabarits(gm)).map((t) => t.attachedTo)).toEqual([null]);
  });
});

/**
 * G-7, lot 2 — ténèbres. Observé : les pions que la couche de dessin de la TABLETTE dessine
 * (`ArcaneLayer.render`, `renderedTokenIds`). Le pion « derrière » sort de la zone : s'il
 * disparaît, c'est la vision du Mac qui l'a caché (zone opaque), pas le masquage des pions.
 */
test.describe('G-7 lot 2 — ténèbres', () => {
  const NIVEAU = {
    id: 'lvl-nuit', name: 'Étage nuit', order: 0, imageUrl: 'maps/minimal.webp', videoUrl: null,
    animatedOverlays: [], pxPerCell: 140, widthCells: 14, heightCells: 6,
    grid: { type: /** @type {const} */ ('square'), offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.25, visible: false },
    terrainCost: null, walls: [], portals: [], lights: [], ambient: { level: 1, baked: false },
  };
  /** @param {string} id @param {{a: number, b: number}} cell @param {'pc'|'npc'} kind */
  const pion = (id, cell, kind) => ({
    id, levelId: 'lvl-nuit', cell, sizeCells: 1, kind, imageUrl: '', borderColor: '#000000', label: id,
    hidden: false, visionDim: 0, emitsLight: null, speedCells: 6, playerMovable: kind === 'pc', locked: false,
    elevation: 0, markers: [], hp: null, health: /** @type {const} */ ('unharmed'),
  });
  const snapshot = {
    campaign: {
      schemaVersion: 2, campaignId: 'cmp-nuit', name: 'Campagne nuit', levels: [NIVEAU], links: [],
      tokens: [pion('pj', { a: 1, b: 2 }, 'pc'), pion('ombre', { a: 7, b: 2 }, 'npc'), pion('derriere', { a: 11, b: 2 }, 'npc'), pion('pj2', { a: 8, b: 2 }, 'pc')],
      templates: [{
        id: 'nuage', levelId: 'lvl-nuit', shape: /** @type {const} */ ('circle'), origin: { x: 1050, y: 350 },
        radiusCells: 2, directionDeg: 0, widthCells: 1, color: '#111111', visibleToPlayers: true,
      }],
      settings: {},
    },
    activeLevelId: 'lvl-nuit',
    selectedTokenId: null,
  };
  /** @param {import('@playwright/test').Page} page */
  const dessines = (page) => page.evaluate(async () => {
    const w = /** @type {any} */ (window);
    const mod = await import('../js/render/layers/arcane.js');
    const proto = /** @type {any} */ (mod.ArcaneLayer.prototype);
    if (!proto.__nuit) {
      const render = proto.render;
      proto.__nuit = true;
      proto.render = function (/** @type {any[]} */ ...args) {
        const r = render.apply(this, args);
        w.__NUIT__ = [...r.renderedTokenIds].sort();
        return r;
      };
    }
    w.__RPG_APP__.frameLoop.requestFrame();
    return w.__NUIT__ ?? null;
  });

  test('le MJ rend le nuage total : la table perd le PNJ dedans ET celui derrière, garde le PJ dedans ; « Aucune » les rend', async ({ context }) => {
    const sessionId = `test-g7-nuit-${Date.now()}`;
    const gm = await context.newPage();
    await installBrowserTransport(gm, sessionId, snapshot);
    await gm.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(gm);
    const player = await context.newPage();
    await installBrowserTransport(player, sessionId, snapshot);
    await player.goto(`/player.html?session=${sessionId}`);
    await waitForApp(player);
    await waitForPlayerVision(player);

    await expect.poll(() => dessines(player)).toEqual(['derriere', 'ombre', 'pj', 'pj2']);

    await gm.click('#gm-rail-template-tools');
    await gm.locator('.tpl-obscures[data-template-id="nuage"]').selectOption('total');
    await expect.poll(() => player.evaluate(async () =>
      (await import('../js/state/store.js')).getState().campaign?.templates[0]?.obscures ?? null)).toBe('total');
    // ⭐ « pj2 », dans le nuage et aveugle, reste dessiné (estompé) : les joueurs gardent la main.
    await expect.poll(() => dessines(player)).toEqual(['pj', 'pj2']);

    await gm.locator('.tpl-obscures[data-template-id="nuage"]').selectOption('');
    await expect.poll(() => player.evaluate(async () =>
      (await import('../js/state/store.js')).getState().campaign?.templates[0]?.obscures ?? null)).toBe(null);
    await expect.poll(() => dessines(player)).toEqual(['derriere', 'ombre', 'pj', 'pj2']);
  });
});

/**
 * G-7 lot 2 (contre-vérification) — le nuage d'un porteur caché DEDANS se montre à la table
 * seulement si elle en voit les abords : jamais un cercle qui suit un pion hors de vue.
 */
test.describe('G-7 lot 2 — nuage d’un porteur caché dedans', () => {
  for (const [ambiant, attendu] of /** @type {const} */ ([[1, ['nuage']], [0, []]])) {
    test(`étage ${ambiant ? 'éclairé : nuage montré' : 'noir, PJ sans vision nocturne : nuage tu'}`, async ({ context }) => {
      const NIVEAU = {
        id: 'lvl-n2', name: 'Étage', order: 0, imageUrl: 'maps/minimal.webp', videoUrl: null,
        animatedOverlays: [], pxPerCell: 140, widthCells: 14, heightCells: 6,
        grid: { type: /** @type {const} */ ('square'), offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.25, visible: false },
        terrainCost: null, walls: [], portals: [], lights: [], ambient: { level: ambiant, baked: false },
      };
      /** @param {string} id @param {{a: number, b: number}} cell @param {'pc'|'npc'} kind */
      const pion = (id, cell, kind) => ({
        id, levelId: 'lvl-n2', cell, sizeCells: 1, kind, imageUrl: '', borderColor: '#000000', label: id,
        hidden: false, visionDim: 0, emitsLight: null, speedCells: 6, playerMovable: kind === 'pc', locked: false,
        elevation: 0, markers: [], hp: null, health: /** @type {const} */ ('unharmed'),
      });
      const snapshot = {
        campaign: {
          schemaVersion: 2, campaignId: 'cmp-n2', name: 'C', levels: [NIVEAU], links: [],
          tokens: [pion('pj', { a: 1, b: 2 }, 'pc'), pion('mage', { a: 7, b: 2 }, 'npc')],
          templates: [{
            id: 'nuage', levelId: 'lvl-n2', shape: /** @type {const} */ ('circle'), origin: { x: 10, y: 10 },
            radiusCells: 2, directionDeg: 0, widthCells: 1, color: '#111111', visibleToPlayers: true,
            attachedTo: 'mage', obscures: /** @type {const} */ ('total'),
          }],
          settings: {},
        },
        activeLevelId: 'lvl-n2',
        selectedTokenId: null,
      };
      const sessionId = `test-g7-n2-${ambiant}-${Date.now()}`;
      const gm = await context.newPage();
      await installBrowserTransport(gm, sessionId, snapshot);
      await gm.goto(`/gm.html?session=${sessionId}`);
      await waitForApp(gm);
      const player = await context.newPage();
      await installBrowserTransport(player, sessionId, snapshot);
      await player.goto(`/player.html?session=${sessionId}`);
      await waitForApp(player);
      await waitForPlayerVision(player);
      const dessines = () => player.evaluate(async () => {
        const w = /** @type {any} */ (window);
        const mod = await import('../js/render/layers/templates.js');
        const proto = /** @type {any} */ (mod.TemplatesLayer.prototype);
        if (!proto.__n2) {
          const render = proto.render;
          proto.__n2 = true;
          proto.render = function (/** @type {any[]} */ ...args) {
            w.__N2__ = (args[3] ?? []).map((/** @type {any} */ t) => t.id);
            return render.apply(this, args);
          };
        }
        w.__RPG_APP__.frameLoop.requestFrame();
        return w.__N2__ ?? null;
      });
      await expect.poll(dessines).toEqual(attendu);
    });
  }
});

/**
 * G-7 lot 3 — auras déclarées par l'outil MJ (contrat §10.2). Le message arrive par le vrai
 * BroadcastChannel de la page MJ ; on observe la pose que reçoit la couche de dessin sur les DEUX
 * pages (comme le lot 1), et la liste des gabarits du panneau MJ.
 */
test.describe('G-7 lot 3 — auras de l’outil MJ', () => {
  const NIVEAU = {
    id: 'lvl-aura', name: 'Étage auras', order: 0, imageUrl: 'maps/minimal.webp', videoUrl: null,
    animatedOverlays: [], pxPerCell: 140, widthCells: 12, heightCells: 8,
    grid: { type: /** @type {const} */ ('square'), offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.25, visible: false },
    terrainCost: null, walls: [], portals: [], lights: [], ambient: { level: 1, baked: false },
  };
  const snapshot = {
    campaign: {
      schemaVersion: 2, campaignId: 'cmp-aura', name: 'Campagne auras', levels: [NIVEAU], links: [],
      tokens: [{
        id: 'pj', levelId: 'lvl-aura', cell: { a: 2, b: 2 }, sizeCells: 1, kind: 'pc', imageUrl: '', borderColor: '#000000',
        label: 'pj', hidden: false, visionDim: 12, emitsLight: null, speedCells: 6, playerMovable: true, locked: false,
        elevation: 0, markers: [], hp: null, health: /** @type {const} */ ('unharmed'),
        link: { source: /** @type {const} */ ('outil-mj'), ref: 'pj:c1' },
      }],
      templates: [], settings: {},
    },
    activeLevelId: 'lvl-aura',
    selectedTokenId: null,
  };
  /** @param {import('@playwright/test').Page} page */
  const espionner = (page) => page.evaluate(async () => {
    const w = /** @type {any} */ (window);
    const mod = await import('../js/render/layers/templates.js');
    const proto = /** @type {any} */ (mod.TemplatesLayer.prototype);
    if (!proto.__aura) {
      const render = proto.render;
      proto.__aura = true;
      proto.render = function (/** @type {any[]} */ ...args) {
        const [, , level, templates] = args;
        w.__AURA_POSES__ = Object.fromEntries(
          (templates ?? []).filter((/** @type {any} */ t) => t.levelId === level?.id)
            .map((/** @type {any} */ t) => [t.id, { x: Math.round(t.origin.x), y: Math.round(t.origin.y), r: t.radiusCells }])
        );
        return render.apply(this, args);
      };
    }
    w.__RPG_APP__.frameLoop.requestFrame();
  });
  /** @param {import('@playwright/test').Page} page */
  const poses = (page) => page.evaluate(() => {
    /** @type {any} */ (window).__RPG_APP__.frameLoop.requestFrame();
    return /** @type {any} */ (window).__AURA_POSES__ ?? null;
  });
  /** L'outil MJ parle sur le canal de la liaison. @param {import('@playwright/test').Page} page @param {string} type @param {any} payload */
  const dire = (page, type, payload) => page.evaluate(([t, p]) => {
    const channel = new BroadcastChannel('wfrp-map-link');
    channel.postMessage({ v: 3, type: t, seq: 1, at: Date.now(), from: 'outil-mj', payload: p });
    channel.close();
  }, /** @type {const} */ ([type, payload]));

  test('une aura reçue par le canal se dessine chez le MJ et à la tablette, suit le pion, se nomme dans la liste, disparaît à la fin', async ({ context }) => {
    const sessionId = `test-g7-aura-${Date.now()}`;
    const gm = await context.newPage();
    await installBrowserTransport(gm, sessionId, snapshot);
    await gm.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(gm);
    const player = await context.newPage();
    await installBrowserTransport(player, sessionId, snapshot);
    await player.goto(`/player.html?session=${sessionId}`);
    await waitForApp(player);
    await waitForPlayerVision(player);
    await espionner(gm);
    await espionner(player);

    await dire(gm, 'mj.aura', { auraId: 'a1', ref: 'pj:c1', label: 'Silence de Morrslieb', radiusCells: 3, kind: 'zone' });
    // Centre de la case (2,2) : (350, 350).
    await expect.poll(() => poses(gm).then((p) => p?.['aura:a1'])).toEqual({ x: 350, y: 350, r: 3 });
    await expect.poll(() => poses(player).then((p) => p?.['aura:a1'])).toEqual({ x: 350, y: 350, r: 3 });

    // Le MJ déplace le pion en (5,4) : l'aura le suit sur les deux écrans.
    await gm.evaluate(() => {
      /** @type {any} */ (window).__RPG_APP__.pointerInput.onIntention({
        type: 'dragToken', phase: 'end', tokenId: 'pj', mapPos: { x: 770, y: 630 }, screenPos: { x: 0, y: 0 },
      });
    });
    await expect.poll(() => poses(gm).then((p) => p?.['aura:a1'])).toEqual({ x: 770, y: 630, r: 3 });
    await expect.poll(() => poses(player).then((p) => p?.['aura:a1'])).toEqual({ x: 770, y: 630, r: 3 });

    // Liste du panneau MJ : le nom de l'aura au lieu de « Cercle ».
    await gm.click('#gm-rail-template-tools');
    const ligne = gm.locator('.tpl-row[data-template-id="aura:a1"] .gm-reserve-text');
    await expect(ligne).toContainText('Silence de Morrslieb');
    await expect(ligne).not.toContainText('Cercle');

    // Fin : le cercle quitte les deux écrans.
    await dire(gm, 'mj.auraEnd', { auraId: 'a1' });
    await expect.poll(() => poses(gm).then((p) => Object.keys(p ?? {}))).toEqual([]);
    await expect.poll(() => poses(player).then((p) => Object.keys(p ?? {}))).toEqual([]);
    await expect(gm.locator('.tpl-row[data-template-id="aura:a1"]')).toHaveCount(0);
  });
});
