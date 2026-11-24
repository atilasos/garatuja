import { createPage } from '../../core/document';
import type { L10n } from '../../core/types';
import type { App } from '../../ui/app';
import { button, h } from '../../ui/dom';
import { icons } from '../../ui/icons';
import { paperPicker } from '../gallery/paper-picker';
import { maxPages } from './operations';

const words = {
  title: { pt: 'Página nova', en: 'New page' },
  create: { pt: 'Criar página', en: 'Create page' },
  done: { pt: 'Tens uma página nova, com o papel que escolheste.', en: 'Here is a new page, with the paper you chose.' },
} satisfies Record<string, L10n>;

/** Add a page whose paper colour and template differ from the current page. */
export function newPage(app: App) {
  const picker = paperPicker();
  const create = button(words.create, icons.plus, () => app.run(async () => {
    const { project, busy } = app.store.get();
    if (busy || project.pages.length >= maxPages) return;
    create.disabled = true;
    try {
      const { color, starter } = picker.choose();
      const page = createPage(color, starter);
      await app.documents.add(page);
      if (app.store.get().pageId !== page.id) return;
      close();
      app.say(words.done);
    } finally {
      create.disabled = false;
    }
  }), 'primary big-action');
  create.dataset.focus = 'create';

  const content = h('div', 'new-work', ...picker.sections);
  const close = app.modal({ title: words.title, content, footer: h('div', 'dialog-actions', create) });
  content.closest('dialog')?.classList.add('dialog-wide');
  picker.show();
}
