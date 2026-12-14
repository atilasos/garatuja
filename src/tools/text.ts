import { sheetText } from '../features/labels/sheet-text';
import { labelIcons } from '../features/labels/icons';
import { fontOption, sizeOption, textSizes } from '../features/labels/options';
import type { Tool } from '../core/types';

const write = { pt: 'Toca na folha para escrever. Nas linhas e caixas, o texto alinha-se sozinho.',
  en: 'Tap the page to write. Text lines up automatically in boxes and on lines.' };
const move = { pt: 'Arrasta um texto para o mover. Para escrever, desliga «Mover texto».',
  en: 'Drag text to move it. Turn off “Move text” to write.' };

export default {
  id: 'text', label: { pt: 'Texto', en: 'Text' }, icon: labelIcons.textTool, order: 42, level: 1, usesColor: true,
  hint: write,
  optionHint: option => option('move') ? move : write,
  options: [fontOption, sizeOption(textSizes, 84),
    { id: 'move', kind: 'toggle', fixed: true, default: false, icon: labelIcons.move,
      label: { pt: 'Mover texto', en: 'Move text' } },
    { id: 'outline', kind: 'toggle', default: false, icon: labelIcons.outline,
      label: { pt: 'Contorno das letras', en: 'Outline letters' } }],
  onSelect(c) { sheetText.activate(c); },
  onDeselect() { sheetText.deactivate(); },
  hasPendingEdit() { return sheetText.typing; },
  undoPendingEdit() { return sheetText.undoEdit(); },
  flushPending() { sheetText.flush(); },
  // The text field picks its own panel: a tap in the margin must still be able to land the text.
  confined: () => false,
  tapOnly(c, p) { return !c.opt('move') || !sheetText.hit(p); },
  down(p) { sheetText.down(p); },
  move(p) { sheetText.move(p); },
  up() { sheetText.up(); },
  cancel() { sheetText.cancelDrag(); },
} satisfies Tool;
