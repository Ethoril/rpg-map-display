// @ts-check
import { loadCatalog, validateCatalogSources, resolveRelativeAssetPath } from '../../import/catalog.js';
import { groupByFolder } from '../../import/tokenCatalog.js';
import { plier } from './tokenLibrary.js';
import { validateCampaign, normalizeCampaign } from '../../core/schema.js';
import * as store from '../../state/store.js';
import { fetchAvecJeton, poserSourceAvecJeton, RESOLVEUR_NEUTRE } from '../../core/accesPacks.js';

/** @typedef {import('../../core/accesPacks.js').ResolveurUrl} ResolveurUrl */

/**
 * @typedef {import('../../transport/Transport.js').Transport} Transport
 * @typedef {import('../../import/catalog.js').Catalog} Catalog
 * @typedef {import('../../import/catalog.js').CatalogMap} CatalogMap
 * @typedef {import('../../import/catalog.js').CatalogSourcePack} CatalogSourcePack
 * @typedef {import('../../core/types.js').SceneLibraryEntry} SceneLibraryEntry
 * @typedef {import('../../core/types.js').Level} Level
 */

/**
 * Options du composant sceneLibrary
 * @typedef {Object} SceneLibraryOptions
 * @property {Transport} [transport] Transport optionnel pour la synchronisation
 * @property {string} [catalogUrl='maps/catalog.json'] URL relative du catalogue local (repli
 *   quand le registre des packs est illisible, et pack présélectionné quand il y figure)
 * @property {string} [sourcesUrl='maps/catalog-sources.json'] URL relative du registre des
 *   packs de catalogues (lot L2)
 * @property {ResolveurUrl} [resolveUrl] URL donnée au navigateur au chargement (jeton des packs
 *   externes, lot L3). ⛔ Jamais écrite : le store reçoit toujours l'URL nue du catalogue.
 * @property {() => void} [onSceneLoaded] Après chaque scène posée (« Charger » ou « Ajouter
 *   étage ») : la vue MJ y oublie ses fonds en échec, que le geste retente (recette du 09/12).
 */

/**
 * Lot de cartes révélé à chaque étape de l'affichage progressif (lot L2).
 */
const TAILLE_LOT = 24;

/**
 * Résout contre `sceneUrl` chaque URL relative d'une scène de pack (lot L2 + amendement J-1) :
 * `imageUrl` et `videoUrl` de chaque étage, `url` de chaque `animatedOverlays`, et les URLs
 * (`imageUrl`, `videoUrl`, `cutoutImageUrl`, `overlayImageUrl`, `overlayNightImageUrl`, `roofImageUrl`) de chaque
 * variante de `level.variants[]`.
 *
 * - Si `sceneUrl` est une URL `https://` absolue (pack R2), chaque chemin relatif devient une
 *   URL `https://` nue (jamais de jeton).
 * - Si `options.relativeToCatalog` est vrai sur une `sceneUrl` relative (pack autonome monté sur
 *   le même hôte en LAN, D4-A), chaque chemin relatif est résolu contre le dossier de `sceneUrl`
 *   tout en restant relatif au site.
 *
 * Mutée en place : la scène vient d'être relue du réseau, elle n'est partagée avec personne.
 *
 * @param {any} scene
 * @param {string} sceneUrl
 * @param {{ relativeToCatalog?: boolean }} [options]
 */
export function resoudreUrlsScene(scene, sceneUrl, options = {}) {
  if (!scene || !Array.isArray(scene.levels)) return;
  const estHttps = /^https:\/\//i.test(sceneUrl);
  if (!estHttps && !options.relativeToCatalog) return;

  /** @param {string} valeur */
  const resoudreChemin = (valeur) =>
    estHttps ? new URL(valeur, sceneUrl).href : resolveRelativeAssetPath(valeur, sceneUrl);

  for (const level of scene.levels) {
    if (!level || typeof level !== 'object') continue;
    for (const champ of ['imageUrl', 'videoUrl', 'cutoutImageUrl']) {
      const valeur = level[champ];
      if (typeof valeur === 'string' && valeur !== '') {
        level[champ] = resoudreChemin(valeur);
      }
    }
    if (Array.isArray(level.variants)) {
      for (const variant of level.variants) {
        if (!variant || typeof variant !== 'object') continue;
        for (const champ of ['imageUrl', 'videoUrl', 'cutoutImageUrl', 'overlayImageUrl', 'overlayNightImageUrl', 'roofImageUrl']) {
          const valeur = variant[champ];
          if (typeof valeur === 'string' && valeur !== '') {
            variant[champ] = resoudreChemin(valeur);
          }
        }
      }
    }
    if (Array.isArray(level.animatedOverlays)) {
      for (const overlay of level.animatedOverlays) {
        if (overlay && typeof overlay.url === 'string' && overlay.url !== '') {
          overlay.url = resoudreChemin(overlay.url);
        }
      }
    }
  }
}

/**
 * Monte une bibliothèque de cartes préparées.
 *
 * Charge `maps/catalog-sources.json` (registre des packs, lot L2) : un sélecteur propose chaque
 * pack, et le catalogue d'un pack n'est téléchargé qu'à sa sélection (mis en cache pour la
 * session). Sans registre lisible, repli sur le seul catalogue local `options.catalogUrl`, comme
 * avant le lot L2. Les cartes sont cherchables par nom (sans casse ni accents) et rangées en
 * dossiers repliables, par lots progressifs de vignettes. Une scène de pack externe voit ses
 * chemins relatifs résolus contre sa `sceneUrl` avant validation.
 *
 * @param {HTMLElement} container Élément HTML conteneur
 * @param {SceneLibraryOptions} [options={}]
 * @returns {Promise<{destroy: () => void}>}
 */
export async function createSceneLibrary(container, options = {}) {
  if (!container) {
    throw new Error('createSceneLibrary : conteneur HTML requis');
  }

  const { transport, catalogUrl = 'maps/catalog.json', sourcesUrl = 'maps/catalog-sources.json' } = options;
  const listeners = new AbortController();
  /** URL donnée au navigateur au chargement — jeton des packs externes (lot L3). */
  const resoudre = options.resolveUrl ?? RESOLVEUR_NEUTRE;
  /**
   * `fetch` d'un catalogue ou d'une scène : jeton au chargement, un seul nouvel essai sur 401.
   * @param {string} url URL nue
   * @param {RequestInit} [init]
   */
  const charger = (url, init) => fetchAvecJeton(url, resoudre, init);

  /**
   * Ce que le MJ doit faire d'un refus du Worker des packs (I-6) : 401 = pas de jeton valide,
   * 403 = compte hors de la liste blanche. Vide pour tout autre statut.
   * @param {number} statut
   * @returns {string}
   */
  function explicationRefus(statut) {
    if (statut === 401) {
      return ' : ce poste n’est pas connecté. Rechargez la page et connectez-vous avec un compte autorisé.';
    }
    if (statut === 403) {
      return ' : ce compte n’est pas autorisé à lire les packs. Demandez son ajout à la liste blanche du Worker.';
    }
    return '';
  }

  container.innerHTML = `
    <div class="scene-library gm-stack">
      <div class="scene-library-status gm-status gm-muted">
        Chargement du catalogue…
      </div>
      <div class="scene-library-toolbar gm-stack" hidden>
        <select class="scene-library-pack" aria-label="Choisir un pack de cartes"></select>
        <input type="search" class="scene-library-search" placeholder="Rechercher une carte…"
          aria-label="Rechercher une carte par son nom" />
      </div>
      <div class="scene-library-list gm-stack"></div>
    </div>
  `;

  const statusEl = /** @type {HTMLElement} */ (container.querySelector('.scene-library-status'));
  const toolbarEl = /** @type {HTMLElement} */ (container.querySelector('.scene-library-toolbar'));
  const packSelect = /** @type {HTMLSelectElement} */ (container.querySelector('.scene-library-pack'));
  const searchEl = /** @type {HTMLInputElement} */ (container.querySelector('.scene-library-search'));
  const listEl = /** @type {HTMLElement} */ (container.querySelector('.scene-library-list'));

  /**
   * Packs valides du registre (lot L2), ou `null` quand le registre est illisible : repli sur le
   * seul catalogue local.
   * @type {CatalogSourcePack[]|null}
   */
  let packs = null;
  /**
   * Entrées du registre refusées par `validateCatalogSources` : signalées dans la ligne d'état,
   * sans empêcher les packs valides de s'afficher.
   * @type {string[]}
   */
  let erreursRegistre = [];
  /**
   * Catalogues déjà téléchargés, par pack — cache de la session. Un pack en échec n'y entre
   * pas : la prochaine sélection retente.
   * @type {Map<string, Catalog>}
   */
  const cataloguesParPack = new Map();
  /**
   * Cartes du pack actuellement sélectionné.
   * @type {CatalogMap[]}
   */
  let entrees = [];
  /** Indique si le catalogue actuellement sélectionné résout ses chemins relativement à son dossier. */
  let packCourantRelatif = false;
  /** Numéro du dernier pack choisi, et du dernier « Charger » : une réponse plus vieille s'abandonne. */
  let selectionCourante = 0;
  let chargementCourant = 0;
  /**
   * Dossiers que le MJ a repliés. Ouverts par défaut : c'est le nombre de cartes qui a motivé
   * les dossiers, une liste toute repliée n'aurait rien rangé.
   * @type {Set<string>}
   */
  const dossiersReplets = new Set();
  /**
   * Nombre de cartes rendues sur le fil d'affichage aplati (affichage progressif, lot L2).
   */
  let nbVisibles = TAILLE_LOT;

  /**
   * Affiche un message d'état dans le panneau. Les erreurs doivent rester
   * visibles dans l'interface (plan §7) et non dans la seule console.
   *
   * @param {'info'|'ok'|'error'} kind
   * @param {string} message
   */
  function setStatus(kind, message) {
    statusEl.classList.remove('gm-ok', 'gm-err', 'gm-muted');
    statusEl.classList.add(kind === 'ok' ? 'gm-ok' : kind === 'error' ? 'gm-err' : 'gm-muted');
    statusEl.textContent = message;
  }

  /**
   * Entrées du registre des packs refusées à la validation, en une note de la ligne d'état.
   * @returns {string}
   */
  const noteRegistre = () =>
    erreursRegistre.length > 0
      ? ` — ${erreursRegistre.length} entrée(s) du registre des packs refusée(s) : ${erreursRegistre.join(' ; ')}`
      : '';

  /**
   * Pluriel français : c'est `n > 1` qui choisit le pluriel, donc 0 reste singulier.
   *
   * @param {number} n
   * @param {string} un
   * @param {string} plu
   * @returns {string}
   */
  const plur = (n, un, plu) => `${n} ${n > 1 ? plu : un}`;

  /**
   * Bilan murs / portes / lumières d'un étage de la scène chargée (G-3) : il se compte sur
   * `normalizedData.levels` — la scène que la table va jouer —, jamais sur le catalogue,
   * qui peut être d'avant G-3 ou simplement faux.
   *
   * @param {Level} level
   * @returns {string}
   */
  function bilanNiveau(level) {
    return [
      plur(level.walls.length, 'mur', 'murs'),
      plur(level.portals.length, 'porte', 'portes'),
      plur(level.lights.length, 'lumière', 'lumières'),
    ].join(', ');
  }

  /**
   * Charge une scène préparée dans le store, de façon transactionnelle.
   *
   * Les URLs du catalogue **local** restent RELATIVES : le navigateur les résout par
   * rapport au document, ce qui fonctionne aussi sous un sous-chemin. ⛔ Exception (lot L2) :
   * une scène de pack externe, chargée depuis une `sceneUrl` https absolue, voit ses chemins
   * relatifs résolus contre cette `sceneUrl` — c'est l'URL https nue du pack qui est alors
   * persistée. Un pack autonome monté localement (`relativeToCatalog: true`, D4-A) voit ses
   * chemins résolus relativement au dossier de sa `sceneUrl`.
   *
   * @param {CatalogMap} mapEntry
   * @param {'load'|'add'} mode
   * @param {HTMLButtonElement} loadBtn
   * @param {HTMLButtonElement} addBtn
   */
  async function handleLoadScene(mapEntry, mode, loadBtn, addBtn) {
    const btn = mode === 'load' ? loadBtn : addBtn;
    const originalLabel = btn.textContent;

    loadBtn.disabled = true;
    addBtn.disabled = true;

    // Audit du 21/12, C1-4 : « Charger » remplace la scène, donc périme toute demande plus
    // ancienne dont la réponse n'est pas arrivée. Un ajout, lui, n'en périme aucune : deux étages
    // ajoutés coup sur coup sont voulus tous les deux.
    if (mode === 'load') chargementCourant += 1;
    const demande = chargementCourant;
    // Lu AVANT l'attente : le MJ peut changer de pack pendant qu'elle dure.
    const relativeToCatalog = packCourantRelatif;

    try {
      // Lot L3 : jeton ajouté au chargement d'une scène de pack ; `mapEntry.sceneUrl` reste nue.
      const response = await charger(mapEntry.sceneUrl);
      if (!response.ok) {
        throw new Error(
          `${response.status} ${response.statusText} en chargeant ${mapEntry.sceneUrl}${explicationRefus(response.status)}`
        );
      }

      const sceneData = await response.json();
      if (demande !== chargementCourant) return;

      // Lot L2 + J-1 + D4-A : scène de pack (https externe ou autonome local) = chemins relatifs
      // à `sceneUrl` résolus AVANT `validateCampaign()` et AVANT la garde scène/catalogue.
      resoudreUrlsScene(sceneData, mapEntry.sceneUrl, { relativeToCatalog });

      const normalizedData = normalizeCampaign(sceneData);

      // Valider AVANT toute mutation du store (plan §7.2)
      const errors = validateCampaign(normalizedData);
      if (errors.length > 0) {
        throw new Error(`scène invalide — ${errors.join(' ; ')}`);
      }

      // Vérifier la cohérence scène/catalogue (plan §7.3). Un écart signale des
      // artefacts non régénérés : on le signale au lieu de l'écraser en silence.
      const sceneImageUrl = normalizedData.levels?.[0]?.imageUrl;
      if (sceneImageUrl !== mapEntry.imageUrl) {
        throw new Error(
          `incohérence d'artefacts — la scène référence "${sceneImageUrl}" ` +
            `alors que le catalogue annonce "${mapEntry.imageUrl}". ` +
            'Relancez `pnpm maps:prepare`.'
        );
      }

      if (mode === 'load') {
        store.loadCampaign(normalizedData);
      } else {
        // ⛔ « Ajouter comme étage » ne remplace JAMAIS un étage existant (arbitrage du
        // 26/11/2026) : `addLevel` écraserait en place à identifiant égal, et la boucle
        // poserait sinon le lot partiellement. Tout le lot est donc contrôlé AVANT la
        // première mutation — refus = campagne inchangée, comme l'aperçu UVTT
        // (`importPanel.js`).
        const niveauxExistants = store.getCampaign()?.levels ?? [];
        for (const level of normalizedData.levels) {
          const existant = niveauxExistants.find((l) => l.id === level.id);
          if (existant) {
            throw new Error(
              `un étage « ${existant.name || existant.id} » porte déjà l'identifiant "${level.id}" : l'ajout ne le remplace pas. Pour changer sa carte, sélectionnez-le puis « Remplacer l'étage courant » (onglet Image).`
            );
          }
        }
        for (const level of normalizedData.levels) {
          store.addLevel(level);
        }
      }

      // Le MJ vient de redemander la carte : un fond en échec doit repartir du réseau. Avant la
      // publication, dont un échec ne défait pas la pose locale.
      options.onSceneLoaded?.();

      // Synchronisation joueurs (U-05). Les deux modes ne diffusent pas la même
      // chose parce qu'ils ne font pas la même chose côté MJ :
      //   — « Charger » *remplace* la campagne. Seul un instantané absolu
      //     propage aussi la disparition des étages précédents, qu'une suite de
      //     `level.add` ne peut pas exprimer.
      //   — « Ajouter comme étage » est additif : un `level.add` par étage, au
      //     format attendu par js/app/networkEvents.js (`{ level }` au singulier).
      //
      // `scene.load` est le type du cahier des charges §7 ; rien n'est inventé.
      // Le payload ne porte que l'état non recalculable (CONVENTIONS §4) : ni
      // étage actif dérivé, ni cases atteignables, ni pion sélectionné résolu.
      //
      // ⭐ On ATTEND le résultat : annoncer « ✓ chargée » alors que rien n'est parti a déjà laissé
      // passer un défaut de canal pendant plusieurs séances (E-9). `publish` ne rejette jamais,
      // elle rend `{ok}` — d'où la lecture explicite plutôt qu'un `try`.
      if (transport) {
        /** @type {import('../../transport/Transport.js').PublishResult} */
        let resultat = { ok: true };
        if (mode === 'load') {
          resultat = await transport.publish({
            type: 'scene.load',
            payload: {
              campaign: store.getCampaign(),
              activeLevelId: store.getActiveLevelId(),
              selectedTokenId: null,
            },
            at: Date.now(),
            by: 'gm',
          });
        } else {
          // ⛔ `normalizedData.levels`, PAS `sceneData.levels`. `normalizeCampaign` rend un
          // `structuredClone` (`schema.js:126`) : publier le JSON brut relu du fichier envoyait à la
          // table un étage que la normalisation n'avait pas touché — intensités de lumière hors
          // bornes, `light.on` absent, couleurs non résolues — pendant que le MJ posait le normalisé.
          // Deux écrans qui n'éclairent pas la même pièce (audit du 26/11/2026, addendum à H-3).
          for (const level of normalizedData.levels) {
            const etage = await transport.publish({
              type: 'level.add',
              payload: { level },
              at: Date.now(),
              by: 'gm',
            });
            // Le premier échec suffit à disqualifier l'annonce : les étages suivants partent
            // quand même, parce qu'interrompre laisserait la table dans un état plus partiel
            // encore que celui qu'on signale.
            if (!etage.ok && resultat.ok) resultat = etage;
          }
        }

        if (!resultat.ok) {
          setStatus(
            'error',
            `⚠ « ${mapEntry.name} » chargée ici, mais NON transmise à la table — ${resultat.error.message}`
          );
          return;
        }
      }

      // G-3 : un étage seul donne son bilan ; plusieurs donnent « nom : bilan » à la suite.
      const bilan =
        normalizedData.levels.length === 1
          ? bilanNiveau(normalizedData.levels[0])
          : normalizedData.levels
              .map((/** @type {Level} */ level) => `${level.name} : ${bilanNiveau(level)}`)
              .join(' ; ');

      setStatus(
        'ok',
        mode === 'load'
          ? `✓ « ${mapEntry.name} » chargée — ${bilan}`
          : `✓ « ${mapEntry.name} » ajoutée comme étage — ${bilan}`
      );

      btn.textContent = '✓ Fait';
      btn.classList.add('gm-flash-ok');
      setTimeout(() => {
        btn.textContent = originalLabel;
        btn.classList.remove('gm-flash-ok');
      }, 1500);
    } catch (err) {
      // L'échec d'une demande périmée ne couvre pas l'état de la dernière.
      if (demande !== chargementCourant) return;
      const errMsg = err instanceof Error ? err.message : String(err);
      setStatus('error', `✗ « ${mapEntry.name} » non chargée : ${errMsg}`);
    } finally {
      loadBtn.disabled = false;
      addBtn.disabled = false;
    }
  }

  /**
   * Construit la vignette d'une carte ou d'un étage.
   *
   * Sans `thumbUrl` — tout catalogue publié avant la tranche C-1 —, on rend un substitut
   * de la même boîte : une `<img>` sans source afficherait une icône d'image cassée, et un
   * élément absent ferait sauter la mise en page d'une carte à l'autre.
   *
   * @param {string|undefined} thumbUrl
   * @param {string} alt
   * @param {{ largeur: string, hauteur: string }} taille
   * @returns {HTMLElement}
   */
  function renderThumb(thumbUrl, alt, taille) {
    if (!thumbUrl) {
      const substitut = document.createElement('div');
      substitut.className = 'scene-card-thumb-placeholder';
      substitut.title = 'Aucune vignette — relancez `pnpm maps:prepare`';
      substitut.textContent = '🗺️';
      substitut.style.width = taille.largeur;
      substitut.style.height = taille.hauteur;
      substitut.style.display = 'flex';
      substitut.style.alignItems = 'center';
      substitut.style.justifyContent = 'center';
      substitut.style.background = 'var(--gm-creux)';
      substitut.style.border = '1px dashed var(--gm-trait)';
      substitut.style.borderRadius = 'var(--gm-r)';
      substitut.style.color = 'var(--gm-texte-3)';
      substitut.style.boxSizing = 'border-box';
      return substitut;
    }

    // L'URL reste RELATIVE pour le catalogue local, comme partout ailleurs dans ce fichier ;
    // pour un pack externe (lot L2), `loadCatalog` l'a déjà rendue absolue contre l'URL du
    // catalogue du pack.
    // Lot L3 : la source donnée à l'image porte le jeton d'un pack externe ; un refus repart une
    // fois avec un jeton frais. `loading` AVANT la source, pour que la paresse vaille dès le
    // premier essai.
    const img = document.createElement('img');
    img.className = 'scene-card-thumb';
    img.alt = alt;
    img.loading = 'lazy';
    const acces = poserSourceAvecJeton(thumbUrl, resoudre, (src) => {
      img.src = src;
    });
    img.addEventListener('error', () => acces.reessayer(), { signal: listeners.signal });
    img.style.width = taille.largeur;
    img.style.height = taille.hauteur;
    img.style.objectFit = 'cover';
    img.style.display = 'block';
    img.style.borderRadius = 'var(--gm-r)';
    return img;
  }

  /**
   * Construit la liste des étages d'une scène qui en compte plusieurs.
   *
   * ⭐ Elle existe parce que « ➕ Ajouter étage » ajoute **tous** les étages de la scène, et
   * que rien ne disait lesquels.
   *
   * @param {SceneLibraryEntry[]} levels
   * @returns {HTMLElement}
   */
  function renderLevelList(levels) {
    const listeEl = document.createElement('ul');
    listeEl.className = 'scene-card-levels gm-stack';
    listeEl.style.listStyle = 'none';
    listeEl.style.margin = '0';
    listeEl.style.padding = '0';

    for (const level of levels) {
      const item = document.createElement('li');
      item.className = 'scene-card-level gm-row';
      item.dataset.levelId = level.levelId;
      item.style.flexWrap = 'nowrap';
      item.style.minWidth = '0';

      const nomEl = document.createElement('span');
      nomEl.className = 'scene-card-level-name gm-muted';
      nomEl.textContent = level.name;
      nomEl.style.overflow = 'hidden';
      nomEl.style.textOverflow = 'ellipsis';
      nomEl.style.whiteSpace = 'nowrap';

      item.append(
        renderThumb(level.thumbUrl, `Vignette de l’étage ${level.name}`, {
          largeur: '48px',
          hauteur: '36px',
        }),
        nomEl
      );

      // G-3 : les comptes de l'étage, quand le catalogue les porte. Absent (catalogue
      // publié avant G-3) : aucun span, rien n'est affiché — la donnée n'est jamais réécrite.
      if (level.features) {
        const compteursEl = document.createElement('span');
        compteursEl.className = 'scene-card-level-counters gm-muted';
        compteursEl.textContent = [
          plur(level.features.walls, 'mur', 'murs'),
          plur(level.features.portals, 'porte', 'portes'),
          plur(level.features.lights, 'lumière', 'lumières'),
        ].join(' · ');
        // La ligne est en `nowrap` : le compteur ne rétrécit pas, c'est le nom qui ellipsera.
        compteursEl.style.flexShrink = '0';
        compteursEl.style.marginLeft = '4px';
        item.appendChild(compteursEl);
      }

      listeEl.appendChild(item);
    }

    return listeEl;
  }

  /**
   * Construit la carte d'une entrée du catalogue.
   *
   * @param {CatalogMap} mapEntry
   * @returns {HTMLElement}
   */
  function renderMapCard(mapEntry) {
    const mapCard = document.createElement('div');
    mapCard.className = 'scene-card gm-section gm-stack';
    mapCard.dataset.mapId = mapEntry.id;

    const header = document.createElement('div');

    const nameEl = document.createElement('h3');
    nameEl.className = 'scene-card-name gm-title';
    nameEl.textContent = mapEntry.name;
    nameEl.style.margin = '0';

    const countersEl = document.createElement('div');
    countersEl.className = 'scene-card-counters gm-muted';

    const feats = mapEntry.features;
    const parts = [
      plur(feats.walls, 'mur', 'murs'),
      plur(feats.portals, 'porte', 'portes'),
      plur(feats.lights, 'lumière', 'lumières'),
    ];
    if (feats.bakedLighting) parts.push('éclairage intégré à l’image');
    countersEl.textContent = parts.join(' · ');

    header.append(nameEl, countersEl);

    const actions = document.createElement('div');
    actions.className = 'gm-row';

    /**
     * @param {string} className
     * @param {string} label
     * @returns {HTMLButtonElement}
     */
    const makeButton = (className, label) => {
      const btn = document.createElement('button');
      btn.className = className;
      btn.textContent = label;
      return btn;
    };

    const loadBtn = makeButton('scene-card-load gm-btn--sm gm-btn--primary', '📂 Charger');
    const addBtn = makeButton('scene-card-add gm-btn--sm', '➕ Ajouter étage');

    loadBtn.addEventListener(
      'click',
      () => {
        void handleLoadScene(mapEntry, 'load', loadBtn, addBtn);
      },
      { signal: listeners.signal }
    );

    addBtn.addEventListener(
      'click',
      () => {
        void handleLoadScene(mapEntry, 'add', loadBtn, addBtn);
      },
      { signal: listeners.signal }
    );

    actions.append(loadBtn, addBtn);

    // La vignette de la carte tient toute la largeur du panneau, hauteur bornée : à 1024 px
    // le panneau ne fait que ~360 px, et rien ne doit en dépasser (tests/gmPanelOverflow).
    mapCard.append(
      renderThumb(mapEntry.thumbUrl, `Vignette de « ${mapEntry.name} »`, {
        largeur: '100%',
        hauteur: '110px',
      }),
      header
    );
    // Une scène à un seul étage n'apprend rien de plus à l'énumérer.
    if (mapEntry.levels && mapEntry.levels.length > 1) {
      mapCard.appendChild(renderLevelList(mapEntry.levels));
    }
    mapCard.appendChild(actions);
    return mapCard;
  }

  /**
   * Bouton « Afficher plus » (lot L2) : révèle le lot de cartes suivant sur le fil aplati.
   *
   * @returns {HTMLButtonElement}
   */
  function rendreBoutonPlus() {
    const btn = document.createElement('button');
    btn.className = 'scene-library-more gm-btn--sm';
    btn.textContent = 'Afficher plus';
    btn.addEventListener(
      'click',
      () => {
        nbVisibles += TAILLE_LOT;
        renderList();
      },
      { signal: listeners.signal }
    );
    return btn;
  }

  /**
   * Affiche les cartes du pack sélectionné, rangées par dossier (lot L2) : les cartes sans
   * dossier en tête telles quelles — comme avant le lot L2 —, puis un volet repliable par
   * dossier. L'affichage est progressif : au plus `TAILLE_LOT` cartes sont rendues au début,
   * « Afficher plus » en révèle le lot suivant. Une recherche filtre sur le nom clair, sans
   * casse ni accents (même `plier()` que la bibliothèque de pions).
   */
  function renderList() {
    const requete = plier(searchEl.value.trim());
    const retenues = requete ? entrees.filter((e) => plier(e.name).includes(requete)) : entrees;
    listEl.replaceChildren();

    if (retenues.length === 0) {
      const vide = document.createElement('div');
      vide.className = 'scene-library-empty gm-muted';
      vide.textContent = `Aucune carte ne contient « ${searchEl.value.trim()} ».`;
      listEl.appendChild(vide);
      return;
    }

    // Le fil d'affichage est celui de `groupByFolder` (sans dossier d'abord, puis dossiers par
    // ordre alphabétique, cartes par nom dans chaque groupe) ; le lot progressif se compte
    // sur ce fil aplati.
    const groupes = groupByFolder(retenues);
    let offset = 0;
    for (const { folder, entries } of groupes) {
      const nbRendues = Math.max(0, Math.min(entries.length, nbVisibles - offset));
      offset += entries.length;
      const cartes = entries.slice(0, nbRendues).map(renderMapCard);

      if (folder === null) {
        listEl.append(...cartes);
        if (nbRendues < entries.length) listEl.appendChild(rendreBoutonPlus());
        continue;
      }

      const volet = document.createElement('details');
      volet.className = 'scene-folder gm-disclosure';
      volet.dataset.folder = folder;
      volet.open = requete !== '' || !dossiersReplets.has(folder);
      const titre = document.createElement('summary');
      titre.className = 'scene-folder-name';
      titre.textContent = `${folder} · ${entries.length}`;
      const corps = document.createElement('div');
      corps.className = 'scene-folder-cards gm-stack';
      corps.append(...cartes);
      if (nbRendues < entries.length) corps.appendChild(rendreBoutonPlus());
      volet.append(titre, corps);
      volet.addEventListener(
        'toggle',
        () => {
          // Pendant une recherche, l'ouverture est forcée : elle ne doit pas devenir un choix.
          if (requete) return;
          if (volet.open) dossiersReplets.delete(folder);
          else dossiersReplets.add(folder);
        },
        { signal: listeners.signal }
      );
      listEl.appendChild(volet);
    }
  }

  /**
   * Charge et affiche le catalogue d'un pack (lot L2). Le catalogue d'un pack n'est
   * téléchargé qu'à sa sélection, puis mis en cache pour la session ; un pack injoignable
   * (erreur réseau, statut non 2xx, JSON ou catalogue invalide) vide la liste, dit le nom du
   * pack dans la ligne d'état et laisse le sélecteur utilisable — sans rien mettre en cache,
   * donc avec nouvelle tentative à la prochaine sélection.
   *
   * @param {string} id Identifiant du pack dans le registre
   */
  async function selectionnerPack(id) {
    const pack = packs?.find((p) => p.id === id);
    if (!pack) return;
    const demande = ++selectionCourante;
    listEl.replaceChildren();
    setStatus('info', `Chargement du pack « ${pack.name} »…`);

    /** @type {Catalog} */
    let catalog;
    const enCache = cataloguesParPack.get(id);
    if (enCache) {
      catalog = enCache;
    } else {
      try {
        catalog = await loadCatalog(pack.catalogUrl, undefined, charger);
      } catch (err) {
        if (demande !== selectionCourante) return;
        const errMsg = err instanceof Error ? err.message : String(err);
        listEl.replaceChildren();
        const refus = /\b(401|403)\b/.exec(errMsg);
        setStatus(
          'error',
          refus
            ? `✗ Accès refusé au pack « ${pack.name} »${explicationRefus(Number(refus[1]))}`
            : `✗ Bibliothèque indisponible — le pack « ${pack.name} » ne répond pas : ${errMsg}`
        );
        return;
      }
      cataloguesParPack.set(id, catalog);
      if (demande !== selectionCourante) return;
    }

    entrees = catalog.maps;
    packCourantRelatif = catalog.relativeToCatalog === true;
    searchEl.value = '';
    nbVisibles = TAILLE_LOT;
    if (catalog.maps.length === 0) {
      setStatus('info', `Aucune carte disponible dans le pack « ${pack.name} ».`);
      return;
    }
    setStatus('ok', `✓ ${catalog.maps.length} carte(s) disponible(s)${noteRegistre()}`);
    renderList();
  }

  // ── Montage : registre des packs (lot L2), ou repli sur le seul catalogue local ────────────

  try {
    // Le registre se charge comme `maps/catalog.json` : en relatif par rapport au document.
    const response = await fetch(sourcesUrl, { cache: 'no-cache' });
    if (!response.ok) {
      throw new Error(`${response.status} ${response.statusText} en chargeant ${sourcesUrl}`);
    }
    const registre = validateCatalogSources(await response.json());
    packs = registre.packs;
    erreursRegistre = registre.errors;
  } catch {
    // Registre illisible : repli silencieux sur le seul catalogue local, comme avant le lot L2.
    packs = null;
  }

  if (packs !== null && packs.length > 0) {
    // Mode packs : le sélecteur est toujours rendu dès que le registre est lisible.
    toolbarEl.hidden = false;
    for (const pack of packs) {
      const option = document.createElement('option');
      option.value = pack.id;
      option.textContent = pack.name;
      packSelect.appendChild(option);
    }
    packSelect.addEventListener(
      'change',
      () => {
        void selectionnerPack(packSelect.value);
      },
      { signal: listeners.signal }
    );
    searchEl.addEventListener(
      'input',
      () => {
        nbVisibles = TAILLE_LOT;
        renderList();
      },
      { signal: listeners.signal }
    );
    // Pack présélectionné : le catalogue local quand le registre le déclare, le premier sinon.
    const initial = packs.find((p) => p.catalogUrl === catalogUrl) ?? packs[0];
    packSelect.value = initial.id;
    await selectionnerPack(initial.id);
  } else {
    // Repli : un seul catalogue, exactement comme avant le lot L2.
    try {
      const catalog = await loadCatalog(catalogUrl);

      if (catalog.maps.length === 0) {
        setStatus(
          'info',
          'Aucune carte disponible. Déposez un .uvtt dans maps/ puis lancez `pnpm maps:prepare`.'
        );
        return { destroy: () => listeners.abort() };
      }

      setStatus('ok', `✓ ${catalog.maps.length} carte(s) disponible(s)${noteRegistre()}`);
      entrees = catalog.maps;
      packCourantRelatif = catalog.relativeToCatalog === true;
      for (const mapEntry of catalog.maps) {
        listEl.appendChild(renderMapCard(mapEntry));
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      setStatus('error', `✗ Bibliothèque indisponible : ${errMsg}`);
      listEl.replaceChildren();
    }
  }

  return {
    destroy: () => {
      listeners.abort();
    },
  };
}
