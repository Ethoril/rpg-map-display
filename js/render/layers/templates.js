// @ts-check

import { CONE_ANGLE_DEG } from '../../core/constants.js';
import { sweep } from '../../vision/sweep.js';
import { getTemplateHandleRadiusMap } from '../../input/templateHit.js';
import { tokenPosition } from './tokens.js';

/**
 * Centre de l'emprise DESSINÉE d'un pion, en pixels carte : celui du disque que `TokensLayer`
 * trace (`cellBounds` sur la position animée), pour que la zone et le pion ne puissent pas
 * diverger d'un demi-pas, en grille hexagonale comprise.
 *
 * @param {import('../../core/types.js').Token} token
 * @param {import('../../grid/GridAdapter.js').GridAdapter} grid Grille de l'étage du pion
 * @param {number} now
 * @param {(steps: number) => number} [stepMs] pas de marche de l'écran (`tokenPosition`)
 * @returns {import('../../core/types.js').MapPoint}
 */
export function attachedTemplateOrigin(token, grid, now, stepMs) {
  const position = tokenPosition(token, now, stepMs);
  const bounds = grid.cellBounds(position, Math.max(1, token.sizeCells || 1));
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
}

/**
 * Zones attachées (G-7, lot 1) : remplace chaque gabarit qui porte `attachedTo` par sa pose
 * calculée — étage et centre du pion porteur. ⭐ Rien n'est publié quand le pion bouge : chaque
 * poste recentre la zone au rendu, à partir du `token.move` que tout le monde a déjà reçu.
 *
 * Un gabarit attaché est **omis** :
 * - si son pion n'est pas sur le plateau (rangé en réserve par une fusion de monture, ou pas encore
 *   reçu) — la zone n'a d'autre position que la sienne, elle n'en invente pas ;
 * - si `isTokenShown` refuse le pion — la vue joueurs n'a pas à montrer la zone d'un pion caché ou
 *   hors de vue : un cercle qui flotte autour de rien trahirait sa position.
 *
 * Un gabarit sans `attachedTo` (toutes les données d'avant G-7) est rendu tel quel, même objet.
 *
 * ⚠ `grid` est celle de l'étage affiché : le centre d'un pion d'un autre étage est faux, mais ce
 * gabarit porte alors l'étage de son pion, et aucune couche ne le dessine hors de cet étage.
 *
 * @param {import('../../core/types.js').Template[]} templates
 * @param {import('../../core/types.js').Token[]} tokens Pions du plateau (`campaign.tokens`)
 * @param {import('../../grid/GridAdapter.js').GridAdapter} grid
 * @param {number} now
 * @param {(token: import('../../core/types.js').Token, template: import('../../core/types.js').Template) => boolean} [isTokenShown]
 *   Reçoit aussi le gabarit : une zone de ténèbres se montre même quand son porteur est caché dedans.
 * @param {(steps: number) => number} [stepMs] pas de marche de l'écran : la zone suit le pion au même pas
 * @returns {import('../../core/types.js').Template[]}
 */
export function resolveAttachedTemplates(templates, tokens, grid, now, isTokenShown, stepMs) {
  if (!Array.isArray(templates) || !templates.some((t) => t?.attachedTo)) return templates;
  /** @type {import('../../core/types.js').Template[]} */
  const resolved = [];
  for (const template of templates) {
    if (!template?.attachedTo) {
      resolved.push(template);
      continue;
    }
    const token = (tokens ?? []).find((t) => t.id === template.attachedTo);
    if (!token?.cell) continue;
    if (isTokenShown && !isTokenShown(token, template)) continue;
    resolved.push({ ...template, levelId: token.levelId, origin: attachedTemplateOrigin(token, grid, now, stepMs) });
  }
  return resolved;
}

/**
 * @typedef {{ id: string, mode: 'partial'|'total', porteur: string|null, center: import('../../core/types.js').MapPoint, radiusPx: number }} ObscuringZone
 */

/**
 * Ténèbres (G-7, lot 2) : les cercles qui portent `obscures` sur l'étage `levelId`, en pixels carte.
 * Une zone attachée prend le centre de la case FINALE de son pion (pas la position animée) : la
 * vision du Mac et le masquage des pions jugent l'état arrêté, comme le reste de la vision.
 * Un gabarit sans `obscures` (toutes les données d'avant le lot 2) n'est jamais une zone de ténèbres ;
 * ni un cône ni une ligne (choix du mainteneur du 07/12/2026 : le cercle seul).
 *
 * @param {import('../../core/types.js').Template[]|null|undefined} templates
 * @param {import('../../core/types.js').Token[]|null|undefined} tokens
 * @param {import('../../grid/GridAdapter.js').GridAdapter} grid Grille de l'étage `levelId`
 * @param {string} levelId
 * @returns {ObscuringZone[]}
 */
export function obscuringZones(templates, tokens, grid, levelId) {
  /** @type {ObscuringZone[]} */
  const zones = [];
  if (!Array.isArray(templates) || !grid) return zones;
  /** @type {number|null} */
  let cellPx = null;
  for (const template of templates) {
    if (!template || template.shape !== 'circle') continue;
    if (template.obscures !== 'partial' && template.obscures !== 'total') continue;
    // ⛔ Une zone que la table ne voit pas ne cache rien à la table (rien dans le dos de personne),
    // et celle d'un pion caché par le MJ non plus : la découpe ronde trahirait sa position.
    if (!template.visibleToPlayers) continue;
    /** @type {import('../../core/types.js').MapPoint|null} */
    let center = null;
    if (template.attachedTo) {
      const token = (tokens ?? []).find((t) => t.id === template.attachedTo);
      if (!token?.cell || token.levelId !== levelId || token.hidden) continue;
      const bounds = grid.cellBounds({ cellX: token.cell.a, cellY: token.cell.b }, Math.max(1, token.sizeCells || 1));
      center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    } else {
      if (template.levelId !== levelId || !template.origin) continue;
      center = { x: template.origin.x, y: template.origin.y };
    }
    if (cellPx === null) {
      // Même échelle que le cercle dessiné par `TemplatesLayer.render`.
      const p0 = grid.mapFromGeometryPoint({ cellX: 0, cellY: 0 });
      const p1 = grid.mapFromGeometryPoint({ cellX: 1, cellY: 0 });
      cellPx = Math.abs(p1.x - p0.x);
    }
    zones.push({ id: template.id, mode: template.obscures, porteur: template.attachedTo || null, center, radiusPx: (template.radiusCells || 1) * cellPx });
  }
  return zones;
}

/**
 * Cases qui bordent une zone de ténèbres, juste à l'extérieur du cercle (trois quarts de case au-delà) : la
 * tablette montre le nuage d'un porteur caché dedans seulement si elle voit une de ces cases — on
 * voit le nuage quand on en voit les abords, jamais un cercle qui suit un pion hors de vue.
 * @param {ObscuringZone} zone
 * @param {import('../../grid/GridAdapter.js').GridAdapter} grid
 * @returns {import('../../core/types.js').Cell[]}
 */
export function obscuringZoneRim(zone, grid) {
  const p0 = grid.mapFromGeometryPoint({ cellX: 0, cellY: 0 });
  const p1 = grid.mapFromGeometryPoint({ cellX: 1, cellY: 0 });
  const r = zone.radiusPx + (3 * Math.abs(p1.x - p0.x)) / 4;
  const n = Math.max(16, Math.ceil((2 * Math.PI * r) / Math.max(1, Math.abs(p1.x - p0.x))));
  /** @type {Map<string, import('../../core/types.js').Cell>} */
  const cases = new Map();
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    const cell = grid.cellFromPoint({ x: zone.center.x + r * Math.cos(a), y: zone.center.y + r * Math.sin(a) });
    if (!cell) continue;
    // Une case dont le centre est dans le cercle est DEDANS (même règle que `tokenObscurity`).
    const centre = grid.cellCenter(cell);
    if (Math.hypot(centre.x - zone.center.x, centre.y - zone.center.y) <= zone.radiusPx + 1e-6) continue;
    cases.set(`${cell.a},${cell.b}`, cell);
  }
  return [...cases.values()];
}

/**
 * Le pion est-il **entièrement** dans des ténèbres (choix du mainteneur du 07/12/2026 : toutes les
 * cases de son emprise, centre de case dans un cercle) ? `total` si toutes ses cases sont dans une
 * zone totale, `partial` si toutes sont dans une zone de ténèbres quelconque, `null` sinon — un pion
 * qui dépasse du nuage reste vu.
 *
 * @param {import('../../core/types.js').Token} token
 * @param {ObscuringZone[]} zones Zones de l'étage du pion
 * @param {import('../../grid/GridAdapter.js').GridAdapter} grid
 * @returns {'partial'|'total'|null}
 */
export function tokenObscurity(token, zones, grid) {
  if (!token?.cell || !Array.isArray(zones) || zones.length === 0) return null;
  const centres = grid.cellsOccupied(token.cell, token.sizeCells || 1).map((c) => grid.cellCenter(c));
  /** @param {ObscuringZone} z @param {import('../../core/types.js').MapPoint} p */
  const dedans = (z, p) => Math.hypot(p.x - z.center.x, p.y - z.center.y) <= z.radiusPx + 1e-6;
  const totales = zones.filter((z) => z.mode === 'total');
  if (totales.length > 0 && centres.every((p) => totales.some((z) => dedans(z, p)))) return 'total';
  if (centres.every((p) => zones.some((z) => dedans(z, p)))) return 'partial';
  return null;
}

/**
 * Extrait les segments d'obstacles (murs et portails fermés/verrouillés) en pixels carte.
 *
 * @param {import('../../core/types.js').Level} level
 * @param {import('../../grid/GridAdapter.js').GridAdapter} grid
 * @returns {import('../../core/types.js').Segment[]}
 */
function getLevelObstacleSegments(level, grid) {
  if (!level || !grid) return [];
  /** @type {import('../../core/types.js').Segment[]} */
  const segments = [];

  /** @param {any} pt */
  const toCellPoint = (pt) => ({
    cellX: typeof pt.cellX === 'number' ? pt.cellX : (pt.a ?? 0),
    cellY: typeof pt.cellY === 'number' ? pt.cellY : (pt.b ?? 0),
  });

  if (Array.isArray(level.walls)) {
    for (const poly of level.walls) {
      if (!Array.isArray(poly) || poly.length < 2) continue;
      for (let i = 0; i < poly.length - 1; i++) {
        const p1 = poly[i];
        const p2 = poly[i + 1];
        if (p1 && p2) {
          segments.push({
            p1: grid.mapFromGeometryPoint(toCellPoint(p1)),
            p2: grid.mapFromGeometryPoint(toCellPoint(p2)),
          });
        }
      }
    }
  }

  if (Array.isArray(level.portals)) {
    for (const portal of level.portals) {
      if (portal) {
        const isOpen = typeof portal.state === 'string' ? portal.state === 'open' : portal.closed === false;
        if (!isOpen) {
          segments.push({
            p1: grid.mapFromGeometryPoint(toCellPoint(portal.a)),
            p2: grid.mapFromGeometryPoint(toCellPoint(portal.b)),
          });
        }
      }
    }
  }

  return segments;
}

/**
 * Habillage des zones côté joueurs. `opening` : part du rayon déjà ouverte, de 0 à 1. `circle` peint un
 * cercle centré sur l'origine du gabarit, dans la découpe des murs.
 *
 * @typedef {{
 *   opening: (template: import('../../core/types.js').Template) => number,
 *   circle: (ctx: CanvasRenderingContext2D, template: import('../../core/types.js').Template, radiusPx: number, cellPx: number) => void,
 * }} ZoneStyle
 */

/**
 * Couche d'affichage des gabarits de zone d'effet (L-10).
 * Rendu continu de la forme réelle (cercle, cône) découpée par les murs via sweep.
 */
export class TemplatesLayer {
  /**
   * ⛔ Audit du 22/09, G3 : chaque image reconstruisait tous les segments d'obstacles et relançait
   * un sweep par gabarit, pan compris — alors que les autres couches l'évitent par signature. Les
   * segments se mettent en cache par ÉTAGE (objet gelé, remplacé par le store à chaque mutation :
   * son identité suffit comme clé), et chaque polygone par pose de gabarit sur ces segments.
   *
   * @param {{ sweep?: typeof sweep }} [options] `sweep` injectable, pour que les tests comptent les
   *   balayages réels.
   */
  constructor(options = {}) {
    this._sweep = options.sweep ?? sweep;
    /** @type {WeakMap<object, import('../../core/types.js').Segment[]>} */
    this._segmentsParEtage = new WeakMap();
    /** @type {import('../../core/types.js').Segment[]|null} */
    this._segmentsDuCache = null;
    /** @type {Map<string, import('../../core/types.js').MapPoint[]>} */
    this._polygones = new Map();
  }

  /**
   * Redessine seulement la poignée sélectionnée au-dessus des pions, sans relever les formes.
   * L'appelant place cette méthode après la couche des pions et avant le brouillard.
   *
   * @param {CanvasRenderingContext2D} ctx
   * @param {import('../../grid/GridAdapter.js').GridAdapter} grid
   * @param {import('../../core/types.js').Level} level
   * @param {import('../../core/types.js').Template[]} templates
   * @param {string|null} selectedTemplateId
   * @param {number} [cameraZoom]
   * @returns {boolean} true si une poignée a été dessinée
   */
  renderSelectedHandle(ctx, grid, level, templates, selectedTemplateId, cameraZoom) {
    if (!ctx || !grid || !level || !selectedTemplateId || !Array.isArray(templates)) return false;
    const template = templates.find((item) => item?.id === selectedTemplateId && item.levelId === level.id);
    if (!template?.origin || typeof template.origin.x !== 'number' || typeof template.origin.y !== 'number') return false;

    const p0 = grid.mapFromGeometryPoint({ cellX: 0, cellY: 0 });
    const p1 = grid.mapFromGeometryPoint({ cellX: 1, cellY: 0 });
    const cellPx = Math.abs(p1.x - p0.x);
    const radiusPx = (template.radiusCells || 1) * cellPx;
    const transform = ctx.getTransform ? ctx.getTransform() : null;
    const zoom = cameraZoom && cameraZoom > 0
      ? cameraZoom
      : transform ? Math.hypot(transform.a, transform.b) || 1 : 1;
    const handleRadiusMap = getTemplateHandleRadiusMap(radiusPx, zoom);
    const { x, y } = template.origin;

    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, handleRadiusMap, 0, 2 * Math.PI);
    ctx.fillStyle = template.color || '#ef4444';
    ctx.globalAlpha = 0.9;
    ctx.fill();
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 4 / zoom;
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2 / zoom;
    ctx.stroke();
    ctx.restore();
    return true;
  }

  /**
   * Rendu des gabarits.
   *
   * @param {CanvasRenderingContext2D} ctx Contexte Canvas 2D
   * @param {import('../../grid/GridAdapter.js').GridAdapter} grid Adaptateur de grille
   * @param {import('../../core/types.js').Level} level Étage courant
   * @param {import('../../core/types.js').Template[]} templates Liste des gabarits de campagne
   * @param {boolean} [isPlayerView=false] true si rendu côté vue joueurs
   * @param {number} [cameraZoom] Zoom de la CAMÉRA — celui que reçoit le hit-test
   *   (`findHitTemplate`). ⛔ Pas le zoom du contexte (audit du 22/09, E6) : `ctx.getTransform()`
   *   inclut la résolution de la scène (jusqu'à 1,5 sur la tablette), et la poignée se dessinait
   *   1,5 fois plus petite que la zone qui réagit au doigt.
   * @param {ZoneStyle|null} [style] Habillage de la vue joueurs (rendu Arcane) ; absent, rendu d'origine
   * @returns {number} Nombre de gabarits rendus
   */
  render(ctx, grid, level, templates, isPlayerView = false, cameraZoom, style = null) {
    if (!ctx || !grid || !level || !Array.isArray(templates) || templates.length === 0) {
      return 0;
    }

    const levelTemplates = templates.filter((t) => t && t.levelId === level.id);
    if (levelTemplates.length === 0) return 0;

    const visibleTemplates = isPlayerView
      ? levelTemplates.filter((t) => t.visibleToPlayers === true)
      : levelTemplates;

    if (visibleTemplates.length === 0) return 0;

    const transform = ctx.getTransform ? ctx.getTransform() : null;
    const zoom =
      cameraZoom && cameraZoom > 0
        ? cameraZoom
        : transform
          ? Math.hypot(transform.a, transform.b) || 1
          : 1;
    let segments = this._segmentsParEtage.get(level);
    if (!segments) {
      segments = getLevelObstacleSegments(level, grid);
      this._segmentsParEtage.set(level, segments);
    }
    if (segments !== this._segmentsDuCache) {
      // Autre étage, ou étage muté : les polygones calculés sur les anciens segments sont caducs.
      this._segmentsDuCache = segments;
      this._polygones.clear();
    }
    /** @type {Set<string>} */
    const clesVues = new Set();
    const p0 = grid.mapFromGeometryPoint({ cellX: 0, cellY: 0 });
    const p1 = grid.mapFromGeometryPoint({ cellX: 1, cellY: 0 });
    const cellPx = Math.abs(p1.x - p0.x);

    ctx.save();
    let renderedCount = 0;

    for (const template of visibleTemplates) {
      if (!template.origin || typeof template.origin.x !== 'number' || typeof template.origin.y !== 'number') {
        continue;
      }

      const origin = template.origin;
      const fullRadiusPx = (template.radiusCells || 1) * cellPx;
      const radiusPx = fullRadiusPx * (style ? style.opening(template) : 1);
      const color = template.color || '#ef4444';
      const shape = template.shape || 'circle';
      // Absence de `widthCells` = 1 : les gabarits d'avant UX-06 ne le portent pas.
      const halfWidthPx = (Math.max(1, template.widthCells ?? 1) * cellPx) / 2;

      ctx.save();

      // 1. Découpe par le polygone de sweep s'il y a des murs/obstacles
      //
      // ⚠ Le sweep est un disque autour de l'origine, donc son rayon doit couvrir le point le
      // plus ÉLOIGNÉ que la forme peut atteindre — sinon il rogne la forme là où aucun mur ne
      // l'arrête. Pour une ligne, ce point est un coin du rectangle, à `hypot(longueur, demi-
      // largeur)` : une ligne de 4 cases sur 3 de large perdrait ses deux coins avant. Élargir
      // le disque ne fait rien fuir, c'est la forme tracée ensuite qui borne la peinture.
      const sweepRadiusPx = shape === 'line' ? Math.hypot(fullRadiusPx, halfWidthPx) : fullRadiusPx;
      const cle = `${template.id}|${origin.x},${origin.y}|${sweepRadiusPx}`;
      clesVues.add(cle);
      let sweepPoly = this._polygones.get(cle);
      if (!sweepPoly) {
        sweepPoly = this._sweep(origin, segments, sweepRadiusPx);
        this._polygones.set(cle, sweepPoly);
      }
      if (sweepPoly && sweepPoly.length >= 3) {
        ctx.beginPath();
        ctx.moveTo(sweepPoly[0].x, sweepPoly[0].y);
        for (let i = 1; i < sweepPoly.length; i++) {
          ctx.lineTo(sweepPoly[i].x, sweepPoly[i].y);
        }
        ctx.closePath();
        ctx.clip();
      }

      // 2. Tracé de la forme réelle exacte dans la zone découpée
      ctx.beginPath();
      if (shape === 'circle') {
        ctx.arc(origin.x, origin.y, radiusPx, 0, 2 * Math.PI);
      } else if (shape === 'cone') {
        const dirRad = ((template.directionDeg || 0) * Math.PI) / 180;
        const halfRad = ((CONE_ANGLE_DEG / 2) * Math.PI) / 180;
        ctx.moveTo(origin.x, origin.y);
        ctx.arc(origin.x, origin.y, radiusPx, dirRad - halfRad, dirRad + halfRad);
        ctx.closePath();
      } else if (shape === 'line') {
        // Rectangle partant de l'origine, de `radiusCells` cases de long dans la direction, et
        // de `widthCells` cases de large **centrées sur l'axe** : un mur de feu tracé depuis un
        // pion doit s'étendre autant de part et d'autre de la ligne de tir, sinon la forme
        // dépend du sens dans lequel on l'a fait pivoter.
        const dirRad = ((template.directionDeg || 0) * Math.PI) / 180;
        const ux = Math.cos(dirRad);
        const uy = Math.sin(dirRad);
        // Normale à l'axe, dans le même repère carte (y vers le bas).
        const nx = -uy;
        const ny = ux;
        const ax = origin.x + nx * halfWidthPx;
        const ay = origin.y + ny * halfWidthPx;
        const bx = origin.x - nx * halfWidthPx;
        const by = origin.y - ny * halfWidthPx;
        ctx.moveTo(ax, ay);
        ctx.lineTo(ax + ux * radiusPx, ay + uy * radiusPx);
        ctx.lineTo(bx + ux * radiusPx, by + uy * radiusPx);
        ctx.lineTo(bx, by);
        ctx.closePath();
      }

      if (style && shape === 'circle') {
        style.circle(ctx, template, radiusPx, cellPx);
      } else {
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.35;
        ctx.fill();

        ctx.lineWidth = 2 / zoom;
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.85;
        ctx.stroke();
      }

      ctx.restore();

      // 3. Poignée de pointe (cône) ou de centre (cercle) en pixels écran divisés par le zoom
      const handleRadiusMap = getTemplateHandleRadiusMap(fullRadiusPx, zoom);
      ctx.save();
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, handleRadiusMap, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.7;
      ctx.fill();
      ctx.lineWidth = 1.5 / zoom;
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.9;
      ctx.stroke();
      ctx.restore();

      renderedCount++;
    }

    ctx.restore();
    // Borné au nombre de gabarits : une pose qu'aucun gabarit n'occupe plus est oubliée.
    for (const cle of this._polygones.keys()) {
      if (!clesVues.has(cle)) this._polygones.delete(cle);
    }
    return renderedCount;
  }
}
