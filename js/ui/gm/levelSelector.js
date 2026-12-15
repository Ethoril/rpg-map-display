// @ts-check

/**
 * Issue d'une publication d'étage.
 * @typedef {{ ok: true } | { ok: false, error: Error }} ShowLevelResult
 */

/**
 * Options d'initialisation du sélecteur d'étage MJ.
 * @typedef {Object} LevelSelectorOptions
 * @property {() => { id: string, name?: string }[]} getLevels - Renvoie les résumés des étages de la campagne
 * @property {() => string | null} getActiveLevelId - Renvoie l'identifiant de l'étage actif
 * @property {(levelId: string) => void} onSelectLevel - Rappel lors de la sélection d'un étage par le MJ
 * @property {(levelId: string) => Promise<ShowLevelResult|null>|ShowLevelResult|null|void} [onShowLevel] - Rappel quand le MJ publie l'étage actif vers la tablette (UX-15).
 *   Rend le résultat de la publication, ou `null` sans transport connecté.
 *   Sans transport dedans : ce module ne le connaît pas, le câblage se fait chez l'appelant.
 * @property {(levelId: string) => void} [onDeleteLevel] - Rappel quand le MJ retire l'étage actif (UX-16),
 *   appelé APRÈS confirmation. Sans transport dedans, comme `onShowLevel` : le câblage se fait chez l'appelant.
 * @property {(levelId: string) => { tokens: number, links: number, templates: number, hasFog: boolean }} [getDeleteImpact]
 *   Ce que le retrait de cet étage emporterait, pour que la confirmation le dise en nombre.
 * @property {() => { id: string, label: string, videoUrl?: string | null, moment?: 'day'|'night' }[]} [getVariants]
 *   Variantes visuelles disponibles sur l'étage actif (amendement J-1). Absent = aucune variante.
 * @property {() => string | null} [getActiveVariantId]
 *   Identifiant de la variante visuelle active sur l'étage actif.
 * @property {(levelId: string, variantId: string) => Promise<ShowLevelResult|null>|ShowLevelResult|null|void} [onSelectVariant]
 *   Rappel lorsque le MJ change de variante visuelle ; rend le résultat de la publication si un transport est branché.
 * @property {() => { key: string, label: string }[]} [getAmbiances]
 *   Ambiances communes disponibles sur la campagne (J-9 : jour / nuit, animées ou non). Moins de 2 =
 *   pas de sélecteur d'ambiance, et le sélecteur de variante garde toutes les variantes.
 * @property {() => string | null} [getActiveAmbiance]
 *   Ambiance de la variante active de l'étage affiché, ou `null` s'il porte un habillage.
 * @property {(key: string) => Promise<ShowLevelResult|null>|ShowLevelResult|null|void} [onSelectAmbiance]
 *   Rappel lorsque le MJ choisit une ambiance, appliquée à tous les étages qui l'ont.
 */

/**
 * Interface retournée par createLevelSelector.
 * @typedef {Object} LevelSelector
 * @property {() => void} update - Met à jour les options et la sélection en fonction de l'état
 * @property {(kind: 'error'|'warning'|'clear', message?: string) => void} reportMediaStatus - Signale un incident média de variante dans la ligne d'état
 * @property {() => void} destroy - Nettoie les écouteurs d'événements
 */

/**
 * Crée le sélecteur d'étage du panneau MJ avec son cadenas de suivi.
 *
 * @param {HTMLElement} container Élément conteneur de la barre d'étage
 * @param {LevelSelectorOptions} options
 * @returns {LevelSelector}
 */
export function createLevelSelector(container, options) {
  if (!container) {
    throw new Error('createLevelSelector : conteneur HTML requis');
  }

  const listeners = new AbortController();
  // Compteur monotone pour ignorer toute réponse d'envoi devenue obsolète après un clic ou un changement d'étage.
  let generationEnvoi = 0;
  let dernierActif = options.getActiveLevelId();

  container.innerHTML = `
    <div id="gm-level-group" class="gm-level-group">
      <span class="gm-h gm-h--inline">Étage</span>
      <select id="gm-level-select" aria-label="Étage"></select>
      <button id="gm-level-show" type="button" class="gm-btn--sm" title="Publie cet étage sur la tablette des joueurs">Emmener la table</button>
      <button id="gm-level-delete" type="button" class="gm-btn--ghost gm-btn--sm" title="Retire cet étage de la campagne, avec ses pions et ses liaisons">Supprimer l'étage</button>
    </div>
    <div id="gm-ambiance-group" class="gm-level-group" hidden>
      <span class="gm-h gm-h--inline">Ambiance</span>
      <select id="gm-ambiance-select" aria-label="Ambiance de tous les étages" title="Jour ou nuit sur tous les étages qui l'ont (sans effet sur la vision ni le brouillard)"></select>
    </div>
    <div id="gm-variant-group" class="gm-level-group" hidden>
      <span class="gm-h gm-h--inline">Variante</span>
      <select id="gm-variant-select" aria-label="Variante visuelle" title="Changer la variante visuelle de l'étage (sans effet sur la vision ni le brouillard)"></select>
    </div>
    <span id="gm-level-status" class="gm-muted"></span>
  `;

  const levelGroup = /** @type {HTMLElement} */ (container.querySelector('#gm-level-group'));
  const levelSelect = /** @type {HTMLSelectElement} */ (container.querySelector('#gm-level-select'));
  const showLevelBtn = /** @type {HTMLButtonElement} */ (container.querySelector('#gm-level-show'));
  const deleteLevelBtn = /** @type {HTMLButtonElement} */ (container.querySelector('#gm-level-delete'));
  const variantGroup = /** @type {HTMLElement} */ (container.querySelector('#gm-variant-group'));
  const variantSelect = /** @type {HTMLSelectElement} */ (container.querySelector('#gm-variant-select'));
  const ambianceGroup = /** @type {HTMLElement} */ (container.querySelector('#gm-ambiance-group'));
  const ambianceSelect = /** @type {HTMLSelectElement} */ (container.querySelector('#gm-ambiance-select'));
  const levelStatus = /** @type {HTMLElement} */ (container.querySelector('#gm-level-status'));

  // ⛔ **Le cadenas 🔒 a été retiré par UX-10 (18/08/2026).**
  //
  // Il ne servait qu'à se soustraire à la bascule automatique du MJ quand un pion changeait
  // d'étage. Cette bascule n'existe plus : un franchissement ne déplace désormais AUCUN écran,
  // parce que la vue joueurs est une seule tablette partagée et que suivre le pion qui monte
  // abandonnait les personnages restés en bas.
  //
  // ⚠ Ne pas le remettre « au cas où » : un cadenas qui ne suspend plus rien est un contrôle
  // qui ment, et c'est le défaut que ce lot corrige partout ailleurs. Ce qui reste vrai de son
  // commentaire d'origine — un réglage de conduite de séance n'entre pas dans la campagne —
  // vaut maintenant pour l'étage affiché de la vue joueurs, qui est local lui aussi.

  levelSelect.addEventListener(
    'change',
    () => {
      const cible = levelSelect.value;
      if (!cible || cible === options.getActiveLevelId()) return;
      generationEnvoi += 1;
      try {
        options.onSelectLevel(cible);
        levelStatus.className = 'gm-muted';
        levelStatus.textContent = '';
      } catch (err) {
        levelStatus.className = 'gm-err';
        levelStatus.textContent = err instanceof Error ? err.message : String(err);
        update();
      }
    },
    { signal: listeners.signal }
  );

  // ── Amendement J-1 : changement de variante visuelle à la volée ──────────────────────────
  variantSelect.addEventListener(
    'change',
    async () => {
      const actif = options.getActiveLevelId();
      const cible = variantSelect.value;
      if (!actif || !cible || !options.onSelectVariant) return;
      if (cible === options.getActiveVariantId?.()) return;
      const maGeneration = ++generationEnvoi;
      try {
        const enCours = options.onSelectVariant(actif, cible);
        levelStatus.className = 'gm-muted';
        levelStatus.textContent = '';
        if (!enCours) return;
        const resultat = await enCours;
        if (listeners.signal.aborted || maGeneration !== generationEnvoi) return;
        if (resultat && resultat.ok === false) {
          levelStatus.className = 'gm-err';
          levelStatus.textContent = resultat.error?.message || 'Publication de variante refusée.';
        }
      } catch (err) {
        if (listeners.signal.aborted || maGeneration !== generationEnvoi) return;
        levelStatus.className = 'gm-err';
        levelStatus.textContent = err instanceof Error ? err.message : String(err);
        update();
      }
    },
    { signal: listeners.signal }
  );

  // ── J-9 : ambiance commune (jour / nuit), appliquée à tous les étages qui l'ont ─────────────
  ambianceSelect.addEventListener(
    'change',
    async () => {
      const cible = ambianceSelect.value;
      if (!cible || !options.onSelectAmbiance) return;
      const maGeneration = ++generationEnvoi;
      try {
        const enCours = options.onSelectAmbiance(cible);
        levelStatus.className = 'gm-muted';
        levelStatus.textContent = '';
        if (!enCours) return;
        const resultat = await enCours;
        if (listeners.signal.aborted || maGeneration !== generationEnvoi) return;
        if (resultat && resultat.ok === false) {
          levelStatus.className = 'gm-err';
          levelStatus.textContent = resultat.error?.message || "Publication de l'ambiance refusée.";
        }
      } catch (err) {
        if (listeners.signal.aborted || maGeneration !== generationEnvoi) return;
        levelStatus.className = 'gm-err';
        levelStatus.textContent = err instanceof Error ? err.message : String(err);
        update();
      }
    },
    { signal: listeners.signal }
  );

  // ── UX-15 : emmener la table sur l'étage affiché du MJ ──────────────────────────────────
  //
  // ⛔ Un geste, pas un couplage restauré (« rien ne se déplace dans le dos de personne »).
  // Le bouton publie `level.show` avec l'étage **actuellement actif du MJ** ; il ne fait rien
  // de plus — aucun pion ne bouge, aucun étage du MJ ne change.
  showLevelBtn.addEventListener(
    'click',
    async () => {
      const actif = options.getActiveLevelId();
      if (!actif || !options.onShowLevel) return;
      const maGeneration = ++generationEnvoi;
      const nom = options.getLevels().find((l) => l.id === actif)?.name || actif;
      try {
        const enCours = options.onShowLevel(actif);
        if (!enCours) {
          levelStatus.className = 'gm-muted';
          levelStatus.textContent = 'Mode local — aucune table connectée';
          return;
        }
        levelStatus.className = 'gm-muted';
        levelStatus.textContent = 'Envoi…';
        const resultat = await enCours;
        if (listeners.signal.aborted || maGeneration !== generationEnvoi) return;
        if (!resultat) {
          levelStatus.className = 'gm-muted';
          levelStatus.textContent = 'Mode local — aucune table connectée';
          return;
        }
        if (resultat.ok === true) {
          levelStatus.className = 'gm-muted';
          // ⚠ **Honnête, pas optimiste.** L'étage affiché par la tablette ne circule pas vers le
          // MJ — rien ne le lui dirait s'il se trompait de route ou perdait la connexion entre
          // la publication et l'écran. Le statut n'annonce donc que ce que CE poste vient de
          // PUBLIER, jamais ce que la table montre réellement : c'est le mensonge d'interface que
          // ce dépôt corrige partout ailleurs (fog, vision, lumière), pas une place pour en semer un.
          levelStatus.textContent = `publié : ${nom}`;
        } else {
          levelStatus.className = 'gm-err';
          levelStatus.textContent = resultat.error?.message || 'Publication refusée.';
        }
      } catch (err) {
        if (listeners.signal.aborted || maGeneration !== generationEnvoi) return;
        levelStatus.className = 'gm-err';
        levelStatus.textContent = err instanceof Error ? err.message : String(err);
      }
    },
    { signal: listeners.signal }
  );

  // ── UX-16 : retirer l'étage actif ────────────────────────────────────────────────────────
  //
  // Geste destructeur et sans annulation : la confirmation dit en nombre ce qui va être perdu.
  // ⛔ Le dernier étage ne se retire pas — le refus est écrit dans la ligne d'état plutôt que de
  // laisser le clic ne rien faire en silence, et le bouton est désactivé par avance dans `update()`.
  deleteLevelBtn.addEventListener(
    'click',
    () => {
      const actif = options.getActiveLevelId();
      if (!actif) return;
      const etages = options.getLevels();
      if (etages.length <= 1) {
        levelStatus.className = 'gm-err';
        levelStatus.textContent = "Impossible : c'est le dernier étage.";
        return;
      }
      const nom = etages.find((l) => l.id === actif)?.name || actif;
      const impact = options.getDeleteImpact?.(actif) ?? {
        tokens: 0,
        links: 0,
        templates: 0,
        hasFog: false,
      };
      const lignes = [
        `Retirer l'étage « ${nom} » ?`,
        '',
        `${impact.tokens} pion(s) et ${impact.links} liaison(s) seront perdus.`,
      ];
      // ⚠ Les gabarits partent aussi, et le message doit le dire : annoncer moins que ce qu'on
      // détruit, sur un geste sans annulation, serait le pire endroit pour un mensonge d'interface.
      if (impact.templates > 0) {
        lignes.push(`${impact.templates} gabarit(s) posé(s) sur cet étage seront perdus.`);
      }
      if (impact.hasFog) {
        lignes.push('Le brouillard exploré de cet étage sera aussi perdu.');
      }
      lignes.push('', 'Cette action est irréversible.');
      if (!window.confirm(lignes.join('\n'))) return;
      try {
        options.onDeleteLevel?.(actif);
        levelStatus.className = 'gm-muted';
        levelStatus.textContent = `étage « ${nom} » retiré`;
      } catch (err) {
        levelStatus.className = 'gm-err';
        levelStatus.textContent = err instanceof Error ? err.message : String(err);
      }
    },
    { signal: listeners.signal }
  );

  /**
   * Reflète les étages de la campagne et l'étage actif.
   *
   * ⚠ Ne reconstruit les options que si la **liste** a changé. Les reconstruire à chaque
   * notification du store — donc à chaque déplacement de pion — refermerait la liste déroulante
   * sous le doigt du MJ en pleine sélection, et ferait clignoter le champ pendant les animations.
   */
  function update() {
    const etages = options.getLevels();
    const actif = options.getActiveLevelId();
    if (actif !== dernierActif) {
      dernierActif = actif;
      generationEnvoi += 1;
    }

    // Un seul étage ET moins de 2 variantes : la barre n'apporte rien, elle disparaît.
    // Dès qu'un étage unique porte >= 2 variantes, seul le sélecteur de variante apparaît.
    const aPlusieursEtages = etages.length > 1;
    const toutesVariantes = options.getVariants?.() ?? [];
    // J-9 : dès que la campagne offre au moins deux ambiances, jour / nuit passent dans leur propre
    // sélecteur (tous les étages) et celui de variante ne garde que les habillages de l'étage.
    const ambiances = options.getAmbiances?.() ?? [];
    const aAmbiances = ambiances.length >= 2;
    const habillages = aAmbiances ? toutesVariantes.filter((v) => !v.moment) : toutesVariantes;
    const variantes = aAmbiances
      ? [{ id: '', label: '— (selon l’ambiance)' }, ...habillages]
      : habillages;
    const aVariantes = aAmbiances ? habillages.length >= 1 : variantes.length >= 2;
    levelGroup.hidden = !aPlusieursEtages;
    ambianceGroup.hidden = !aAmbiances;
    variantGroup.hidden = !aVariantes;
    container.hidden = !aPlusieursEtages && !aVariantes && !aAmbiances;
    deleteLevelBtn.disabled = etages.length <= 1;
    deleteLevelBtn.title =
      etages.length <= 1
        ? "Le dernier étage ne peut pas être retiré : une campagne sans étage n'a pas de vue"
        : 'Retire cet étage de la campagne, avec ses pions et ses liaisons';
    if (etages.length === 0) return;

    // Signature explicite, lisible et sans caractères de contrôle littéraux.
    const signature = JSON.stringify(etages.map((l) => [l.id, l.name]));
    if (levelSelect.dataset.signature !== signature) {
      levelSelect.dataset.signature = signature;
      levelSelect.replaceChildren(
        ...etages.map((l) => {
          const opt = document.createElement('option');
          opt.value = l.id;
          opt.textContent = l.name || l.id;
          return opt;
        })
      );
    }
    if (actif && levelSelect.value !== actif) levelSelect.value = actif;

    if (aAmbiances) {
      const signatureAmbiances = JSON.stringify(ambiances.map((a) => [a.key, a.label]));
      if (ambianceSelect.dataset.signature !== signatureAmbiances) {
        ambianceSelect.dataset.signature = signatureAmbiances;
        const vide = document.createElement('option');
        vide.value = '';
        vide.textContent = '—';
        vide.disabled = true;
        ambianceSelect.replaceChildren(
          vide,
          ...ambiances.map((a) => {
            const opt = document.createElement('option');
            opt.value = a.key;
            opt.textContent = a.label;
            return opt;
          })
        );
      }
      const ambianceActive = options.getActiveAmbiance?.() ?? '';
      if (ambianceSelect.value !== ambianceActive) ambianceSelect.value = ambianceActive;
    }

    if (aVariantes) {
      const signatureVariantes = JSON.stringify(variantes.map((v) => [v.id, v.label]));
      if (variantSelect.dataset.signature !== signatureVariantes) {
        variantSelect.dataset.signature = signatureVariantes;
        variantSelect.replaceChildren(
          ...variantes.map((v) => {
            const opt = document.createElement('option');
            opt.value = v.id;
            opt.textContent = v.label || v.id;
            // L'entrée « selon l'ambiance » se quitte par un habillage, s'y revient par l'ambiance.
            if (v.id === '') opt.disabled = true;
            return opt;
          })
        );
      }
      const varianteActive = options.getActiveVariantId?.() ?? null;
      const valeur = aAmbiances && !habillages.some((v) => v.id === varianteActive) ? '' : varianteActive;
      if (valeur !== null && variantSelect.value !== valeur) {
        variantSelect.value = valeur;
      }
    }
  }

  /**
   * Signale un incident de média de variante (image 404 ou WebM illisible) dans la ligne d'état,
   * ou l'efface dès qu'une nouvelle variante ou scène est chargée.
   *
   * @param {'error'|'warning'|'clear'} kind
   * @param {string} [message]
   */
  function reportMediaStatus(kind, message = '') {
    if (kind === 'clear') {
      levelStatus.className = 'gm-muted';
      levelStatus.textContent = '';
      return;
    }
    levelStatus.className = kind === 'error' ? 'gm-err' : 'gm-muted';
    levelStatus.textContent = message;
  }

  update();

  return {
    update,
    reportMediaStatus,
    destroy: () => listeners.abort(),
  };
}
