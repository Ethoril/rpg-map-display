// @ts-check

/**
 * @typedef {import('../../core/types.js').TemplateShape} TemplateShape
 * @typedef {import('../../core/types.js').Template} Template
 */

/**
 * Options du composant templateTools
 * @typedef {Object} TemplateToolsOptions
 * @property {() => string|null} getActiveLevelId
 * @property {(levelId: string) => void} [onClearTemplates]
 * @property {() => Template[]} [getTemplates] Gabarits de la campagne, tous étages confondus
 * @property {(templateId: string) => void} [onRemoveTemplate]
 * @property {(templateId: string) => string|null} [onAttachTemplate] G-7 : attache le cercle au pion
 *   sous son centre ; rend un message à afficher si rien n'a été attaché, `null` sinon
 * @property {(templateId: string) => void} [onDetachTemplate] G-7 : fige la zone où elle est
 * @property {(templateId: string, obscures: 'partial'|'total'|null) => void} [onSetObscures] G-7, lot 2 :
 *   change le mode de ténèbres d'un cercle posé (republie le gabarit)
 * @property {(tokenId: string) => string|null} [getTokenLabel] Nom du pion porteur, pour la liste
 * @property {(templateId: string) => string|null} [getTemplateLabel] Nom propre d'un gabarit (une aura de
 *   l'outil MJ), à la place du nom de sa forme ; `null` = le nom de la forme
 * @property {(templateId: string|null) => void} [onSelectionChange]
 * @property {(armed: boolean) => void} [onArmChange]
 * @property {() => void} [requestRender]
 */

/** @type {Record<TemplateShape, string>} */
const SHAPE_LABEL_FR = {
  circle: 'Cercle',
  cone: 'Cône',
  line: 'Ligne',
};

let templateCounter = 0;

/** G-7, lot 2 : libellés des modes de ténèbres. */
const OBSCURES_LABEL_FR = /** @type {const} */ ({ partial: 'partielles', total: 'totales' });
const OBSCURES_OPTIONS_HTML =
  '<option value="">Aucune</option><option value="partial">Partielles</option><option value="total">Totales</option>';

function generateTemplateId() {
  return `template-${Date.now()}-${++templateCounter}`;
}

/**
 * Monte le composant d'outils de Gabarits du MJ.
 *
 * @param {HTMLElement} container Élément conteneur HTML
 * @param {TemplateToolsOptions} options
 */
export function createTemplateTools(container, options) {
  if (!container) {
    throw new Error('createTemplateTools : conteneur HTML requis');
  }

  const {
    getActiveLevelId,
    onClearTemplates,
    getTemplates,
    onRemoveTemplate,
    onAttachTemplate,
    onDetachTemplate,
    onSetObscures,
    getTokenLabel,
    getTemplateLabel,
    onSelectionChange,
    onArmChange,
    requestRender,
  } = options;

  let armed = false;
  /** @type {TemplateShape} */
  let shape = 'circle';
  let radiusCells = 4;
  // ⛔ Défaut 1, décidé le 16/08 : c'est la ligne d'un souffle ou d'un tir, pas une nappe.
  let widthCells = 1;
  let color = '#ef4444';
  let visibleToPlayers = true;
  // G-7, arbitrage 2 du 04/12/2026 : le MJ choisit à la pose, « fixe » par défaut.
  let attach = false;
  // G-7, lot 2 : ténèbres, cercle seul (choix du mainteneur du 07/12/2026). Aucune par défaut.
  /** @type {'partial'|'total'|null} */
  let obscures = null;
  /** @type {string|null} */
  let selectedTemplateId = null;
  let currentTemplateId = generateTemplateId();

  container.innerHTML = `
    <div class="template-tools-panel gm-stack">
      <div class="gm-stack" style="gap: 4px;">
        <label class="gm-muted" for="tpl-shape">Forme du gabarit</label>
        <select id="tpl-shape">
          <option value="circle" selected>Cercle (disque)</option>
          <option value="cone">Cône (60°)</option>
          <option value="line">Ligne (rectangle)</option>
        </select>
      </div>

      <div class="gm-stack" style="gap: 4px;">
        <label class="gm-muted" for="tpl-radius">Rayon (cases)</label>
        <div class="gm-row" style="flex-wrap: nowrap;">
          <input id="tpl-radius" type="number" min="1" max="20" value="${radiusCells}" style="flex: 1; min-width: 0;" />
          <div class="gm-row" style="gap: 4px; flex-wrap: nowrap;">
            <button class="tpl-rad-preset gm-btn--sm" data-rad="1">1</button>
            <button class="tpl-rad-preset gm-btn--sm" data-rad="2">2</button>
            <button class="tpl-rad-preset gm-btn--sm" data-rad="4">4</button>
            <button class="tpl-rad-preset gm-btn--sm" data-rad="6">6</button>
          </div>
        </div>
      </div>

      <div id="tpl-width-row" hidden>
        <div class="gm-stack" style="gap: 4px;">
          <label class="gm-muted" for="tpl-width">Largeur de la ligne (cases)</label>
          <div class="gm-row" style="flex-wrap: nowrap;">
            <input id="tpl-width" type="number" min="1" max="20" step="1" value="${widthCells}" style="flex: 1; min-width: 0;" />
            <div class="gm-row" style="gap: 4px; flex-wrap: nowrap;">
              <button class="tpl-width-preset gm-btn--sm" data-width="1">1</button>
              <button class="tpl-width-preset gm-btn--sm" data-width="2">2</button>
              <button class="tpl-width-preset gm-btn--sm" data-width="3">3</button>
            </div>
          </div>
        </div>
      </div>

      <div class="gm-field">
        <label class="gm-muted" for="tpl-color">Couleur</label>
        <div class="gm-row">
          <input id="tpl-color" type="color" value="${color}" />
          <button class="tpl-color-preset" data-color="#ef4444" aria-label="Rouge" style="width: 20px; height: 20px; min-height: 0; padding: 0; border-radius: 50%; background: #ef4444; border: 1px solid var(--gm-texte);"></button>
          <button class="tpl-color-preset" data-color="#3b82f6" aria-label="Bleu" style="width: 20px; height: 20px; min-height: 0; padding: 0; border-radius: 50%; background: #3b82f6; border: 1px solid var(--gm-texte);"></button>
          <button class="tpl-color-preset" data-color="#10b981" aria-label="Vert" style="width: 20px; height: 20px; min-height: 0; padding: 0; border-radius: 50%; background: #10b981; border: 1px solid var(--gm-texte);"></button>
          <button class="tpl-color-preset" data-color="#f59e0b" aria-label="Ambre" style="width: 20px; height: 20px; min-height: 0; padding: 0; border-radius: 50%; background: #f59e0b; border: 1px solid var(--gm-texte);"></button>
        </div>
      </div>

      <label class="gm-check" for="tpl-visible">
        <input id="tpl-visible" type="checkbox" ${visibleToPlayers ? 'checked' : ''} />
        Visible par les joueurs
      </label>

      <label class="gm-check" for="tpl-attach" id="tpl-attach-row">
        <input id="tpl-attach" type="checkbox" />
        Attacher au pion touché (le cercle le suit)
      </label>

      <label class="gm-check" for="tpl-obscures" id="tpl-obscures-row">
        Ténèbres
        <select id="tpl-obscures">
          ${OBSCURES_OPTIONS_HTML}
        </select>
      </label>

      <p id="tpl-hint" class="gm-hint" role="status" hidden></p>

      <div class="gm-stack">
        <button id="tpl-toggle-arm" class="gm-btn--primary gm-btn--block">
          Poser un gabarit (désarmé)
        </button>
        <button id="tpl-clear-level" class="gm-btn--danger gm-btn--block">
          Effacer les gabarits de l'étage
        </button>
      </div>

      <div class="gm-subsection">
        <h4 class="gm-h">Gabarits posés sur cet étage</h4>
        <div id="tpl-list" class="gm-stack" style="gap: 6px;"></div>
      </div>
    </div>
  `;

  const btnArm = /** @type {HTMLButtonElement} */ (container.querySelector('#tpl-toggle-arm'));
  const btnClear = /** @type {HTMLButtonElement} */ (container.querySelector('#tpl-clear-level'));
  const inputRadius = /** @type {HTMLInputElement} */ (container.querySelector('#tpl-radius'));
  const inputColor = /** @type {HTMLInputElement} */ (container.querySelector('#tpl-color'));
  const selectShape = /** @type {HTMLSelectElement} */ (container.querySelector('#tpl-shape'));
  const checkVisible = /** @type {HTMLInputElement} */ (container.querySelector('#tpl-visible'));
  const list = /** @type {HTMLElement} */ (container.querySelector('#tpl-list'));
  const inputWidth = /** @type {HTMLInputElement} */ (container.querySelector('#tpl-width'));
  const widthRow = /** @type {HTMLElement} */ (container.querySelector('#tpl-width-row'));
  const checkAttach = /** @type {HTMLInputElement} */ (container.querySelector('#tpl-attach'));
  const attachRow = /** @type {HTMLElement} */ (container.querySelector('#tpl-attach-row'));
  const selectObscures = /** @type {HTMLSelectElement|null} */ (container.querySelector('#tpl-obscures'));
  const obscuresRow = /** @type {HTMLElement|null} */ (container.querySelector('#tpl-obscures-row'));
  const hint = /** @type {HTMLElement} */ (container.querySelector('#tpl-hint'));

  /** @param {string|null} text */
  function showHint(text) {
    if (!hint) return;
    hint.textContent = text ?? '';
    hint.hidden = !text;
  }

  /**
   * La largeur ne s'affiche que pour la ligne : elle est validée quelle que soit la forme, mais
   * seule la ligne la lit. Un champ visible qui ne changerait rien au cercle posé serait un
   * mensonge de la même famille que celui de l'onglet Image.
   */
  function updateWidthRow() {
    if (widthRow) widthRow.hidden = shape !== 'line';
    // G-7 : seul le cercle s'attache (cadrage §1.5) ; la case cachée ne compte pas pour les autres.
    if (attachRow) attachRow.hidden = shape !== 'circle';
    if (obscuresRow) obscuresRow.hidden = shape !== 'circle';
  }

  /**
   * Reconstruit la liste des gabarits posés, un bouton de retrait par ligne.
   *
   * ⭐ **C'est le filet de l'appui long, et il est demandé pour ça.** Un gabarit sous un pion,
   * ou hors de l'écran après un déplacement de caméra, n'est pas atteignable au doigt. Sans
   * cette liste il reste des cas sans issue — le genre qui se découvre en séance, devant la
   * table, avec pour seul remède d'effacer tout l'étage.
   *
   * ⛔ **Elle ne montre que l'étage actif**, comme le bouton d'effacement juste au-dessus.
   * Lister les gabarits des autres étages offrirait un retrait dont l'effet est invisible à
   * l'écran : on ne saurait pas si le bon a été retiré. Le filet des autres étages est la barre
   * d'étage, qui les rend visibles avant de les toucher.
   */
  /** Signature de la dernière liste rendue — voir `refresh`. */
  let signatureRendue = /** @type {string|null} */ (null);

  /** @param {string|null} templateId */
  function selectTemplate(templateId) {
    if (templateId === selectedTemplateId) {
      // Le bouton peut être réutilisé pour rendre la poignée active après l'armement d'un autre
      // outil survenu depuis sa sélection initiale.
      if (templateId) onSelectionChange?.(templateId);
      return;
    }
    selectedTemplateId = templateId;
    if (armed) {
      armed = false;
      updateUI();
      onArmChange?.(false);
    }
    onSelectionChange?.(selectedTemplateId);
    requestRender?.();
    refresh();
  }

  function refresh() {
    const all = getTemplates?.();
    // Sans source de gabarits, il n'y a pas de liste à tenir : le composant reste utilisable
    // pour la seule pose (c'est ainsi qu'il est monté dans les tests unitaires).
    if (!all || !list) return;

    const levelId = getActiveLevelId?.() ?? null;
    const posed = levelId ? all.filter((t) => t && t.levelId === levelId) : [];
    if (selectedTemplateId && !posed.some((t) => t.id === selectedTemplateId)) {
      selectedTemplateId = null;
      onSelectionChange?.(null);
    }

    // ⛔ Ne reconstruire que si la liste a changé (audit du 22/09, B8). Le panneau appelle
    // ceci à chaque notification du store, fog et vision compris : reconstruire à chaque fois
    // remplaçait le bouton « Retirer » entre l'appui et le relâchement, et le clic était perdu.
    // Les noms d'aura entrent dans la signature : une aura renommée ne change pas son gabarit.
    const names = posed.map((t) => getTemplateLabel?.(t.id) ?? null);
    const signature = JSON.stringify([levelId, selectedTemplateId, posed, names]);
    if (signature === signatureRendue) return;
    signatureRendue = signature;

    if (posed.length === 0) {
      const vide = document.createElement('p');
      vide.className = 'gm-hint';
      vide.textContent = 'Aucun gabarit posé sur cet étage.';
      list.replaceChildren(vide);
      return;
    }

    list.replaceChildren(
      ...posed.map((t, i) => {
        const row = document.createElement('div');
        row.className = 'tpl-row gm-reserve-row';
        row.setAttribute('data-template-id', t.id);

        // Couleur de DONNÉES : celle que le MJ a choisie pour ce gabarit.
        const chip = document.createElement('span');
        chip.className = 'gm-reserve-swatch';
        chip.style.background = t.color;

        const text = document.createElement('span');
        text.className = 'gm-reserve-text';
        const forme = names[i] ?? SHAPE_LABEL_FR[t.shape] ?? t.shape;
        const largeur = t.shape === 'line' ? `, largeur ${t.widthCells ?? 1}` : '';
        const cache = t.visibleToPlayers ? '' : ' · MJ seul';
        const porteur = t.attachedTo ? ` · suit ${getTokenLabel?.(t.attachedTo) || 'son pion'}` : '';
        const ombre = t.obscures ? ` · ténèbres ${OBSCURES_LABEL_FR[t.obscures]}` : '';
        text.textContent = `${forme} — rayon ${t.radiusCells}${largeur}${cache}${porteur}${ombre}`;

        const select = document.createElement('button');
        select.type = 'button';
        select.className = 'tpl-select gm-btn--sm';
        select.setAttribute('data-template-id', t.id);
        select.setAttribute('aria-pressed', String(selectedTemplateId === t.id));
        select.textContent = selectedTemplateId === t.id ? 'Sélectionné' : 'Sélectionner';
        select.title = 'Sélectionner le gabarit, puis maintenir et glisser sa poignée pour le déplacer';
        select.addEventListener('click', () => selectTemplate(t.id));

        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'tpl-remove gm-btn--danger gm-btn--sm';
        remove.setAttribute('data-template-id', t.id);
        remove.textContent = 'Retirer';
        remove.addEventListener('click', () => {
          if (selectedTemplateId === t.id) selectTemplate(null);
          onRemoveTemplate?.(t.id);
          requestRender?.();
        });

        /** @type {HTMLElement[]} */
        const attache = [];
        if (t.shape === 'circle' && (t.attachedTo ? onDetachTemplate : onAttachTemplate)) {
          const bouton = document.createElement('button');
          bouton.type = 'button';
          bouton.className = 'tpl-attach gm-btn--sm';
          bouton.setAttribute('data-template-id', t.id);
          if (t.attachedTo) {
            bouton.textContent = 'Détacher';
            bouton.title = 'Le cercle reste où il est et ne suit plus le pion';
            bouton.addEventListener('click', () => {
              showHint(null);
              onDetachTemplate?.(t.id);
              requestRender?.();
            });
          } else {
            bouton.textContent = 'Attacher';
            bouton.title = 'Attacher le cercle au pion placé sous son centre : il le suivra';
            bouton.addEventListener('click', () => {
              showHint(onAttachTemplate?.(t.id) ?? null);
              requestRender?.();
            });
          }
          attache.push(bouton);
        }

        // G-7, lot 2 : le mode de ténèbres se change sur un cercle posé.
        if (t.shape === 'circle' && onSetObscures) {
          const mode = document.createElement('select');
          mode.className = 'tpl-obscures gm-btn--sm';
          mode.setAttribute('data-template-id', t.id);
          mode.setAttribute('aria-label', 'Ténèbres');
          mode.title = 'Ténèbres : les pions dedans sont cachés (totales) ou estompés (partielles) à la table';
          mode.innerHTML = OBSCURES_OPTIONS_HTML;
          mode.value = t.obscures ?? '';
          mode.addEventListener('change', () => {
            const v = mode.value;
            onSetObscures(t.id, v === 'partial' || v === 'total' ? v : null);
            requestRender?.();
          });
          attache.push(mode);
        }

        // ⛔ « Sélectionner » n'a pas de sens pour une zone attachée : sa poignée ne glisse pas.
        if (t.attachedTo) row.append(chip, text, ...attache, remove);
        else row.append(chip, text, select, ...attache, remove);
        return row;
      })
    );
  }

  function updateUI() {
    btnArm.ariaPressed = String(armed);
    if (armed) {
      btnArm.textContent = 'Outil gabarit ARMÉ (tap pour poser)';
    } else {
      btnArm.textContent = 'Poser un gabarit (désarmé)';
    }
  }

  /** @param {boolean} value */
  function setArmed(value) {
    const next = Boolean(value);
    if (armed !== next) {
      if (next && selectedTemplateId) {
        selectedTemplateId = null;
        onSelectionChange?.(null);
      }
      armed = next;
      showHint(null);
      if (armed) {
        currentTemplateId = generateTemplateId();
      }
      updateUI();
      onArmChange?.(armed);
      requestRender?.();
      refresh();
    }
  }

  btnArm.addEventListener('click', () => {
    setArmed(!armed);
  });

  btnClear.addEventListener('click', () => {
    const levelId = getActiveLevelId?.();
    if (levelId) {
      if (selectedTemplateId) selectTemplate(null);
      onClearTemplates?.(levelId);
      requestRender?.();
    }
  });

  inputRadius.addEventListener('change', () => {
    const val = Math.max(1, Math.min(20, parseInt(inputRadius.value, 10) || 1));
    radiusCells = val;
    inputRadius.value = String(val);
  });

  inputColor.addEventListener('input', () => {
    color = inputColor.value;
  });

  inputWidth?.addEventListener('change', () => {
    const val = Math.max(1, Math.min(20, parseInt(inputWidth.value, 10) || 1));
    widthCells = val;
    inputWidth.value = String(val);
  });

  selectShape.addEventListener('change', () => {
    const val = /** @type {TemplateShape} */ (selectShape.value);
    if (val === 'circle' || val === 'cone' || val === 'line') shape = val;
    updateWidthRow();
  });

  checkVisible.addEventListener('change', () => {
    visibleToPlayers = checkVisible.checked;
  });

  selectObscures?.addEventListener('change', () => {
    const v = selectObscures.value;
    obscures = v === 'partial' || v === 'total' ? v : null;
  });

  checkAttach?.addEventListener('change', () => {
    attach = checkAttach.checked;
    showHint(null);
  });

  container.querySelectorAll('.tpl-rad-preset').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rad = parseInt(btn.getAttribute('data-rad') || '4', 10);
      radiusCells = rad;
      inputRadius.value = String(rad);
    });
  });

  container.querySelectorAll('.tpl-width-preset').forEach((btn) => {
    btn.addEventListener('click', () => {
      const w = parseInt(btn.getAttribute('data-width') || '1', 10);
      widthCells = w;
      if (inputWidth) inputWidth.value = String(w);
    });
  });

  container.querySelectorAll('.tpl-color-preset').forEach((btn) => {
    btn.addEventListener('click', () => {
      const c = btn.getAttribute('data-color') || '#ef4444';
      color = c;
      inputColor.value = c;
    });
  });

  updateWidthRow();
  refresh();

  return {
    isArmed: () => armed,
    setArmed,
    disarm: () => setArmed(false),
    refresh,
    getSelectedTemplateId: () => selectedTemplateId,
    clearSelection: () => selectTemplate(null),
    showHint,
    getConfig: () => ({
      templateId: currentTemplateId,
      shape,
      radiusCells,
      widthCells,
      color,
      visibleToPlayers,
      attach,
      obscures: shape === 'circle' ? obscures : null,
    }),
  };
}
