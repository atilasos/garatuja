import { t } from '../../core/i18n';
import { starters } from '../../core/registry';
import type { L10n } from '../../core/types';
import { button, h, pressed, roving } from '../../ui/dom';
import { groupStarters, paintStarter, paperColors } from './papers';

const words = {
  paper: { pt: 'Cor do papel', en: 'Paper color' },
  model: { pt: 'Modelo', en: 'Template' },
} satisfies Record<string, L10n>;

let lastColor = '#ffffff';
let lastStarter = 'plain';

/**
 * The paper colour and template choice shared by «Novo trabalho» and «Página nova».
 * It opens on the last choice made in this session.
 */
export function paperPicker() {
  const all = starters.all();
  let color = lastColor;
  let chosen = all.some(starter => starter.id === lastStarter) ? lastStarter : 'plain';
  const thumbs: [HTMLCanvasElement, string][] = [];
  const scale = Math.min(2, window.devicePixelRatio || 1);

  const swatches = paperColors.map(item => {
    const control = button(item.label, undefined, () => {
      color = item.color;
      for (const [other, value] of swatches) pressed(other, value === color);
      paintThumbs();
    }, 'paper-swatch');
    control.prepend(h('span', 'paper-chip'));
    control.style.setProperty('--paper', item.color);
    control.dataset.focus = item.color;
    pressed(control, item.color === color);
    return [control, item.color] as const;
  });
  const colorRow = h('div', 'paper-colors', ...swatches.map(([control]) => control));

  const modelControls: [HTMLButtonElement, string][] = [];
  const groups = groupStarters(all).map(group => {
    const row = h('div', 'model-grid', ...group.starters.map(starter => {
      const canvas = h('canvas', 'model-thumb');
      canvas.width = Math.round(176 * scale);
      canvas.height = Math.round(132 * scale);
      canvas.setAttribute('aria-hidden', 'true');
      thumbs.push([canvas, starter.id]);
      const control = button(starter.label, undefined, () => {
        chosen = starter.id;
        for (const [other, id] of modelControls) pressed(other, id === chosen);
      }, 'model-choice');
      control.prepend(canvas);
      control.dataset.starter = starter.id;
      pressed(control, starter.id === chosen);
      modelControls.push([control, starter.id]);
      return control;
    }));
    roving(row, group.label);
    return h('section', 'model-group', h('h4', 'choice-group', t(group.label)), row);
  });

  function paintThumbs() {
    for (const [canvas, id] of thumbs) {
      const starter = starters.get(id);
      const ctx = canvas.getContext('2d');
      if (starter && ctx) paintStarter(ctx, starter, color);
    }
  }

  roving(colorRow, words.paper);
  return {
    sections: [
      h('section', 'new-step', h('h3', 'step-title', t(words.paper)), colorRow),
      h('section', 'new-step', h('h3', 'step-title', t(words.model)), ...groups),
    ],
    /** The choice, remembered for the next time the picker opens. */
    choose() {
      lastColor = color;
      lastStarter = chosen;
      return { color, starter: starters.get(chosen) };
    },
    /** Paint the thumbnails and bring the chosen template into view, once the picker is on screen. */
    show(reveal = true) {
      paintThumbs();
      if (reveal) modelControls.find(([, id]) => id === chosen)?.[0].scrollIntoView({ block: 'nearest' });
    },
  };
}
