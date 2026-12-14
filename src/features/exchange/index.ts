import { png, viewport } from '../../core/canvas';
import { t } from '../../core/i18n';
import type { L10n } from '../../core/types';
import type { App, Feature } from '../../ui/app';
import { button, h } from '../../ui/dom';
import { icons } from '../../ui/icons';
import { galleryActions, type GalleryContext } from '../gallery/actions';
import { pageIcons } from '../pages/icons';
import { download } from './download';
import { measureContext } from '../../core/labels';
import { deserializeWorks, maxFileBytes, serializeWorks } from './format';
import './export.css';

const importLabel = { pt: 'Importar .garatuja', en: 'Import .garatuja' };
const exportLabel = { pt: 'Guardar .garatuja', en: 'Save .garatuja' };
const pngLabel = { pt: 'Guardar página em PNG', en: 'Save page as PNG' };
const exportTitle = { pt: 'Exportar', en: 'Export' };
const invalid = { pt: 'Não consegui abrir este ficheiro. Escolhe um trabalho .garatuja válido.', en: 'I couldn’t open this file. Choose a valid .garatuja work.' };
const tooLarge = { pt: 'Este ficheiro é demasiado grande para abrir aqui.', en: 'This file is too large to open here.' };
const importing = { pt: 'A abrir o ficheiro…', en: 'Opening the file…' };
const preparing = { pt: 'A preparar o trabalho…', en: 'Preparing the work…' };
const exported = { pt: 'O ficheiro está pronto.', en: 'The file is ready.' };
const saveFailed = { pt: 'Não consegui guardar os trabalhos neste dispositivo.', en: 'I couldn’t save the works on this device.' };
const exportFailed = { pt: 'Não consegui preparar o ficheiro. Verifica o tamanho do trabalho e tenta de novo.',
  en: 'I couldn’t prepare the file. Check the size of the work and try again.' };

function chooseArchive(app: App, gallery: GalleryContext) {
  const allowed = () => gallery.isOpen() && app.store.get().settings.allowImport;
  if (!allowed()) return;
  const input = h('input');
  input.type = 'file';
  input.accept = '.garatuja,application/json';
  input.hidden = true;
  input.dataset.import = 'archive';
  input.addEventListener('cancel', () => input.remove());
  input.addEventListener('change', () => app.run(async () => {
    const file = input.files?.[0];
    input.remove();
    if (!file || !allowed()) return;
    if (file.size > maxFileBytes) { gallery.notice(tooLarge, true); return; }
    gallery.notice(importing);
    let projects;
    try {
      projects = await deserializeWorks(file, async blob => {
        if (!allowed()) throw new Error('Import closed');
        const image = await createImageBitmap(blob);
        image.close();
      }, measureContext());
    } catch {
      if (allowed()) gallery.notice(invalid, true);
      return;
    }
    if (!allowed()) return;
    try {
      await app.storage.saveWorks(projects);
      if (!gallery.isOpen()) return;
      if (!await app.documents.open(projects[0], undefined, true)) { await gallery.refresh(); return; }
      gallery.close();
      const count = projects.length;
      const notice: L10n = count === 1 ? { pt: 'Importaste um trabalho.', en: 'You imported one work.' }
        : { pt: `Importaste ${count} trabalhos.`, en: `You imported ${count} works.` };
      app.confirm(notice);
    } catch (error) {
      console.error(error);
      if (gallery.isOpen()) gallery.notice(saveFailed, true);
    }
  }), { once: true });
  gallery.attach(input);
  input.click();
}

const exportedImage: L10n = { pt: 'A imagem desta página está nas transferências.', en: 'The picture of this page is in your downloads.' };

/** Download the current page, with its guide lines and labels, as a PNG picture. */
function exportPicture(app: App) {
  app.input.flushPending();
  const canvas = viewport();
  app.surface.composite(canvas);
  download(png(canvas.canvas), app.store.get().project.title, 'png');
}

function chooseExport(app: App) {
  const status = h('p', 'export-status');
  status.setAttribute('role', 'status');
  const work = button(exportLabel, pageIcons.book, async () => {
    work.disabled = picture.disabled = true;
    status.textContent = t(preparing);
    try {
      const project = app.documents.snapshot();
      const file = await serializeWorks([project]);
      if (!work.isConnected) return;
      download(file, project.title, 'garatuja');
      close();
      app.confirm(exported);
    } catch (error) {
      console.error(error);
      status.textContent = t(exportFailed);
      work.disabled = picture.disabled = false;
    }
  }, 'export-choice');
  const picture = button(pngLabel, pageIcons.panel, () => app.run(() => {
    exportPicture(app);
    close();
    app.confirm(exportedImage);
  }), 'export-choice');
  const describe = (control: HTMLButtonElement, description: L10n) => {
    control.append(h('span', 'export-detail', t(description)));
    control.setAttribute('aria-description', t(description));
  };
  describe(work, { pt: 'Leva todas as páginas para continuares a trabalhar na Garatuja.',
    en: 'Take all the pages with you to keep working in Garatuja.' });
  describe(picture, { pt: 'Guarda só a imagem da página que estás a ver.',
    en: 'Save just the picture of the page you are looking at.' });
  work.autofocus = true;
  const close = app.modal({ title: exportTitle, content: h('div', 'dialog-stack', work, picture, status) });
  if (app.documents.page.writingDraft) {
    status.textContent = t({ pt: 'O texto que ainda não cabe fica em rascunho no ficheiro .garatuja. A imagem PNG não inclui o rascunho.',
      en: 'Text that does not fit is saved as a draft in the .garatuja file. The PNG does not include the draft.' });
  }
}

export default {
  id: 'exchange',
  mount(app: App) {
    app.registerAction({
      id: 'export', label: exportTitle, icon: pageIcons.download, placement: 'files', order: 35,
      hint: { pt: 'Leva o trabalho inteiro ou uma imagem desta página.', en: 'Take the whole work or a picture of this page.' },
      run: chooseExport,
    });
    galleryActions.add({
      id: 'import-archive', scope: 'gallery', label: importLabel, icon: icons.open,
      available: app => app.store.get().settings.allowImport, run: chooseArchive,
    });
    galleryActions.add({
      id: 'export-png', scope: 'gallery', label: pngLabel, icon: pageIcons.download,
      run: exportPicture,
    });
    galleryActions.add({
      id: 'export-archive', scope: 'project', label: exportLabel, icon: pageIcons.download,
      async run(app, gallery) {
        const entry = gallery.project;
        if (!entry) return;
        gallery.notice(preparing);
        try {
          const project = await app.documents.resolveProject(entry);
          const file = await serializeWorks([project]);
          if (!gallery.isOpen()) return;
          download(file, project.title, 'garatuja');
          gallery.notice(exported);
        } catch (error) {
          console.error(error);
          if (gallery.isOpen()) gallery.notice(exportFailed, true);
        }
      },
    });
  },
} satisfies Feature;
