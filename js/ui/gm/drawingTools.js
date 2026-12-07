// @ts-check

/**
 * Options de la palette « Dessin » du MJ (G-8).
 * @typedef {Object} DrawingToolsOptions
 * @property {(tool: 'draw'|'draw-erase') => void} onArm Le MJ arme le crayon ou la gomme
 * @property {() => void} onClear « Tout effacer » sur l'étage affiché (sans confirmation, comme les gabarits)
 */

const COLORS = /** @type {const} */ ([
  ['#ef4444', 'Rouge'],
  ['#facc15', 'Jaune'],
  ['#ffffff', 'Blanc'],
  ['#3b82f6', 'Bleu'],
]);
const WIDTHS = /** @type {const} */ ([
  [0.08, 'Fin'],
  [0.15, 'Moyen'],
  [0.3, 'Épais'],
]);

/**
 * Monte la palette de dessin. Elle ne publie rien : elle garde le choix de couleur et d'épaisseur,
 * et signale l'armement d'un outil ; le tracé et l'envoi appartiennent à `gm.js`.
 *
 * @param {HTMLElement} container
 * @param {DrawingToolsOptions} options
 */
export function createDrawingTools(container, options) {
  if (!container) throw new Error('createDrawingTools : conteneur HTML requis');
  const { onArm, onClear } = options;

  let color = '#ef4444';
  let width = 0.15;

  container.innerHTML = `
    <div class="drawing-tools-panel gm-stack">
      <div class="gm-row">
        <button id="gm-draw-pen" type="button" class="gm-btn--sm" aria-pressed="false">Crayon</button>
        <button id="gm-draw-eraser" type="button" class="gm-btn--sm" aria-pressed="false">Gomme</button>
      </div>
      <div class="gm-row" role="group" aria-label="Couleur du trait">
        ${COLORS.map(([c, nom]) => `<button type="button" data-draw-color="${c}" aria-label="${nom}" title="${nom}" aria-pressed="${c === color}" style="width: 24px; height: 24px; min-height: 0; padding: 0; border-radius: 50%; background: ${c}; border: 1px solid var(--gm-texte);"></button>`).join('')}
      </div>
      <div class="gm-row" role="group" aria-label="Épaisseur du trait">
        ${WIDTHS.map(([w, nom]) => `<button type="button" class="gm-btn--sm" data-draw-width="${w}" aria-pressed="${w === width}">${nom}</button>`).join('')}
      </div>
      <button id="gm-draw-clear" type="button" class="gm-btn--danger gm-btn--block">Tout effacer (étage affiché)</button>
      <p id="gm-draw-status" class="gm-hint" role="status"></p>
    </div>
  `;

  const pen = /** @type {HTMLButtonElement} */ (container.querySelector('#gm-draw-pen'));
  const eraser = /** @type {HTMLButtonElement} */ (container.querySelector('#gm-draw-eraser'));
  const clear = /** @type {HTMLButtonElement} */ (container.querySelector('#gm-draw-clear'));
  const status = /** @type {HTMLElement} */ (container.querySelector('#gm-draw-status'));
  const colorButtons = /** @type {HTMLButtonElement[]} */ ([...container.querySelectorAll('button[data-draw-color]')]);
  const widthButtons = /** @type {HTMLButtonElement[]} */ ([...container.querySelectorAll('button[data-draw-width]')]);

  pen.addEventListener('click', () => { setStatus(''); onArm('draw'); });
  eraser.addEventListener('click', () => { setStatus(''); onArm('draw-erase'); });
  clear.addEventListener('click', () => { setStatus(''); onClear(); });
  for (const b of colorButtons) {
    b.addEventListener('click', () => {
      color = b.getAttribute('data-draw-color') || color;
      for (const o of colorButtons) o.setAttribute('aria-pressed', String(o === b));
    });
  }
  for (const b of widthButtons) {
    b.addEventListener('click', () => {
      const w = Number(b.getAttribute('data-draw-width'));
      if (w > 0) width = w;
      for (const o of widthButtons) o.setAttribute('aria-pressed', String(o === b));
    });
  }

  /** @param {string} text */
  function setStatus(text) {
    status.textContent = text ?? '';
  }

  return {
    getColor: () => color,
    getWidth: () => width,
    setStatus,
    /**
     * Reflète l'outil actif du panneau sur les deux boutons.
     * @param {string|null} tool
     */
    setActiveTool(tool) {
      pen.setAttribute('aria-pressed', String(tool === 'draw'));
      eraser.setAttribute('aria-pressed', String(tool === 'draw-erase'));
    },
  };
}
