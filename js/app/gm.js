// @ts-check

import { initStage, renderLayerStack } from '../render/stage.js';
import { Camera } from '../render/camera.js';
import { FrameLoop } from '../render/frame.js';
import {
  BackgroundLayer,
  decodedImageMemory,
  drawImageAligned,
  isPointInCutoutImage,
  stackImageRequests,
} from '../render/layers/background.js';
import { VideoBackdrop } from '../render/videoBackdrop.js';
import { GridLayer } from '../render/layers/gridLayer.js';
import { LightLayer } from '../render/layers/light.js';
import { MoveZoneLayer } from '../render/layers/moveZone.js';
import { MovePlanLayer } from '../render/layers/movePlan.js';
import { TokensLayer } from '../render/layers/tokens.js';
import { FogLayer, buildVisionSignature, visionSweeps } from '../render/layers/fogLayer.js';
import { PortalsLayer } from '../render/layers/portals.js';
import { LinksLayer } from '../render/layers/links.js';
import { LightMarkersLayer } from '../render/layers/lightMarkers.js';
import { WallsLayer } from '../render/layers/walls.js';
import { DrawingsLayer } from '../render/layers/drawings.js';
import { findHitDrawing } from '../input/drawingHit.js';
import { simplifyStroke } from '../core/drawing.js';
import { TemplatesLayer, resolveAttachedTemplates, attachedTemplateOrigin, obscuringZones } from '../render/layers/templates.js';
import { PingsLayer } from '../render/layers/pings.js';
import { FxLayer, prefersReducedMotion } from '../render/layers/fx.js';
import { MeasureLayer } from '../render/layers/measure.js';
import { EngagementsLayer } from '../render/layers/engagements.js';

import { PointerInput } from '../input/pointer.js';
import { findHitPortal } from '../input/portalHit.js';
import { findHitTemplate, findSelectedTemplateHandle, templateDragPose, withTemplatePreview } from '../input/templateHit.js';
import { findHitToken, exactTokenAtCell } from '../input/tokenHit.js';
import { findHitLight } from '../input/lightHit.js';
import { FrameProbe } from '../render/probe.js';
import { gridFor } from '../grid/index.js';
import { extractBlockedSegments } from '../import/blockedEdges.js';
import {
  GM_SESSION_STORAGE_KEY,
  VISION_MAX_RANGE_CELLS,
  SESSION_EVICT_GM_EVENT,
  VISION_REQUEST_EVENT,
  LIGHT_DEFAULT,
  STACK_BELOW_DESATURATION_ALPHA,
  STACK_BELOW_VEIL_ALPHA,
} from '../core/constants.js';

import { createGMPanel } from '../ui/gm/panel.js';
import { snapWallVertex, findWallAt } from '../ui/gm/wallEditor.js';
import { ExploredFog, getOrExtractMaskAlpha, isCellVisibleInMask } from '../vision/fog.js';

import {
  createNetworkStatus,
  connectSession,
  createSessionCode,
  normalizeSessionId,
  showEvictionOverlay,
  withDeadline,
  attendreConnexion,
  createSnapshotSaver,
  CONNEXION_DEADLINE_MS,
  CLE_REPRISE_HORS_LIGNE,
  creerResolveurDePage,
} from './session.js';
import { applyNetworkEvent, createSnapshotPayload } from './networkEvents.js';
import { MovePlanningController, walkLimitFor, bondZoneForDisplay, ranStartResolver } from './movePlanning.js';
import { movePlanPreview } from '../state/movePlan.js';
import { cellKey } from '../core/cellKey.js';
import { isVisionSource, createToken, resolveLevelStack, overlayImageUrlFor, roofImageUrlFor, roofMaskUrlFor, stackUnderRoofs } from '../core/schema.js';
import { startMjLink, MJ_LINK_PING_MS } from './mjLink.js';
import { turnSelectPayload } from './turnOrder.js';
import * as store from '../state/store.js';
import { getPresenceList, listOtherGmClients, subscribePresence } from '../state/presence.js';

/** @typedef {import('../transport/Transport.js').Transport} Transport */
/** @typedef {import('../core/types.js').MapPoint} MapPoint */

function defaultGmSessionId() {
  const existing = sessionStorage.getItem(GM_SESSION_STORAGE_KEY);
  if (existing) return existing;
  // Un UUID était illisible et intypable : le MJ doit dicter ce code, ou le recopier à la
  // main sur la tablette, en n'ayant aucun moyen de le copier-coller d'un appareil à
  // l'autre. Cf. createSessionCode dans app/session.js.
  const created = createSessionCode();
  sessionStorage.setItem(GM_SESSION_STORAGE_KEY, created);
  return created;
}

/**
 * Initialise l'application MJ.
 *
 * @param {Object} [options]
 * @param {HTMLCanvasElement} [options.canvas]
 * @param {HTMLElement} [options.panelContainer]
 * @param {Transport} [options.transport]
 * @param {Record<string, any>} [options.firebaseConfig]
 * @param {string} [options.sessionId]
 * @param {number} [options.connexionDelaiMs] Échéance de la connexion au démarrage (C4) ; les tests la raccourcissent
 */
export async function bootstrapGMApp(options = {}) {
  const canvas =
    options.canvas ||
    /** @type {HTMLCanvasElement|null} */ (document.querySelector('#board')) ||
    document.createElement('canvas');
  const panelContainer =
    options.panelContainer ||
    /** @type {HTMLElement|null} */ (document.querySelector('#gm-panel'));

  const stage = await initStage(canvas);
  const camera = new Camera(stage.width, stage.height);
  /** @type {FrameLoop} */
  let frameLoop;
  const requestRender = () => frameLoop?.requestFrame();

  // Lot L3 (I-6) : jeton des packs externes ajouté AU CHARGEMENT, une fois le transport connu.
  /** @type {(transport: Transport|null) => void} */
  let signalerTransport = () => {};
  /** @type {Promise<Transport|null>} */
  const transportPret = new Promise((ok) => {
    signalerTransport = ok;
  });
  const resoudreUrl = creerResolveurDePage(transportPret);
  const backgroundLayer = new BackgroundLayer({
    invalidate: requestRender,
    resolveUrl: resoudreUrl,
    onError: (url) => {
      const actif = store.getRenderSnapshot().activeLevel;
      if (actif && actif.imageUrl === url && (actif.variants?.length ?? 0) >= 2) {
        gmPanel?.reportLevelMediaStatus(
          'error',
          'Variante indisponible — image précédente conservée'
        );
      }
    },
  });
  const videoBackdrop = new VideoBackdrop({
    resolveUrl: resoudreUrl,
    invalidate: requestRender,
    onWarning: (message) => {
      console.warn(`[fond animé] ${message}`);
      const actif = store.getRenderSnapshot().activeLevel;
      if (actif && actif.videoUrl && (actif.variants?.length ?? 0) >= 2) {
        gmPanel?.reportLevelMediaStatus('warning', 'Fond animé indisponible — repli sur l’affiche');
      }
    },
  });
  videoBackdrop.attach(canvas.parentElement, canvas);
  // J-11 : intérieur du rez-de-chaussée posé sur un habillage « toits » (base de la pile seulement).
  const overlayLayer = new BackgroundLayer({ invalidate: requestRender, resolveUrl: resoudreUrl });
  // J-13 : vue toits de la base et emprise de ses bâtiments, quand la table est à un étage supérieur.
  const roofLayer = new BackgroundLayer({ invalidate: requestRender, resolveUrl: resoudreUrl });
  const roofMaskLayer = new BackgroundLayer({ invalidate: requestRender, resolveUrl: resoudreUrl });

  /**
   * Vrai quand la base de la pile se peint en vue toits (J-13) : la table est au-dessus d'elle,
   * la variante active déclare ses toits, et l'image comme l'emprise sont lisibles. Un toit
   * introuvable (404) rend faux : la pile s'affiche entière, comme avant, sans écran noir.
   *
   * @param {import('../core/types.js').Level[]} stack
   * @returns {boolean}
   */
  function isRoofStack(stack) {
    if (stack.length < 2) return false;
    const base = stack[0];
    const url = roofImageUrlFor(base);
    const mask = roofMaskUrlFor(base);
    if (!url || !mask) return false;
    void roofLayer.load(url, { contextKey: base.id });
    // O3 : l'emprise ne sert qu'au test d'occlusion — son masque se prépare hors fil. Lot 2 :
    // jamais tracée, elle ne garde aucun niveau de pyramide (`maskOnly`).
    void roofMaskLayer.load(mask, { contextKey: base.id, crossOrigin: 'anonymous', alphaMask: true, maskOnly: true });
    return (
      roofLayer.status !== 'error' &&
      roofMaskLayer.status !== 'error' &&
      roofLayer.getReadyImage() !== null &&
      roofMaskLayer.getReadyImage() !== null
    );
  }
  const gridLayer = new GridLayer();
  const lightLayer = new LightLayer();
  const wallsLayer = new WallsLayer();
  const portalsLayer = new PortalsLayer();
  const linksLayer = new LinksLayer();
  const lightMarkersLayer = new LightMarkersLayer();
  const moveZoneLayer = new MoveZoneLayer();
  const movePlanLayer = new MovePlanLayer();
  /** @type {(reason:string)=>void} */
  let notifyMoveInvalidation = (_reason) => {};
  /** @type {(error:unknown)=>void} */
  let notifyMovePublicationError = (_error) => {};
  const movePlanning = new MovePlanningController({
    onChange: requestRender,
    onInvalidated: (reason) => notifyMoveInvalidation(reason),
    onPublicationError: (error) => notifyMovePublicationError(error),
  });
  /** @type {import('../core/types.js').Cell|null} */
  let cancelledMoveAt = null;
  const templatesLayer = new TemplatesLayer();
  const drawingsLayer = new DrawingsLayer();
  const pingsLayer = new PingsLayer();
  /** Effets de blessure et de mort (contrat §9) : éphémères, jamais persistés. */
  const fxLayer = new FxLayer();
  const measureLayer = new MeasureLayer();
  /** Traits d'engagement de l'outil MJ (contrat §10) — ⛔ vue MJ seule ; paires fournies par la liaison. */
  const engagementsLayer = new EngagementsLayer();
  let engagementPairs = () => /** @type {[string, string][]} */ ([]);
  /** Participant actif de l'outil MJ (`mj.turn`, contrat §10) — ⛔ vue MJ seule. */
  let activeTurnRef = () => /** @type {string|null} */ (null);
  /**
   * Point d'impact en attente du clic du MJ (contrat §10.1, `mjLink.impact`) — ⛔ vue MJ seule.
   * @type {() => { queryId: string|number, label: string, radiusCells: number, levelId: string }|null}
   */
  let pendingImpact = () => null;
  /** Remet à jour le bandeau du mode « point d'impact » (étage affiché changé). */
  let refreshImpactBanner = () => {};
  let impactTemplateCounter = 0;
  /**
   * Gabarit du point d'impact en cours de visée (contrat §10.1) : posé sur la table, visible des
   * joueurs et déplaçable, mais pas encore validé — aucun `map.impact` n'est parti. `null` hors
   * visée. ⛔ Toute fin de demande qui n'est pas une validation le retire : abandonner un sort ne
   * laisse pas son cercle sur la table.
   * @type {{ queryId: string|number, templateId: string }|null}
   */
  let impactAiming = null;
  /**
   * Case sous le pointeur en mode « point d'impact » (contrat §10.1), pour l'aperçu du cercle.
   * `null` hors du mode ou hors de la carte.
   * @type {import('../core/types.js').Cell|null}
   */
  let impactHoverCell = null;
  /**
   * Cercle d'un point d'impact : forme cercle des gabarits ordinaires, centré sur la case, du rayon
   * demandé. Un rayon 0 (« la case seule ») se dessine en disque inscrit dans la case, le schéma
   * des gabarits refusant un rayon nul.
   * @param {import('../grid/GridAdapter.js').GridAdapter} grid
   * @param {string} levelId @param {import('../core/types.js').Cell} cell @param {number} radiusCells
   */
  const impactCircle = (grid, levelId, cell, radiusCells) => ({
    levelId,
    shape: /** @type {const} */ ('circle'),
    origin: grid.cellCenter(cell),
    radiusCells: radiusCells > 0 ? radiusCells : 0.5,
    directionDeg: 0,
    color: '#ef4444',
  });
  /**
   * Aperçu du cercle sous le pointeur, en mode « point d'impact » sur l'étage de la demande :
   * ⛔ vue MJ seule, jamais dans le store ni publié.
   * @param {import('../grid/GridAdapter.js').GridAdapter} grid @param {string} levelId
   * @returns {import('../core/types.js').Template[]}
   */
  const impactPreview = (grid, levelId) => {
    const query = pendingImpact();
    // Tant que rien n'est posé : une fois le cercle sur la table, c'est LUI que le MJ déplace, et
    // un second cercle sous le pointeur ferait douter de celui que les joueurs voient.
    if (!query || impactAiming || !impactHoverCell || query.levelId !== levelId || gmPanel?.getActiveToolName?.() !== 'impact-pick') return [];
    return [{ ...impactCircle(grid, levelId, impactHoverCell, query.radiusCells), id: 'impact-preview', visibleToPlayers: false }];
  };
  /** Le gabarit en cours de visée, s'il est toujours là. @returns {import('../core/types.js').Template|null} */
  const impactTemplate = () => {
    if (!impactAiming) return null;
    return (store.getCampaign()?.templates ?? []).find((t) => t.id === impactAiming?.templateId) ?? null;
  };
  /**
   * Abandon d'une visée : le cercle quitte la table, chez le MJ comme sur la tablette, par
   * l'événement qui efface un gabarit ordinaire. Sans visée en cours, ne fait rien.
   */
  const removeImpactTemplate = () => {
    const aiming = impactAiming;
    if (!aiming) return;
    impactAiming = null;
    if (!store.removeTemplate(aiming.templateId)) return;
    transport?.publish({ type: 'template.remove', payload: { templateId: aiming.templateId }, at: Date.now(), by: 'gm' });
    requestRender();
  };
  /**
   * Validation de la visée (Entrée, ou « Valider » dans le bandeau) : la case du centre courant du
   * cercle part en `map.impact`, et le gabarit reste sur la table comme tout gabarit.
   * @returns {boolean} true si une réponse est partie
   */
  const validateImpact = () => {
    const query = pendingImpact();
    const template = impactTemplate();
    if (!impactAiming || !query || !template || !mjLink) return false;
    const level = store.getCampaign()?.levels.find((l) => l.id === query.levelId) ?? null;
    const cell = level ? gridFor(level).cellFromPoint(template.origin) : null;
    if (!cell) return false;
    // ⭐ Avant la réponse : `answerImpact` clôt la demande, et le rappel qui l'écoute retirerait le
    // cercle s'il le croyait encore en visée. Un point d'impact validé, lui, reste sur la table.
    impactAiming = null;
    mjLink.answerImpact(cell);
    requestRender();
    return true;
  };
  /** @type {{ levelId: string, start: import('../core/types.js').MapPoint, end: import('../core/types.js').MapPoint|null, distance: number }|null} */
  let currentMeasure = null;
  const tokensLayer = new TokensLayer({ invalidate: requestRender, resolveUrl: resoudreUrl });
  const fogLayer = new FogLayer();
  // Chantier C (Lot 2) : couches par étage pour la pile empilée (évite de casser les caches
  // d'éclairage, de brouillard et de découpes entre étages à chaque image) + un seul canvas
  // hors écran réutilisable à la taille du viewport (budget GPU borné sur Tab S9 FE).
  /** @type {Map<string, BackgroundLayer>} */
  const cutoutBackgroundLayers = new Map();
  /** @type {Map<string, LightLayer>} */
  const stackLightLayers = new Map();
  /** @type {Map<string, FogLayer>} */
  const stackFogLayers = new Map();
  /** @type {HTMLCanvasElement|null} */
  let stackScratchCanvas = null;
  /** @type {CanvasRenderingContext2D|null} */
  let stackScratchCtx = null;

  /** @param {string} levelId */
  function getCutoutLayer(levelId) {
    let layer = cutoutBackgroundLayers.get(levelId);
    if (!layer) {
      layer = new BackgroundLayer({
        invalidate: requestRender,
        resolveUrl: resoudreUrl,
        onError: (url) => {
          const actif = store.getRenderSnapshot().activeLevel;
          if (actif && actif.id === levelId && actif.cutoutImageUrl === url && (actif.variants?.length ?? 0) >= 2) {
            gmPanel?.reportLevelMediaStatus(
              'warning',
              'Découpe d’étage indisponible — affichage plein cadre'
            );
          }
        },
      });
      cutoutBackgroundLayers.set(levelId, layer);
    }
    return layer;
  }

  function clearAllBackgroundFailures() {
    backgroundLayer.clearFailures();
    overlayLayer.clearFailures();
    roofLayer.clearFailures();
    roofMaskLayer.clearFailures();
    tokensLayer.clearFailures();
    for (const layer of cutoutBackgroundLayers.values()) {
      layer.clearFailures();
    }
  }

  /** @param {string} levelId @param {boolean} isTop */
  function getLightLayerForFloor(levelId, isTop) {
    if (isTop) return lightLayer;
    let layer = stackLightLayers.get(levelId);
    if (!layer) {
      layer = new LightLayer();
      stackLightLayers.set(levelId, layer);
    }
    return layer;
  }

  /** @param {string} levelId @param {boolean} isTop */
  function getFogLayerForFloor(levelId, isTop) {
    if (isTop) return fogLayer;
    let layer = stackFogLayers.get(levelId);
    if (!layer) {
      layer = new FogLayer();
      stackFogLayers.set(levelId, layer);
    }
    return layer;
  }

  function ensureStackScratch() {
    if (typeof document === 'undefined') return null;
    const w = Math.max(1, stage.canvas.width);
    const h = Math.max(1, stage.canvas.height);
    if (!stackScratchCanvas) {
      stackScratchCanvas = document.createElement('canvas');
      stackScratchCanvas.width = w;
      stackScratchCanvas.height = h;
      stackScratchCtx = stackScratchCanvas.getContext('2d');
    } else if (stackScratchCanvas.width !== w || stackScratchCanvas.height !== h) {
      stackScratchCanvas.width = w;
      stackScratchCanvas.height = h;
      stackScratchCtx = stackScratchCanvas.getContext('2d');
    }
    return stackScratchCanvas && stackScratchCtx
      ? { canvas: stackScratchCanvas, ctx: stackScratchCtx }
      : null;
  }

  /**
   * Résout la pile d'étages effectivement empilée pour l'étage actif (Chantier C / Lot 2).
   * Repli automatique sur `[activeLevel]` si une variante vidéo opaque joue sur l'étage actif
   * ou si une découpe supérieure est en erreur définitive sans image retenue.
   *
   * @param {import('../core/types.js').Campaign|null|undefined} campaign
   * @param {import('../core/types.js').Level|null|undefined} activeLevel
   * @returns {import('../core/types.js').Level[]}
   */
  function getEffectiveStack(campaign, activeLevel) {
    if (!campaign || !activeLevel) return [];
    const resolved = resolveLevelStack(campaign, activeLevel.id);
    if (resolved.length <= 1) return resolved;
    if (activeLevel.videoUrl) return [activeLevel];
    for (let i = 1; i < resolved.length; i++) {
      const layer = cutoutBackgroundLayers.get(resolved[i].id);
      if (
        layer &&
        layer.currentUrl === resolved[i].cutoutImageUrl &&
        layer.status === 'error' &&
        !layer.getReadyImage()
      ) {
        return [activeLevel];
      }
    }
    // J-13 : au-dessus de la base, les étages intermédiaires disparaissent sous leurs toits.
    return isRoofStack(resolved) ? stackUnderRoofs(resolved) : resolved;
  }

  /**
   * Teste si `mapPos` est recouvert par un pixel opaque d'une découpe d'étage supérieur (D6-B).
   *
   * @param {number} floorIndex
   * @param {MapPoint} mapPos
   * @param {import('../core/types.js').Level[]} stack
   * @param {{ width: number, height: number }} mapExtent
   * @returns {boolean}
   */
  function isPointOccludedAbove(floorIndex, mapPos, stack, mapExtent) {
    // J-13 : sous un toit de la base, un pion est caché et ne se saisit pas.
    if (floorIndex === 0 && isRoofStack(stack)) {
      const emprise = roofMaskLayer.getReadyImage();
      if (emprise && isPointInCutoutImage(emprise, mapPos, mapExtent.width, mapExtent.height)) return true;
    }
    for (let u = floorIndex + 1; u < stack.length; u++) {
      const cutoutImg = cutoutBackgroundLayers.get(stack[u].id)?.getReadyImage() ?? null;
      if (cutoutImg && isPointInCutoutImage(cutoutImg, mapPos, mapExtent.width, mapExtent.height)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Segments de murs qui touchent la découpe d'un étage empilé (J-14) : un segment est gardé si
   * un point pris de part et d'autre de son milieu (un quart de case) est sur la découpe — un mur
   * de bord d'étage reste donc tracé. Les polylignes sont rendues segment par segment.
   *
   * @param {import('../core/types.js').CellPoint[][]} walls
   * @param {import('../grid/GridAdapter.js').GridAdapter} grid
   * @param {HTMLImageElement} cutout
   * @param {{ width: number, height: number }} extent
   * @returns {import('../core/types.js').CellPoint[][]}
   */
  function wallsOnCutout(walls, grid, cutout, extent) {
    /** @type {import('../core/types.js').CellPoint[][]} */
    const kept = [];
    for (const wall of walls) {
      for (let i = 0; i + 1 < wall.length; i++) {
        const p = wall[i];
        const q = wall[i + 1];
        const dx = q.cellX - p.cellX;
        const dy = q.cellY - p.cellY;
        const len = Math.hypot(dx, dy) || 1;
        const mx = (p.cellX + q.cellX) / 2;
        const my = (p.cellY + q.cellY) / 2;
        const nx = (-dy / len) * 0.25;
        const ny = (dx / len) * 0.25;
        const onCutout = [1, -1].some((sgn) =>
          isPointInCutoutImage(cutout, grid.mapFromGeometryPoint({ cellX: mx + sgn * nx, cellY: my + sgn * ny }), extent.width, extent.height)
        );
        if (onCutout) kept.push([p, q]);
      }
    }
    return kept;
  }

  /**
   * Teste si un pion d'un étage inférieur est intégralement occulté par un étage supérieur (D6-B).
   *
   * @param {number} floorIndex
   * @param {import('../core/types.js').Token} token
   * @param {import('../grid/GridAdapter.js').GridAdapter} floorGrid
   * @param {import('../core/types.js').Level[]} stack
   * @param {{ width: number, height: number }} mapExtent
   * @returns {boolean}
   */
  function isTokenOccludedAbove(floorIndex, token, floorGrid, stack, mapExtent) {
    if (floorIndex >= stack.length - 1) return false;
    const cells = floorGrid.cellsOccupied(token.cell, token.sizeCells || 1);
    return cells.every((c) => isPointOccludedAbove(floorIndex, floorGrid.cellCenter(c), stack, mapExtent));
  }

  /**
   * Applique le léger voile / désaturation d'altitude sur les étages `< actif` (décision D7-A).
   *
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} width
   * @param {number} height
   * @param {boolean} videoSuppressed
   */
  function applyAltitudeVeil(ctx, width, height, videoSuppressed) {
    if (width <= 0 || height <= 0) return;
    ctx.save();
    if (!videoSuppressed) {
      ctx.globalCompositeOperation = 'saturation';
      ctx.fillStyle = `rgba(128, 128, 128, ${STACK_BELOW_DESATURATION_ALPHA})`;
      ctx.fillRect(0, 0, width, height);
    }
    // Noir pur pour préserver exactement #000000 dans les zones non explorées de l'étage inférieur
    // (aucune silhouette fantôme entre fog L0 et fog L1 sur écran sombre / TV OLED).
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(0, 0, 0, ${STACK_BELOW_VEIL_ALPHA})`;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  /** @type {Map<string, ExploredFog>} */
  const exploredFogMap = new Map();
  /** @type {Map<string, number>} */
  const lastFogPublishTime = new Map();
  /** @type {Map<string, any>} */
  const fogPublishTrailing = new Map();
  /** Dernière capture lancée par étage : un encodage plus vieux ne publie plus rien (A11). */
  /** @type {Map<string, number>} */
  const fogPublishGeneration = new Map();

  /**
   * Obtient ou crée l'instance `ExploredFog` pour un étage donné (Level ou levelId string).
   * Domicile unique de cette création : toute réécriture directe d'un masque exploré
   * en dehors de cette fonction ferait dériver l'état en mémoire.
   *
   * @param {import('../core/types.js').Level|string|null} levelOrId
   * @returns {ExploredFog|null}
   */
  function getExploredFog(levelOrId) {
    if (!levelOrId) return null;
    const level = typeof levelOrId === 'string'
      ? (store.getCampaign()?.levels.find((l) => l.id === levelOrId) ?? null)
      : levelOrId;
    if (!level) return null;
    let fog = exploredFogMap.get(level.id);
    if (!fog || fog.widthCells !== level.widthCells || fog.heightCells !== level.heightCells) {
      fog = new ExploredFog(level.widthCells, level.heightCells);
      exploredFogMap.set(level.id, fog);
      // Le masque qui vient de naître est vierge : la vision courante doit y être
      // reversée, ce que `syncVision` ne fait que sur changement de signature. Effacer
      // `fogLayer` seul ne force plus rien depuis la garde par étage : il faut aussi
      // effacer l'entrée de cet étage dans `lastVisionSyncSignatureMap`.
      fogLayer.invalidate();
      lastVisionSyncSignatureMap.delete(level.id);

      const savedFog = store.getSessionFog(level.id);
      if (savedFog) {
        // ⚠ `importPng` efface puis redessine : tout ce qui a été révélé entre la
        // création du masque et l'atterrissage de l'import serait perdu **en silence**.
        // On resynchronise donc derrière lui, plutôt que de parier sur l'ordonnancement.
        void fog.importPng(savedFog).then(() => {
          fogLayer.invalidate();
          lastVisionSyncSignatureMap.delete(level.id);
          syncVision();
          requestRender();
        });
      }
    }
    return fog;
  }

  /**
   * Publication du masque exploré au réseau, throttlée à 1 Hz (CdC §7) sauf si immediate est vrai.
   *
   * ⚠ **Traîne (trailing call)** : un déplacement rapide qui s'arrête verrait son
   * dernier état bloqué par le throttle sans ce rappel différé. Le timer envoie le
   * dernier état calculé dès que la fenêtre d'une seconde se libère.
   *
   * @param {string} levelId
   * @param {ExploredFog} exploredFog
   * @param {boolean} [immediate=false]
   */
  function scheduleFogPublish(levelId, exploredFog, immediate = false) {
    const now = Date.now();
    const lastTime = lastFogPublishTime.get(levelId) || 0;
    const reste = 1000 - (now - lastTime);

    if (fogPublishTrailing.has(levelId)) {
      clearTimeout(fogPublishTrailing.get(levelId));
      fogPublishTrailing.delete(levelId);
    }

    if (!immediate && reste > 0) {
      fogPublishTrailing.set(
        levelId,
        setTimeout(() => {
          fogPublishTrailing.delete(levelId);
          scheduleFogPublish(levelId, exploredFog);
        }, reste)
      );
      return;
    }

    // ⛔ Audit du 08/11, A2 : un masque dont le chargement est en vol ne s'exporte pas — on
    // publierait le masque vierge du démarrage à la place de l'exploré enregistré. Rien n'est
    // perdu : à l'arrivée du chargement, `getExploredFog` efface la garde de l'étage et relance
    // `syncVision`, qui republie — et tout masque en mémoire est celui d'un étage qu'elle visite.
    if (exploredFog.importEnCours) return;
    lastFogPublishTime.set(levelId, now);
    // ⛔ Audit du 08/11, A11 : chaque publication lance son propre encodage asynchrone. Sans
    // numéro, un encodage lent (« Tout révéler ») pouvait finir APRÈS le suivant (« Tout
    // masquer ») et réinstaller le masque ancien, localement comme chez les joueurs. Le pixel
    // capturé est lu avant le premier `await` ; seule la plus récente capture a le droit de
    // sortir.
    const generation = (fogPublishGeneration.get(levelId) ?? 0) + 1;
    fogPublishGeneration.set(levelId, generation);
    void exploredFog.exportPng().then((png) => {
      if (fogPublishGeneration.get(levelId) !== generation) return;
      if (!png) return;
      store.setSessionFog(levelId, png);
      transport?.publish({
        type: 'fog.update',
        payload: { levelId, png },
        at: Date.now(),
        by: 'gm',
      });
    });
  }

  /** @type {Map<string, ExploredFog>} */
  const visibleFogMap = new Map();
  /** @type {Map<string, string>} */
  const lastVisibleSignatureMap = new Map();

  /**
   * Cache d'alpha du masque de vision courante PAR ÉTAGE pour la frise d'initiative, invalidé
   * par la révision du masque (`__fogRevision`) : les masques de `visibleFogMap` mutent EN
   * PLACE (`composeVisible`), donc le cache posé sur le canvas par `getOrExtractMaskAlpha`
   * deviendrait périmé après chaque recomposition.
   * @type {Map<string, { canvas: any, revision: number, alpha: Uint8Array|null }>}
   */
  const turnVisionAlphaCache = new Map();

  /**
   * Prédicat « case visible des PJ » pour la frise d'initiative, lu sur le masque de vision
   * courante de l'étage `levelId` — l'étage PROPRE du pion testé. Amendement UX-15 : la carte
   * MJ ne connaît pas l'étage affiché par la tablette et ne teste aucun « étage affiché ».
   * Un étage sans masque de vision publié n'est vu de personne.
   *
   * @param {string} levelId
   * @param {import('../core/types.js').Cell} cell
   * @returns {boolean}
   */
  function isTurnCellVisible(levelId, cell) {
    const level = store.getRenderSnapshot().campaign?.levels.find((l) => l.id === levelId) ?? null;
    const visibleFog = visibleFogMap.get(levelId) ?? null;
    if (!level || !visibleFog || !visibleFog.canvas) return false;
    const revision = visibleFog.canvas.__fogRevision ?? 0;
    let entry = turnVisionAlphaCache.get(levelId) ?? null;
    if (!entry || entry.canvas !== visibleFog.canvas || entry.revision !== revision) {
      // Le masque a muté en place : le cache posé sur le canvas est périmé, on force la réextraction.
      visibleFog.canvas.maskAlpha = undefined;
      entry = {
        canvas: visibleFog.canvas,
        revision,
        alpha: getOrExtractMaskAlpha(visibleFog.canvas, level.widthCells, level.heightCells),
      };
      turnVisionAlphaCache.set(levelId, entry);
    }
    if (!entry.alpha) return false;
    const grid = gridFor(level);
    return isCellVisibleInMask(
      cell,
      entry.alpha,
      level.widthCells,
      level.heightCells,
      level.grid?.type === 'hex' ? 'hex' : 'square',
      grid.maskLatticeShift()
    );
  }

  /**
   * Signature de vision avec laquelle la dernière passe de `syncVisionForLevel` s'est
   * terminée, PAR ÉTAGE — indépendante de `fogLayer._lastSignature`, qui appartient à
   * l'instance PARTAGÉE et se fait écraser par le voisin non actif (`invalidate()` en fin
   * de passe). Sans cette garde séparée, un étage non actif qui republie à 1 Hz effaçait
   * aussi la garde de l'étage actif au tour suivant : `updateVision` ne reconnaissait plus
   * rien, `change` valait `true` pour tous les étages, et la mutation du store rappelait
   * `syncVision` sans fin — les « 13 Kio par seconde », partie à l'arrêt.
   * @type {Map<string, string>}
   */
  const lastVisionSyncSignatureMap = new Map();

  /**
   * Oublie tout le brouillard d'un étage RETIRÉ (audit du 21/12, C1-3). `store.removeLevel` purge
   * le masque enregistré, mais ce poste en gardait une copie : réajouté sous le même identifiant,
   * l'étage retrouvait son ancien exploré, et une publication en attente le réécrivait.
   *
   * ⛔ `fogPublishGeneration` avance, elle ne s'efface pas : c'est ce qui périme un encodage déjà
   * en vol, y compris si l'étage revient avant sa fin. Celui de la vision est périmé par sa
   * signature, retirée ici.
   *
   * @param {string} levelId
   */
  function forgetLevelFog(levelId) {
    clearTimeout(fogPublishTrailing.get(levelId));
    fogPublishTrailing.delete(levelId);
    fogPublishGeneration.set(levelId, (fogPublishGeneration.get(levelId) ?? 0) + 1);
    lastFogPublishTime.delete(levelId);
    exploredFogMap.delete(levelId);
    visibleFogMap.delete(levelId);
    lastVisibleSignatureMap.delete(levelId);
    lastVisionSyncSignatureMap.delete(levelId);
    turnVisionAlphaCache.delete(levelId);
    // « Annuler » du pinceau rendrait lui aussi l'ancien masque.
    gmPanel?.fogTools?.clearUndoStack(levelId);
  }

  /** @type {ReturnType<typeof setTimeout>|null} */
  let visionResendTimer = null;

  /**
   * Rediffuse le masque de vision à la demande d'une vue joueurs.
   *
   * Le cache de signature est **vidé en entier**, pas seulement pour l'étage annoncé par le
   * demandeur : son étage peut être en retard sur celui du MJ, qui est l'autorité. Vider tout
   * un cache de dédoublonnage est sans conséquence — au pire une publication de plus si le MJ
   * change d'étage ensuite — alors que se tromper d'étage laisserait la tablette dans le noir
   * sans que rien ne le signale.
   *
   * ⚠ **Coalescé.** Sans ce délai, dix tablettes qui reviennent ensemble — ou une seule qui
   * répète sa demande — feraient autant de rediffusions d'environ 13 Kio. C'est exactement le
   * régime que la garde anti-rebouclage de `syncVision` existe pour éviter ; on ne le
   * réintroduit pas par la porte de service.
   */
  function scheduleVisionResend() {
    if (visionResendTimer !== null) return;
    visionResendTimer = setTimeout(() => {
      visionResendTimer = null;
      lastVisibleSignatureMap.clear();
      // La garde par étage de `syncVisionForLevel` sortirait avant même d'atteindre la
      // décision de publier, si rien n'a changé depuis la dernière passe : sans la vider
      // aussi, une tablette qui revient sur une table à l'arrêt ne recevrait jamais rien.
      lastVisionSyncSignatureMap.clear();
      syncVision();
    }, 250);
  }

  /**
   * Publication en temps réel du masque de vision courante (visible).
   *
   * ⚠ La comparaison se fait sur la **signature**, donc AVANT l'encodage. Une première
   * version appelait `exportPng()` à chaque image puis comparait la chaîne obtenue :
   * `getImageData` et deflate — environ 6 ms sur la grande carte — tournaient à chaque
   * image pendant l'animation d'un déplacement, pour presque toujours conclure « rien
   * n'a changé ». C'est aussi un `getImageData` sur le chemin de déplacement, que le
   * critère 8 interdit. `scheduleFogPublish`, juste au-dessus, avait déjà le bon
   * réflexe : filtrer avant de payer.
   *
   * Contrairement au masque exploré, `visible` n'est **pas** throttlé : le critère 10
   * exige qu'ouvrir une porte étende la vision en moins de 300 ms.
   *
   * @param {string} levelId
   * @param {ExploredFog} visibleFog
   * @param {string} signature Signature de la vision courante
   */
  function publishVisibleVision(levelId, visibleFog, signature) {
    if (!transport) return;
    if (lastVisibleSignatureMap.get(levelId) === signature) return;
    lastVisibleSignatureMap.set(levelId, signature);

    void visibleFog.exportPng().then((png) => {
      // `encodeFogPng` est asynchrone. Une mutation plus récente peut avoir changé la
      // signature pendant la compression ; dans ce cas publier ce PNG réinstallerait une
      // vision ancienne chez les joueurs après la vision récente.
      if (lastVisibleSignatureMap.get(levelId) !== signature) return;
      store.setSessionVision(levelId, png);
      transport?.publish({
        type: 'vision.update',
        payload: { levelId, png },
        at: Date.now(),
        by: 'gm',
      });
    });
  }

  /**
   * Passe d'autorité du fog : recalcule la vision, la verse dans le masque exploré,
   * et publie les deux masques aux tablettes.
   *
   * ⚠ **Elle ne vit pas dans la boucle de rendu, et ne doit pas y retourner.** Le MJ est
   * l'autorité de vision de toute la session ; tant que ce travail était fait depuis
   * `renderAll`, il dépendait de `requestAnimationFrame`, que le navigateur suspend dès
   * que la fenêtre MJ est cachée, occultée par une autre fenêtre ou minimisée. Le MJ
   * cessait alors de publier : les tablettes gardaient un fog figé, et il ne se
   * débloquait qu'au retour de la fenêtre au premier plan ou à un F5 — exactement le
   * défaut observé le 2 août 2026. Mesuré par mutation : MJ privé de frames, zéro
   * `vision.update` publié ; frames rendues, publication immédiate.
   *
   * Garde anti-rebouclage : `syncVisionForLevel` sort tôt, PAR ÉTAGE, sur
   * `lastVisionSyncSignatureMap` — jamais sur l'état de `fogLayer`, qui est une instance
   * PARTAGÉE et se fait invalider par le voisin non actif à chaque passage. S'y fier a
   * réellement régressé une fois (correctif UX-15) : `change` valait alors `true` pour
   * tous les étages dès qu'un PJ occupait un étage non actif, la publication du masque
   * exploré rappelait `store.setSessionFog`, le store notifiait, la notification
   * rappelait cette fonction — et le MJ diffusait un masque de 13 Kio par seconde,
   * indéfiniment, même partie à l'arrêt. La garde par étage coupe le cycle avant le
   * premier calcul ; la publication de la vision visible garde en plus son propre
   * changement de signature (lastVisibleSignatureMap).
   *
   * ⛔ **`fogLayer` et `lightLayer` sont des instances PARTAGÉES**, réutilisées à chaque passage
   * pour ne pas garder d'état. Les faire tourner pour un étage qui n'est pas `isActiveLevel`
   * écraserait l'état de l'étage affiché — c'est le piège que `syncVision`, plus bas, contourne
   * en traitant l'étage actif EN DERNIER et en effaçant `fogLayer` (`invalidate()`) après
   * chaque étage non actif. `lightLayer`, lui, n'est jamais touché pour un étage non actif :
   * une `LightLayer` temporaire porte son champ, comme le faisait déjà le bloc `link.traverse`.
   *
   * @param {import('../core/types.js').Level} level
   * @param {boolean} isActiveLevel
   * @param {import('../core/types.js').Token[]} tokens
   */
  function syncVisionForLevel(level, isActiveLevel, tokens) {
    const grid = gridFor(level);
    const exploredFog = getExploredFog(level);
    if (!exploredFog) return;

    // ⭐ Garde PAR ÉTAGE, AVANT tout calcul — voir `lastVisionSyncSignatureMap` plus haut.
    // `fogLayer` est une instance PARTAGÉE : sa propre signature interne se fait écraser
    // par le voisin non actif (`invalidate()` en fin de passe, plus bas), donc s'y fier
    // ferait recalculer — et republier — tous les étages à chaque mutation du store, même
    // au repos. La garde ici ne dépend que de cet étage : sortir tôt règle les deux à la
    // fois, plus d'effet de bord au repos et plus de recalcul pour un étage qui n'a pas
    // bougé. `fogLayer` retrouvera de toute façon la bonne vision au rendu suivant : son
    // `render()` rappelle `updateVision` lui-même, mémoïsé par sa propre signature.
    // G-7, lot 2 : les ténèbres de l'étage arrêtent le regard ; elles entrent dans la signature.
    const zonesTenebres = obscuringZones(store.getRenderSnapshot().campaign?.templates, tokens, grid, level.id);
    const signature = buildVisionSignature(level, tokens, grid, zonesTenebres);
    if (lastVisionSyncSignatureMap.get(level.id) === signature) return;
    lastVisionSyncSignatureMap.set(level.id, signature);

    // ⭐ **Le champ lumineux se compose ICI, avant la vision, et jamais dans `rAF`.**
    // C'est la règle du projet depuis le fog — un calcul sur mutation du store, mis en
    // cache par signature. La couche de rendu le redemandera à l'image suivante et
    // trouvera le même champ : son `update` est gardé par la même signature.
    const lumiere = isActiveLevel ? lightLayer : new LightLayer();
    lumiere.update(grid, level, tokens, { extractSegments: extractBlockedSegments });

    fogLayer.updateVision(grid, level, tokens, {
      extractSegments: extractBlockedSegments,
      obscuringZones: zonesTenebres,
    });

    // ⛔ DEUX échelles, jamais une seule — E-11 : voir `js/vision/fog.js`.
    // Origine du MASQUE, pas du réseau : en hexagonal décalé (D-11) elles diffèrent.
    const { x: maskX, y: maskY } = grid.maskRect();
    const origin0 = { x: maskX, y: maskY };
    const { x: gridScaleX, y: gridScaleY } = grid.cellPitch();

    // La règle du mode tactique, assemblée une seule fois et servie deux fois : au masque
    // exploré, qui la mémorise, et à la vision publiée, qui ne mémorise rien.
    //
    //     visible = (ligne de vue ∩ éclairé)  ∪  (ce que le PJ voit dans le noir)
    //
    // ⚠ `getReachCanvas()` rend `null` au tout premier passage. `composeVisibleMask` se
    // replie alors sur la ligne de vue ENTIÈRE : mieux vaut le comportement d'avant le
    // chantier qu'un écran noir en pleine séance.
    const entreesVision = {
      losPolygons: fogLayer.getLosPolygons(),
      nearPolygons: fogLayer.getNearPolygons(),
      // R9 (23/11/2026) : la détection lit la PORTÉE pleine, pas le dégradé dessiné.
      litCanvas: lumiere.getReachCanvas(),
      mapOrigin: origin0,
      gridScaleX,
      gridScaleY,
    };

    let visibleFog = visibleFogMap.get(level.id);
    if (
      !visibleFog ||
      visibleFog.widthCells !== level.widthCells ||
      visibleFog.heightCells !== level.heightCells
    ) {
      visibleFog = new ExploredFog(level.widthCells, level.heightCells);
      visibleFogMap.set(level.id, visibleFog);
    }

    const currentSig = fogLayer.getVisionSignature();
    // ⚠ La garde anti-rebouclage joue PAR ÉTAGE : `lastVisibleSignatureMap` est indexée par
    // `level.id`, donc un étage qui n'a pas changé ne republie rien, même si un autre étage
    // vient d'être traité dans la même passe.
    const aPublier = transport && lastVisibleSignatureMap.get(level.id) !== currentSig;

    // La garde par étage, tout en haut de cette fonction, a déjà établi que cet étage a
    // changé — plus besoin de reconditionner sur la valeur de retour de
    // `fogLayer.updateVision`, qui appartient à l'instance PARTAGÉE et pas à cet étage
    // précis. Composer, reverser dans l'exploré et vider l'undo sont donc inconditionnels
    // ici ; seule la publication de la vision visible garde sa propre condition, sur SA
    // signature (`lastVisibleSignatureMap`), qui peut différer (cf. `scheduleVisionResend`).
    visibleFog.composeVisible(entreesVision);

    // ⭐ `revealMask` fait l'UNION avec ce qui était exploré ; `composeVisible` REMPLACE.
    // Les confondre ferait s'accumuler la vision courante d'une image à l'autre, et la
    // table verrait encore ce qu'elle a quitté.
    exploredFog.revealMask(visibleFog.canvas);
    // Amendement A1 & A2 : la vision s'est versée dans le masque, vider l'undo de cet étage
    gmPanel?.fogTools?.clearUndoStack(level.id);
    scheduleFogPublish(level.id, exploredFog);

    if (aPublier) {
      publishVisibleVision(level.id, visibleFog, currentSig);
    }

    // Étage non actif : `fogLayer` a servi de passage, on n'y laisse rien traîner pour que
    // l'étage suivant — actif ou non — reparte sur une signature vide plutôt que la sienne.
    if (!isActiveLevel) fogLayer.invalidate();
  }

  /**
   * Passe d'autorité du fog : recalcule la vision de chaque étage qui la réclame, la verse
   * dans son masque exploré, et publie les deux masques aux tablettes.
   *
   * ⭐ **Chaque étage qui porte au moins un pion PJ entre dans la boucle, plus l'étage actif du
   * MJ.** Sans ça, un groupe séparé — qu'un franchissement de liaison rend normal, cf. UX-10 —
   * laissait un étage entier sans aucune vision publiée tant que le MJ n'y était pas lui-même :
   * la table n'y voyait aucun pion, même après que l'étage soit devenu « connu » (UX-12).
   * L'étage actif, lui, entre toujours dans la boucle même sans PJ dessus : lui seul est rendu
   * à l'écran du MJ, et c'est le seul dont l'absence de pion doit vider la vision affichée.
   *
   * ⭐ **Un étage qui a déjà publié un masque visible y entre aussi, même sans PJ dessus.**
   * Le défaut miroir : un étage qui vient de perdre son dernier PJ (celui-ci a franchi une
   * liaison) sortait alors de la boucle et sa vision publiée n'était plus jamais recalculée —
   * la tablette gardait le dernier masque visible, celui que le PJ parti voyait, et un PNJ
   * qui y entrait ensuite s'affichait à la table alors que plus personne n'y regardait.
   * `lastVisibleSignatureMap` porte une entrée pour tout étage déjà publié : la tester suffit,
   * pas besoin d'un registre séparé. Le coût reste borné : sans PJ, la signature de vision de
   * cet étage ne bouge plus d'un passage à l'autre, donc `updateVision` sort par son test de
   * signature sans extraire un seul mur, et `publishVisibleVision` ne republie rien — un étage
   * vidé ne coûte qu'une passe UNE FOIS, celle qui publie le masque vide, pas à chaque mutation
   * suivante du store.
   *
   * ⭐ **L'étage actif est traité EN DERNIER**, voir `syncVisionForLevel` : les instances
   * partagées doivent finir la passe en portant l'état de l'étage que le MJ rend réellement.
   *
   * ⚠ **AUCUN TEST NE DISTINGUE CET ORDRE, et il faut le dire ici.** Mutation faite le
   * 09/09/2026 : étage actif traité en premier, les tests restent verts. La raison est
   * structurelle : traiter l'actif en premier laisse seulement `fogLayer` invalidé en fin de
   * passe (dernier étage non actif traité), donc un recalcul redondant — mais pas faux — au
   * rendu suivant, pour un résultat identique. C'est une garantie de code, pas un comportement
   * observable — même profil que la dette E-10 de `QUESTIONS-EN-ATTENTE.md`.
   *
   * ⚠ Elle ne vit pas dans la boucle de rendu, et ne doit pas y retourner — voir la note
   * d'origine plus haut sur le 2 août 2026.
   */
  function syncVision() {
    const visionStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      const state = store.getRenderSnapshot();
      const activeLevel = state.activeLevel;
      if (!activeLevel) return;

      const tokens = state.campaign?.tokens ?? [];
      const levels = state.campaign?.levels ?? [];

      for (const level of levels) {
        if (level.id === activeLevel.id) continue;
        const aUnPJ = tokens.some((t) => t && t.levelId === level.id && isVisionSource(t));
        const dejaPublie = lastVisibleSignatureMap.has(level.id);
        if (aUnPJ || dejaPublie) syncVisionForLevel(level, false, tokens);
      }

      syncVisionForLevel(activeLevel, true, tokens);
    } finally {
      const visionEnd = typeof performance !== 'undefined' ? performance.now() : Date.now();
      frameProbe.recordVision(visionEnd - visionStart);
    }
  }

  /**
   * Cases traversées par un déplacement, extrémités comprises.
   *
   * Repli utilisé quand un `token.move` arrive **sans** chemin : la droite entre les deux
   * cases. Le chemin publié par la vue joueurs, lui, est le vrai trajet marché — c'est
   * celui-là qu'il faut révéler, et il est préféré dès qu'il est là.
   *
   * @param {import('../core/types.js').Cell} from
   * @param {import('../core/types.js').Cell} to
   * @returns {import('../core/types.js').Cell[]}
   */
  function cellsAlongPath(from, to) {
    const da = to.a - from.a;
    const db = to.b - from.b;
    const pas = Math.max(Math.abs(da), Math.abs(db));
    if (pas === 0) return [{ a: from.a, b: from.b }];

    /** @type {import('../core/types.js').Cell[]} */
    const cases = [];
    for (let i = 0; i <= pas; i++) {
      cases.push({
        a: from.a + Math.round((da * i) / pas),
        b: from.b + Math.round((db * i) / pas),
      });
    }
    return cases;
  }

  /**
   * Révèle le fog exploré sur **toute** la trajectoire d'un pion porteur de vision.
   *
   * Critère 7 : sans cette passe, traverser un couloir ne révélerait que le départ et
   * l'arrivée, et le milieu resterait noir. `syncVision`, lui, ne connaît que la position
   * courante — il ne peut pas rattraper les cases déjà quittées.
   *
   * ⚠ **Elle appartient au déplacement joueur, pas au glisser du MJ.** Un joueur *marche*
   * son trajet : chaque case traversée est vécue, et ce qu'il a aperçu en chemin lui reste
   * acquis. Le MJ, lui, franchit les murs et pose un pion où il veut — privilège assumé
   * (`PLAN-LOT2.md`) — donc son glisser n'est pas un trajet marché, et n'a rien à révéler
   * d'autre que ce qui se voit depuis la case d'arrivée. Le code faisait exactement
   * l'inverse jusqu'au 02/08/2026 : le glisser MJ ouvrait un couloir de fog que personne
   * n'avait parcouru, et le déplacement du joueur n'en ouvrait aucun.
   *
   * @param {import('../core/types.js').Level} level
   * @param {import('../core/types.js').Token} token
   * @param {import('../core/types.js').Cell[]} cells Cases traversées, extrémités comprises
   * @returns {number} Nombre de cases balayées, 0 si le pion ne porte pas de vision
   */
  function revealAlongMove(level, token, cells) {
    if (!level || !token || !isVisionSource(token)) return 0;
    if (!Array.isArray(cells) || cells.length === 0) return 0;
    const rangeCells = Math.min(token.visionDim ?? 0, VISION_MAX_RANGE_CELLS);
    if (rangeCells <= 0) return 0;

    const grid = gridFor(level);
    // ⛔ DEUX échelles, jamais une seule — E-11 : voir `js/vision/fog.js`.
    const origin0 = grid.mapFromCellPoint({ cellX: 0, cellY: 0 });
    const { x: gridScaleX, y: gridScaleY } = grid.cellPitch();
    const originR = grid.mapFromCellPoint({ cellX: rangeCells, cellY: 0 });
    const rangePx = Math.hypot(originR.x - origin0.x, originR.y - origin0.y);

    const exploredFog = getExploredFog(level);
    if (!exploredFog) return 0;

    const segments = extractBlockedSegments(level, grid);
    // Origine du MASQUE, pas du réseau : en hexagonal décalé (D-11) elles diffèrent.
    const { x: maskX, y: maskY } = grid.maskRect();
    const campaign = store.getRenderSnapshot().campaign;
    let balayees = 0;
    for (const cell of cells) {
      // Audit du 21/12, C1-2 : même règle des ténèbres que la vision courante (`visionSweeps`),
      // jugée le pion posé sur CETTE case — la zone qu'il porte marche avec lui.
      const auPas = { ...token, cell };
      const tokens = (campaign?.tokens ?? []).map((t) => (t.id === token.id ? auPas : t));
      const zones = obscuringZones(campaign?.templates, tokens, grid, level.id);
      const { center, sweeps } = visionSweeps(grid, auPas, segments, zones);
      let vue = 0;
      for (const b of sweeps(rangePx)) {
        vue += exploredFog.revealPath([center], b.segments, b.rangePx, { x: maskX, y: maskY }, gridScaleX, gridScaleY);
      }
      if (vue > 0) balayees++;
    }
    if (balayees > 0) {
      // Amendement A1 & A2 : trajet marché par pion, vider l'undo pour cet étage
      gmPanel?.fogTools?.clearUndoStack(level.id);
      scheduleFogPublish(level.id, exploredFog);
    }
    return balayees;
  }

  /** @type {{tokenId: string, mapPos: MapPoint}|null} */
  let dragPreview = null;
  /**
   * Lampe en cours de glisser, et la position du doigt. Même nature que `dragPreview` : état de
   * rendu transitoire, jamais dans le store ni sur le réseau. ⛔ C'est ce qui garde le HALO
   * immobile pendant le geste — déplacer la lampe dans le store à chaque `move` republierait de
   * la vision en continu.
   * @type {{lightId: string, mapPos: MapPoint}|null}
   */
  let dragLightPreview = null;
  /**
   * Pose d'aperçu du gabarit en cours de glisser (B4). Transitoire comme `dragPreview` : ni
   * store, ni réseau.
   * @type {{ templateId: string, origin: import('../core/types.js').MapPoint, directionDeg: number }|null}
   */
  let templateDragPreview = null;
  /**
   * Porte verrouillée que le MJ vient de taper en vain, et l'instant du tap. État de rendu
   * transitoire, comme `dragPreview` : il ne va ni dans le store ni sur le réseau — l'autre MJ
   * n'a pas à voir clignoter un geste qui n'est pas le sien.
   * @type {{portalId: string, at: number}|null}
   */
  let lockedPortalFlash = null;
  /**
   * Ping courant, s'il est encore dans sa fenêtre d'affichage.
   *
   * ⛔ **`at` est posé ici, localement, jamais lu de l'événement reçu.** Le MJ estampille avec sa
   * propre horloge, la tablette avec la sienne, et c'est précisément ce qui rend le ping immunisé
   * au décalage d'horloge — 5,3 s mesurés sur cette tablette. Voir `PING_DURATION_MS`.
   * @type {{levelId: string, mapPos: {x: number, y: number}, at: number}|null}
   */
  let currentPing = null;
  /**
   * Compteur de lampes posées en séance (C-2, tranche 2) — même rôle que le compteur de
   * gabarits de `templateTools.js` : rendre chaque identifiant généré unique sans dépendre
   * seulement de l'horloge, que deux taps rapprochés pourraient faire coïncider.
   */
  let lightPlaceCounter = 0;
  /** @type {string|null} */
  let lastActiveLevelId = null;
  // O4 : campagne et étage pour lesquels la pile a été demandée au préchargement.
  /** @type {import('../core/types.js').Campaign|null|undefined} */
  let prefetchedCampaign = null;
  /** @type {string|null} */
  let prefetchedLevelId = null;
  let restoredCamera = false;
  // Sonde du chantier N. Les deux variables ci-dessous sont hissées hors de `renderAll` pour que
  // la mesure n'alloue rien par frame (brief N §5.2) : un objet littéral et huit fermetures créés
  // à chaque image feraient fabriquer par la sonde la pression mémoire qu'elle cherche.
  // Lot 2 : la sonde lit aussi la mémoire des cartes décodées (pyramides d'`ImageBitmap`).
  const frameProbe = new FrameProbe(64, { imageMemory: decodedImageMemory });
  /** @type {Record<string, number>} */
  const layerDurations = {
    snapshot: 0,
    background: 0,
    grid: 0,
    light: 0,
    walls: 0,
    portals: 0,
    links: 0,
    moveZone: 0,
    templates: 0,
    tokens: 0,
    fog: 0,
  };
  // Chronomètre partagé par les huit couches. Il n'est juste que parce que `renderLayerStack` les
  // exécute strictement en séquence et qu'aucune ne rend une autre : une couche imbriquée
  // écraserait silencieusement la borne de départ de celle qui l'englobe.
  let lStart = 0;


  /** @param {import('../core/types.js').Level|null} activeLevel */
  function fitActiveLevel(activeLevel) {
    if (!activeLevel || activeLevel.id === lastActiveLevelId) return;
    lastActiveLevelId = activeLevel.id;
    // H-9 : on ne saute le recadrage que si le cadrage mémorisé désigne BIEN cette campagne
    // et cet étage. Un cadrage d'avant ce correctif n'a pas d'estampille : il ne désigne rien,
    // donc on recadre une fois, et la prochaine écriture l'estampillera.
    if (restoredCamera) {
      restoredCamera = false;
      const memo = cadrageMemorise;
      cadrageMemorise = null;
      if (
        memo &&
        memo.campaignId === store.getCampaign()?.campaignId &&
        memo.levelId === activeLevel.id
      ) {
        camera.setPan(memo.x, memo.y);
        camera.setZoom(memo.zoom);
        return;
      }
    }
    const grid = gridFor(activeLevel);
    // ⛔ `mapExtent()`, jamais le coin bas-droit — E-13 : `mapFromCellPoint` porte le décalage
    // odd-r de la rangée, qui n'a rien à voir avec la taille de la carte. Sur une carte
    // hexagonale à nombre de rangées IMPAIR, il rendait une demi-case de trop, et c'est le
    // DÉCOR lui-même qui s'en trouvait étiré, désaligné de la grille.
    const etendue = grid.mapExtent();
    camera.setPan(etendue.width / 2, etendue.height / 2);
    camera.setZoom(
      Math.min(stage.width / Math.max(1, etendue.width), stage.height / Math.max(1, etendue.height))
    );
  }

  /**
   * Indique si les repères de portes et de lampes sont affichés côté MJ (G-4).
   * Règle 4 (« rien ne se déplace dans le dos de personne ») : un repère masqué n'est jamais une cible.
   *
   * @returns {boolean}
   */
  function reperesAffiches() {
    return (
      gmPanel?.getMarkersVisible?.() !== false ||
      ['light-place', 'light-delete', 'wall-draw', 'wall-delete'].includes(
        gmPanel?.getActiveToolName?.() ?? 'none'
      )
    );
  }

  function renderAll() {
    const tStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
    stage.context.save();
    stage.context.setTransform(1, 0, 0, 1, 0, 0);
    stage.context.clearRect(0, 0, stage.canvas.width, stage.canvas.height);
    stage.context.restore();

    lStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const state = store.getRenderSnapshot();
    layerDurations.snapshot =
      (typeof performance !== 'undefined' ? performance.now() : Date.now()) - lStart;
    fitActiveLevel(state.activeLevel);
    const activeLevel = state.activeLevel;
    const stack = getEffectiveStack(state.campaign, activeLevel);
    const baseLevel = stack[0] ?? activeLevel;
    // ⛔ **Avant** le retour anticipé. La frame a déjà fait `clearRect` : sortir ici sans
    // couper la vidéo laisserait le fond animé de l'étage précédent seul à l'écran, en
    // lecture, sans grille ni pions. Pas un vide — pire : une carte orpheline.
    // En vue empilée, la vidéo de l'étage de base (`L0`) peut continuer d'animer la cour.
    const roofed = isRoofStack(stack);
    // J-13 : en vue toits, la base se peint en image fixe — jamais le fond animé de l'intérieur.
    videoBackdrop.sync(roofed && baseLevel ? { ...baseLevel, videoUrl: null } : baseLevel);
    if (!activeLevel || !baseLevel) return;

    const currentActiveLevel = activeLevel;
    const activeGrid = gridFor(currentActiveLevel);
    const plan = movePlanning.getPlan();
    const selectedLevel = state.selectedToken
      ? (stack.find((l) => l.id === state.selectedToken?.levelId) ?? null)
      : null;
    const localPreview = plan?.steps.length && stack.some((l) => l.id === plan.levelId)
      ? movePlanPreview(plan)
      : null;
    const confirmation = plan?.status === 'ready' && (gmPanel?.getActiveToolName?.() ?? 'none') === 'none'
      ? localPreview
      : null;
    // ⛔ `mapExtent()`, jamais le coin bas-droit — E-13 : `mapFromCellPoint` porte le décalage
    // odd-r de la rangée, qui n'a rien à voir avec la taille de la carte. Sur une carte
    // hexagonale à nombre de rangées IMPAIR, il rendait une demi-case de trop, et c'est le
    // DÉCOR lui-même qui s'en trouvait étiré, désaligné de la grille.
    const etendue = activeGrid.mapExtent();
    void backgroundLayer.load(baseLevel.imageUrl, { contextKey: baseLevel.id });
    void overlayLayer.load(overlayImageUrlFor(baseLevel, state.campaign), {
      contextKey: baseLevel.id,
      crossOrigin: 'anonymous',
    });
    for (let i = 1; i < stack.length; i++) {
      const upper = stack[i];
      void getCutoutLayer(upper.id).load(upper.cutoutImageUrl, {
        contextKey: upper.id,
        crossOrigin: 'anonymous',
        alphaMask: true,
      });
    }
    // O4 : toute la pile courante se précharge — à l'ouverture, à chaque changement de variante
    // ou de pile —, **après** les images affichées, qui passent donc devant. Seulement quand la
    // campagne ou l'étage ont changé : la liste ne se recalcule pas à chaque image d'un zoom.
    if (state.campaign !== prefetchedCampaign || currentActiveLevel.id !== prefetchedLevelId) {
      prefetchedCampaign = state.campaign;
      prefetchedLevelId = currentActiveLevel.id;
      void backgroundLayer.prefetch(stackImageRequests(state.campaign, currentActiveLevel.id));
    }

    stage.context.save();
    stage.context.scale(stage.resolution, stage.resolution);
    camera.applyToContext(stage.context);
    // ⛔ **Après** `applyToContext`, jamais avant : cette méthode **borne `camera.zoom` en
    // le mutant**. Placer la vidéo d'abord la calait sur le zoom non borné pendant que le
    // canvas utilisait le zoom borné — un décalage d'une frame, invisible en usage normal
    // mais bien réel au bout d'un pincement qui dépasse les butées.
    videoBackdrop.place(camera, etendue.width, etendue.height, stage.width, stage.height);

    let animationActive = false;
    layerDurations.background = 0;
    layerDurations.grid = 0;
    // ⛔ Remise à zéro à chaque image, comme les autres couches : `light` s'additionne étage par
    // étage (`+=`), et sans cette ligne la colonne « Lumière » de la sonde cumulait toutes les
    // images depuis l'ouverture (audit du 17/12/2026, C8 : 124,8 ms affichés pour ≤ 6 ms réels).
    layerDurations.light = 0;
    layerDurations.walls = 0;
    layerDurations.portals = 0;
    layerDurations.links = 0;
    layerDurations.moveZone = 0;
    layerDurations.templates = 0;
    layerDurations.tokens = 0;
    layerDurations.fog = 0;

    const scratch = stack.length > 1 ? ensureStackScratch() : null;
    const allTokens = state.campaign?.tokens ?? [];

    /**
     * Rend un étage de la pile dans `CANVAS_LAYER_ORDER`.
     * - `floorIndex === 0` : directement sur `stage.context`.
     * - `floorIndex > 0` : dans le tampon réutilisable `scratch` avec découpe alpha + fog
     *   découpé (`destination-in`), puis déposé en `source-over` sur `stage.context` (après le
     *   voile d'altitude D7-A pour l'étage actif).
     *
     * @param {import('../core/types.js').Level} floorLevel
     * @param {number} floorIndex
     */
    function renderFloor(floorLevel, floorIndex) {
      const isTop = floorIndex === stack.length - 1;
      const isCutoutFloor = floorIndex > 0 && scratch !== null;
      const floorGrid = floorLevel.id === currentActiveLevel.id ? activeGrid : gridFor(floorLevel);
      const floorExtent = floorGrid.mapExtent();
      const cutoutLayer = isCutoutFloor ? getCutoutLayer(floorLevel.id) : null;
      const floorLightLayer = getLightLayerForFloor(floorLevel.id, isTop);
      const floorFogLayer = getFogLayerForFloor(floorLevel.id, isTop);
      const targetCtx = isCutoutFloor ? scratch.ctx : stage.context;
      /** @type {HTMLImageElement | ImageBitmap | null} */
      let cutoutDrawable = null;

      if (isCutoutFloor) {
        scratch.ctx.save();
        scratch.ctx.setTransform(1, 0, 0, 1, 0, 0);
        scratch.ctx.clearRect(0, 0, scratch.canvas.width, scratch.canvas.height);
        scratch.ctx.scale(stage.resolution, stage.resolution);
        camera.applyToContext(scratch.ctx);
      }

      const floorRanStartOf = ranStartResolver(allTokens, floorLevel);
      const floorLocalPreview = localPreview && localPreview.levelId === floorLevel.id ? localPreview : null;
      const floorDragPreview = dragPreview && allTokens.some((t) => t.id === dragPreview?.tokenId && t.levelId === floorLevel.id)
        ? dragPreview
        : null;

    renderLayerStack({
      background: () => {
        lStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (isCutoutFloor && cutoutLayer) {
          cutoutLayer.render(targetCtx, floorExtent.width, floorExtent.height, {
            role: 'gm',
            transparent: true,
          });
          cutoutDrawable = cutoutLayer.getPaintedImage();
        } else {
          (floorIndex === 0 && roofed ? roofLayer : backgroundLayer).render(targetCtx, floorExtent.width, floorExtent.height, {
            role: 'gm',
            suppressed: videoBackdrop.active,
          });
          // J-11 : une découpe introuvable (404) ne pose rien — l'habillage s'affiche seul.
          if (floorIndex === 0 && !roofed && overlayLayer.status !== 'error') {
            overlayLayer.render(targetCtx, floorExtent.width, floorExtent.height, {
              role: 'gm',
              transparent: true,
            });
          }
        }
        layerDurations.background += (typeof performance !== 'undefined' ? performance.now() : Date.now()) - lStart;
      },
      grid: () => {
        if (isCutoutFloor && !cutoutDrawable) return;
        lStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (isCutoutFloor) {
          targetCtx.save();
          targetCtx.globalCompositeOperation = 'source-atop';
          gridLayer.render(targetCtx, floorGrid);
          targetCtx.restore();
        } else {
          gridLayer.render(targetCtx, floorGrid);
        }
        layerDurations.grid += (typeof performance !== 'undefined' ? performance.now() : Date.now()) - lStart;
      },
      // ⭐ Rang 3 : la lumière module le DÉCOR — le fond et le quadrillage — et rien d'autre.
      // Tout ce qui suit (murs, portes, liaisons, gabarits, pions) reste à ses couleurs propres,
      // parce que sa lisibilité à trois écrans a été validée en séance. Décision du 26/08/2026.
      light: () => {
        if (isCutoutFloor && !cutoutDrawable) return;
        lStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
        // `update` est gardé par sa propre signature : il ne recompose que si une lumière, un
        // mur, une porte ou l'ambiante a bougé. Un PJ qui se déplace ne le réveille pas.
        floorLightLayer.update(floorGrid, floorLevel, allTokens, {
          extractSegments: extractBlockedSegments,
        });
        const lightPainted = floorLightLayer.render(targetCtx, floorGrid, floorLevel, {
          role: 'gm',
          mode: gmPanel?.getMode(),
          suppressed: isCutoutFloor ? false : videoBackdrop.active,
          // ⭐ La vision courante, déjà composée par `syncVision` : c'est elle qui donne au
          // stencil « vu sans lumière » sa zone (voir `light.js`). Sans elle, aucun stencil.
          visibleCanvas: visibleFogMap.get(floorLevel.id)?.canvas,
          // ⭐ L'exploré aussi (décision du 03/10/2026) : le plancher nocturne le couvre.
          exploredCanvas: getExploredFog(floorLevel)?.canvas,
        });
        if (isCutoutFloor && lightPainted && cutoutDrawable) {
          targetCtx.save();
          targetCtx.globalCompositeOperation = 'destination-in';
          drawImageAligned(targetCtx, cutoutDrawable, floorExtent.width, floorExtent.height);
          targetCtx.restore();
        }
        layerDurations.light += (typeof performance !== 'undefined' ? performance.now() : Date.now()) - lStart;
      },
      walls: () => {
        if (!isTop || (isCutoutFloor && !cutoutDrawable)) return;
        lStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const draft = gmPanel?.wallEditor?.isArmed() ? gmPanel.wallEditor.getDraft() : null;
        // J-14 : un étage empilé ne trace ses murs que sur sa découpe — affichage seul, la vision
        // et le déplacement lisent toujours tous les murs.
        const cutoutImg = isCutoutFloor ? (cutoutLayer?.getReadyImage() ?? null) : null;
        const wallsLevel = cutoutImg
          ? { ...floorLevel, walls: wallsOnCutout(floorLevel.walls, floorGrid, cutoutImg, floorExtent) }
          : floorLevel;
        wallsLayer.render(targetCtx, floorGrid, wallsLevel, draft, camera.zoom);
        layerDurations.walls += (typeof performance !== 'undefined' ? performance.now() : Date.now()) - lStart;
      },
      portals: () => {
        if (!reperesAffiches() || (isCutoutFloor && !cutoutDrawable)) return;
        lStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
        // J-13 : en vue toits, une porte du RDC sous un toit ne se trace pas — dans la cour, si.
        const portalsLevel =
          floorIndex === 0 && roofed
            ? {
                ...floorLevel,
                portals: floorLevel.portals.filter((p) => {
                  const a = floorGrid.mapFromGeometryPoint(p.a);
                  const b = floorGrid.mapFromGeometryPoint(p.b);
                  return !isPointOccludedAbove(0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, stack, floorExtent);
                }),
              }
            : floorLevel;
        const result = portalsLayer.render(targetCtx, floorGrid, portalsLevel, {
          zoom: camera.zoom,
          flash: isTop ? lockedPortalFlash : null,
          now: Date.now(),
        });
        animationActive ||= result.animationActive;
        layerDurations.portals += (typeof performance !== 'undefined' ? performance.now() : Date.now()) - lStart;
      },
      links: () => {
        if (isCutoutFloor && !cutoutDrawable) return;
        lStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
        linksLayer.render(targetCtx, floorGrid, floorLevel, state.campaign?.links ?? [], {
          role: 'gm',
          zoom: camera.zoom,
          selectedLinkId: isTop ? (gmPanel?.linkEditor?.getSelectedLinkId() ?? null) : null,
          // La liaison en cours de composition, pour que l'extrémité posée se voie sur la carte
          // avant d'exister dans la campagne. ⚠ `getDraft` rend un objet stable, refabriqué aux
          // seuls changements : il est lu ici à chaque image.
          draft: isTop ? (gmPanel?.linkEditor?.getDraft() ?? null) : null,
        });
        layerDurations.links += (typeof performance !== 'undefined' ? performance.now() : Date.now()) - lStart;
      },
      moveZone: () => {
        if (isCutoutFloor && !cutoutDrawable) return;
        lStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (state.selectedToken && state.selectedToken.levelId === floorLevel.id) {
          const floorPlan = plan && plan.levelId === floorLevel.id ? plan : null;
          moveZoneLayer.render(targetCtx, floorGrid, {
            selectedToken: state.selectedToken,
            reachableCells: floorPlan ? floorPlan.reachable : state.reachableCells,
            walkLimit: walkLimitFor(floorPlan, state.selectedToken, floorLevel),
            bondCells: bondZoneForDisplay(floorPlan, state.selectedToken, floorLevel),
          }, camera.zoom);
        }
        if (isTop) {
          // Retour « case occupée » d'un pion lâché sur un voisin (B1), le même que la tablette.
          // ⛔ H-11 : calculer D'ABORD, accumuler ensuite.
          const refusDessine = moveZoneLayer.renderDestinationFeedback(targetCtx, floorGrid, {
            now: Date.now(),
            zoom: camera.zoom,
          });
          animationActive ||= refusDessine;
        }
        layerDurations.moveZone += (typeof performance !== 'undefined' ? performance.now() : Date.now()) - lStart;
      },
      movePlan: () => {
        if (isCutoutFloor && !cutoutDrawable) return;
        const remotes = Object.fromEntries(Object.entries(movePlanning.getRemotePreviews()).filter(([, preview]) => {
          const owner = allTokens.find((token) => token.id === preview.tokenId);
          return preview.levelId === floorLevel.id && owner && owner.levelId === preview.levelId &&
            owner.cell.a === preview.start.a && owner.cell.b === preview.start.b;
        }));
        movePlanLayer.render(
          targetCtx,
          floorGrid,
          floorLevel.id,
          floorLocalPreview,
          remotes,
          camera.zoom,
          floorRanStartOf,
          !confirmation
        );
      },
      drawings: () => {
        if (isCutoutFloor && !cutoutDrawable) return;
        // G-8 : les traits du MJ, avec le tracé en cours (local, jamais publié avant le relâchement).
        const enCours = drawingInProgress && drawingInProgress.levelId === floorLevel.id
          ? { points: drawingInProgress.points, color: drawingInProgress.color, width: drawingInProgress.width }
          : null;
        drawingsLayer.render(targetCtx, floorGrid, floorLevel, state.campaign?.drawings ?? [], enCours);
      },
      templates: () => {
        if (isCutoutFloor && !cutoutDrawable) return;
        lStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
        // G-7 : les zones attachées se recentrent ici sur leur pion, à chaque image ; le MJ voit
        // aussi celle d'un pion caché, comme il voit le pion.
        const posees = resolveAttachedTemplates(
          state.campaign?.templates ?? [], allTokens, floorGrid, Date.now()
        );
        const list = isTop
          ? [...withTemplatePreview(posees, templateDragPreview), ...impactPreview(floorGrid, floorLevel.id)]
          : posees;
        templatesLayer.render(
          targetCtx,
          floorGrid,
          floorLevel,
          list,
          false,
          camera.zoom,
          isTop ? (gmPanel?.templateTools?.getSelectedTemplateId?.() ?? null) : null
        );
        layerDurations.templates += (typeof performance !== 'undefined' ? performance.now() : Date.now()) - lStart;
      },
      tokens: () => {
        if (isCutoutFloor && !cutoutDrawable) return;
        lStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
        // J-13 : sous un toit de la base, le pion est caché — le toit est le fond, rien ne le couvre.
        const floorTokens =
          floorIndex === 0 && roofed
            ? allTokens.filter(
                (t) => t.levelId !== floorLevel.id || !isTokenOccludedAbove(0, t, floorGrid, stack, floorExtent)
              )
            : allTokens;
        const result = tokensLayer.render(
          targetCtx,
          floorGrid,
          floorTokens,
          state.selectedTokenId,
          {
            role: 'gm',
            activeLevelId: floorLevel.id,
            now: Date.now(),
            dragPreview: floorDragPreview,
            zoom: camera.zoom,
            resolution: stage.resolution,
          }
        );
        const selectedTemplateId = isTop ? (gmPanel?.templateTools?.getSelectedTemplateId?.() ?? null) : null;
        if (selectedTemplateId) {
          templatesLayer.renderSelectedHandle(
            targetCtx,
            floorGrid,
            floorLevel,
            resolveAttachedTemplates(state.campaign?.templates ?? [], allTokens, floorGrid, Date.now()),
            selectedTemplateId,
            camera.zoom
          );
        }
        animationActive ||= result.animationActive;
        layerDurations.tokens += (typeof performance !== 'undefined' ? performance.now() : Date.now()) - lStart;
      },
      // Rendu pur : ni révélation, ni publication ici. Elles appartiennent à
      // `syncVision`, qui doit tourner même quand le navigateur ne donne plus de frame
      // à cette fenêtre. `fogLayer` recalcule au besoin, et sa mémoïsation par
      // signature fait que ce recalcul n'a normalement plus rien à faire.
      fog: () => {
        lStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (!isCutoutFloor || cutoutDrawable) {
          const exploredFog = getExploredFog(floorLevel);
          if (exploredFog) {
            floorFogLayer.render(
              targetCtx,
              floorGrid,
              floorLevel,
              allTokens,
              {
                role: 'gm',
                extractSegments: extractBlockedSegments,
                // ⛔ Mêmes ténèbres que `syncVisionForLevel`, sinon la signature diffère et le rendu
                // recalcule une vision SANS elles.
                obscuringZones: obscuringZones(state.campaign?.templates, allTokens, floorGrid, floorLevel.id),
                exploredCanvas: exploredFog.canvas,
                // ⭐ La vision courante composée par `syncVision`, déjà découpée par
                // l'éclairage. Sans elle, la couche se rabattrait sur son repli conservateur
                // et le MJ ne verrait que les portées nocturnes — jamais les pièces éclairées.
                visibleCanvas: visibleFogMap.get(floorLevel.id)?.canvas,
                cutoutImage: isCutoutFloor ? cutoutDrawable : null,
              }
            );
          }
        }
        if (isCutoutFloor) {
          scratch.ctx.restore();
          if (cutoutDrawable) {
            // D7-A : léger voile / désaturation d'altitude sur les étages `< actif`, posé juste
            // avant de déposer l'étage actif en pleine couleur.
            if (isTop) {
              applyAltitudeVeil(stage.context, etendue.width, etendue.height, videoBackdrop.active);
            }
            stage.context.save();
            stage.context.setTransform(1, 0, 0, 1, 0, 0);
            stage.context.drawImage(scratch.canvas, 0, 0);
            stage.context.restore();
          }
        }
        if (isTop) {
          // Invite de franchissement, au-dessus du voile comme côté joueurs : le pion sélectionné
          // est posé sur une liaison que le MJ peut prendre d'un second tap (combat du 21/11/2026).
          const porteur = state.selectedToken;
          const porteurLevel = porteur ? (stack.find((l) => l.id === porteur.levelId) ?? null) : null;
          if (porteur && porteurLevel && store.findLinkAtCell(porteurLevel.id, porteur.cell, { includeGmOnly: true })) {
            linksLayer.renderPrompt(stage.context, gridFor(porteurLevel), porteurLevel, state.campaign?.links ?? [], {
              role: 'gm',
              zoom: camera.zoom,
              promptAtCell: porteur.cell,
            });
          }
        }
        layerDurations.fog += (typeof performance !== 'undefined' ? performance.now() : Date.now()) - lStart;
      },
      // ⛔ Vue MJ SEULE (rang 12) : `player.js` ne branche jamais cette couche.
      lightMarkers: () => {
        if (!isTop || !reperesAffiches()) return;
        lightMarkersLayer.render(stage.context, activeGrid, currentActiveLevel, {
          zoom: camera.zoom,
          dragPreview: dragLightPreview,
        });
      },
      fx: () => {
        if (isCutoutFloor && !cutoutDrawable) return;
        const result = fxLayer.render(targetCtx, floorGrid, floorLevel, {
          tokens: allTokens,
          now: Date.now(),
          requestRender,
        });
        animationActive ||= result.animationActive;
      },
      engagements: () => {
        if (isCutoutFloor && !cutoutDrawable) return;
        engagementsLayer.render(targetCtx, floorGrid, floorLevel, {
          tokens: allTokens,
          pairs: engagementPairs(),
          zoom: camera.zoom,
        });
        // Le pion qui joue, cerné d'or (combat du 21/11/2026).
        engagementsLayer.renderActiveTurn(targetCtx, floorGrid, floorLevel, {
          tokens: allTokens,
          ref: activeTurnRef(),
          zoom: camera.zoom,
        });
      },
      measure: () => {
        if (!isTop) return;
        measureLayer.render(stage.context, activeGrid, currentActiveLevel, {
          measure: currentMeasure,
          camera,
        });
      },
      pings: () => {
        if (!isTop) return;
        const result = pingsLayer.render(stage.context, activeGrid, currentActiveLevel, {
          ping: currentPing,
          now: Date.now(),
          zoom: camera.zoom,
        });
        // ⚠ `||=`, jamais `=`. Un accumulateur écrasé ici éteindrait l'animation des couches
        // précédentes — le défaut a déjà été commis une fois sur ce projet.
        animationActive ||= result.animationActive;
        // Le ping expiré est relâché pour que la boucle puisse s'arrêter : sans ça, la couche
        // rendrait `animationActive: false` mais l'objet resterait, et le prochain rendu le
        // réévaluerait pour rien.
        if (currentPing && !result.animationActive) currentPing = null;
      },
    });
    }

    for (let i = 0; i < stack.length; i++) {
      renderFloor(stack[i], i);
    }

    if (confirmation) {
      const confLevel = stack.find((l) => l.id === confirmation.levelId) ?? selectedLevel ?? currentActiveLevel;
      const confGrid = gridFor(confLevel);
      movePlanLayer.renderConfirmation(
        stage.context,
        confGrid,
        confirmation,
        camera,
        ranStartResolver(allTokens, confLevel)(confirmation)
      );
    }
    stage.context.restore();
    if (animationActive) requestRender();

    const tEnd = typeof performance !== 'undefined' ? performance.now() : Date.now();
    frameProbe.recordFrame(tEnd, tEnd - tStart, layerDurations);
  }

  frameLoop = new FrameLoop(renderAll);

  const urlParams = new URLSearchParams(window.location.search);
  const sessionId =
    options.sessionId || normalizeSessionId(urlParams.get('session')) || defaultGmSessionId();
  store.setSessionId(sessionId);
  // ⛔ H-9 : le cadrage mémorisé porte la CAMPAGNE, l'ÉTAGE et la VUE (décision C du
  // 26/11/2026). Sans eux, le pan et le zoom d'un grand étage quitté s'appliquaient au petit
  // étage du retour, qui pouvait sortir du champ — et aucun bornage ne rattrapait. La règle 4
  // du projet vise les déplacements provoqués par un tiers ; ici c'est le retour d'un F5 sur
  // son propre poste, où un cadrage qui ne désigne plus rien ne veut plus rien dire.
  //
  // ⚠ La clé porte la vue : `rpg_camera_<session>` était COMMUNE au MJ et à la table, qui
  // s'écrasaient l'une l'autre dès qu'on ouvrait les deux sur la même machine.
  const CAMERA_KEY = `rpg_camera_${sessionId}_gm`;
  /** @type {{x: number, y: number, zoom: number, campaignId?: string, levelId?: string}|null} */
  let cadrageMemorise = null;
  try {
    const saved = localStorage.getItem(CAMERA_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (
        typeof parsed.x === 'number' &&
        typeof parsed.y === 'number' &&
        typeof parsed.zoom === 'number'
      ) {
        // Appliqué tout de suite pour ne pas montrer une image au cadrage par défaut ; c'est
        // `fitActiveLevel` qui tranchera, à la première image, s'il désigne encore l'étage.
        camera.setPan(parsed.x, parsed.y);
        camera.setZoom(parsed.zoom);
        cadrageMemorise = parsed;
        restoredCamera = true;
      }
    }
  } catch {
    cadrageMemorise = null;
    restoredCamera = false;
  }

  function persistCamera() {
    try {
      localStorage.setItem(
        CAMERA_KEY,
        JSON.stringify({
          x: camera.x,
          y: camera.y,
          zoom: camera.zoom,
          // H-9 : à quoi ce cadrage appartient. Relu au prochain démarrage pour savoir s'il
          // désigne encore quelque chose.
          campaignId: store.getCampaign()?.campaignId ?? null,
          levelId: store.getActiveLevelId(),
          view: 'gm',
        })
      );
    } catch {
      // Le rendu continue avec la caméra en mémoire.
    }
  }

  const networkStatus = createNetworkStatus('gm', sessionId);
  notifyMoveInvalidation = (reason) => networkStatus.update('warning', `Trajet préparé annulé : ${reason}`);
  notifyMovePublicationError = (error) => networkStatus.update('warning', `Aperçu non synchronisé : ${String(error || 'erreur réseau')}`);
  /** @type {Transport|null} */
  let transport = null;
  /** @type {ReturnType<typeof createGMPanel>|null} */
  let gmPanel = null;
  // ── C4 : démarrage hors ligne — local, puis reprise (D-10, tranché le 23/09/2026) ─────────
  //
  // La connexion ne rejette jamais hors ligne : la page restait figée sur « Connexion
  // Firebase… ». Passé l'échéance, on démarre en LOCAL avec la partie de ce poste et un bandeau
  // « hors ligne », et la tentative continue. Quand elle aboutit, la page se RECHARGE et démarre
  // en ligne — recâbler à chaud le transport dans les dizaines de fermetures qui le capturent
  // serait bien plus risqué. Caméra et étage sont mémorisés localement : rien ne bouge.
  // ⛔ Si le MJ a modifié la partie entre-temps, il fait autorité : au redémarrage, il POUSSE son
  // état local au lieu de relire l'état partagé (voir `reprise` plus bas).
  /** Campagne chargée hors ligne, pour savoir au retour du réseau si le MJ l'a modifiée. */
  let campagneHorsLigne = /** @type {string|null} */ (null);
  /** Le réseau revient après un démarrage local : on redémarre en ligne, consigne posée. */
  const repartirEnLigne = () => {
    const modifiee = campagneHorsLigne !== null && JSON.stringify(store.getCampaign()) !== campagneHorsLigne;
    try {
      sessionStorage.setItem(CLE_REPRISE_HORS_LIGNE, modifiee ? 'pousser' : 'relire');
    } catch {
      // Sans sessionStorage, le redémarrage relit l'état partagé : le cas prudent.
    }
    location.reload();
  };
  const tentative = connectSession({
    injectedTransport: options.transport || null,
    firebaseConfig: options.firebaseConfig || null,
    sessionId,
    role: 'gm',
    loginHost: panelContainer,
    onStatus: networkStatus.update,
    // A13 : SDK injoignable au démarrage puis CDN revenu — même reprise qu'une connexion tardive.
    onSdkRetabli: repartirEnLigne,
  });
  const connexion = await attendreConnexion(tentative, options.connexionDelaiMs ?? CONNEXION_DEADLINE_MS);
  transport = connexion.transport;
  signalerTransport(transport);
  movePlanning.setTransport(transport);
  if (connexion.delaiDepasse) {
    networkStatus.update('offline');
    tentative.then(
      (tardif) => {
        if (tardif) repartirEnLigne();
      },
      () => {}
    );
  }
  /** Consigne laissée par un démarrage hors ligne qui a retrouvé le réseau, lue une seule fois. */
  let reprise = /** @type {string|null} */ (null);
  try {
    reprise = sessionStorage.getItem(CLE_REPRISE_HORS_LIGNE);
    sessionStorage.removeItem(CLE_REPRISE_HORS_LIGNE);
  } catch {
    reprise = null;
  }

  networkStatus.bindTransport(transport);

  const transportExtended = /** @type {any} */ (transport);
  // Vrai pendant qu'un INSTANTANÉ lu sur le réseau remplace la campagne : le réécrire aussitôt
  // ne servirait à rien. ⛔ Plus jamais posé autour d'un événement reçu (audit du 08/11, A4) :
  // la tablette se tait en présence du MJ (D-5), c'est donc au MJ d'écrire les coups qu'elle
  // joue — sans quoi ils ne vivaient qu'en mémoire, jusqu'à la prochaine mutation du MJ.
  let applyingRemote = false;
  // Compteur des mutations de campagne qui ne viennent pas d'un instantané relu. Une reprise
  // le relève à son départ : s'il a bougé à l'arrivée, l'instantané est plus vieux que l'écran
  // (A8).
  let generationCampagne = 0;
  /** Pose `map.ran` quand un pion lié finit un déplacement au-delà de sa Marche (L6) ; câblé avec la liaison. */
  let reportMove = (/** @type {string} */ _tokenId, /** @type {import('../core/types.js').Cell[]} */ _path) => {};
  /** Pose `map.turnReset` quand le mouvement du tour d'un pion lié est annulé ; câblé avec la liaison. */
  let reportTurnReset = (/** @type {string} */ _tokenId) => {};
  const snapshotSaver = createSnapshotSaver({
    capture: () => {
      // Une campagne pas encore chargée ne s'écrit jamais : elle écraserait la vraie.
      if (!store.getCampaign()) return null;
      const snapshot = { ...createSnapshotPayload(), eventCursor: transportExtended.getSnapshotEventCursor?.() };
      const diagnostic = transportExtended.getSnapshotSizeDiagnostic?.(snapshot);
      if (diagnostic?.severity === 'warning') networkStatus.update('warning', diagnostic.message);
      return snapshot;
    },
    save: async (snapshot) => {
      await transportExtended.saveSnapshot(snapshot);
      networkStatus.diagnostics.recovered('firestore', 'Sauvegarde');
    },
    onError: (error) => {
      networkStatus.diagnostics.failed('firestore', 'Sauvegarde');
      networkStatus.update('error', error);
    },
  });

  function scheduleSnapshot() {
    if (!transportExtended?.saveSnapshot || applyingRemote) return;
    snapshotSaver.schedule();
  }

  // Toute mutation du store est une occasion, pour l'autorité de vision, de constater
  // qu'elle a changé — déplacement de pion venu du réseau compris. C'est ce qui rend la
  // publication indépendante des frames que le navigateur veut bien accorder.
  // ── L'étage que regarde le MJ est SON point de vue (audit du 22/09, A5) ─────────────────
  //
  // Même règle que UX-10 côté joueurs : mémorisé localement, jamais repris du document. La
  // tablette réécrit l'instantané avec SON `activeLevelId` ; le reprendre au F5 déplaçait le
  // MJ sur l'étage choisi par la table — dans son dos (règle 4).
  const CLE_ETAGE_MJ = `rpg_gm_level_${sessionId}`;
  const lireEtageMemorise = () => {
    try {
      return localStorage.getItem(CLE_ETAGE_MJ) || null;
    } catch {
      return null;
    }
  };
  /** @param {string|null} levelId */
  const memoriserEtage = (levelId) => {
    try {
      if (levelId) localStorage.setItem(CLE_ETAGE_MJ, levelId);
    } catch {
      // Stockage plein ou refusé : on perd la mémoire de l'étage au F5, rien de plus.
    }
  };
  // Lu AVANT tout abonnement : la restauration ci-dessous notifie les abonnés.
  const etageMemorise = lireEtageMemorise();

  // ⛔ Audit du 21/12, C1-1 : la frise part AVEC le tour — un `turn.select` sans `order` l'efface
  // chez la tablette. Elle part aussi seule : le combattant actif peut ne pas avoir de pion posé.
  const publishCurrentTurn = () => {
    const turn = store.getTurn();
    const frise = store.getTurnOrder();
    if (!turn && !frise) return;
    transport?.publish({
      type: 'turn.select',
      payload: turnSelectPayload(turn, frise),
      at: Date.now(),
      by: 'gm',
    });
  };

  // À l'arrivée d'une présence joueurs, le MJ republie le tour courant (non persisté dans
  // l'instantané Firestore), pour qu'une tablette rechargée en cours de tour retrouve son état.
  const knownPlayerClientIds = new Set(
    getPresenceList().filter((client) => client.role === 'players').map((client) => client.clientId)
  );
  const unsubscribePlayerPresence = subscribePresence(() => {
    const players = getPresenceList().filter((client) => client.role === 'players');
    let arrived = false;
    for (const client of players) {
      if (!knownPlayerClientIds.has(client.clientId)) arrived = true;
    }
    knownPlayerClientIds.clear();
    for (const client of players) knownPlayerClientIds.add(client.clientId);
    if (arrived) publishCurrentTurn();
  });

  let lastTurnSignature = '';
  const unsubscribeStore = store.subscribe((change) => {
    // Retrait local ou reçu (`level.delete`) : les deux passent par `store.removeLevel`.
    if (change?.removedLevelId) forgetLevelFog(change.removedLevelId);
    const moveState = store.getState();
    const visibleStack = getEffectiveStack(moveState.campaign, moveState.activeLevel);
    movePlanning.clearIfLevelOutside(visibleStack.map((l) => l.id));
    const turn = store.getTurn();
    const turnSignature = turn ? `${turn.tokenId}:${turn.spentCells}` : '';
    const turnChanged = turnSignature !== lastTurnSignature;
    lastTurnSignature = turnSignature;
    const selectedLevel = moveState.selectedToken
      ? (visibleStack.find((l) => l.id === moveState.selectedToken?.levelId) ?? null)
      : moveState.activeLevel;
    if (!change?.session || turnChanged) movePlanning.reconcile(moveState.selectedToken, selectedLevel);
    memoriserEtage(store.getActiveLevelId());
    // Étage affiché changé pendant une demande de point d'impact : le bandeau le dit.
    refreshImpactBanner();
    syncVision();
    requestRender();
    // Un masque de session n'est pas dans l'instantané : rien à réécrire dans Firestore (C2).
    if (!change?.session) {
      if (!applyingRemote) generationCampagne += 1;
      scheduleSnapshot();
    }
  });

  /** @type {(() => void)|null} */
  let unsubscribeEvents = null;

  /**
   * Congédie cette session MJ, parce qu'un autre poste a repris la main.
   *
   * L'ordre compte : on cesse d'abord d'écouter, puis on coupe le transport — l'inverse
   * laisserait passer les événements déjà en vol vers un store qu'on vient d'abandonner. Le
   * minuteur d'instantané est annulé pour la même raison : il écrirait l'état d'un poste qui
   * n'a plus autorité.
   *
   * @param {string} [label] Étiquette du poste qui a demandé l'éviction, si connue
   */
  function acceptEviction(label) {
    unsubscribeEvents?.();
    unsubscribeEvents = null;
    movePlanning.dispose();
    // Le transport va être coupé : sans ce retrait, un MJ congédié qui revient au premier plan
    // relancerait une resynchro sur un transport déconnecté et se verrait afficher une erreur
    // réseau purement cosmétique par-dessus l'écran d'éviction.
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityRestored);
    }
    snapshotSaver.stop();
    try {
      transport?.disconnect();
    } catch (err) {
      // Un transport déjà tombé ne doit pas empêcher l'écran de s'afficher.
      console.warn('Déconnexion du transport après éviction :', err);
    }
    networkStatus.update('error', 'session MJ reprise sur un autre écran');
    showEvictionOverlay({ sessionId, label });
  }

  if (transport) {
    unsubscribeEvents = transport.subscribe((event) => {
      if (!event.recovered && transportExtended.isOwnEvent?.(event)) return;

      // Une éviction n'est pas une mutation de l'état de jeu : elle ne passe pas par
      // `applyNetworkEvent`, qui l'ignore d'ailleurs silencieusement côté joueurs. Et le test
      // d'événement propre ci-dessus suffit à ne pas se congédier soi-même — c'est lui qui
      // distingue l'écho de sa propre publication de la demande d'un autre poste.
      if (event.type === SESSION_EVICT_GM_EVENT) {
        // L'étiquette du poste qui congédie n'est pas dans le payload : elle est lue dans le
        // registre de présence à partir du `clientId` que le transport attache à tout
        // événement. Un poste qui se décrirait lui-même dans son payload donnerait une
        // deuxième source à tenir d'accord avec la première.
        const auteur = getPresenceList().find((c) => c.clientId === event.clientId);
        acceptEviction(auteur?.label);
        return;
      }

      // Une demande de vision n'est pas une mutation de l'état de jeu : elle ne passe pas par
      // `applyNetworkEvent`, qui la laisserait tomber silencieusement. Elle est traitée ici,
      // parce que c'est ici que vivent le cache de signature et l'autorité qui recalcule.
      if (event.type === VISION_REQUEST_EVENT) {
        scheduleVisionResend();
        // Amendement C-8 (10/09/2026) : la demande signifie « je n'ai rien, envoie tout ce que
        // tu as », pas « je n'ai rien pour MON étage ». `scheduleVisionResend` ne republie, via
        // `syncVision`, que les étages porteurs d'un PJ — un étage exploré puis quitté n'a plus
        // de signature qui bouge et ne serait donc jamais rediffusé par cette seule voie. On
        // republie ici, directement, le masque exploré de CHAQUE étage détenu dans
        // `exploredFogMap`, qui est l'autorité. ⚠ Publier trois à huit étages d'un coup est
        // volontaire, pas une rafale à corriger : `scheduleFogPublish` throttle chaque étage
        // séparément (1 Hz, un minuteur par `levelId`).
        for (const [levelId, fog] of exploredFogMap) {
          scheduleFogPublish(levelId, fog);
        }
        // ⛔ Audit du 08/11, A2 : après un F5 du MJ, `exploredFogMap` ne contient que les étages
        // rechargés depuis — ceux d'un PJ, ou affichés. Un étage exploré puis quitté n'y est
        // pas, alors que son masque est dans le stockage du poste MJ. On le republie TEL QUEL,
        // sans le décoder : c'est exactement l'exploré enregistré.
        for (const level of store.getRenderSnapshot().campaign?.levels ?? []) {
          if (exploredFogMap.has(level.id)) continue;
          const png = store.getSessionFog(level.id);
          if (!png) continue;
          transport?.publish({ type: 'fog.update', payload: { levelId: level.id, png }, at: Date.now(), by: 'gm' });
        }
        publishCurrentTurn();
        return;
      }

      // Un ping n'est pas une mutation de l'état de jeu : il ne passe pas par
      // `applyNetworkEvent`, il n'a rien à persister et il ne doit surtout pas se rejouer. Le cas
      // n'arrive qu'entre deux postes MJ — l'émission est réservée au MJ (CdC §5.5) — mais le
      // traiter coûte trois lignes et évite qu'un second écran reste muet sans qu'on sache pourquoi.
      if (event.type === 'ping') {
        const p = /** @type {any} */ (event.payload) || {};
        if (p.mapPos && Number.isFinite(p.mapPos.x) && Number.isFinite(p.mapPos.y)) {
          // ⛔ `Date.now()` local, pas `event.at`. Voir `PING_DURATION_MS`.
          currentPing = { levelId: p.levelId, mapPos: p.mapPos, at: Date.now() };
          requestRender();
        }
        return;
      }


      // ⛔ **`level.show` est ignoré ici, et c'est le miroir exact d'UX-10.** L'étage affiché du
      // MJ est son propre point de vue : ce n'est pas parce qu'il vient d'emmener la table sur un
      // étage que le sien doit y basculer aussi — les deux vues restent aussi découplées dans ce
      // sens qu'elles le sont déjà dans l'autre.
      //
      // ⚠ Il est écarté **avant** `applyNetworkEvent` et non dans le réducteur, exactement comme
      // `level.select` l'est côté joueurs dans `js/app/player.js` : le réducteur est partagé par
      // les deux vues, et la tablette, elle, doit continuer de l'appliquer.
      //
      // ⚠ **AUCUN TEST NE DISTINGUE CE FILTRE, et il faut le dire ici.** Mutation faite le
      // 07/09/2026 : filtre retiré, les cinq tests de `levelSwitch.spec.mjs` restent verts.
      // La raison est structurelle, pas un trou de couverture : le bouton publie toujours
      // l'étage **actif du MJ**, et `level.select` synchronise déjà les postes MJ entre eux —
      // un second MJ est donc TOUJOURS déjà sur cet étage quand le `level.show` lui arrive.
      // Le garde est défensif : il tient si un émetteur publie un jour un autre étage. Même
      // profil que la dette E-3 de `QUESTIONS-EN-ATTENTE.md`. ⛔ Ne pas le retirer au motif
      // qu'il est vert sous mutation.
      if (event.type === 'level.show') return;

      // Position d'avant, lue AVANT que l'événement ne la remplace. Le payload porte
      // normalement `from`, mais s'y fier seul laisserait le trajet non révélé sur un
      // client qui l'omet — et rien ne le signalerait.
      const payload = /** @type {any} */ (event.payload) || {};
      const avant =
        event.type === 'token.move'
          ? store.getCampaign()?.tokens.find((t) => t.id === payload.tokenId)?.cell ?? null
          : null;

      // ── C3 : le MJ ARBITRE deux coups vers la même case (D-10, tranché le 23/09/2026) ──────
      //
      // La table a joué vers une case que le MJ occupe déjà — chacun avant d'avoir reçu le coup de
      // l'autre. Refuser en silence laissait les deux écrans diverger jusqu'au F5. Le MJ garde son
      // coup et publie deux `token.move` ordinaires, dans cet ordre (RTDB conserve l'ordre d'un
      // même émetteur) :
      //   1. le pion de la table revient à sa case d'origine — `refus: 'occupied'` fait afficher
      //      à la tablette le retour « case occupée » ;
      //   2. l'occupant est réannoncé à sa case : la tablette, qui avait refusé le coup du MJ pour
      //      la même raison, peut maintenant l'appliquer, la case venant d'être libérée.
      if (!event.recovered && event.type === 'token.move' && event.by === 'players' && payload.tokenId && payload.to) {
        const occupant = store.findMoveConflict(payload.tokenId, payload.to);
        if (occupant && avant) {
          const now = Date.now();
          transport?.publish({
            type: 'token.move',
            payload: {
              tokenId: payload.tokenId, from: payload.to, to: avant, path: [payload.to, avant],
              startedAt: now, refus: 'occupied',
            },
            at: now,
            by: 'gm',
          });
          transport?.publish({
            type: 'token.move',
            payload: {
              tokenId: occupant.id, from: occupant.cell, to: occupant.cell, path: [occupant.cell],
              startedAt: now,
            },
            at: now,
            by: 'gm',
          });
          return;
        }
      }

      // ⛔ Pas d'`applyingRemote` ici (A4) : la mutation reçue doit être écrite par le MJ.
      const mute = applyNetworkEvent(event);
      if (event.type === 'level.variant' || event.type === 'scene.load' || event.type === 'level.add') {
        clearAllBackgroundFailures();
      }
      if (mute && event.type === 'turn.undo') {
        publishCurrentTurn();
        // Contrat §10 (v2) : l'outil MJ rend l'Action du Tour. Pas pour un événement rejoué.
        if (!event.recovered && payload.tokenId) reportTurnReset(payload.tokenId);
      }
      if (!event.recovered && event.type === 'token.move' && event.by === 'players' && payload.tokenId && !payload.refus && Array.isArray(payload.path)) {
        reportMove(payload.tokenId, payload.path);
      }

      // ── UX-10 : le franchissement ne fait plus basculer AUCUN écran ────────────────────
      //
      // ⛔ **Le bloc de bascule automatique du lot 3 (S-04) est retiré ici, cadenas compris.**
      // Il faisait suivre le MJ au pion qui montait, et publiait un `level.select` qui emmenait
      // la table avec lui.
      //
      // La raison est la règle qui gouverne toute cette vague : **rien ne se déplace dans le dos
      // de personne**. Et elle mord plus fort ici qu'ailleurs, parce que la vue joueurs est **une
      // seule tablette partagée** : suivre le pion qui monte emmenait toute la table et
      // abandonnait les personnages restés en bas.
      //
      // L'étage d'arrivée devient simplement **connu** — son masque exploré existe dès que le
      // pion y voit — et il est donc offert dans le sélecteur des joueurs (UX-12). La table y va
      // quand elle décide d'y aller. Le pion monté cesse d'apparaître sur l'étage affiché :
      // c'est vrai, et c'est lisible.
      //
      // ⚠ Le cadenas 🔒 disparaît avec ce bloc : il n'existait que pour se soustraire à cette
      // bascule. Un cadenas qui ne suspend plus rien serait un contrôle qui ment, exactement le
      // défaut que ce lot corrige ailleurs.
      //
      // ── UX-10 : l'étage d'arrivée devient CONNU, sans que personne n'y soit emmené ────────
      //
      // ⭐ Ce n'est plus câblé ICI. `applyNetworkEvent`, juste au-dessus, a déjà muté le store —
      // et cette mutation a déjà notifié `syncVision` **synchroniquement**, avant que ce point du
      // code soit atteint (`notifySubscribers` dans `state/store.js` appelle ses abonnés en
      // ligne). `syncVision` calcule désormais la vision de tout étage qui porte un PJ, celui
      // d'arrivée compris, la publie — masque exploré ET masque visible, pas seulement le premier
      // comme le faisait ce bloc — et rend donc ce recalcul spécifique redondant. Un bloc dupliqué
      // manuellement ici referait le même travail deux fois pour rien.
      //
      // Preuve par mutation, gardée dans le rapport de la tranche qui a retiré ce bloc (09/09) :
      // le supprimer laisse verts `tests/multiLevelJourney.spec.mjs` (l'étage devient connu) et
      // `tests/levelSwitch.spec.mjs` (franchissement, groupe séparé).

      // Un déplacement venu de la table est un trajet **marché** : tout ce qui a été
      // aperçu en chemin reste acquis (critère 7). C'est ici, et nulle part ailleurs,
      // que le MJ — seule autorité de vision — peut le savoir : la mutation ne lui
      // laisse que la case d'arrivée.
      if (mute && event.type === 'token.move') {
        const token = store.getCampaign()?.tokens.find((t) => t.id === payload.tokenId) ?? null;
        // D6-B + UX-10 : révéler le trajet marché sur l'étage PROPRE du pion (qui peut différer
        // de l'étage affiché côté MJ, notamment pour un pion d'étage inférieur en vue empilée).
        const level = token
          ? (store.getCampaign()?.levels.find((l) => l.id === token.levelId) ?? null)
          : null;
        if (level && token) {
          const depart = payload.from ?? avant;
          const trajet =
            Array.isArray(payload.path) && payload.path.length > 0
              ? payload.path
              : depart
                ? cellsAlongPath(depart, token.cell)
                : [];
          revealAlongMove(level, token, trajet);
        }
      }
    });
    try {
      const snapshot = /** @type {any} */ (await transport.snapshot());
      applyingRemote = true;
      try {
        if (reprise === 'pousser') {
          // Le MJ a modifié la partie hors ligne : son état local fait autorité. Il l'écrit, et le
          // publie en `scene.load` — instantané absolu, rejouable — pour que la table le suive.
          store.loadFromLocalStorage(sessionId);
        } else if (snapshot && (snapshot.campaign || snapshot.levels)) {
          store.restoreFromSnapshot(snapshot, { sessionId, activeLevelId: etageMemorise ?? undefined });
        } else {
          store.loadFromLocalStorage(sessionId);
          const persistenceError = store.getLastPersistenceError();
          if (persistenceError) networkStatus.update('error', persistenceError);
        }
      } finally {
        applyingRemote = false;
      }
    } catch (error) {
      networkStatus.update('error', error);
      store.loadFromLocalStorage(sessionId);
    }
    if (reprise === 'pousser' && store.getCampaign()) {
      scheduleSnapshot();
      transport.publish({ type: 'scene.load', payload: createSnapshotPayload(), at: Date.now(), by: 'gm' });
    }
  } else {
    store.loadFromLocalStorage(sessionId);
    const persistenceError = store.getLastPersistenceError();
    if (persistenceError) networkStatus.update('error', persistenceError);
    if (connexion.delaiDepasse) campagneHorsLigne = JSON.stringify(store.getCampaign());
  }

  // Liaison outil MJ Warhammer (docs/CONTRAT-LIAISON-OUTIL-MJ.md) : onglet du même navigateur,
  // même origine. Ouverte après le chargement de la campagne, pour que l'instantané reçu trouve
  // les pions liés déjà là.
  let liaisonConnectee = false;
  /**
   * Bandeau du mode « point d'impact ». La case se vise sur l'étage de la demande (celui du
   * lanceur posé) : si le MJ en regarde un autre, le bandeau le lui dit — l'écran ne bascule pas
   * de lui-même.
   * @param {{ label: string, radiusCells: number, levelId: string }} query
   */
  const impactBanner = (query) => {
    const n = query.radiusCells;
    const active = store.getActiveLevelId();
    const ailleurs = active !== query.levelId ? store.getCampaign()?.levels.find((l) => l.id === query.levelId) : null;
    // Deux temps du visé : tant que rien n'est posé, le MJ cherche sa case ; une fois le cercle
    // sur la table, il l'ajuste autant qu'il veut, et c'est Entrée — pas le clic — qui répond.
    const hint = impactAiming
      ? (ailleurs
        ? `affiche l’étage « ${ailleurs.name} » pour ajuster ; Entrée valide, Échap annule`
        : 'déplace le cercle ; Entrée valide, Échap annule')
      : (ailleurs
        ? `affiche l’étage « ${ailleurs.name} » pour viser ; Échap annule`
        : 'clique une case ; Échap annule');
    return {
      text: `Point d’impact : ${query.label} · rayon ${String(n).replace('.', ',')} case${n > 1 ? 's' : ''} —`,
      hint,
    };
  };
  const mjLink = startMjLink({
    store,
    publish: (type, payload) => transport?.publish({ type, payload, at: Date.now(), by: 'gm' }),
    playFx: (fx, tokenId) => {
      fxLayer.play(fx, { tokenId, now: Date.now(), reducedMotion: prefersReducedMotion() });
      requestRender();
    },
    // Attaque (contrat §9.3, CdC §7) : l'écran MJ la joue toujours, aucun test de visibilité ici.
    playAttack: (op) => {
      fxLayer.playAttack(op, { now: Date.now(), reducedMotion: prefersReducedMotion() });
      requestRender();
    },
    createToken,
    activeLevelId: () => store.getActiveLevelId(),
    sessionId,
    // Frise d'initiative : vision courante lue sur le masque de l'étage PROPRE de chaque
    // pion (amendement UX-15 — aucun test d'« étage affiché » côté MJ).
    isCellVisible: isTurnCellVisible,
    onStatus: (status) => {
      const connected = status === 'connected';
      if (liaisonConnectee && !connected) networkStatus.diagnostics.failed('mj-link', 'Échange entre onglets');
      if (!liaisonConnectee && connected) networkStatus.diagnostics.recovered('mj-link', 'Échange entre onglets');
      liaisonConnectee = connected;
    },
    // Démontage (contrat §8.2) : le cavalier attend en réserve que le MJ touche une case adjacente.
    onRiderToPlace: (tokenId, around) => gmPanel?.armRiderPose?.(tokenId, around),
  });
  const mjLinkHeartbeat = mjLink ? setInterval(mjLink.tick, MJ_LINK_PING_MS) : null;
  if (mjLink) reportMove = (tokenId, path) => { mjLink.reportMove(tokenId, path); };
  if (mjLink) reportTurnReset = (tokenId) => { mjLink.reportTurnReset(tokenId); };
  if (mjLink) {
    engagementPairs = () => mjLink.engagements();
    activeTurnRef = () => mjLink.activeTurn();
    mjLink.subscribe(() => requestRender());
    // Point d'impact d'un sort de zone (contrat §10.1) : une demande arme le mode de l'écran MJ,
    // sa fin (répondue, annulée, perdue) le quitte. Quitter le mode autrement (Échap, autre outil)
    // est un abandon : `cancelImpact` l'envoie, et ne fait rien si la demande est déjà close.
    /** @param {{ label: string, radiusCells: number, levelId: string }} query */
    const armImpact = (query) => gmPanel?.armImpactPick({
      ...impactBanner(query),
      onLeave: () => { mjLink.cancelImpact(); },
      // Le bouton n'existe que quand il y a quelque chose à valider : avant la pose, il n'y a pas
      // encore de point d'impact, et un bouton qui ne fait rien se clique quand même.
      onValidate: impactAiming ? () => { validateImpact(); } : null,
    });
    pendingImpact = () => mjLink.impact();
    refreshImpactBanner = () => {
      const query = mjLink.impact();
      if (query && gmPanel?.getActiveToolName?.() === 'impact-pick') armImpact(query);
    };
    mjLink.subscribeImpact((query) => {
      impactHoverCell = null;
      // Une demande finit sans avoir été validée : son cercle quitte la table. Échap, demande
      // remplacée, `mj.impactCancel` et déconnexion passent tous par ici ; la validation, elle, a
      // déjà remis `impactAiming` à null pour que le gabarit reste.
      if (impactAiming && query?.queryId !== impactAiming.queryId) removeImpactTemplate();
      if (query) {
        armImpact(query);
      } else if (gmPanel?.getActiveToolName?.() === 'impact-pick') {
        gmPanel.disarmActiveTool();
      }
      requestRender();
    });
  }

  /**
   * Le poste MJ dort aussi — c'est même celui dont on change d'onglet. Onglet masqué, il cesse
   * de rafraîchir son bail de rétention ; passé le délai de péremption, un autre poste purge
   * des événements qu'il n'a jamais lus et que le canal ne rejouera pas.
   *
   * ⛔ La relecture est conditionnée au bail réellement périmé, jamais au simple réveil :
   * l'instantané est réécrit 250 ms après chaque mutation, donc le relire sans raison ferait
   * régresser l'état de façon permanente. Voir la même garde dans `player.js`.
   */
  // Réessai d'une reprise ÉCHOUÉE, même règle que `player.js` (audit du 22/09, C5).
  /** @type {ReturnType<typeof setTimeout>|null} */
  let repriseDiffereeTimer = null;
  let delaiReprise = 2000;
  const planifierNouvelleReprise = () => {
    if (repriseDiffereeTimer !== null) return;
    repriseDiffereeTimer = setTimeout(() => {
      repriseDiffereeTimer = null;
      void onVisibilityRestored();
    }, delaiReprise);
    delaiReprise = Math.min(30_000, delaiReprise * 2);
  };

  const onVisibilityRestored = async () => {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (!transportExtended?.mayHaveMissedEvents?.()) return;
    // ⛔ Attente BORNÉE, comme dans `player.js` : la réouverture du canal passe par des
    // opérations réseau qui ne rejettent pas hors connexion, et ce code s'exécute justement
    // quand le réseau se rétablit à peine. Sans échéance, ce `await` pourrait ne jamais rendre
    // la main.
    const repere = generationCampagne;
    const reprise = (async () => {
      await transportExtended.resync();
      const snapshot = /** @type {any} */ (await transportExtended.snapshot());
      // ⛔ Audit du 08/11, A8 : la reprise peut rendre la main bien après l'échéance, l'interface
      // restant utilisable pendant l'attente. Si la campagne a bougé depuis son départ,
      // l'instantané est plus vieux que l'écran : l'appliquer ramènerait un pion en arrière, dans
      // le dos du MJ (règle 4). Le MJ fait autorité et ses coups sont déjà écrits ; on garde son
      // état. ⚠ Limite assumée : un coup de la table joué pendant l'absence du MJ ET purgé du
      // canal n'est alors pas rattrapé — triple coïncidence, contre une perte certaine du coup
      // que le MJ vient de jouer.
      if (generationCampagne !== repere) return;
      applyingRemote = true;
      try {
        if (snapshot && (snapshot.campaign || snapshot.levels)) {
          // L'étage que le MJ regarde MAINTENANT, pas celui de l'instantané (A5).
          store.restoreFromSnapshot(snapshot, {
            sessionId,
            activeLevelId: store.getActiveLevelId() ?? undefined,
          });
        }
      } finally {
        applyingRemote = false;
      }
    })();
    reprise.then(
      () => { delaiReprise = 2000; },
      () => planifierNouvelleReprise()
    );
    try {
      await withDeadline(reprise, 'resynchro au réveil');
    } catch (error) {
      networkStatus.update('error', error);
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityRestored);
  }

  gmPanel = panelContainer
    ? createGMPanel(panelContainer, {
        transport: transport || undefined,
        resolveUrl: resoudreUrl,
        // Recette G-7/G-8 (E-1) : « Charger » de nouveau retente un fond en échec.
        onSceneLoaded: () => {
          clearAllBackgroundFailures();
          gmPanel?.reportLevelMediaStatus('clear');
        },
        onVariantChanged: () => clearAllBackgroundFailures(),
        sessionId,
        mjLink,
        getExploredFog: (levelId) => getExploredFog(levelId || store.getActiveLevelId() || ''),
        // ⛔ H-2 : l'étage DONNÉ fait foi. Ce rappel relisait `store.getActiveLevel()` quoi
        // qu'on lui passe — c'était le quatrième maillon du défaut, et celui qui publiait le
        // `fog.update` sur le mauvais étage même une fois les trois autres corrigés.
        scheduleFogPublish: (levelId = null, immediate = true) => {
          const cible = levelId ?? store.getActiveLevelId();
          const fog = cible ? getExploredFog(cible) : null;
          if (cible && fog) scheduleFogPublish(cible, fog, immediate);
        },
        requestRender: () => requestRender(),
        onAddWall: (levelId, wall) => {
          if (transport) {
            transport.publish({
              type: 'wall.add',
              payload: { levelId, wall },
              at: Date.now(),
              by: 'gm',
            });
          }
        },
        onRemoveWall: (levelId, wall) => {
          if (transport) {
            transport.publish({
              type: 'wall.remove',
              payload: { levelId, wall },
              at: Date.now(),
              by: 'gm',
            });
          }
        },
        onAddLink: (link) => {
          transport?.publish({ type: 'link.add', payload: { link }, at: Date.now(), by: 'gm' });
        },
        onRemoveLink: (linkId) => {
          transport?.publish({ type: 'link.delete', payload: { linkId }, at: Date.now(), by: 'gm' });
        },
        // Le panneau affiche et demande ; il ne connaît ni le registre de présence ni le
        // `clientId` du transport. Les deux restent ici.
        getOtherGmSessions: () => listOtherGmClients(transportExtended?.clientId ?? ''),
        onEvictOtherGms: () => {
          if (!transport) return false;
          transport.publish({
            type: SESSION_EVICT_GM_EVENT,
            payload: {},
            at: Date.now(),
            by: 'gm',
          });
          return true;
        },
      })
    : null;

  if (!store.getActiveLevelId()) {
    const firstLvl = store.getCampaign()?.levels[0];
    if (firstLvl) store.selectLevel(firstLvl.id);
  }

  const initLevel = store.getActiveLevel();
  if (initLevel) {
    const initFog = getExploredFog(initLevel);
    if (initFog) scheduleFogPublish(initLevel.id, initFog, true);
  }
  syncVision();

  /**
   * Arbitrage à trois candidats — pion, lampe, porte — par distance en unités CARTE.
   *
   * ⭐ **Un seul point d'entrée pour le tap ET pour le glisser.** Le tap et le glisser doivent
   * désigner le même objet par construction, pas par ressemblance de deux hit-tests écrits
   * côte à côte : c'est ce doublon qui laissait le glisser saisir un pion à portée de marge
   * alors que le tap, lui, basculait la lampe plus proche.
   *
   * @param {import('../core/types.js').MapPoint} mapPos
   * @param {boolean} [exactTokenCellOnly] Pendant un trajet sélectionné, ne désigne un pion
   *   que si la cellule pointée appartient à son empreinte de grille.
   * @returns {{
   *   kind: 'token'|'light'|'portal'|null,
   *   tokenHit: ReturnType<typeof findHitToken>,
   *   lightHit: ReturnType<typeof findHitLight>,
   *   portalHit: ReturnType<typeof findHitPortal>,
   * }}
   */
  function arbitrateHit(mapPos, exactTokenCellOnly = false) {
    const state = store.getState();
    if (!state.activeLevel) {
      return { kind: null, tokenHit: null, lightHit: null, portalHit: null };
    }
    const stack = getEffectiveStack(state.campaign, state.activeLevel);
    const grid = gridFor(state.activeLevel);
    const mapExtent = grid.mapExtent();
    const allTokens = state.campaign?.tokens ?? [];

    // Aucun `filter` sur `hidden` : le MJ doit pouvoir désigner un PNJ caché. En vue empilée
    // (D6-B), on parcourt la pile de haut en bas et on s'arrête dès qu'un étage supérieur
    // occulte le point touché — un pion couvert sous un plancher supérieur n'est jamais saisi.
    let tokenHit = null;
    if (exactTokenCellOnly) {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (i < stack.length - 1 && isPointOccludedAbove(i, mapPos, stack, mapExtent)) break;
        const floor = stack[i];
        const floorGrid = gridFor(floor);
        const tappedCell = floorGrid.cellFromPoint(mapPos);
        const exactToken = tappedCell
          ? exactTokenAtCell(floor, tappedCell, allTokens, {
              grid: floorGrid,
              filter: (t) => !isTokenOccludedAbove(i, t, floorGrid, stack, mapExtent),
            })
          : null;
        if (exactToken) {
          tokenHit = { token: exactToken, dist: 0 };
          break;
        }
      }
    } else {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (i < stack.length - 1 && isPointOccludedAbove(i, mapPos, stack, mapExtent)) break;
        const floor = stack[i];
        const floorGrid = gridFor(floor);
        const hit = findHitToken(floorGrid, floor, mapPos, camera.zoom, allTokens, {
          filter: (t) => !isTokenOccludedAbove(i, t, floorGrid, stack, mapExtent),
          deprioritize: (t) => !!t.locked,
        });
        if (hit) {
          tokenHit = hit;
          break;
        }
      }
    }

    // Règle 4 (« rien ne se déplace dans le dos de personne ») : un repère masqué n'est jamais une cible.
    const reperesVisibles = reperesAffiches();

    // Même arbitrage par distance que la vue joueurs (js/ui/player/bootstrap.js) : le plus
    // proche gagne, comparé en unités CARTE — c'est elle qui porte la géométrie. Avant ce
    // chantier, le pion gagnait toujours ici, sans même la borne d'exactitude qu'avait la vue
    // joueurs ; un pion à portée de marge mais plus loin qu'une porte volait la désignation.
    const portalHit = reperesVisibles ? findHitPortal(grid, state.activeLevel, mapPos, camera.zoom) : null;

    // ⭐ La lampe (C-2) est un TROISIÈME candidat dans CETTE MÊME comparaison — ⛔ ne pas la
    // tester « avant » ou « après » les deux autres : c'est précisément l'ordre des branches
    // qui rendait une porte inatteignable derrière un pion, corrigé aujourd'hui, et que le
    // même défaut recréerait ici pour la lampe.
    const lightHit = reperesVisibles ? findHitLight(grid, state.activeLevel, mapPos, camera.zoom) : null;

    /** @type {Array<{ kind: 'token'|'light'|'portal', dist: number }>} */
    const candidates = [];
    // Priorité au premier candidat de la liste à distance égale — c'est le biais qui existait
    // déjà pour porte/pion (le pion gagnait une égalité stricte).
    if (tokenHit) candidates.push({ kind: 'token', dist: tokenHit.dist });
    if (lightHit) candidates.push({ kind: 'light', dist: lightHit.dist });
    if (portalHit) candidates.push({ kind: 'portal', dist: portalHit.dist });
    candidates.sort((a, b) => a.dist - b.dist);

    return {
      kind: candidates.length > 0 ? candidates[0].kind : null,
      tokenHit,
      lightHit,
      portalHit,
    };
  }

  /**
   * Tracé en cours du crayon (G-8) : points en pixels carte, étage, couleur et épaisseur figés au
   * `start` pour que changer de palette ou d'étage en plein geste ne le déforme pas. ⛔ Purement
   * local : rien n'est publié ni écrit au store avant `end` (règle réseau du projet).
   *
   * @type {{ levelId: string, points: import('../core/types.js').MapPoint[], color: string, width: number }|null}
   */
  let drawingInProgress = null;
  let drawingCounter = 0;

  /**
   * Une phase du geste de crayon. `start` ouvre le tracé, `move` l'allonge, `end` le clôt : il est
   * simplifié en coordonnées de cellule (lecture de géométrie), ajouté au store, puis publié UNE fois.
   *
   * @param {Extract<import('../input/gestures.js').InputIntention, { type: 'brushStroke' }>} intention
   */
  function drawStroke(intention) {
    const activeLevel = store.getActiveLevel();
    if (intention.phase === 'start') {
      if (!activeLevel) return;
      drawingInProgress = {
        levelId: activeLevel.id,
        points: [intention.mapPos],
        color: gmPanel?.drawingTools?.getColor() ?? '#ef4444',
        width: gmPanel?.drawingTools?.getWidth() ?? 0.15,
      };
    } else if (drawingInProgress) {
      drawingInProgress.points.push(intention.mapPos);
    }
    if (intention.phase === 'end' && drawingInProgress) {
      const stroke = drawingInProgress;
      drawingInProgress = null;
      const level = store.getRenderSnapshot().campaign?.levels.find((l) => l.id === stroke.levelId);
      if (level) {
        const grid = gridFor(level);
        const points = simplifyStroke(stroke.points.map((p) => grid.geometryPointFromMap(p)));
        if (points.length >= 2) {
          /** @type {import('../core/types.js').Drawing} */
          const drawing = {
            id: `drawing-${Date.now()}-${++drawingCounter}`,
            levelId: stroke.levelId,
            points,
            color: stroke.color,
            width: stroke.width,
          };
          try {
            store.addDrawing(drawing);
            transport?.publish({ type: 'drawing.add', payload: { drawing }, at: Date.now(), by: 'gm' });
          } catch (err) {
            // Plafond de traits atteint : jamais de refus muet, et rien n'est publié.
            gmPanel?.drawingTools?.setStatus(err instanceof Error ? err.message : String(err));
          }
        }
      }
    }
    requestRender();
  }

  /**
   * @param {import('../input/gestures.js').InputIntention} intention
   */
  function handleIntention(intention) {
    if (intention.type !== 'tap') cancelledMoveAt = null;
    if (intention.type === 'brushStroke') {
      const activeTool = gmPanel?.getActiveToolName?.() ?? 'none';
      if (activeTool === 'draw') {
        drawStroke(intention);
        return;
      }
      if (activeTool !== 'fog-reveal' && activeTool !== 'fog-hide') return;

      const activeLevel = store.getActiveLevel();
      if (!activeLevel) return;
      const fog = getExploredFog(activeLevel);
      if (!fog) return;

      const grid = gridFor(activeLevel);
      // ⛔ DEUX échelles, jamais une seule — E-11 : voir `js/vision/fog.js`.
      // Origine du MASQUE, pas du réseau : en hexagonal décalé (D-11) elles diffèrent.
      const { x: maskX, y: maskY } = grid.maskRect();
      const origin0 = { x: maskX, y: maskY };
      const { x: gridScaleX, y: gridScaleY } = grid.cellPitch();

      const radiusCells = gmPanel?.fogTools?.getBrushRadiusCells() ?? 1;
      const radiusPx = radiusCells * gridScaleX;

      if (intention.phase === 'start') {
        gmPanel?.fogTools?.pushUndoState();
      }

      if (activeTool === 'fog-reveal') {
        fog.paintDisc(intention.mapPos, radiusPx, origin0, gridScaleX, gridScaleY);
      } else if (activeTool === 'fog-hide') {
        fog.eraseDisc(intention.mapPos, radiusPx, origin0, gridScaleX, gridScaleY);
      }

      // Amendment A3: requestRender() à chaque coup de pinceau (start/move/end)
      requestRender();

      if (intention.phase === 'end') {
        scheduleFogPublish(activeLevel.id, fog);
      }
      return;
    }

    if (intention.type === 'panBy') {
      camera.setPan(
        camera.x - intention.deltaX / camera.zoom,
        camera.y - intention.deltaY / camera.zoom
      );
      persistCamera();
      requestRender();
      return;
    }

    if (intention.type === 'pinchZoom') {
      const before = camera.screenToMap(intention.center);
      camera.setZoom(camera.zoom * intention.scaleFactor);
      const after = camera.screenToMap(intention.center);
      camera.setPan(camera.x + before.x - after.x, camera.y + before.y - after.y);
      persistCamera();
      requestRender();
      return;
    }

    if (intention.type === 'tap') {
      const state = store.getState();
      if (!state.activeLevel) return;
      const activeLevel = state.activeLevel;
      const activeToolName = gmPanel?.getActiveToolName?.() ?? 'none';
      if (activeToolName !== 'none') cancelledMoveAt = null;

      if (activeToolName === 'impact-pick') {
        // Point d'impact (contrat §10.1) : la case cliquée, vide ou non, sur l'étage de la demande.
        // Un clic sur un autre étage ne pose rien : le bandeau dit lequel afficher.
        // ⭐ Le clic POSE, il ne répond pas. Le cercle arrive sur la table, les joueurs le voient,
        // et le MJ le replace autant qu'il veut ; c'est Entrée (ou « Valider ») qui répond.
        const query = pendingImpact();
        if (!query || query.levelId !== activeLevel.id) return;
        const grid = gridFor(activeLevel);
        const cell = grid.cellFromPoint(intention.mapPos);
        if (!cell) return;
        const vise = impactTemplate();
        if (vise) {
          const origin = grid.cellCenter(cell);
          store.moveTemplate(vise.id, origin, 0);
          transport?.publish({
            type: 'template.move',
            payload: { templateId: vise.id, origin, directionDeg: 0 },
            at: Date.now(),
            by: 'gm',
          });
        } else {
          /** @type {import('../core/types.js').Template} */
          const template = {
            ...impactCircle(grid, query.levelId, cell, query.radiusCells),
            id: `template-impact-${Date.now()}-${++impactTemplateCounter}`,
            visibleToPlayers: true,
          };
          store.placeTemplate(template);
          transport?.publish({ type: 'template.place', payload: { template }, at: Date.now(), by: 'gm' });
          impactAiming = { queryId: query.queryId, templateId: template.id };
          // Le bandeau passe au second temps : « déplace le cercle ; Entrée valide ».
          refreshImpactBanner();
        }
        impactHoverCell = null;
        requestRender();
        return;
      }

      if (activeToolName === 'draw-erase') {
        // Gomme (G-8) : le trait le plus proche du tap, sur l'étage affiché seulement.
        const grid = gridFor(activeLevel);
        const hit = findHitDrawing(grid, activeLevel.id, store.getRenderSnapshot().campaign?.drawings ?? [], intention.mapPos, camera.zoom);
        if (hit && store.removeDrawing(hit.drawing.id)) {
          transport?.publish({ type: 'drawing.remove', payload: { drawingId: hit.drawing.id }, at: Date.now(), by: 'gm' });
        }
        requestRender();
        return;
      }

      if (activeToolName === 'ping') {
        // Affichage local immédiat, sans attendre l'aller-retour réseau : le MJ doit voir que son
        // geste a porté, y compris hors ligne. C'est aussi ce qui rend le critère des 500 ms
        // mesurable sur le seul poste distant, sans confondre les deux délais.
        currentPing = { levelId: activeLevel.id, mapPos: intention.mapPos, at: Date.now() };
        // ⛔ `at` est envoyé pour l'ordonnancement du canal, PAS pour le rendu : chaque poste
        // réhorodate à la réception. Envoyer l'instant d'émission sans cette règle rendrait le
        // ping invisible sur une tablette dont l'horloge avance.
        transport?.publish({
          type: 'ping',
          payload: { levelId: activeLevel.id, mapPos: intention.mapPos },
          at: Date.now(),
          by: 'gm',
        });
        // Un ping est un geste ponctuel, pas un mode : rester armé ferait pointer au clic suivant,
        // qui est presque toujours destiné à autre chose.
        gmPanel?.disarmActiveTool?.();
        requestRender();
        return;
      }

      if (activeToolName === 'measure') {
        const grid = gridFor(activeLevel);
        if (!currentMeasure || currentMeasure.levelId !== activeLevel.id || currentMeasure.end !== null) {
          currentMeasure = {
            levelId: activeLevel.id,
            start: intention.mapPos,
            end: null,
            distance: 0,
          };
        } else {
          const cellA = grid.cellFromPoint(currentMeasure.start);
          const cellB = grid.cellFromPoint(intention.mapPos);
          const distance = (cellA && cellB) ? grid.distance(cellA, cellB) : 0;
          currentMeasure = {
            levelId: activeLevel.id,
            start: currentMeasure.start,
            end: intention.mapPos,
            distance,
          };
          // ⛔ Zéro publication réseau pour la mesure : c'est un geste local au MJ.
          gmPanel?.disarmActiveTool?.();
        }
        requestRender();
        return;
      }

      if (activeToolName === 'template-place') {
        if (gmPanel?.templateTools) {
          const cfg = gmPanel.templateTools.getConfig();

          // ⭐ **Une règle de geste, et aucun champ de plus** (UX-06) : l'outil de pose étant
          // armé, si le tap tombe sur un pion, l'origine s'accroche au centre de ce pion ;
          // sinon elle reste sous le doigt. Un souffle part d'une gueule, un tir part d'un
          // tireur, et viser le centre d'un pion à la main coûte un geste à chaque sort.
          //
          // ⛔ Le cône et la ligne ne RESTENT PAS attachés au pion : une fois posés, ils se
          // déplacent et pivotent à la main comme les autres (UX-06).
          //
          // ⭐ G-7 (cadrage du 04/12/2026, arbitrage 2) : seul le CERCLE peut rester attaché, et
          // seulement si le MJ coche « Attacher au pion touché » avant de poser — « fixe » par
          // défaut. Les trois cas que UX-06 laissait ouverts sont tranchés par le cadrage §1.2 :
          // pion supprimé, la zone part avec lui ; pion qui change d'étage, elle le suit ; pion
          // caché, elle se cache avec lui. Le glisser l'ignore (`findHitTemplate`).
          //
          // ⚠ Le centre se calcule comme le milieu du RECTANGLE que `findHitToken` teste, avec
          // les deux mêmes appels à `mapFromCellPoint` : ce qui est désigné et là où l'origine
          // se pose ne peuvent alors pas diverger. C'est volontairement solidaire de la
          // désignation, y compris de son défaut connu C-5 sur grille hexagonale — corriger
          // l'un sans l'autre les ferait se contredire.
          //
          // ⛔ **Désignation EXACTE, pas la tolérance de `findHitToken`.** Celle-ci applique une
          // marge de 24 px écran, plafonnée à 0,75 case : elle est faite pour *viser* un pion,
          // geste indulgent et réversible. Ancrer une origine demande l'inverse — de la
          // précision. Avec la marge, poser un mur de feu dans la case VOISINE du guerrier
          // faisait sauter l'origine sur le guerrier, et la ligne partait un demi-pas trop tôt.
          // Le brief dit « si le tap tombe sur un pion » : c'est la case, pas son voisinage.
          // ⛔ **Le CERCLE est exclu de l'accrochage, et c'est une décision du mainteneur
          // (17/08/2026) : « le cercle doit être 100 % libre par définition ».** Un cône part
          // d'une gueule et une ligne d'un tireur — leur origine EST un personnage. Un disque,
          // lui, se centre sur un point du terrain qu'on choisit, et le faire sauter sur un pion
          // parce que le doigt est tombé dessus retirerait au MJ le seul geste qui compte pour
          // cette forme.
          // G-7 : cercle à attacher — le tap DOIT tomber sur un pion, désigné exactement comme
          // pour l'accrochage. Ailleurs, rien n'est posé : un cercle fixe à la place d'une zone
          // demandée attachée serait un gabarit que personne n'a voulu.
          if (cfg.shape === 'circle' && cfg.attach) {
            const grilleZone = gridFor(activeLevel);
            const caseZone = grilleZone.cellFromPoint(intention.mapPos);
            const porteur = caseZone
              ? exactTokenAtCell(activeLevel, caseZone, state.campaign?.tokens ?? [], { grid: grilleZone })
              : null;
            if (!porteur) {
              gmPanel.templateTools.showHint('Touchez un pion pour y attacher le cercle.');
              return;
            }
            /** @type {import('../core/types.js').Template} */
            const zone = {
              id: cfg.templateId,
              levelId: porteur.levelId,
              shape: 'circle',
              origin: attachedTemplateOrigin(porteur, grilleZone, Date.now()),
              radiusCells: cfg.radiusCells,
              directionDeg: 0,
              widthCells: cfg.widthCells,
              color: cfg.color,
              visibleToPlayers: cfg.visibleToPlayers,
              attachedTo: porteur.id,
              ...(cfg.obscures ? { obscures: cfg.obscures } : {}),
            };
            store.placeTemplate(zone);
            transport?.publish({ type: 'template.place', payload: { template: zone }, at: Date.now(), by: 'gm' });
            gmPanel.templateTools.disarm();
            requestRender();
            return;
          }
          const accrochable = cfg.shape !== 'circle';
          const posGrid = gridFor(activeLevel);
          const tapCell = accrochable ? posGrid.cellFromPoint(intention.mapPos) : null;
          const hitToken = tapCell
            ? exactTokenAtCell(activeLevel, tapCell, state.campaign?.tokens ?? [], { grid: posGrid })
            : null;
          let origin = intention.mapPos;
          if (hitToken) {
            const size = hitToken.sizeCells || 1;
            const coinA = posGrid.mapFromCellPoint({ cellX: hitToken.cell.a, cellY: hitToken.cell.b });
            const coinB = posGrid.mapFromCellPoint({
              cellX: hitToken.cell.a + size,
              cellY: hitToken.cell.b + size,
            });
            origin = { x: (coinA.x + coinB.x) / 2, y: (coinA.y + coinB.y) / 2 };
          }

          /** @type {import('../core/types.js').Template} */
          const template = {
            id: cfg.templateId,
            levelId: activeLevel.id,
            shape: cfg.shape,
            origin,
            radiusCells: cfg.radiusCells,
            directionDeg: 0,
            widthCells: cfg.widthCells,
            color: cfg.color,
            visibleToPlayers: cfg.visibleToPlayers,
            // G-7, lot 2 : ténèbres, cercle seul (`getConfig` rend `null` pour les autres formes).
            ...(cfg.shape === 'circle' && cfg.obscures ? { obscures: cfg.obscures } : {}),
          };
          store.placeTemplate(template);
          transport?.publish({
            type: 'template.place',
            payload: { template },
            at: Date.now(),
            by: 'gm',
          });
          gmPanel.templateTools.disarm();
          requestRender();
        }
        return;
      }

      if (activeToolName === 'token-place') {
        // UX-08 : le pion généré se pose sur la case tapée. La construction et la publication
        // restent dans le panneau, qui tient le pion en attente et le transport — ici on ne
        // fournit que ce que seule la vue connaît : l'étage courant et la case sous le doigt.
        const grid = gridFor(activeLevel);
        const cell = grid.cellFromPoint(intention.mapPos);
        if (cell) gmPanel?.placePendingTokenAt?.(activeLevel.id, cell);
        return;
      }

      if (activeToolName === 'link-place') {
        const grid = gridFor(activeLevel);
        const cell = grid.cellFromPoint(intention.mapPos);
        if (cell) gmPanel?.linkEditor?.setEndpoint(activeLevel.id, cell);
        return;
      }

      if (activeToolName === 'wall-draw' || activeToolName === 'wall-delete') {
        const grid = gridFor(activeLevel);

        const subMode = gmPanel?.wallEditor?.getSubMode() ?? (activeToolName === 'wall-delete' ? 'supprimer' : 'tracer');
        if (subMode === 'tracer') {
          const snapPt = snapWallVertex(intention.mapPos, activeLevel, grid);
          gmPanel?.wallEditor?.addVertex(snapPt);
        } else if (subMode === 'supprimer') {
          const targetWall = findWallAt(intention.mapPos, activeLevel, grid);
          if (targetWall) {
            const removed = store.removeWall(activeLevel.id, targetWall);
            if (removed && transport) {
              transport.publish({
                type: 'wall.remove',
                payload: { levelId: activeLevel.id, wall: targetWall },
                at: Date.now(),
                by: 'gm',
              });
            }
          }
        }
        return;
      }

      if (activeToolName === 'light-place') {
        // ⭐ Poser (C-2, tranche 2) : le MJ tape une case → une lampe naît là, allumée, avec les
        // valeurs de `LIGHT_DEFAULT` — une seule source décide de ce qu'est « une lampe par
        // défaut » (constants.js), comme `TOKEN_TORCH_DEFAULT` pour la torche.
        const grid = gridFor(activeLevel);
        const cell = grid.cellFromPoint(intention.mapPos);
        if (cell) {
          const light = {
            id: `light-${Date.now()}-${++lightPlaceCounter}`,
            // ⛔ Le CENTRE de la case tapée, en `CellPoint` (audit du 22/09, E2). `light.at` est un
            // point fractionnaire à la convention de l'UVTT — `{cellX: a, cellY: b}` en désigne le
            // COIN, et le halo éclairait depuis là.
            at: grid.geometryPointFromMap(grid.cellCenter(cell)),
            ...LIGHT_DEFAULT,
          };
          store.placeLight(activeLevel.id, light);
          transport?.publish({
            type: 'light.place',
            payload: { levelId: activeLevel.id, light },
            at: Date.now(),
            by: 'gm',
          });
          requestRender();
        }
        return;
      }

      if (activeToolName === 'light-delete') {
        // Supprimer (C-2, tranche 2) : le MJ tape une lampe → elle disparaît, sans confirmation
        // — contrairement à un étage, une lampe se repose d'un tap (brief C-2 §4).
        const grid = gridFor(activeLevel);
        const hit = findHitLight(grid, activeLevel, intention.mapPos, camera.zoom);
        if (hit) {
          const removed = store.removeLight(activeLevel.id, hit.light.id);
          if (removed) {
            transport?.publish({
              type: 'light.delete',
              payload: { levelId: activeLevel.id, lightId: hit.light.id },
              at: Date.now(),
              by: 'gm',
            });
            requestRender();
          }
        }
        return;
      }

      const { kind: winner, tokenHit, lightHit, portalHit } = arbitrateHit(
        intention.mapPos,
        activeToolName === 'none' && !!state.selectedToken
      );

      if (winner === 'token' && tokenHit) {
        cancelledMoveAt = null;
        const stack = getEffectiveStack(state.campaign, activeLevel);
        const pionLevel = stack.find((l) => l.id === tokenHit.token.levelId) ?? activeLevel;
        // ── Franchir une liaison, côté MJ (combat du 21/11/2026) ─────────────────────────
        if (
          activeToolName === 'none' &&
          state.selectedTokenId === tokenHit.token.id &&
          stack.some((l) => l.id === tokenHit.token.levelId)
        ) {
          const pion = tokenHit.token;
          const caseTapee = gridFor(pionLevel).cellFromPoint(intention.mapPos);
          const liaison =
            caseTapee && caseTapee.a === pion.cell.a && caseTapee.b === pion.cell.b
              ? store.findLinkAtCell(pionLevel.id, caseTapee, { includeGmOnly: true })
              : null;
          if (liaison) {
            let destination;
            try {
              destination = movePlanning.withSuppressedReconcile(() => store.traverseLink(pion.id, liaison.link.id));
            } catch {
              moveZoneLayer.showDestinationFeedback(caseTapee ?? pion.cell, 'refused');
              requestRender();
              return;
            }
            movePlanning.cancel();
            transport?.publish({
              type: 'link.traverse',
              payload: { tokenId: pion.id, linkId: liaison.link.id, destination },
              at: Date.now(),
              by: 'gm',
            });
            requestRender();
            return;
          }
        }
        if (state.selectedTokenId !== tokenHit.token.id) {
          movePlanning.cancel();
          cancelledMoveAt = null;
          store.selectToken(tokenHit.token.id);
          movePlanning.start(tokenHit.token, pionLevel);
        }
        return;
      }

      if (winner === 'light' && lightHit) {
        cancelledMoveAt = null;
        const light = lightHit.light;
        // Bascule (C-2) : l'état ABSOLU est publié, jamais « inverse-le » (comme
        // `portal.toggle`) — c'est ce qui rend l'événement rejouable sans diverger.
        const targetOn = !(light.on !== false);
        store.setLightState(state.activeLevel.id, light.id, targetOn);
        transport?.publish({
          type: 'light.toggle',
          payload: { levelId: state.activeLevel.id, lightId: light.id, on: targetOn },
          at: Date.now(),
          by: 'gm',
        });
        return;
      }

      if (winner === 'portal' && portalHit) {
        cancelledMoveAt = null;
        const portal = portalHit.portal;
        /** @type {'open'|'closed'|null} */
        let targetState = null;
        if (portal.state === 'closed') {
          targetState = 'open';
        } else if (portal.state === 'open') {
          targetState = 'closed';
        }
        // Depuis `locked`, un tap ne fait rien **et le signale** (TRANCHE-L05-PORTES.md §7.6).
        // La seconde moitié de cette exigence manquait : le code sortait en silence, et un
        // geste sans effet ni explication ne se distingue pas d'une panne. C'est ce qui a fait
        // conclure que l'état verrouillé n'était pas implémenté, alors qu'il l'était.
        if (!targetState && portal.state === 'locked') {
          lockedPortalFlash = { portalId: portal.id, at: Date.now() };
          requestRender();
        }
        if (targetState) {
          store.setPortalState(state.activeLevel.id, portal.id, targetState);
          transport?.publish({
            type: 'portal.toggle',
            payload: {
              levelId: state.activeLevel.id,
              portalId: portal.id,
              state: targetState,
            },
            at: Date.now(),
            by: 'gm',
          });
        }
        return;
      }

      if (activeToolName === 'none' && state.selectedToken) {
        const selectedToken = state.selectedToken;
        const stack = getEffectiveStack(state.campaign, activeLevel);
        const selectedLevelIdx = stack.findIndex((l) => l.id === selectedToken.levelId);
        if (selectedLevelIdx < 0) {
          movePlanning.cancel();
          store.selectToken(null);
          return;
        }
        const selectedLevel = stack[selectedLevelIdx];
        const grid = gridFor(selectedLevel);
        const targetCell = grid.cellFromPoint(intention.mapPos);
        // D6-B : ne jamais envoyer un pion d'étage inférieur sous un plancher opaque au-dessus.
        const occludedTarget =
          selectedLevelIdx < stack.length - 1 &&
          isPointOccludedAbove(selectedLevelIdx, intention.mapPos, stack, grid.mapExtent());
        if (!targetCell || occludedTarget) {
          if (movePlanning.getPlan()?.steps.length) movePlanning.cancel();
          else store.selectToken(null);
          return;
        }
        const plan = movePlanning.getPlan();
        if (cancelledMoveAt && targetCell.a === cancelledMoveAt.a && targetCell.b === cancelledMoveAt.b) {
          cancelledMoveAt = null;
          movePlanning.cancel();
          store.selectToken(null);
          return;
        }
        cancelledMoveAt = null;
        const endpoint = plan?.steps.length ? plan.path[plan.path.length - 1] : null;
        if (endpoint && endpoint.a === targetCell.a && endpoint.b === targetCell.b) {
          const latest = store.getCampaign()?.tokens.find((item) => item.id === selectedToken.id);
          if (!latest) return;
          const validation = movePlanning.validate(latest, selectedLevel, (path, destination) => {
            if (store.findMoveConflict(latest.id, destination)) {
              moveZoneLayer.showDestinationFeedback(destination, 'occupied');
              return false;
            }
            const from = { ...latest.cell };
            const startedAt = Date.now();
            try { store.moveTokenToCell(latest.id, destination, { from, to: destination, path, startedAt }); }
            catch {
              moveZoneLayer.showDestinationFeedback(destination, 'occupied');
              return false;
            }
            transport?.publish({
              type: 'token.move', payload: { tokenId: latest.id, from, to: destination, path, startedAt },
              at: startedAt, by: 'gm',
            });
            reportMove(latest.id, path);
            store.selectToken(null);
            return true;
          });
          if (!validation.ok) moveZoneLayer.showDestinationFeedback(targetCell, 'refused');
          requestRender();
          return;
        }
        const activePlan = plan ?? movePlanning.start(selectedToken, selectedLevel);
        if (activePlan.reachable.has(cellKey(targetCell))) {
          movePlanning.extend(targetCell, selectedToken, selectedLevel);
        } else if (activePlan.steps.length) {
          movePlanning.cancel();
          cancelledMoveAt = { ...targetCell };
        } else {
          movePlanning.cancel();
          store.selectToken(null);
        }
        return;
      }

      store.selectToken(null);
      return;
    }

    if (intention.type === 'longPress') {
      const state = store.getState();
      if (!state.activeLevel) return;
      const grid = gridFor(state.activeLevel);

      // ⛔ **L'appui long arbitre en faveur de la PORTE, et c'est ici que ça se décide.**
      //
      // Deux gestes partagent désormais cet appui : verrouiller une porte (L-05) et retirer un
      // gabarit (UX-05). Un gabarit posé sur une porte — le cas courant, on souffle dans un
      // couloir — les rend ambigus. La porte gagne parce que c'est le geste le plus ancien et
      // le plus utilisé, et parce que ses conséquences sont asymétriques : une porte qu'on
      // rate se retape, un gabarit retiré par erreur se repose de zéro avec son rayon, sa
      // couleur et son orientation.
      //
      // ⚠ Ne pas « améliorer » cet ordre en départageant par distance ou par ce qui est
      // dessiné au-dessus : la règle doit rester lisible sans mesurer, sinon le MJ ne peut
      // pas prévoir ce que son doigt va faire.
      // Règle 4 (« rien ne se déplace dans le dos de personne ») : un repère masqué n'est jamais une cible.
      const hitPortal = reperesAffiches()
        ? findHitPortal(grid, state.activeLevel, intention.mapPos, camera.zoom)
        : null;
      if (hitPortal) {
        const portal = hitPortal.portal;
        const targetState = portal.state === 'locked' ? 'closed' : 'locked';
        store.setPortalState(state.activeLevel.id, portal.id, targetState);
        transport?.publish({
          type: 'portal.toggle',
          payload: {
            levelId: state.activeLevel.id,
            portalId: portal.id,
            state: targetState,
          },
          at: Date.now(),
          by: 'gm',
        });
        return;
      }

      const hitTemplate = findHitTemplate(
        state.activeLevel,
        state.campaign?.templates ?? [],
        intention.mapPos,
        camera.zoom,
        gridFor(state.activeLevel).cellPitch().x,
        false
      );
      if (hitTemplate && store.removeTemplate(hitTemplate.template.id)) {
        transport?.publish({
          type: 'template.remove',
          payload: { templateId: hitTemplate.template.id },
          at: Date.now(),
          by: 'gm',
        });
        requestRender();
      }
      return;
    }

    if (intention.type === 'dragToken') {
      if (intention.phase === 'cancel') {
        // Geste interrompu (B3) : l'aperçu s'efface, le pion reste où il était.
        dragPreview = null;
        requestRender();
        return;
      }
      if (intention.phase !== 'end') {
        if (intention.phase === 'start' && movePlanning.getPlan()?.tokenId === intention.tokenId) {
          movePlanning.cancel();
        }
        dragPreview = { tokenId: intention.tokenId, mapPos: intention.mapPos };
        requestRender();
        return;
      }

      dragPreview = null;
      const state = store.getState();
      if (!state.activeLevel || !state.campaign) {
        requestRender();
        return;
      }
      const stack = getEffectiveStack(state.campaign, state.activeLevel);
      const token = state.campaign.tokens.find((item) => item.id === intention.tokenId);
      const tokenLevelIdx = token ? stack.findIndex((l) => l.id === token.levelId) : -1;
      if (!token || tokenLevelIdx < 0) {
        requestRender();
        return;
      }
      const tokenLevel = stack[tokenLevelIdx];
      const grid = gridFor(tokenLevel);
      const targetCell = grid.cellFromPoint(intention.mapPos);
      if (!targetCell) {
        requestRender();
        return;
      }
      if (
        tokenLevelIdx < stack.length - 1 &&
        isPointOccludedAbove(tokenLevelIdx, intention.mapPos, stack, grid.mapExtent())
      ) {
        moveZoneLayer.showDestinationFeedback(targetCell, 'refused');
        requestRender();
        return;
      }

      const from = { a: token.cell.a, b: token.cell.b };
      const startedAt = Date.now();
      try {
        store.moveTokenToCell(token.id, targetCell, {
          from,
          to: targetCell,
          path: [from, targetCell],
          startedAt,
        });
      } catch {
        // ⛔ Case occupée (C-6) — audit du 22/09, B1. L'exception remontait jusqu'à l'automate
        // de gestes et le laissait bloqué en glisser. Même retour transitoire que sur la
        // tablette, et rien ne part sur le réseau.
        moveZoneLayer.showDestinationFeedback(targetCell, 'occupied');
        requestRender();
        return;
      }

      // Pas de révélation le long du trajet ici : le MJ franchit les murs et pose son
      // pion où il veut, ce glisser n'est pas un trajet marché. `syncVision`, déclenché
      // par la mutation ci-dessus, révèle ce qui se voit depuis la case d'arrivée — et
      // c'est tout ce qui doit l'être.

      transport?.publish({
        type: 'token.move',
        payload: { tokenId: token.id, from, to: targetCell, path: [from, targetCell], startedAt },
        at: startedAt,
        by: 'gm',
      });
      return;
    }

    if (intention.type === 'dragLight') {
      if (intention.phase === 'cancel') {
        dragLightPreview = null;
        requestRender();
        return;
      }
      if (intention.phase !== 'end') {
        // ⛔ **Aucune mutation, aucune publication tant que le doigt est posé.** Seul le
        // marqueur suit le doigt ; le champ éclairé, lui, ne bouge pas — parce qu'il ne peut
        // pas bouger sans que `moveLight` recompose la vision, et republier de la vision à
        // chaque `move` est exactement ce que la règle du glisser MJ interdit.
        dragLightPreview = { lightId: intention.lightId, mapPos: intention.mapPos };
        requestRender();
        return;
      }

      dragLightPreview = null;
      const state = store.getState();
      if (!state.activeLevel) {
        requestRender();
        return;
      }
      const levelId = state.activeLevel.id;
      const grid = gridFor(state.activeLevel);
      const targetCell = grid.cellFromPoint(intention.mapPos);
      const light = (state.activeLevel.lights || []).find((li) => li.id === intention.lightId);
      if (!targetCell || !light) {
        // Relâché hors de la grille : la lampe reste où elle était, l'aperçu disparaît, et rien
        // ne part sur le réseau — même issue qu'un glisser de pion hors carte.
        requestRender();
        return;
      }

      // Relâchée dans sa propre case : rien ne bouge et rien ne part (décision du 02/10/2026).
      // Recentrer la lampe déplacerait en douce une lampe importée hors centre.
      const currentCell = grid.cellFromPoint(grid.mapFromGeometryPoint(light.at));
      if (currentCell && currentCell.a === targetCell.a && currentCell.b === targetCell.b) {
        requestRender();
        return;
      }

      // Le centre de la case d'arrivée, comme à la pose (E2).
      const at = grid.geometryPointFromMap(grid.cellCenter(targetCell));
      store.moveLight(levelId, intention.lightId, at);
      transport?.publish({
        type: 'light.move',
        payload: { levelId, lightId: intention.lightId, at },
        at: Date.now(),
        by: 'gm',
      });
      return;
    }

    if (intention.type === 'dragTemplate') {
      if (intention.phase === 'cancel') {
        // Geste interrompu (B3) : l'aperçu s'efface, le gabarit reste où il était.
        gmTemplateDragState = null;
        templateDragPreview = null;
        requestRender();
        return;
      }
      const state = store.getState();
      if (!state.activeLevel || !state.campaign) return;
      const activeLevel = state.activeLevel;
      const t = (state.campaign.templates || []).find((item) => item.id === intention.templateId);
      if (!t || t.levelId !== activeLevel.id) return;

      if (intention.phase === 'start') {
        gmTemplateDragState = {
          templateId: t.id,
          dragMode: intention.dragMode,
          startMapPos: { ...intention.mapPos },
          initialOrigin: { ...t.origin },
          initialDirectionDeg: t.directionDeg || 0,
        };
      }
      if (!gmTemplateDragState || gmTemplateDragState.templateId !== t.id) return;

      // ⛔ Aperçu seul tant que le doigt est posé (B4) : ni store, ni réseau, ni instantané.
      const pose = templateDragPose(gmTemplateDragState, intention.mapPos);
      if (intention.phase !== 'end') {
        templateDragPreview = { templateId: t.id, ...pose };
        requestRender();
        return;
      }

      gmTemplateDragState = null;
      templateDragPreview = null;
      // Le cercle d'un point d'impact désigne une CASE (contrat §10.1) : il se range sur son
      // centre au relâchement, sinon ce que les joueurs voient et la case répondue divergeraient.
      const grilleVisee = impactAiming?.templateId === t.id ? gridFor(activeLevel) : null;
      const caseVisee = grilleVisee ? grilleVisee.cellFromPoint(pose.origin) : null;
      const origin = grilleVisee && caseVisee ? grilleVisee.cellCenter(caseVisee) : pose.origin;
      store.moveTemplate(t.id, origin, pose.directionDeg);
      requestRender();
      transport?.publish({
        type: 'template.move',
        payload: { templateId: t.id, origin, directionDeg: pose.directionDeg },
        at: Date.now(),
        by: 'gm',
      });
      return;
    }
  }

  /** @type {import('../input/templateHit.js').TemplateDragState|null} */
  let gmTemplateDragState = null;

  const pointerInput = new PointerInput(canvas, camera, {
    role: 'gm',
    onIntention: handleIntention,
    canStartBrush: (_screenPos, _mapPos) => {
      const tool = gmPanel?.getActiveToolName?.() ?? 'none';
      return tool === 'fog-reveal' || tool === 'fog-hide' || tool === 'draw';
    },
    canStartSelectedTemplateHandle: (_screenPos, mapPos) => {
      if (gmPanel?.getActiveToolName?.() !== 'none') return null;
      const state = store.getState();
      if (!state.activeLevel || !state.campaign) return null;
      const hit = findSelectedTemplateHandle(
        state.activeLevel, state.campaign.templates || [], mapPos, camera.zoom,
        gridFor(state.activeLevel).cellPitch().x,
        gmPanel?.templateTools?.getSelectedTemplateId?.() ?? null
      );
      return hit ? { templateId: hit.template.id, dragMode: hit.mode } : null;
    },
    canStartTokenDrag: (_screenPos, mapPos) => {
      if (gmPanel?.getActiveToolName?.() !== 'none') return null;
      const state = store.getState();
      if (!state.activeLevel || !state.campaign) return null;
      // Même règle qu'au tap : c'est le même point d'entrée pour les deux gestes (brief O §2).
      // ⭐ Le pion doit GAGNER l'arbitrage, pas seulement exister sous le doigt : un hit-test
      // isolé rendait le pion au glisser là où le tap, lui, basculait la lampe plus proche.
      const { kind, tokenHit } = arbitrateHit(mapPos);
      return kind === 'token' ? (tokenHit?.token.id ?? null) : null;
    },
    canStartLightDrag: (_screenPos, mapPos) => {
      if (gmPanel?.getActiveToolName?.() !== 'none') return null;
      const state = store.getState();
      if (!state.activeLevel) return null;
      const { kind, lightHit } = arbitrateHit(mapPos);
      return kind === 'light' ? (lightHit?.light.id ?? null) : null;
    },
    canStartTemplateDrag: (_screenPos, mapPos) => {
      // Un outil armé interdit le glisser de gabarit — sauf le cercle qu'on est en train de viser
      // (contrat §10.1) : l'ajuster au doigt EST le geste du mode, et lui seul est saisissable.
      const tool = gmPanel?.getActiveToolName?.() ?? 'none';
      const vise = tool === 'impact-pick' ? impactAiming : null;
      if (tool !== 'none' && !vise) return null;
      const state = store.getState();
      if (!state.activeLevel || !state.campaign) return null;
      const hit = findHitTemplate(
        state.activeLevel, state.campaign.templates || [], mapPos, camera.zoom,
        gridFor(state.activeLevel).cellPitch().x, false
      );
      if (!hit) return null;
      if (vise && hit.template.id !== vise.templateId) return null;
      return { templateId: hit.template.id, dragMode: hit.mode };
    },
  });

  const onKeyDown = (/** @type {KeyboardEvent} */ e) => {
    const target = /** @type {HTMLElement|null} */ (e.target);
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
    ) {
      return;
    }
    // Entrée valide le point d'impact visé (contrat §10.1) : le pendant d'Échap, qui l'abandonne.
    // Hors visée, la touche ne fait rien — aucun autre mode ne l'écoute.
    if (e.key === 'Enter' && validateImpact()) {
      e.preventDefault();
      return;
    }
    if (e.key === 'Escape' || e.key === 'Esc') {
      if (gmPanel?.getActiveToolName?.() !== 'none') {
        gmPanel?.disarmActiveTool?.();
        requestRender();
      }
      // Échap efface aussi la mesure affichée (arbitrage du 01/10/2026) : sans lui, rien ne la
      // retirait, seule une nouvelle mesure sur le même étage la remplaçait. C'est le même geste
      // « je range » que pour un outil armé.
      if (currentMeasure) {
        currentMeasure = null;
        requestRender();
      }
    }
    if (e.key === 'p' || e.key === 'P') {
      frameProbe.toggleOverlay();
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('keydown', onKeyDown);
  }

  /**
   * Survol en mode « point d'impact » (contrat §10.1) : la case sous le pointeur nourrit l'aperçu
   * du cercle. Aucun autre mode ne lit ce survol.
   * @param {PointerEvent} e
   */
  const onImpactHover = (e) => {
    if (gmPanel?.getActiveToolName?.() !== 'impact-pick') return;
    const level = store.getActiveLevel();
    if (!level) return;
    const rect = canvas.getBoundingClientRect();
    const mapPos = camera.screenToMap({ screenX: e.clientX - rect.left, screenY: e.clientY - rect.top });
    const cell = gridFor(level).cellFromPoint(mapPos);
    if (cell?.a === impactHoverCell?.a && cell?.b === impactHoverCell?.b) return;
    impactHoverCell = cell;
    requestRender();
  };
  canvas.addEventListener('pointermove', onImpactHover);

  const onResize = () => {
    stage.resize();
    camera.setViewport(stage.width, stage.height);
    lastActiveLevelId = null;
    requestRender();
  };
  window.addEventListener('resize', onResize);
  // Première passe d'autorité explicite : une fenêtre MJ ouverte déjà en arrière-plan
  // n'obtiendrait aucune frame, et n'aurait donc jamais publié l'état initial du fog.
  syncVision();
  requestRender();

  const destroy = () => {
    if (typeof document !== 'undefined') {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('visibilitychange', onVisibilityRestored);
    }
    pointerInput.detach();
    canvas.removeEventListener('pointermove', onImpactHover);
    // Sans ceci, le flux vidéo survit à la destruction de la vue : Chromium continue de
    // décoder tant que l'élément existe avec une source. Toutes les autres ressources de
    // cette fonction sont libérées ici ; celle-ci est la plus coûteuse.
    videoBackdrop.detach();
    frameProbe.stop();
    unsubscribeStore();
    unsubscribePlayerPresence();
    unsubscribeEvents?.();
    if (mjLinkHeartbeat !== null) clearInterval(mjLinkHeartbeat);
    mjLink?.close();
    movePlanning.dispose();
    snapshotSaver.stop();
    window.removeEventListener('resize', onResize);
    frameLoop.stop();
    persistCamera();
    gmPanel?.destroy();
    transport?.disconnect();
    networkStatus.remove();
  };

  return {
    canvas: stage.canvas,
    context: stage.context,
    camera,
    frameLoop,
    frameProbe,
    pointerInput,
    backgroundLayer,
    tokensLayer,
    templatesLayer,
    gmPanel,
    transport,
    sessionId,
    getCurrentMeasure: () => currentMeasure,
    destroy,
  };
}

function autoStart() {
  const globalOptions =
    typeof window !== 'undefined'
      ? /** @type {any} */ (window).__RPG_APP_OPTIONS__ || {}
      : {};
  const promise = bootstrapGMApp(globalOptions).then((app) => {
    /** @type {any} */ (window).__RPG_APP__ = app;
    return app;
  });
  /** @type {any} */ (window).__RPG_APP_PROMISE__ = promise;
}

if (typeof document !== 'undefined' && document.readyState !== 'loading') {
  autoStart();
} else if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', autoStart, { once: true });
}

// `findHitPortal` et `distancePointToSegment` vivaient ici en double avec la vue joueurs.
// Elles sont désormais dans `js/input/portalHit.js`, avec leur tolérance.
