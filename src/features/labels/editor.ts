import { t } from '../../core/i18n';
import {
  centerOf, clampToPage, defaultTarget, drawLabel, drawLabels, hasTarget, hasWidth, labelExtent, labelFits, labelMargin, labelRenderer,
  layoutOf, movedLabel, nextBadge,
  targetIsInside, typeHasTarget, typeOf, typePatch, variantOf, type LabelRenderer, type LabelType,
} from '../../core/labels';
import type { State } from '../../core/store';
import { CANVAS_H, type L10n, type LabelObject, type LabelStore, type Point, type ToolContext } from '../../core/types';
import { ensureGlyphs } from '../../fonts/load';
import { fontDefs } from '../../fonts/stacks';
import type { App } from '../../ui/app';
import { button, h } from '../../ui/dom';
import { labelIcons } from './icons';
import { LabelLayer, type LabelEntry, type LayerMode } from './layer';
import { labelSizes, typeLabel } from './options';
import { sheetText } from './sheet-text';

interface Session {
  /** The label being typed. It lives here, not in the page, until the child is done. */
  label: LabelObject;
  isNew: boolean;
  /** Balloons grow around the spot where they were tapped; other labels grow right and down. */
  center?: Point;
}

const balloons = new Set(['speech', 'thought', 'shout']);

const words = {
  tooLarge: { pt: 'Não cabe. Escolhe uma letra mais pequena.', en: 'It doesn’t fit. Choose a smaller letter size.' },
  write: { pt: 'Escrever', en: 'Write' },
  copy: { pt: 'Duplicar legenda', en: 'Duplicate label' },
  remove: { pt: 'Apagar legenda', en: 'Delete label' },
  paste: { pt: 'Colar na folha', en: 'Stick to the paper' },
  done: { pt: 'Pronto', en: 'Done' },
  cancel: { pt: 'Cancelar', en: 'Cancel' },
  actions: { pt: 'Ações da legenda', en: 'Label actions' },
  empty: { pt: 'vazio', en: 'empty' },
  typing: { pt: 'Escreve o texto. Quando acabares, toca em «Pronto».', en: 'Type your text. When you finish, tap “Done”.' },
  selected: { pt: 'Arrasta para mover. Toca duas vezes para escrever outra vez.', en: 'Drag to move. Tap twice to write again.' },
  stuck: { pt: 'A legenda ficou colada na folha. Podes desfazer.', en: 'The label is stuck on the paper. You can undo it.' },
} satisfies Record<string, L10n>;

const defaults = { font: fontDefs[0].id, size: 60, type: 'callout' as LabelType };

/** Option values straight from saved state (so two states can be compared). */
export function readLabelOptions(state: Pick<State, 'options'>) {
  const o = state.options;
  return {
    font: String(o['@font']?.font ?? defaults.font),
    size: Number(o.label?.size ?? defaults.size),
    type: String(o.label?.type ?? defaults.type) as LabelType,
    width: widthOf(o.label?.width),
  };
}

/** The choices of the Legenda panel. */
type Choices = ReturnType<typeof readLabelOptions> & { color: string };
const choiceKeys = ['font', 'size', 'type', 'width', 'color'] as const;

/** The saved choice of balloon width as a label field: the narrow default is the absence of the field. */
function widthOf(value: unknown): LabelObject['width'] {
  return value === 'wide' || value === 'wider' ? value : undefined;
}

function defined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

/**
 * Everything about editable labels that is not drawing: which one is selected, the
 * typing session, the actions, and keeping the DOM layer in step with the page.
 * The tool only forwards pointer gestures here.
 */
export class LabelEditor {
  layer?: LabelLayer;
  selectedId?: string;
  session?: Session;
  private app?: App;
  private ctx?: ToolContext;
  private known: readonly LabelObject[] = [];
  private mode: LayerMode = 'none';
  private suppress = false;
  /**
   * The child's own choices (letter, size, kind, width, colour): the last ones made in the panel,
   * which the next label gets. While no label is shown the panel itself holds them; while a label
   * is selected or being written the panel shows that label, and they are kept here. See `showPanel`.
   */
  private choices?: Choices;
  private warning?: HTMLElement;
  private barKey = '';
  private barButtons: HTMLElement[] = [];
  private readonly renderer: LabelRenderer = {
    draw: (ctx, labels) => {
      if (ctx !== this.app?.surface.labels) return labelRenderer.draw(ctx, labels);
      this.known = labels;
      const editing = sheetText.editing;
      drawLabels(ctx, this.effective(labels), editing ? { hideText: new Set([editing]) } : {});
      sheetText.syncChrome();
      this.syncChrome();
      if (this.panelIsStale()) queueMicrotask(() => this.showPanel());
    },
    at: (ctx, labels, point) => labelRenderer.at(ctx, labels.filter(label => !label.writing), point),
  };

  attach(app: App) {
    this.app = app;
    const layer = new LabelLayer(app.surface.element, {
      focus: id => this.active ? this.onItemFocus(id) : sheetText.select(id),
      key: (id, event) => this.active ? this.onItemKey(id, event) : sheetText.onItemKey(id, event),
    });
    this.layer = layer;
    app.surface.setLabelRenderer(this.renderer);
    if (this.mode === 'label') {
      layer.setMode('label');
      this.wire();
    }
  }

  /** The text field is shared with the Texto tool: point its callbacks at labels. */
  private wire() {
    const field = this.layer?.field;
    const app = this.app;
    if (!field || !app) return;
    field.settings = () => app.store.get().settings;
    field.onInput = value => this.typed(value);
    field.onKey = event => this.fieldKey(event);
  }

  /** Repaint the label layer (after a font loads, or when the working label changes). */
  repaint() {
    this.app?.surface.setLabelRenderer(this.renderer);
  }

  /** The labels as drawn: the saved ones with the one being typed swapped in. */
  private effective(labels: readonly LabelObject[]): readonly LabelObject[] {
    const session = this.session;
    if (!session) return labels;
    return labels.some(label => label.id === session.label.id)
      ? labels.map(label => label.id === session.label.id ? session.label : label)
      : [...labels, session.label];
  }

  /* ---------------------------------------------------------------- */
  /* Tool lifecycle                                                    */
  /* ---------------------------------------------------------------- */

  activate(context: ToolContext) {
    this.ctx = context;
    this.mode = 'label';
    this.layer?.setMode('label');
    this.wire();
    this.repaint();
  }

  deactivate() {
    this.flush();
    this.selectedId = undefined;
    this.showPanel();
    this.mode = 'none';
    this.layer?.setMode('none');
  }

  get active() { return this.mode === 'label'; }

  /** Page pixels per screen pixel. */
  get pageUnitsPerPixel() { return this.layer?.pageUnitsPerPixel() ?? 2; }

  selected(): LabelObject | undefined {
    return this.known.find(label => label.id === this.selectedId);
  }

  onState(state: State, previous: State) {
    if (state.pageId !== previous.pageId) {
      this.selectedId = undefined;
      this.syncChrome();
      this.showPanel();
    }
    if (this.mode !== 'label') return;
    if (state.settings.locale !== previous.settings.locale) {
      this.barKey = '';
      this.syncChrome();
    }
    if (this.suppress) return;
    this.applyOptions(state, previous);
  }

  /* ---------------------------------------------------------------- */
  /* Selection                                                         */
  /* ---------------------------------------------------------------- */

  select(id?: string) {
    if (this.selectedId === id) return;
    this.selectedId = id;
    this.syncChrome();
    if (!id) this.showPanel();
    if (!id && this.app) this.app.say(this.app.tool.hint);
    if (id) {
      this.app?.say(words.selected);
      queueMicrotask(() => this.showPanel());
    }
  }

  /* ---------------------------------------------------------------- */
  /* The panel                                                         */
  /* ---------------------------------------------------------------- */
  //
  // One rule, in two places: `showPanel` decides what the panel shows, `applyOptions` what a
  // choice made in it changes.
  //
  // - Nothing selected: the panel shows the child's choices, and a choice changes them.
  // - A label with a shape (balloon, narrator) is selected: the panel shows its letter, size, kind,
  //   colour and width. A choice changes that label and becomes the child's choice too.
  // - A label without a shape (text, arrow, number) is selected: the same, except that it has no
  //   width of its own: the panel keeps the child's width, which is what a conversion will use.
  // - A label is being written (new, «Escrever», reopened by Desfazer or Refazer): as if selected.
  // - The label is let go (free spot, Pronto, Cancelar, Apagar, Colar na folha, another page or
  //   tool, or it is gone): the panel shows the child's choices again, in that same step.
  // - A label changes kind: from no shape to a shape it takes the width in the panel, which is the
  //   child's; between shapes it keeps its own; from a shape to none it loses it.

  /** The label the panel is about: the one being written, or else the selected one. */
  private shown(): LabelObject | undefined {
    return this.session?.label ?? this.selected();
  }

  /** What the panel shows for a label, given the child's own choices. */
  private choicesFor(label: LabelObject, own: Choices): Choices {
    const size = labelSizes.reduce((best, step) => Math.abs(step - label.size) < Math.abs(best - label.size) ? step : best);
    return { font: label.font, size, type: typeOf(label), color: label.color,
      width: hasWidth(variantOf(label)) ? widthOf(label.width) : own.width };
  }

  /** What the panel should show now, and whether it already does. */
  private panel() {
    const app = this.app;
    if (!app) return undefined;
    const state = app.store.get();
    const current: Choices = { ...readLabelOptions(state), color: state.color };
    const label = this.shown();
    if (!label && !this.choices) return undefined;
    const wanted = label ? this.choicesFor(label, this.choices ?? current) : this.choices ?? current;
    return { app, label, current, wanted, same: choiceKeys.every(key => current[key] === wanted[key]) };
  }

  /** True when the label the panel is about changed under it (Desfazer, Refazer). */
  private panelIsStale() {
    return this.mode === 'label' && !this.suppress && this.panel()?.same === false;
  }

  /**
   * The one place that decides what the panel shows: the label it is about, or the child's own
   * choices when there is none. The child's choices are put aside the moment a label takes the
   * panel, and come back the moment it is let go.
   */
  private showPanel() {
    const panel = this.panel();
    if (!panel) return;
    const { app, label, current, wanted, same } = panel;
    if (label) this.choices ??= current;
    else this.choices = undefined;
    if (same) return;
    const { options } = app.store.get();
    this.suppress = true;
    try {
      app.store.set({
        color: wanted.color,
        options: {
          ...options,
          '@font': { ...options['@font'], font: wanted.font },
          label: { ...options.label, size: wanted.size, type: wanted.type, width: wanted.width ?? 'normal' },
        },
      });
    } finally {
      this.suppress = false;
    }
  }

  /**
   * The one place that decides what a choice made in the panel changes: the label the panel is
   * about, and with it the child's own choices. With no label, the panel holds the child's choices
   * and there is nothing else to change.
   */
  private applyOptions(state: State, previous: State) {
    const target = this.shown();
    if (!target) return;
    const was: Choices = { ...readLabelOptions(previous), color: previous.color };
    const now: Choices = { ...readLabelOptions(state), color: state.color };
    const made = choiceKeys.filter(key => now[key] !== was[key]);
    if (!made.length) return;
    const patch: Partial<LabelObject> = {};
    if (made.includes('font')) patch.font = now.font;
    if (made.includes('size')) patch.size = now.size;
    if (made.includes('color')) patch.color = now.color;
    if (made.includes('type')) Object.assign(patch, this.convert(target, now.type));
    // The width in the panel is the label's own, or the child's when the label had no shape:
    // either way it is the width a label with a shape must end up with.
    if (hasWidth(variantOf({ ...target, ...patch })) && now.width !== widthOf(target.width)) patch.width = now.width;
    if (this.session) {
      Object.assign(this.session.label, patch);
      this.refit(this.session);
      this.repaint();
    } else if (Object.keys(patch).length) {
      if (patch.size !== undefined || patch.font !== undefined || patch.kind !== undefined || 'width' in patch) {
        const next = layoutOf({ ...target, ...patch });
        if (!labelFits(next)) {
          // The label cannot take this choice: the panel goes back to showing the label as it is.
          this.app?.notify(words.tooLarge);
          this.showPanel();
          return;
        }
        this.refitPatch(target, patch);
      }
      this.mutate(store => store.update(target.id, patch));
    }
    // A choice the label took is the child's last choice, for the next label too.
    this.choices = { ...(this.choices ?? was), ...Object.fromEntries(made.map(key => [key, now[key]])) };
    // A label that lost its shape has no width to show: the panel keeps the child's.
    this.showPanel();
  }

  /** Keep the working label on the page while its text grows. */
  private refit(session: Session) {
    const label = session.label;
    const layout = layoutOf(label);
    const c = session.center;
    const origin = c ? { x: c.x - layout.bounds.w / 2, y: c.y - layout.bounds.h / 2 } : label;
    const { x, y } = movedLabel(origin, layout, 0, 0);
    label.x = x;
    label.y = y;
  }

  /** Same idea for a saved label whose size, font or kind changed: grow around its centre, stay on the page. */
  private refitPatch(label: LabelObject, patch: Partial<LabelObject>) {
    const before = layoutOf(label).bounds;
    const layout = layoutOf({ ...label, ...patch });
    const origin = { x: before.x + (before.w - layout.bounds.w) / 2, y: before.y + (before.h - layout.bounds.h) / 2 };
    Object.assign(patch, movedLabel(origin, layout, 0, 0));
  }

  /** Fields that turn `label` into another kind, keeping text, colour and place. */
  private convert(label: LabelObject, type: LabelType): Partial<LabelObject> {
    const others = this.known.filter(item => item.id !== label.id);
    const patch: Partial<LabelObject> = typePatch(type, others);
    const next = { ...label, ...patch };
    patch.target = typeHasTarget(type)
      ? label.target ?? defaultTarget(layoutOf(next).bounds, next.size)
      : undefined;
    // Only balloons and the narrator box have a width to choose.
    if (label.width && !hasWidth(variantOf(next))) patch.width = undefined;
    return patch;
  }

  /* ---------------------------------------------------------------- */
  /* Creating and typing                                               */
  /* ---------------------------------------------------------------- */

  /** Begin a new label. `from` is where the arrow or tail points (a drag from the target to the text). */
  startNew(type: LabelType, point: Point, from?: Point) {
    const app = this.app;
    const layer = this.layer;
    if (!app || !layer) return;
    this.finish(true);
    if (this.session) return;
    const state = app.store.get();
    const { font, size, width } = readLabelOptions(state);
    const label: LabelObject = {
      id: crypto.randomUUID(), x: 0, y: 0, text: '', font, size, color: state.color,
      ...defined(typePatch(type, this.known)),
    };
    if (width && hasWidth(variantOf(label))) label.width = width;
    const { bounds, lineHeight } = layoutOf(label);
    label.x = type === 'text' ? point.x : point.x - bounds.w / 2;
    label.y = point.y - (type === 'text' ? lineHeight / 2 : bounds.h / 2);
    this.session = { label, isNew: true, center: balloons.has(variantOf(label)) ? point : undefined };
    this.refit(this.session);
    if (typeHasTarget(type)) label.target = from ?? defaultTarget(layoutOf(label).bounds, size);
    this.selectedId = label.id;
    this.showPanel();
    layer.field.open('');
    this.repaint();
    app.say(words.typing);
  }

  startEdit(id: string) {
    const layer = this.layer;
    const label = this.known.find(item => item.id === id);
    if (!layer || !label) return;
    this.finish(true);
    if (this.session) return;
    const center = balloons.has(variantOf(label)) ? centerOf(layoutOf(label).bounds) : undefined;
    this.session = { label: structuredClone(label), isNew: false, center };
    this.selectedId = id;
    this.showPanel();
    layer.field.open(label.text);
    this.repaint();
    this.app?.say(words.typing);
  }

  private typed(value: string) {
    const session = this.session;
    if (!session) return;
    session.label.text = value;
    this.refit(session);
    this.repaint();
    void ensureGlyphs(session.label.font, value).then(loaded => { if (loaded && this.session === session) this.repaint(); });
  }

  private fieldKey(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      this.finish(false);
      return true;
    }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      this.finish(true);
      return true;
    }
    return false;
  }

  undoEdit() {
    const session = this.session;
    this.finish(false, false);
    return session && { bytes: session.label.text.length * 2, resume: () => this.resume(session) };
  }

  private resume(session: Session) {
    const app = this.app;
    if (!app) return;
    app.chooseTool('label');
    if (app.tool.id !== 'label') return;
    this.session = structuredClone(session);
    this.selectedId = session.label.id;
    // Desfazer or Refazer reopened the writing: the panel had gone back to the child's choices
    // when it closed. It shows this label again, so that its choices can be seen and changed.
    this.showPanel();
    this.layer?.field.open(session.label.text);
    this.repaint();
    app.say(words.typing);
  }

  private tooLarge(label: LabelObject) {
    return !labelFits(layoutOf({ ...label, text: label.text.trimEnd() }));
  }

  flush() {
    this.finish(true);
    // An oversized draft remains recoverable with Undo when leaving the editor.
    if (this.session) this.finish(false);
  }

  /** Close the typing session. Returns true when there was one. */
  finish(commit: boolean, remember = true): boolean {
    const session = this.session;
    if (!session) return false;
    const unchanged = !session.isNew && JSON.stringify(this.selected()) === JSON.stringify(session.label);
    if (commit && !unchanged && this.tooLarge(session.label)) return false;
    this.session = undefined;
    this.layer?.field.close();
    const label = { ...session.label, text: session.label.text.trimEnd() };
    this.selectedId = undefined;
    // At once, not after the gesture: the tap that closes this label may open the next one.
    this.showPanel();
    if (!commit) {
      const app = this.app;
      if (app && remember && session.label.text) {
        app.surface.rememberWriting(() => this.resume(session), () => this.finish(false, false), session.label.text.length * 2);
      }
    } else if (!unchanged && !label.text.trim()) {
      if (!session.isNew) this.mutate(store => store.remove(label.id));
    } else if (!unchanged) {
      const layout = layoutOf(label);
      if (session.isNew && hasTarget(layout.variant) && (!label.target || targetIsInside(layout.bounds, label.target, 20))) {
        label.target = defaultTarget(layout.bounds, label.size);
      }
      if (label.target) label.target = clampToPage(label.target, labelMargin(layout));
      this.mutate(store => store.list().some(item => item.id === label.id) ? store.update(label.id, label) : store.add(label));
    }
    this.repaint();
    if (this.app?.tool.id === 'label') this.app.say(this.app.tool.hint);
    return true;
  }

  /* ---------------------------------------------------------------- */
  /* Actions                                                           */
  /* ---------------------------------------------------------------- */

  /** One undo step for a change to the labels (or joins the gesture that is running). */
  private mutate(change: (labels: LabelStore) => void) {
    const app = this.app;
    const ctx = this.ctx;
    if (!app || !ctx) return;
    if (app.surface.inGesture) {
      change(ctx.labels);
      return;
    }
    app.surface.begin();
    change(ctx.labels);
    ctx.commit();
    this.syncChrome();
  }

  nudge(id: string, dx: number, dy: number) {
    const label = this.known.find(item => item.id === id);
    if (label) this.mutate(store => store.update(id, movedLabel(label, layoutOf(label), dx, dy)));
  }

  remove(id: string) {
    this.mutate(store => store.remove(id));
    this.selectedId = undefined;
    this.syncChrome();
    this.showPanel();
  }

  duplicate(id: string) {
    const source = this.known.find(item => item.id === id);
    if (!source) return;
    const layout = layoutOf(source);
    let shift = movedLabel(source, layout, 40, 40);
    if (shift.x === source.x && shift.y === source.y) shift = movedLabel(source, layout, -40, -40);
    const copy: LabelObject = { ...structuredClone(source), ...shift, id: crypto.randomUUID() };
    if (copy.badge) copy.badge = nextBadge(this.known);
    this.mutate(store => store.add(copy));
    this.selectedId = copy.id;
    this.syncChrome();
    this.layer?.focusItem(copy.id);
  }

  /** Paint the label into the bitmap and remove it from the editable layer, as one undo step. */
  flatten(id: string) {
    const app = this.app;
    const ctx = this.ctx;
    const label = this.known.find(item => item.id === id);
    if (!app || !ctx || !label) return;
    const layout = layoutOf(label);
    this.mutate(store => {
      drawLabel(app.surface.ctx, label, layout);
      ctx.markDirty(labelExtent(label, layout));
      store.remove(id);
    });
    this.selectedId = undefined;
    this.syncChrome();
    this.showPanel();
    app.surface.element.focus({ preventScroll: true });
    app.say(words.stuck);
  }

  /* ---------------------------------------------------------------- */
  /* Keyboard                                                          */
  /* ---------------------------------------------------------------- */

  private onItemFocus(id: string) {
    if (this.session) return;
    this.select(id);
  }

  private onItemKey(id: string, event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const step = event.shiftKey ? 4 : 20;
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
    };
    const arrow = arrows[event.key];
    if (arrow) {
      event.preventDefault();
      this.nudge(id, arrow[0], arrow[1]);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      this.startEdit(id);
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      this.remove(id);
      this.app?.surface.element.focus({ preventScroll: true });
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.select(undefined);
      this.app?.surface.element.focus({ preventScroll: true });
    }
  }

  /* ---------------------------------------------------------------- */
  /* DOM layer                                                         */
  /* ---------------------------------------------------------------- */

  private describe(label: LabelObject) {
    const name = t(typeLabel(typeOf(label)));
    const text = label.text.trim().replace(/\s+/g, ' ');
    const number = label.badge ? ' ' + label.badge : '';
    return `${name}${number}: ${text ? text.slice(0, 80) : t(words.empty)}`;
  }

  /** Bring selection outline, handle, tab stops, bar and field in line with the labels. */
  syncChrome() {
    const layer = this.layer;
    if (!layer || this.mode !== 'label') return;
    const list = this.effective(this.known).filter(label => !label.writing);
    if (this.selectedId && !list.some(label => label.id === this.selectedId)) this.selectedId = undefined;
    // Every way of letting go of a label shows the child's choices at once. This catches the one
    // that happens while drawing: the selected label is gone (Desfazer took it away).
    if (!this.selectedId && !this.session && this.choices) queueMicrotask(() => this.showPanel());
    const entries: LabelEntry[] = list.map(label => ({ label, layout: layoutOf(label) }));
    const selected = entries.find(entry => entry.label.id === this.selectedId);
    layer.syncLabels(entries, this.selectedId, label => this.describe(label));
    layer.syncSelection(selected, this.session !== undefined);
    this.syncBar(selected);
    this.syncField(selected);
  }

  private syncField(selected: LabelEntry | undefined) {
    const session = this.session;
    const field = this.layer?.field;
    if (!session || !field || !selected) return;
    const { label } = session;
    const { layout } = selected;
    const slack = label.size * .6;
    const width = Math.min(layout.textBox.w + slack, layout.wrapWidth);
    const center = layout.textBox.x + layout.textBox.w / 2;
    field.place({
      rect: {
        x: layout.align === 'center' ? center - width / 2 : layout.textBox.x,
        y: layout.textBox.y, w: width, h: layout.textBox.h,
      },
      font: label.font, size: label.size, lineHeight: layout.lineHeight, color: label.color,
      caret: '#23578d', align: layout.align, invisible: true, bottomEdge: CANVAS_H - 16,
    });
  }

  private syncBar(selected: LabelEntry | undefined) {
    const layer = this.layer;
    if (!layer) return;
    const state = this.session ? 'edit' : selected ? 'select' : 'none';
    const key = state + t({ pt: 'pt', en: 'en' });
    if (key !== this.barKey) {
      this.barKey = key;
      const make = (label: L10n, icon: string, run: () => void) => {
        const control = button(label, icon, run, 'bar-button');
        return control;
      };
      const id = () => this.selectedId;
      this.barButtons = state === 'edit'
        ? [make(words.done, labelIcons.done, () => this.finish(true)), make(words.cancel, labelIcons.cancel, () => this.finish(false))]
        : state === 'select'
          ? [make(words.write, labelIcons.write, () => { const target = id(); if (target) this.startEdit(target); }),
            make(words.copy, labelIcons.copy, () => { const target = id(); if (target) this.duplicate(target); }),
            make(words.remove, labelIcons.trash, () => { const target = id(); if (target) this.remove(target); }),
            make(words.paste, labelIcons.paste, () => { const target = id(); if (target) this.flatten(target); })]
          : [];
      for (const control of this.barButtons) control.dataset.bar = state;
    }
    const buttons = this.barButtons;
    if (this.session) {
      const warning = this.warning ??= h('p', 'label-fit-warning');
      warning.setAttribute('role', 'status');
      warning.textContent = t(words.tooLarge);
      warning.hidden = !this.tooLarge(this.session.label);
      layer.setBar([...buttons, warning], selected && LabelLayer.footprint(selected), t(words.actions));
    } else layer.setBar(buttons, selected && LabelLayer.footprint(selected), t(words.actions));
  }
}

export const labelEditor = new LabelEditor();
