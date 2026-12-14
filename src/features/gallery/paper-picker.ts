import { t } from '../../core/i18n';
import { starters } from '../../core/registry';
import type { L10n, StarterDef } from '../../core/types';
import type { App } from '../../ui/app';
import { art, button, h, pressed, roving } from '../../ui/dom';
import { icon, icons } from '../../ui/icons';
import { groupStarters, paintStarter, paperColors } from './papers';

const words = {
  paper: { pt: 'Cor do papel', en: 'Paper color' },
  model: { pt: 'Modelo', en: 'Template' },
  writing: { pt: 'Com espaço para escrever', en: 'With writing spaces' },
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

  const modelControls: [HTMLButtonElement, StarterDef][] = [];
  function select(id: string) {
    chosen = id;
    for (const [other, starter] of modelControls) pressed(other, starter.id === chosen);
  }
  const groups = groupStarters(all).map(group => {
    const controls = group.starters.map(starter => {
      const canvas = h('canvas', 'model-thumb');
      canvas.width = Math.round(176 * scale);
      canvas.height = Math.round(132 * scale);
      canvas.setAttribute('aria-hidden', 'true');
      thumbs.push([canvas, starter.id]);
      const control = button(starter.label, undefined, () => select(starter.id), 'model-choice');
      control.prepend(canvas);
      if (starter.writingAreas) {
        control.append(h('span', 'model-writing', art(icons.text)));
        control.setAttribute('aria-description', t(words.writing));
      }
      control.dataset.starter = starter.id;
      pressed(control, starter.id === chosen);
      modelControls.push([control, starter]);
      return control;
    });
    const row = h('div', 'model-grid', ...controls);
    return { row, controls, refresh: roving(row, group.label),
      section: h('section', 'model-group', h('h4', 'choice-group', t(group.label)), row) };
  });

  const filters = h('div', 'model-filters');
  const results = h('div', 'model-grid');
  results.hidden = true;
  const refreshResults = roving(results, words.model);
  function filter(label: L10n, symbol: string, matches?: (starter: StarterDef) => boolean) {
    const tab = button(label, symbol, () => {
      for (const other of filters.querySelectorAll('button')) pressed(other, other === tab);
      // Reuse the painted thumbnails in one continuous grid while a filter is active.
      results.hidden = !matches;
      for (const group of groups) {
        group.section.hidden = Boolean(matches);
        if (!matches) {
          group.row.replaceChildren(...group.controls);
          group.refresh();
        }
      }
      if (matches) {
        const found = modelControls.filter(([, starter]) => matches(starter));
        if (found.length && !found.some(([, item]) => chosen === item.id)) select(found[0][1].id);
        results.replaceChildren(...found.map(([control]) => control));
        refreshResults();
      }
      filters.scrollIntoView({ block: 'start', inline: 'nearest' });
    }, 'chip');
    pressed(tab, !filters.childElementCount);
    filters.append(tab);
  }
  filter({ pt: 'Todos', en: 'All' }, icons.level);
  filter(words.writing, icons.text, starter => Boolean(starter.writingAreas));
  filter({ pt: 'Banda desenhada', en: 'Comics' }, icons.shapes, starter => Boolean(starter.panels));
  filter({ pt: 'Cenários', en: 'Scenes' }, icon('<rect x="4" y="7" width="40" height="34" rx="4" fill="#bce3f6"/><circle cx="32" cy="17" r="5" fill="#f9cf70"/><path d="M5 34 15 20l10 12 6-7 12 12v4H5Z" fill="#9cdbc4"/>'),
    starter => starter.category.pt === 'Cenários');
  roving(filters, { pt: 'Filtrar modelos', en: 'Filter templates' });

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
      h('section', 'new-step', h('h3', 'step-title', t(words.model)), filters, results, ...groups.map(group => group.section)),
    ],
    /** The choice, remembered for the next time the picker opens. */
    choose() {
      lastColor = color;
      lastStarter = chosen;
      return { color, starter: starters.get(chosen) };
    },
    start(app: App) {
      if (starters.get(chosen)?.startWithText) app.chooseTool('text');
      if (app.tool.id === 'text' && app.store.get().options.text?.move) app.setOption('move', false);
    },
    /** Paint the thumbnails and bring the chosen template into view, once the picker is on screen. */
    show(reveal = true) {
      paintThumbs();
      if (reveal && chosen !== 'plain') modelControls.find(([, item]) => item.id === chosen)?.[0].scrollIntoView({ block: 'nearest' });
    },
  };
}
