import { createPage, createProject } from '../../core/document';
import { t } from '../../core/i18n';
import type { L10n } from '../../core/types';
import type { App } from '../../ui/app';
import { art, button, h } from '../../ui/dom';
import { icons } from '../../ui/icons';
import { paperPicker } from './paper-picker';

const words = {
  title: { pt: 'Novo trabalho', en: 'New work' },
  kept: {
    pt: 'O trabalho que está na folha fica guardado na galeria.',
    en: 'The work on the paper stays saved in the gallery.',
  },
  create: { pt: 'Começar', en: 'Start' },
  done: {
    pt: 'Tens uma folha nova.',
    en: 'Here is a new sheet.',
  },
} satisfies Record<string, L10n>;

export function newWork(app: App) {
  const hadWork = app.documents.hasWork;
  const picker = paperPicker();

  const create = button(words.create, icons.new, () => app.run(async () => {
    create.disabled = true;
    try {
      const { color, starter } = picker.choose();
      const page = createPage(color, starter);
      if (!await app.documents.open(createProject(page))) return;
      close();
      picker.start(app);
      app.say(hadWork && !app.documents.recoveryProjects.length ? {
        pt: 'Guardei o trabalho anterior na galeria. Tens uma folha nova!',
        en: 'I saved your previous work in the gallery. Here is a new sheet!',
      } : words.done);
    } finally {
      create.disabled = false;
    }
  }), 'primary big-action');
  create.dataset.focus = 'create';

  const recovery = app.saveRecovery();
  const content = h('div', 'new-work', recovery,
    hadWork && !app.documents.hasUnsavedChanges ? h('p', 'pingo-note', art(icons.pingo), h('span', '', t(words.kept))) : null,
    ...picker.sections);
  const close = app.modal({ title: words.title, content, footer: h('div', 'dialog-actions', create), onClose: () => app.removeSaveRecovery(recovery) });
  content.closest('dialog')?.classList.add('dialog-wide');
  picker.show();
}
