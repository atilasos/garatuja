import { fontDef } from '../../fonts/stacks';
import { t } from '../../core/i18n';
import { textOutline } from '../../core/labels';
import { CANVAS_H, CANVAS_W, type L10n, type Rect } from '../../core/types';
import { h } from '../../ui/dom';
import type { Settings } from '../../core/store';
import { writingInput } from '../../ui/writing-input';

export interface FieldStyle {
  /** Where the text sits, in page pixels. */
  rect: Rect;
  font: string;
  size: number;
  lineHeight: number;
  color: string;
  outline?: boolean;
  caret: string;
  align: 'left' | 'center';
  /** Hide the glyphs (the canvas already draws them) and keep only the caret. */
  invisible: boolean;
  bottomEdge?: number;
  /** A ruled field must stay on the printed row as it grows. */
  fixedRows?: boolean;
}

const fieldLabel: L10n = { pt: 'Escreve aqui', en: 'Write here' };

/**
 * A real `<textarea>` laid over the sheet. It brings hardware keyboards, tablet
 * keyboards, accents, cedillas, emoji and IME for free. Positions are percentages
 * of the sheet and sizes use `--k` (screen pixels per page pixel), so it follows
 * the sheet when the window is resized.
 */
export class TextField {
  readonly element = h('textarea', 'label-field');
  onInput: (value: string) => void = () => {};
  /** Return true when the key was handled. */
  onKey: (event: KeyboardEvent) => boolean = () => false;
  settings: () => Settings | undefined = () => undefined;
  private readonly resetInput: () => void;

  constructor() {
    const el = this.element;
    el.hidden = true;
    el.spellcheck = false;
    el.rows = 1;
    el.autocomplete = 'off';
    el.setAttribute('autocorrect', 'off');
    el.setAttribute('enterkeyhint', 'enter');
    this.resetInput = writingInput(el, () => this.settings(), value => this.onInput(value));
    el.addEventListener('keydown', event => {
      if (this.onKey(event)) event.preventDefault();
    });
  }

  get value() { return this.element.value; }

  get visible() { return !this.element.hidden; }

  open(value: string) {
    this.element.value = value;
    this.resetInput();
    this.element.hidden = false;
    this.focus();
  }

  focus() {
    const el = this.element;
    if (el.hidden) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }

  close() {
    this.element.hidden = true;
    this.element.value = '';
  }

  place(style: FieldStyle) {
    const el = this.element;
    const { rect } = style;
    const font = fontDef(style.font);
    el.setAttribute('aria-label', t(fieldLabel));
    el.placeholder = '';
    el.style.left = rect.x * 100 / CANVAS_W + '%';
    el.style.top = rect.y * 100 / CANVAS_H + '%';
    el.style.width = rect.w * 100 / CANVAS_W + '%';
    const limit = style.bottomEdge;
    const height = limit === undefined ? rect.h : Math.min(rect.h, limit - (style.fixedRows ? rect.y : 16));
    el.style.height = height * 100 / CANVAS_H + '%';
    el.style.overflowY = limit === undefined ? '' : 'auto';
    el.style.fontFamily = font.stack;
    el.style.fontWeight = String(font.weight);
    el.style.fontSize = `calc(var(--k, .5) * ${style.size}px)`;
    el.style.lineHeight = `calc(var(--k, .5) * ${style.lineHeight}px)`;
    el.style.textAlign = style.align;
    el.style.color = style.invisible ? 'transparent' : style.color;
    const stroke = style.outline && textOutline(style.color, style.size);
    el.style.webkitTextStroke = stroke ? `calc(var(--k, .5) * ${stroke.width}px) ${stroke.color}` : '';
    el.style.paintOrder = stroke ? 'stroke fill' : '';
    el.style.caretColor = style.caret;
    el.style.setProperty('--field-ink', style.color);
    // A longer text than the layout predicted would scroll the field: grow instead of hiding lines.
    if (!style.fixedRows && el.scrollHeight > el.clientHeight + 1 && el.clientHeight > 0) {
      const extra = (el.scrollHeight - el.clientHeight) / Math.max(.05, el.clientHeight / height);
      const grown = limit === undefined ? height + extra : Math.min(height + extra, limit - 16);
      el.style.height = grown * 100 / CANVAS_H + '%';
      if (limit !== undefined) el.style.top = Math.min(rect.y, limit - grown) * 100 / CANVAS_H + '%';
    }
  }
}
