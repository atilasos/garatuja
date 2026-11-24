import { t } from '../../core/i18n';
import { clamp, fontMetrics, layoutPlain, longestWordWidth, measureContext } from '../../core/labels';
import { insidePanel, outsidePanels } from '../../core/panels';
import type { State } from '../../core/store';
import { CANVAS_H, CANVAS_W, type L10n, type PagePanel, type Point, type Rect, type ToolContext, type WritingDraft } from '../../core/types';
import { ensureGlyphs } from '../../fonts/load';
import { fontDefs } from '../../fonts/stacks';
import type { App } from '../../ui/app';
import { button, h } from '../../ui/dom';
import { labelIcons } from './icons';
import type { LabelLayer } from './layer';

const words = {
  tooLarge: { pt: 'Não cabe. Escolhe uma letra mais pequena.', en: 'It doesn’t fit. Choose a smaller letter size.' },
  tooLargeForPanel: { pt: 'Não cabe na vinheta. Escolhe uma letra mais pequena.', en: 'It doesn’t fit in the panel. Choose a smaller letter size.' },
  cornered: {
    pt: 'O canto da vinheta corta o texto. Escolhe uma letra mais pequena ou começa mais para dentro.',
    en: 'The corner of the panel cuts the text. Choose a smaller letter size or start further in.',
  },
  place: { pt: 'Pousar', en: 'Place' },
  cancel: { pt: 'Cancelar', en: 'Cancel' },
  actions: { pt: 'Ações do texto', en: 'Text actions' },
  typing: { pt: 'Escreve. Toca fora, ou em «Pousar», para o texto ficar no desenho.', en: 'Type. Tap outside, or “Place”, to put the text on the drawing.' },
} satisfies Record<string, L10n>;

const edge = 16;

function values(state: Pick<State, 'options' | 'color'>) {
  const o = state.options;
  return {
    font: String(o['@font']?.font ?? fontDefs[0].id),
    size: Number(o.text?.size ?? 84),
    color: state.color,
  };
}

/**
 * The Texto tool: a text field on the sheet with the real font, size and colour.
 * Landing the text paints it into the bitmap as one undo step. Nothing touches
 * the page until then, so changing the font or colour while typing is harmless.
 */
export class BitmapText {
  private app?: App;
  private layer?: LabelLayer;
  private ctx?: ToolContext;
  /** Where the text block starts. `anchor` is the tap that opened it on a page with comic panels. */
  private session?: Point & { anchor?: Point };
  /** The comic panel the text was started in: the whole block has to fit inside it. */
  private panel?: PagePanel;
  private active = false;
  private barKey = '';
  private buttons: HTMLElement[] = [];
  private warning?: HTMLElement;

  attach(app: App, layer: LabelLayer) {
    this.app = app;
    this.layer = layer;
    if (this.active) {
      layer.setMode('text');
      this.wire();
    }
  }

  activate(context: ToolContext) {
    this.ctx = context;
    this.active = true;
    this.layer?.setMode('text');
    this.wire();
  }

  deactivate() {
    this.close();
    this.active = false;
    this.layer?.setMode('none');
  }

  /** Both writing tools share one field: point its callbacks at this tool. */
  private wire() {
    const field = this.layer?.field;
    const app = this.app;
    if (!field || !app) return;
    field.onKey = event => this.fieldKey(event);
    field.onInput = value => {
      this.restyle();
      // Glyphs of the lazy latin-ext subset must be ready before the text is painted.
      const font = this.geometry()?.v.font;
      if (font) void ensureGlyphs(font, value).then(loaded => { if (loaded) this.restyle(); });
    };
    field.settings = () => app.store.get().settings;
  }

  onState(state: State, previous: State) {
    if (!this.active) return;
    if (state.pageId !== previous.pageId) this.close();
    if (this.session) {
      if (state.settings.locale !== previous.settings.locale) this.barKey = '';
      this.restyle();
    }
  }

  /** Put the text cursor at `p`, settling any text already being typed. */
  open(p: Point) {
    const app = this.app;
    const layer = this.layer;
    if (!app || !layer) return;
    if (!this.finish()) return;
    const panel = app.surface.panelAt(p);
    if (app.surface.confines && !panel) {
      app.say(outsidePanels);
      app.input.cancel();
      return;
    }
    this.wire();
    const { font, size } = values(app.store.get());
    const { lineHeight } = fontMetrics(font, size, measureContext());
    this.panel = panel;
    const { left, right, top, bottom } = this.limits();
    this.session = {
      x: clamp(p.x, left + edge, Math.max(left + edge, right - edge - Math.max(size * 6, 360))),
      y: clamp(p.y - lineHeight / 2, top + 8, Math.max(top + 8, bottom - lineHeight - 8)),
      ...(panel ? { anchor: { x: p.x, y: p.y } } : {}),
    };
    layer.field.open('');
    this.restyle();
    app.say(words.typing);
    // This gesture only placed the cursor: end it, so a keyboard gesture is not left half open.
    app.input.cancel();
    // Touch keyboards want focus inside the user's own pointer-up / click.
    const refocus = () => this.focus();
    window.addEventListener('pointerup', refocus, { once: true });
    window.addEventListener('click', refocus, { once: true });
  }

  focus() {
    this.layer?.field.focus();
  }

  get typing() { return this.session !== undefined; }

  /** The room for the text: its comic panel, or the whole sheet. */
  private limits() {
    const panel = this.panel;
    return panel ? { left: panel.x, right: panel.x + panel.w, top: panel.y, bottom: panel.y + panel.h }
      : { left: 0, right: CANVAS_W, top: 0, bottom: CANVAS_H };
  }

  /**
   * The ink of each line of a block at `rect`, measured as it will be painted. Glyphs may reach
   * outside their line box: the tail of a handwritten j goes left of it and below it.
   */
  private inkOf(plain: ReturnType<typeof layoutPlain>, rect: Rect): Rect[] {
    const ctx = measureContext();
    ctx.font = plain.font;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    return plain.lines.flatMap((line, i) => {
      if (!line.trim()) return [];
      const m = ctx.measureText(line);
      const base = rect.y + i * plain.lineHeight + plain.baseline;
      const left = rect.x - Math.max(0, m.actualBoundingBoxLeft);
      const right = rect.x + Math.max(m.width, m.actualBoundingBoxRight);
      const top = Math.min(rect.y + i * plain.lineHeight, base - m.actualBoundingBoxAscent);
      const bottom = Math.max(rect.y + (i + 1) * plain.lineHeight, base + m.actualBoundingBoxDescent);
      // One pixel all round for the soft edge of the glyphs.
      return [{ x: Math.floor(left) - 1, y: Math.floor(top) - 1, w: Math.ceil(right) - Math.floor(left) + 2, h: Math.ceil(bottom) - Math.floor(top) + 2 }];
    });
  }

  /**
   * Where the block is painted, and why it cannot be shown whole if it cannot: taller than its
   * panel (or the sheet), a word wider than it, or ink that the frame of the panel would cut.
   * Inside a panel the block moves just enough for all its ink to stay within the frame.
   */
  private settle(g: NonNullable<ReturnType<BitmapText['geometry']>>, plain: ReturnType<typeof layoutPlain>):
  { rect: Rect; ink: Rect[]; misfit?: L10n } {
    const rect = this.bounds(g.session, g.maxWidth, plain);
    const { top, bottom } = this.limits();
    const panel = this.panel;
    const ink = this.inkOf(plain, rect);
    if (plain.lines.length * plain.lineHeight > bottom - top - edge * 2 || plain.width > rect.w) {
      return { rect, ink, misfit: panel ? words.tooLargeForPanel : words.tooLarge };
    }
    if (!panel || !ink.length) return { rect, ink };
    const left = Math.min(...ink.map(box => box.x));
    const right = Math.max(...ink.map(box => box.x + box.w));
    const up = Math.min(...ink.map(box => box.y));
    const down = Math.max(...ink.map(box => box.y + box.h));
    if (right - left > panel.w || down - up > panel.h) return { rect, ink, misfit: words.tooLargeForPanel };
    // A panel is convex: a line is whole when the four corners of its ink are inside.
    const whole = (boxes: Rect[]) => boxes.every(box =>
      [[box.x, box.y], [box.x + box.w - 1, box.y], [box.x, box.y + box.h - 1], [box.x + box.w - 1, box.y + box.h - 1]]
        .every(([x, y]) => insidePanel(panel, { x: x + .5, y: y + .5 })));
    // First the smallest move that brings the ink inside the frame; if a rounded corner still cuts
    // it, a move into the box that the corners leave free (0,3 of the radius further in).
    for (const inset of [0, Math.ceil(panel.r * .3)]) {
      const room = { x: panel.x + inset, y: panel.y + inset, w: panel.w - 2 * inset, h: panel.h - 2 * inset };
      if (right - left > room.w || down - up > room.h) break;
      const dx = left < room.x ? room.x - left : Math.min(0, room.x + room.w - right);
      const dy = up < room.y ? room.y - up : Math.min(0, room.y + room.h - down);
      const moved = ink.map(box => ({ ...box, x: box.x + dx, y: box.y + dy }));
      if (whole(moved)) return { rect: { ...rect, x: rect.x + dx, y: rect.y + dy }, ink: moved };
    }
    return { rect, ink, misfit: words.cornered };
  }

  private geometry() {
    const app = this.app;
    const session = this.session;
    if (!app || !session) return undefined;
    const v = values(app.store.get());
    const ctx = measureContext();
    fontMetrics(v.font, v.size, ctx);
    const wordWidth = longestWordWidth(this.layer?.field.value ?? '', word => ctx.measureText(word).width);
    const { left, right } = this.limits();
    const margin = wordWidth + 8 > right - left - edge * 2 ? 0 : edge;
    const minimum = Math.min(right - left, Math.max(v.size * 2, 360, Math.ceil(wordWidth) + 8));
    const x = Math.max(left, Math.min(session.x, right - margin - minimum));
    const maxWidth = right - margin - x;
    return { v, maxWidth, session: { ...session, x } };
  }

  /** Lay the text out again and move the field and its bar to match. */
  restyle() {
    const layer = this.layer;
    const g = this.geometry();
    if (!layer || !g) return;
    const plain = layoutPlain(layer.field.value, g.v.font, g.v.size, g.maxWidth, measureContext());
    const { rect } = this.settle(g, plain);
    layer.field.place({
      rect, font: g.v.font, size: g.v.size, lineHeight: plain.lineHeight, color: g.v.color,
      caret: '#23578d', align: 'left', invisible: false, bottomEdge: this.limits().bottom - edge,
    });
    const content = layer.field.value.trimEnd();
    const measured = content === layer.field.value ? plain : layoutPlain(content, g.v.font, g.v.size, g.maxWidth, measureContext());
    // Judge the block as Pousar will paint it: without the empty lines at its end.
    const { misfit } = this.settle(g, measured);
    const warning = this.warning ??= h('p', 'label-fit-warning');
    warning.hidden = !misfit;
    warning.textContent = t(misfit ?? words.tooLarge);
    warning.setAttribute('role', 'status');
    this.syncBar({ x: rect.x, y: rect.y, w: Math.min(rect.w, plain.width + g.v.size), h: rect.h });
  }

  /** The block moves up as it grows, so its last line stays inside the panel (or the sheet). */
  private bounds(point: Point, width: number, plain: ReturnType<typeof layoutPlain>): Rect {
    const height = plain.lines.length * plain.lineHeight;
    const { top, bottom } = this.limits();
    return { x: point.x, y: Math.max(top + edge, Math.min(point.y, bottom - edge - height)),
      w: width, h: height };
  }

  finish() {
    if (this.session) this.land();
    return !this.session;
  }

  private syncBar(anchor: Rect) {
    const layer = this.layer;
    if (!layer) return;
    const key = 'text';
    if (this.barKey !== key + this.localeKey()) {
      this.barKey = key + this.localeKey();
      this.buttons = [
        button(words.place, labelIcons.done, () => { this.land(); }, 'bar-button'),
        button(words.cancel, labelIcons.cancel, () => this.cancel(), 'bar-button'),
      ];
    }
    layer.setBar(this.warning ? [...this.buttons, this.warning] : this.buttons, anchor, t(words.actions));
  }

  private localeKey() {
    return this.app?.store.get().settings.locale ?? '';
  }

  private fieldKey(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      this.cancel();
      return true;
    }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      this.land();
      return true;
    }
    return false;
  }

  private draft(): WritingDraft | undefined {
    if (!this.session || !this.app || !this.layer) return;
    return { ...this.session, ...values(this.app.store.get()), text: this.layer.field.value };
  }

  flush() {
    if (!this.session) return;
    const changed = JSON.stringify(this.app?.documents.page.writingDraft) !== JSON.stringify(this.draft());
    if (!this.land(changed)) this.app?.documents.setWritingDraft(this.draft());
  }

  resume(draft: WritingDraft) {
    const app = this.app;
    if (!app || !this.layer || this.session) return;
    app.setOption('font', draft.font);
    app.setOption('size', draft.size);
    app.setColor(draft.color);
    // The letter size may have changed since the tap: the tap itself says which panel the text belongs to.
    // A draft without one, kept from when the page did not confine drawing, goes to the closest panel.
    const { lineHeight } = fontMetrics(draft.font, draft.size, measureContext());
    const panel = app.surface.panelNear(draft.anchor ?? { x: draft.x, y: draft.y + lineHeight / 2 });
    this.panel = panel;
    const anchor = draft.anchor && panel && insidePanel(panel, draft.anchor) ? { ...draft.anchor } : undefined;
    this.session = { x: draft.x, y: draft.y, ...(anchor ? { anchor } : {}) };
    this.layer.field.open(draft.text);
    this.restyle();
    app.say(words.typing);
  }

  private close() {
    if (!this.session) return;
    this.session = undefined;
    this.panel = undefined;
    this.layer?.field.close();
    this.layer?.setBar([]);
  }

  undoEdit() {
    const draft = this.draft();
    this.cancel(false);
    return draft && { bytes: draft.text.length * 2, resume: () => this.restore(draft) };
  }

  private restore(draft: WritingDraft) {
    this.app?.chooseTool('text');
    if (this.app?.tool.id === 'text') this.resume(draft);
    else this.app?.documents.setWritingDraft(draft);
  }

  cancel(remember = true) {
    const app = this.app;
    const draft = this.draft();
    this.close();
    if (!app) return;
    app.documents.setWritingDraft();
    if (remember && draft?.text) {
      app.surface.rememberWriting(() => this.restore(draft), () => this.cancel(false), draft.text.length * 2);
    }
    app.surface.element.focus({ preventScroll: true });
    app.say(app.toolHint());
  }

  /** Paint the typed text into the bitmap. Returns true when something was painted. */
  land(warn = true): boolean {
    const layer = this.layer;
    const app = this.app;
    const g = this.geometry();
    const ctx = this.ctx;
    const panel = this.panel;
    if (!layer || !app || !g || !ctx) return false;
    const text = layer.field.value.replace(/\s+$/, '');
    const plain = layoutPlain(text, g.v.font, g.v.size, g.maxWidth, measureContext());
    const { rect, ink, misfit } = this.settle(g, plain);
    if (text.trim() && misfit) {
      if (warn) app.say(misfit);
      return false;
    }
    this.close();
    app.documents.setWritingDraft();
    if (!text.trim()) return false;
    const surface = app.surface;
    surface.begin(panel);
    const paint = surface.ctx;
    paint.save();
    paint.font = plain.font;
    paint.fillStyle = g.v.color;
    paint.textAlign = 'left';
    paint.textBaseline = 'alphabetic';
    plain.lines.forEach((line, i) => paint.fillText(line, rect.x, rect.y + i * plain.lineHeight + plain.baseline));
    paint.restore();
    ctx.markDirty({ x: rect.x - 12, y: rect.y - 12, w: rect.w + 24, h: rect.h + 24 });
    // Ink outside the line boxes belongs to the step too: it has to be undone and kept in its panel.
    for (const box of ink) ctx.markDirty(box);
    ctx.sound('stamp');
    ctx.commit();
    return true;
  }
}

export const bitmapText = new BitmapText();
