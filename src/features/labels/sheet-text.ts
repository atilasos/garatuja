import { t } from '../../core/i18n';
import { clamp, fontMetrics, hitLabel, layoutOf, layoutPlain, longestWordWidth, measureContext, textOutline } from '../../core/labels';
import { insidePanel, outsidePanels } from '../../core/panels';
import type { State } from '../../core/store';
import { CANVAS_H, CANVAS_W, type L10n, type LabelObject, type PagePanel, type Point, type Rect, type ToolContext, type WritingArea, type WritingDraft } from '../../core/types';
import { fitWriting, keepInkInside, writingAt } from '../../core/writing';
import { ensureGlyphs } from '../../fonts/load';
import { fontDefs } from '../../fonts/stacks';
import type { App } from '../../ui/app';
import { button, h } from '../../ui/dom';
import { labelIcons } from './icons';
import { textSizes } from './options';
import type { LabelLayer } from './layer';

const words = {
  tooLarge: { pt: 'Não cabe. Escolhe uma letra mais pequena.', en: 'It doesn’t fit. Choose a smaller letter size.' },
  tooLargeForPanel: { pt: 'Não cabe na vinheta. Escolhe uma letra mais pequena.', en: 'It doesn’t fit in the panel. Choose a smaller letter size.' },
  cornered: {
    pt: 'O canto da vinheta corta o texto. Escolhe uma letra mais pequena ou começa mais para dentro.',
    en: 'The corner of the panel cuts the text. Choose a smaller letter size or start further in.',
  },
  tooLargeForArea: { pt: 'Não cabe neste espaço. Encurta o texto ou escolhe «Texto livre».',
    en: 'This space is too small. Shorten the text or choose “Free text”.' },
  free: { pt: 'Texto livre', en: 'Free text' },
  remove: { pt: 'Apagar texto', en: 'Delete text' },
  place: { pt: 'Pousar', en: 'Place' },
  cancel: { pt: 'Cancelar', en: 'Cancel' },
  actions: { pt: 'Ações do texto', en: 'Text actions' },
  typing: { pt: 'Escreve e toca em «Pousar». Depois podes arrastar o texto.', en: 'Write and tap “Place”. Then you can drag the text.' },
  placed: { pt: 'Toca no texto para o corrigir ou arrasta-o para o mover.', en: 'Tap the text to edit it or drag it to move it.' },
} satisfies Record<string, L10n>;

const edge = 16;

function values(state: Pick<State, 'options' | 'color'>) {
  const o = state.options;
  return {
    font: String(o['@font']?.font ?? fontDefs[0].id),
    size: Number(o.text?.size ?? 84),
    color: state.color,
    ...(o.text?.outline ? { outline: true } : {}),
  };
}

/** Both free and guided text remain editable after placement. Each gesture is one undo step. */
export class SheetText {
  private app?: App;
  private layer?: LabelLayer;
  private ctx?: ToolContext;
  private session?: Pick<WritingDraft, 'x' | 'y' | 'anchor' | 'editing'>;
  private area?: WritingArea;
  private drag?: { origin: LabelObject; start: Point; moved: boolean };
  private selected?: string;
  private repaint = () => {};
  /** The comic panel the text was started in: the whole block has to fit inside it. */
  private panel?: PagePanel;
  private active = false;
  private barKey = '';
  private buttons: HTMLElement[] = [];
  private warning?: HTMLElement;

  attach(app: App, layer: LabelLayer, repaint: () => void) {
    this.repaint = repaint;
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
    this.drag = undefined;
    this.selected = undefined;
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
      const font = values(app.store.get()).font;
      if (font) void ensureGlyphs(font, value).then(loaded => { if (loaded) this.restyle(); });
    };
    field.settings = () => app.store.get().settings;
    this.showGuides();
    this.syncChrome();
  }

  private get moving() { return this.ctx?.opt<boolean>('move') ?? false; }
  get editing() { return this.session?.editing; }

  private showGuides() {
    const guides = this.moving || this.session ? [] : this.app?.documents.page.writingAreas ?? [];
    this.layer?.showGuides(guides, this.moving && !this.session);
  }

  syncChrome() {
    if (!this.active || !this.layer || !this.ctx) return;
    const entries = this.ctx.labels.list().filter(label => label.writing && !this.session)
      .map(label => ({ label, layout: layoutOf(label) }));
    const current = entries.find(entry => entry.label.id === this.selected);
    if (!current) this.selected = undefined;
    this.layer.syncLabels(entries, this.selected, label => t({ pt: 'Texto', en: 'Text' }) + ': ' + label.text.slice(0, 80));
    this.layer.syncSelection(current);
  }

  onState(state: State, previous: State) {
    if (!this.active) return;
    if (state.pageId !== previous.pageId) {
      this.selected = undefined;
      this.close();
    }
    const changedMode = state.options.text?.move !== previous.options.text?.move;
    if (changedMode && this.moving && this.session && !this.finish()) {
      this.app?.setOption('move', false);
      this.focus();
    }
    if (changedMode || state.pageId !== previous.pageId || state.settings.locale !== previous.settings.locale) {
      this.showGuides();
      this.syncChrome();
    }
    if (this.session) {
      if (state.settings.locale !== previous.settings.locale) this.barKey = '';
      this.restyle();
    }
  }

  hit(p: Point) {
    return this.ctx?.labels.list().findLast(label => label.writing && hitLabel(label, layoutOf(label), p));
  }

  select(id?: string) {
    this.selected = id;
    this.syncChrome();
  }

  /** An independently written paragraph below this row keeps its own space. */
  private availableArea(point: Point) {
    const areas = this.app?.documents.page.writingAreas;
    const area = writingAt(areas, point);
    if (!area?.spacing || area.h === area.spacing) return area;
    let height = area.h;
    for (const label of this.ctx?.labels.list() ?? []) {
      const anchor = label.writing?.anchor;
      const row = anchor && writingAt(areas, anchor);
      if (row && row.x === area.x && row.y > area.y) height = Math.min(height, row.y - area.y);
    }
    return { ...area, h: height };
  }

  down(p: Point) {
    const app = this.app;
    const layer = this.layer;
    if (!app || !layer) return;
    if (!this.finish()) {
      app.input.cancel();
      this.focus();
      return;
    }
    const panel = app.surface.panelAt(p);
    if (app.surface.confines && !panel) {
      app.say(outsidePanels);
      app.input.cancel();
      return;
    }
    const hit = this.hit(p);
    this.select(hit?.id);
    if (hit) {
      // Finishing another field may have closed the gesture that brought us here.
      app.surface.begin();
      this.drag = { origin: structuredClone(hit), start: p, moved: false };
      return;
    }
    app.input.cancel();
    if (this.moving) {
      app.say(app.toolHint());
      return;
    }
    this.area = !panel ? this.availableArea(p) : undefined;
    // A heading can be reopened anywhere in its box, even far from the letters.
    if (this.area) {
      const area = this.area;
      const existing = this.ctx?.labels.list().findLast(label => {
        const anchor = label.writing?.anchor;
        const taken = anchor && writingAt(app.documents.page.writingAreas, anchor);
        if (!taken || taken.x !== area.x) return false;
        const height = layoutOf(label).bounds.h;
        return taken.y === area.y || Boolean(taken.spacing && area.y > taken.y && area.y < taken.y + height);
      });
      if (existing) { this.edit(existing); return; }
    }
    const { font, size } = values(app.store.get());
    const { lineHeight } = fontMetrics(font, size, measureContext());
    this.panel = panel;
    const { left, right, top, bottom } = this.limits();
    this.session = {
      x: clamp(p.x, left + edge, Math.max(left + edge, right - edge - Math.max(size * 6, 360))),
      y: clamp(p.y - lineHeight / 2, top + 8, Math.max(top + 8, bottom - lineHeight - 8)),
      ...(panel || this.area ? { anchor: { x: p.x, y: p.y } } : {}),
    };
    this.showGuides();
    this.syncChrome();
    layer.field.open('');
    this.restyle();
    app.say(words.typing);
    // Touch keyboards want focus inside the user's own pointer-up / click.
    const refocus = () => this.focus();
    window.addEventListener('pointerup', refocus, { once: true });
    window.addEventListener('click', refocus, { once: true });
  }

  move(p: Point) {
    const drag = this.drag;
    if (!drag) return;
    const dx = p.x - drag.start.x;
    const dy = p.y - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5 * (this.layer?.pageUnitsPerPixel() ?? 2)) return;
    drag.moved = true;
    this.shift(drag.origin, dx, dy);
  }

  up() {
    const drag = this.drag;
    this.drag = undefined;
    if (!drag) return;
    if (drag.moved || this.moving) this.layer?.focusItem(drag.origin.id);
    else this.edit(drag.origin);
  }

  cancelDrag() { this.drag = undefined; }

  private shift(origin: LabelObject, dx: number, dy: number) {
    if (!origin.writing || !this.app || !this.ctx) return;
    const layout = layoutOf(origin);
    const { w, h } = layout.bounds;
    const panel = this.app.surface.panelNear({ x: origin.x + w / 2, y: origin.y + h / 2 });
    const room = panel ?? { x: 0, y: 0, w: CANVAS_W, h: CANVAS_H, r: 0 };
    const inset = Math.max(0, Math.min(edge, (room.w - w) / 2, (room.h - h) / 2));
    const x = clamp(origin.x + dx, room.x + inset, room.x + room.w - w - inset);
    const y = clamp(origin.y + dy, room.y + inset, room.y + room.h - h - inset);
    const stroke = origin.writing.outline ? textOutline(origin.color, origin.size).width : 0;
    const moved = keepInkInside(measureContext(), layout, { x, y, w, h }, room, layout.align === 'center', stroke);
    if (!moved) return;
    this.ctx.labels.update(origin.id, { x: moved.x, y: moved.y, writing: { ...origin.writing, anchor: undefined } });
  }

  private edit(label: LabelObject) {
    if (!label.writing) return;
    const { x, y, id, text, font, size, color, writing } = label;
    // A guide may have fitted a size between two buttons. The next step fits it back to the same size.
    const preferred = writing.anchor ? textSizes.find(step => step >= size) ?? size : size;
    this.resume({ x, y, editing: id, text, font, size: preferred, color, anchor: writing.anchor, outline: writing.outline });
  }

  onItemKey(id: string, event: KeyboardEvent) {
    const app = this.app;
    const label = this.ctx?.labels.list().find(item => item.id === id);
    if (!app || !label || !this.ctx || event.altKey || event.ctrlKey || event.metaKey) return;
    const step = event.shiftKey ? 4 : 20;
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
    };
    const arrow = arrows[event.key];
    if (arrow) {
      app.surface.begin();
      this.shift(label, ...arrow);
      this.ctx.commit();
    } else if (event.key === 'Enter' || event.key === ' ') {
      if (this.moving) app.setOption('move', false);
      this.edit(label);
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      this.remove(id);
    } else if (event.key === 'Escape') {
      this.select();
      app.surface.element.focus({ preventScroll: true });
    } else return;
    event.preventDefault();
  }

  private remove(id: string) {
    this.close();
    this.app?.documents.setWritingDraft();
    this.app?.surface.begin();
    this.ctx?.labels.remove(id);
    this.ctx?.commit();
    this.app?.surface.element.focus({ preventScroll: true });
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

  /** Preview and placement share the exact font, line spacing and wrap width. */
  private layout(text: string) {
    const session = this.session;
    if (!session || !this.app) return;
    const style = values(this.app.store.get());
    const ctx = measureContext();
    if (this.area) {
      const fit = fitWriting(this.area, text, style.font, style.size, ctx);
      return { ...style, ...fit, spacing: this.area.spacing, misfit: fit.fits ? undefined : words.tooLargeForArea };
    }

    const { left, right, top, bottom } = this.limits();
    const previous = session.editing && this.ctx?.labels.list().find(label => label.id === session.editing);
    const last = previous && !previous.writing?.anchor ? previous.writing : undefined;
    const spacing = previous && previous.size === style.size ? last?.spacing : undefined;
    const centered = Boolean(last?.centered);
    fontMetrics(style.font, style.size, ctx);
    const wordWidth = longestWordWidth(text, word => ctx.measureText(word).width);
    const margin = wordWidth + 8 > right - left - edge * 2 ? 0 : edge;
    // Preserve the line breaks of a moved block. A short word near the right edge must not jump
    // left just because the default empty field is wider than the word.
    const minimum = Math.min(right - left, Math.max(last ? 1 : Math.max(style.size * 2, 360), Math.ceil(wordWidth) + 8));
    let x = Math.max(left, Math.min(session.x, right - margin - minimum));
    let w = Math.min(right - margin - x, last?.wrapWidth ?? CANVAS_W);
    if (previous && last?.centered) {
      // The saved x is the left of the letters. Rebuild the field around their new centre.
      const center = previous.x + layoutOf(previous).bounds.w / 2;
      const room = 2 * (Math.min(center - left, right - center) - margin);
      w = Math.min(last.wrapWidth, Math.max(minimum, room));
      x = clamp(center - w / 2, left + margin, right - margin - w);
    }
    const plain = layoutPlain(text, style.font, style.size, w, ctx, spacing);
    const h = plain.lines.length * plain.lineHeight;
    const y = Math.max(top + edge, Math.min(session.y, bottom - edge - h));
    const rect = { x, y, w, h };
    const panel = this.panel;
    const base = { ...style, plain, centered, spacing };
    if (h > bottom - top - edge * 2 || plain.width > w) {
      return { ...base, rect, misfit: panel ? words.tooLargeForPanel : words.tooLarge };
    }
    const stroke = style.outline ? textOutline(style.color, style.size).width : 0;
    const safe = panel ? keepInkInside(ctx, plain, rect, panel, centered, stroke) : rect;
    return { ...base, rect: safe ?? rect, misfit: safe ? undefined : words.cornered };
  }

  restyle() {
    const layer = this.layer;
    if (!layer) return;
    const value = layer.field.value;
    const layout = this.layout(value);
    if (!layout) return;
    const { rect, plain, size, color, font, centered } = layout;
    layer.field.place({
      rect, font, size, lineHeight: plain.lineHeight, color, outline: layout.outline,
      caret: '#23578d', align: centered ? 'center' : 'left', invisible: false,
      bottomEdge: this.area ? rect.y + this.area.h : this.limits().bottom - edge,
      fixedRows: Boolean(this.area),
    });
    const content = value.trimEnd();
    const misfit = content === value ? layout.misfit : this.layout(content)?.misfit;
    const warning = this.warning ??= h('p', 'label-fit-warning');
    warning.hidden = !misfit;
    warning.textContent = t(misfit ?? words.tooLarge);
    warning.setAttribute('role', 'status');
    const width = Math.min(rect.w, plain.width + size);
    this.syncBar({ x: rect.x + (centered ? (rect.w - width) / 2 : 0), y: rect.y, w: width,
      h: this.area ? Math.min(this.area.h, rect.h) : rect.h });
  }

  finish() {
    if (this.session) this.land();
    return !this.session;
  }

  private syncBar(anchor: Rect) {
    const layer = this.layer;
    if (!layer) return;
    const key = 'text-' + Boolean(this.area) + '-' + Boolean(this.editing);
    if (this.barKey !== key + this.localeKey()) {
      this.barKey = key + this.localeKey();
      this.buttons = [
        button(words.place, labelIcons.done, () => this.place(), 'bar-button'),
        button(words.cancel, labelIcons.cancel, () => this.cancel(), 'bar-button'),
      ];
      if (this.area) this.buttons.push(button(words.free, labelIcons.text, () => {
        if (!this.session) return;
        this.area = undefined;
        this.session.anchor = undefined;
        this.restyle();
        this.focus();
      }, 'bar-button'));
      if (this.editing) this.buttons.push(button(words.remove, labelIcons.trash, () => {
        if (this.editing) this.remove(this.editing);
      }, 'bar-button'));
    }
    layer.setBar(this.warning ? [...this.buttons, this.warning] : this.buttons, anchor, t(words.actions));
  }

  private localeKey() {
    return this.app?.store.get().settings.locale ?? '';
  }

  private place() {
    const written = this.layer?.field.value.trim();
    if (this.land()) this.app?.say(written ? words.placed : this.app.toolHint());
  }

  private fieldKey(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      this.cancel();
      return true;
    }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      this.place();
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
    if (this.moving) app.setOption('move', false);
    if (Boolean(app.store.get().options.text?.outline) !== Boolean(draft.outline)) app.setOption('outline', Boolean(draft.outline));
    app.setOption('font', draft.font);
    app.setOption('size', draft.size);
    app.setColor(draft.color);
    // The letter size may have changed since the tap: the tap itself says which panel the text belongs to.
    // A draft without one, kept from when the page did not confine drawing, goes to the closest panel.
    const { lineHeight } = fontMetrics(draft.font, draft.size, measureContext());
    const panel = app.surface.panelNear(draft.anchor ?? { x: draft.x, y: draft.y + lineHeight / 2 });
    this.panel = panel;
    this.area = draft.anchor && !panel ? this.availableArea(draft.anchor) : undefined;
    const anchor = draft.anchor && (this.area || panel && insidePanel(panel, draft.anchor)) ? { ...draft.anchor } : undefined;
    this.session = { x: draft.x, y: draft.y, ...(anchor ? { anchor } : {}), ...(draft.editing ? { editing: draft.editing } : {}) };
    this.showGuides();
    this.repaint();
    this.layer.field.open(draft.text);
    this.restyle();
    app.say(words.typing);
  }

  private close() {
    if (!this.session) return;
    this.session = undefined;
    this.panel = undefined;
    this.area = undefined;
    this.layer?.field.close();
    this.layer?.setBar([]);
    this.showGuides();
    this.repaint();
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

  /** The editable layer is saved with the page. A correction replaces its original in one step. */
  land(warn = true): boolean {
    const app = this.app;
    const ctx = this.ctx;
    if (!this.layer || !app || !ctx || !this.session) return false;
    const text = this.layer.field.value.trimEnd();
    const layout = this.layout(text);
    if (!layout) return false;
    const { rect, plain, misfit, centered, size, font, color } = layout;
    if (text && misfit) {
      if (warn) app.say(misfit);
      return false;
    }
    const id = this.editing;
    const label: LabelObject = {
      id: id ?? crypto.randomUUID(), kind: 'text', text, font, size, color,
      x: rect.x + (centered ? (rect.w - plain.width) / 2 : 0), y: rect.y,
      writing: { wrapWidth: rect.w, ...(centered ? { centered } : {}),
        ...(layout.outline ? { outline: true } : {}),
        ...(layout.spacing ? { spacing: layout.spacing } : {}),
        ...(this.area ? { anchor: this.session.anchor } : {}) },
    };
    const previous = ctx.labels.list().find(item => item.id === id);
    this.close();
    app.documents.setWritingDraft();
    if (previous && previous.text === text && previous.size === size && previous.color === color && previous.font === font &&
      previous.writing?.outline === label.writing?.outline && Boolean(previous.writing?.anchor) === Boolean(label.writing?.anchor)) return true;
    if (!text && !id) return true;
    app.surface.begin();
    if (!text && id) ctx.labels.remove(id);
    else if (previous) ctx.labels.update(previous.id, label);
    else ctx.labels.add(label);
    ctx.sound('stamp');
    ctx.commit();
    return true;
  }
}

export const sheetText = new SheetText();
