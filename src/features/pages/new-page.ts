import { png, viewport } from '../../core/canvas';
import { createPage } from '../../core/document';
import { t } from '../../core/i18n';
import type { L10n, PageRecord } from '../../core/types';
import type { App } from '../../ui/app';
import { button, h } from '../../ui/dom';
import { icons } from '../../ui/icons';
import { paperPicker } from '../gallery/paper-picker';
import { maxPages } from './operations';

const words = {
  title: { pt: 'Página nova', en: 'New page' },
  same: { pt: 'Igual a esta', en: 'Same as this one' },
  sameNote: { pt: 'Mesmo papel e mesmo modelo, sem o desenho.', en: 'Same paper and template, without the drawing.' },
  other: { pt: 'Ou escolhe outro papel', en: 'Or choose other paper' },
  create: { pt: 'Criar página', en: 'Create page' },
  sameDone: { pt: 'Tens uma página nova, com o mesmo papel.', en: 'Here is a new page, with the same paper.' },
  done: { pt: 'Tens uma página nova, com o papel que escolheste.', en: 'Here is a new page, with the paper you chose.' },
} satisfies Record<string, L10n>;

/** A blank page with the paper, template and panels of the page in view. */
function samePaper(app: App, id: string): PageRecord {
  const { paper, foreground, panels, writingAreas } = app.documents.page;
  return { id, bitmap: paper, paper, foreground, labels: [], text: '', thumb: new Blob(),
    ...(writingAreas ? { writingAreas } : {}), ...(panels?.length ? { panels } : {}) };
}

/**
 * «Adicionar»: choose between a page like the one in view (first and largest, one tap)
 * and a page with another paper colour and template.
 */
export function newPage(app: App) {
  const picker = paperPicker();
  const scale = Math.min(2, window.devicePixelRatio || 1);
  const sameThumb = viewport(Math.round(176 * scale), Math.round(132 * scale), true);
  sameThumb.canvas.classList.add('model-thumb');
  sameThumb.canvas.setAttribute('aria-hidden', 'true');
  void app.surface.compositePage(samePaper(app, ''), sameThumb).catch(() => undefined);

  async function add(make: (id: string) => PageRecord | Promise<PageRecord>, control: HTMLButtonElement, done: L10n) {
    const { project, busy } = app.store.get();
    if (busy || project.pages.length >= maxPages) return;
    control.disabled = true;
    try {
      const id = crypto.randomUUID();
      const page = await make(id);
      await app.documents.add(page);
      if (app.store.get().pageId !== page.id) return;
      close();
      if (control === create) picker.start(app);
      app.say(done);
    } finally {
      control.disabled = false;
    }
  }

  const same = button(words.same, undefined, () => app.run(() => add(async id => {
    const page = samePaper(app, id);
    const preview = viewport(240, 180, true);
    await app.surface.compositePage(page, preview);
    return { ...page, thumb: png(preview.canvas) };
  }, same, words.sameDone)), 'model-choice same-page');
  same.prepend(sameThumb.canvas);
  const note = h('span', 'same-page-note', t(words.sameNote));
  note.setAttribute('aria-hidden', 'true');
  same.append(note);
  same.setAttribute('aria-description', t(words.sameNote));
  same.dataset.focus = 'same';
  same.autofocus = true;

  const create = button(words.create, icons.plus, () => app.run(() => add(id => {
    const { color, starter } = picker.choose();
    return { ...createPage(color, starter), id };
  }, create, words.done)), 'primary big-action');
  create.dataset.focus = 'create';

  const content = h('div', 'new-work',
    h('section', 'new-step', same),
    h('h3', 'step-title new-page-other', t(words.other)),
    ...picker.sections);
  const close = app.modal({ title: words.title, content, footer: h('div', 'dialog-actions', create) });
  content.closest('dialog')?.classList.add('dialog-wide');
  // Keep «Igual a esta» in view: the picker must not scroll to its remembered template.
  picker.show(false);
}
