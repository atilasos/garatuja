import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { fillDetails } from './work-details';
import { addSamePage } from './add-page';

const white = [255, 255, 255, 255];
const blue = [73, 125, 187, 255];
// «Banda desenhada: 2 vinhetas»: two panels side by side, 40 px apart, 48 px from the edge of the sheet.
const left = { x: 48, y: 48, w: 732, h: 1104 };
const right = { x: 820, y: 48, w: 732, h: 1104 };
const gutter = { x: 780, y: 0, w: 40, h: 1200 };
const sheet = { x: 0, y: 0, w: 1600, h: 1200 };
const margin = 'Aqui é a margem. Começa dentro de uma vinheta. Para desenhar na folha toda, vai a Organizar e desliga «Dentro da vinheta».';

type Area = { x: number; y: number; w: number; h: number };

async function ready(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Pintar', exact: true })).toBeVisible();
  await page.waitForFunction(() => Boolean(window.__garatuja));
}

const control = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const choose = (page: Page, name: string) => control(page, name).click();
const pixel = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => window.__garatuja?.pixel(x, y), [x, y]);
const panelsOf = (page: Page) => page.evaluate(() => window.__garatuja?.app.documents.page.panels?.length ?? 0);

/** How many pixels of a page rectangle are no longer paper white. */
const inked = (page: Page, area: Area) => page.evaluate(({ x, y, w, h }) => {
  const data = window.__garatuja?.app.surface.ctx.getImageData(x, y, w, h).data;
  if (!data) throw new Error('Missing surface');
  let count = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] !== 255 || data[i + 1] !== 255 || data[i + 2] !== 255) count++;
  return count;
}, area);

/** How many painted pixels lie outside `area`. */
async function outside(page: Page, area: Area) {
  return await inked(page, sheet) - await inked(page, area);
}

async function sheetPoint(page: Page, x: number, y: number) {
  const box = await page.getByRole('group', { name: 'Folha de desenho' }).boundingBox();
  if (!box) throw new Error('Missing sheet');
  return { x: box.x + box.width * x / 1600, y: box.y + box.height * y / 1200 };
}

async function drag(page: Page, ...points: [number, number][]) {
  const first = await sheetPoint(page, ...points[0]);
  await page.mouse.move(first.x, first.y);
  await page.mouse.down();
  for (const [x, y] of points.slice(1)) {
    const point = await sheetPoint(page, x, y);
    await page.mouse.move(point.x, point.y, { steps: 6 });
  }
  await page.mouse.up();
}

async function tap(page: Page, x: number, y: number) {
  const point = await sheetPoint(page, x, y);
  await page.mouse.click(point.x, point.y);
}

async function newWork(page: Page, model: string) {
  await choose(page, 'Novo');
  const dialog = page.getByRole('dialog', { name: 'Novo trabalho' });
  await dialog.locator(`[data-starter="${model}"]`).click();
  await dialog.getByRole('button', { name: 'Começar' }).click();
  await expect(dialog).toHaveCount(0);
}

/** «Dentro da vinheta» lives with the other page options, under «Organizar». */
async function pageOptions(page: Page) {
  await choose(page, 'Organizar');
  await expect(control(page, 'Duplicar página')).toBeVisible();
  return control(page, 'Dentro da vinheta');
}

async function saved(page: Page) {
  await page.waitForFunction(() => window.__garatuja?.app.documents.hasUnsavedChanges === false);
}

test('a stroke that crosses two panels only paints the one where it starts', async ({ page }) => {
  await ready(page);
  await newWork(page, 'comic-2');
  expect(await panelsOf(page)).toBe(2);
  await choose(page, 'Azul');
  await choose(page, 'Máximo');
  await drag(page, [300, 600], [700, 600], [1000, 600], [1300, 600]);
  expect(await pixel(page, 400, 600)).toEqual(blue);
  expect(await inked(page, { x: 760, y: 590, w: 20, h: 20 })).toBe(400);
  expect(await pixel(page, 800, 600)).toEqual(white);
  expect(await pixel(page, 1000, 600)).toEqual(white);
  expect(await outside(page, left)).toBe(0);

  // Top to bottom is confined too, and so is the rounded corner of the frame.
  await drag(page, [100, 300], [100, 20], [60, 60], [49, 49]);
  expect(await pixel(page, 100, 60)).toEqual(blue);
  expect(await pixel(page, 100, 40)).toEqual(white);
  expect(await pixel(page, 49, 49)).toEqual(white);
  expect(await outside(page, left)).toBe(0);

  await choose(page, 'Desfazer');
  await choose(page, 'Desfazer');
  expect(await inked(page, sheet)).toBe(0);
  await choose(page, 'Refazer');
  expect(await pixel(page, 400, 600)).toEqual(blue);
  expect(await outside(page, left)).toBe(0);

  await saved(page);
  await page.reload();
  await page.waitForFunction(() => Boolean(window.__garatuja));
  expect(await pixel(page, 400, 600)).toEqual(blue);
  expect(await panelsOf(page)).toBe(2);

  // What Exportar, Ler, Imprimir and Animar draw: the cut edge of the stroke lies under the frame.
  const composed = await page.evaluate(async () => {
    const app = window.__garatuja!.app;
    const canvas = () => {
      const element = document.createElement('canvas');
      element.width = 1600;
      element.height = 1200;
      return element.getContext('2d')!;
    };
    const read = (ctx: CanvasRenderingContext2D) => [[400, 600], [780, 600], [800, 600], [1000, 600]]
      .map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data]);
    const live = canvas();
    app.surface.composite(live);
    const stored = canvas();
    await app.surface.compositePage(app.documents.snapshot().pages[0], stored);
    return { live: read(live), stored: read(stored) };
  });
  const frame = [91, 74, 62, 255];
  expect(composed.live).toEqual([blue, frame, white, white]);
  expect(composed.stored).toEqual([blue, frame, white, white]);

  await drag(page, [1300, 900], [300, 900]);
  expect(await inked(page, { ...right, y: 800, h: 200 })).toBeGreaterThan(1000);
  expect(await inked(page, { ...left, y: 800, h: 200 })).toBe(0);
  expect(await inked(page, gutter)).toBe(0);
});

test('Encher stays in its panel and a tap on the margin paints nothing', async ({ page }) => {
  await ready(page);
  await newWork(page, 'comic-4');
  await choose(page, 'Encher');
  await choose(page, 'Azul');
  await tap(page, 400, 300);
  expect(await pixel(page, 400, 300)).toEqual(blue);
  const first = { x: 48, y: 48, w: 732, h: 532 };
  expect(await inked(page, first)).toBeGreaterThan(350_000);
  expect(await outside(page, first)).toBe(0);

  const before = await inked(page, sheet);
  await tap(page, 800, 300);
  await expect(page.locator('.hint')).toHaveText(margin);
  await tap(page, 20, 600);
  expect(await inked(page, sheet)).toBe(before);

  // The brush that paints inside a touched area is confined as well.
  await choose(page, 'Pincel');
  await drag(page, [1200, 300], [1200, 700], [400, 900]);
  const second = { x: 820, y: 48, w: 732, h: 532 };
  expect(await inked(page, second)).toBeGreaterThan(1000);
  expect(await inked(page, sheet)).toBe(before + await inked(page, second));
});

test('a stamp placed next to the frame is cut by it', async ({ page }) => {
  await ready(page);
  await newWork(page, 'comic-2');
  await choose(page, 'Carimbo');
  await choose(page, 'Gigante');
  await expect(control(page, 'Gigante')).toHaveAttribute('aria-pressed', 'true');

  const overlay = page.locator('.sheet canvas').last();
  const inside = await sheetPoint(page, 700, 600);
  await page.mouse.move(inside.x, inside.y);
  await expect(overlay).toHaveCSS('clip-path', /^inset\(/);
  const edge = await sheetPoint(page, 800, 600);
  await page.mouse.move(edge.x, edge.y);
  await expect(overlay).toHaveCSS('clip-path', 'none');

  await expect(async () => {
    await tap(page, 700, 600);
    expect(await inked(page, left)).toBeGreaterThan(20_000);
  }).toPass();
  // The stamp is 640 px wide and centred 80 px from the frame: its right side is cut away.
  expect(await inked(page, { x: 740, y: 48, w: 40, h: 1104 })).toBeGreaterThan(500);
  expect(await outside(page, left)).toBe(0);
  await expect(overlay).toHaveCSS('clip-path', 'none');
});

test('a work can mix a plain cover with comic pages of different layouts', async ({ page }) => {
  await ready(page);
  await expect(await pageOptions(page)).toBeHidden();
  await page.keyboard.press('Escape');
  // «Adicionar» opens «Página nova»: the page in view first, then the paper and template picker.
  await choose(page, 'Adicionar página');
  const dialog = page.getByRole('dialog', { name: 'Página nova' });
  await expect(dialog.getByRole('button', { name: 'Igual a esta', exact: true })).toBeFocused();
  await expect(dialog.getByRole('button', { name: 'Liso', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: 'Céu', exact: true }).click();
  await dialog.getByRole('button', { name: 'Banda desenhada: 1 em cima e 2 em baixo', exact: true }).click();
  await dialog.getByRole('button', { name: 'Criar página', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(control(page, 'Página 2')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.hint')).toHaveText('Tens uma página nova, com o papel que escolheste.');
  expect(await pixel(page, 800, 300)).toEqual([212, 235, 248, 255]);
  expect(await panelsOf(page)).toBe(3);
  const inside = await pageOptions(page);
  await expect(inside).toBeVisible();
  await expect(inside).toHaveAttribute('aria-pressed', 'true');
  await expect(control(page, 'Página com modelo')).toHaveCount(0);
  await page.keyboard.press('Escape');

  // «Igual a esta» copies the paper of the page in view, panels included.
  await choose(page, 'Adicionar página');
  await dialog.getByRole('button', { name: 'Igual a esta', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(control(page, 'Página 3')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.hint')).toHaveText('Tens uma página nova, com o mesmo papel.');
  expect(await pixel(page, 800, 300)).toEqual([212, 235, 248, 255]);
  expect(await panelsOf(page)).toBe(3);

  for (const [name, count] of [['Banda desenhada: 3 tiras', 3], ['Banda desenhada: 2 em cima e 1 em baixo', 3], ['Banda desenhada: 1 vinheta', 1]] as const) {
    await choose(page, 'Adicionar página');
    // The picker opens on the last choice, like «Novo trabalho».
    await expect(dialog.getByRole('button', { name: count === 3 && name.endsWith('tiras') ? 'Céu' : 'Branco', exact: true }))
      .toHaveAttribute('aria-pressed', 'true');
    await dialog.getByRole('button', { name: 'Branco', exact: true }).click();
    await dialog.getByRole('button', { name, exact: true }).click();
    await dialog.getByRole('button', { name: 'Criar página', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(await panelsOf(page)).toBe(count);
    expect(await pixel(page, 800, 300)).toEqual(white);
  }
  await expect(control(page, 'Página 6')).toHaveAttribute('aria-pressed', 'true');

  await choose(page, 'Página 1');
  await expect(control(page, 'Página 1')).toHaveAttribute('aria-pressed', 'true');
  expect(await panelsOf(page)).toBe(0);
  await expect(await pageOptions(page)).toBeHidden();
  await page.keyboard.press('Escape');
  await choose(page, 'Azul');
  await drag(page, [20, 600], [1580, 600]);
  expect(await pixel(page, 800, 600)).toEqual(blue);

  await saved(page);
  await page.reload();
  await page.waitForFunction(() => Boolean(window.__garatuja));
  const pages = await page.evaluate(() => window.__garatuja?.app.store.get().project.pages.map(item => item.panels?.length ?? 0));
  expect(pages).toEqual([0, 3, 3, 3, 3, 1]);
});

test('«Dentro da vinheta» switches the confinement off and on for one page, and stays saved', async ({ page }) => {
  /** Open the page options, read the switch and close them again. */
  const expectInside = async (on: boolean) => {
    await expect(await pageOptions(page)).toHaveAttribute('aria-pressed', String(on));
    await page.keyboard.press('Escape');
  };
  await ready(page);
  await newWork(page, 'comic-2');
  await choose(page, 'Azul');
  await expectInside(true);
  await drag(page, [20, 300], [400, 300]);
  await expect(page.locator('.hint')).toHaveText(margin);
  expect(await inked(page, sheet)).toBe(0);

  const toggle = await pageOptions(page);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.hint')).toHaveText('Agora podes desenhar por cima das vinhetas e nas margens.');
  await page.keyboard.press('Escape');
  await drag(page, [20, 300], [1580, 300]);
  expect(await pixel(page, 30, 300)).toEqual(blue);
  expect(await pixel(page, 800, 300)).toEqual(blue);
  expect(await pixel(page, 1200, 300)).toEqual(blue);

  // The choice belongs to this page: a duplicate keeps it, a page added from it starts confined again.
  await addSamePage(page);
  await expect(control(page, 'Página 2')).toHaveAttribute('aria-pressed', 'true');
  await expectInside(true);
  await choose(page, 'Página 1');
  await expect(control(page, 'Página 1')).toHaveAttribute('aria-pressed', 'true');
  await (await pageOptions(page)).isVisible();
  await choose(page, 'Duplicar página');
  await expect(control(page, 'Página 2')).toHaveAttribute('aria-pressed', 'true');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Escape');
  await choose(page, 'Página 1');
  await expect(control(page, 'Página 1')).toHaveAttribute('aria-pressed', 'true');

  await saved(page);
  await page.reload();
  await page.waitForFunction(() => Boolean(window.__garatuja));
  await expectInside(false);
  await drag(page, [300, 600], [1300, 600]);
  expect(await pixel(page, 800, 600)).toEqual(blue);

  // By keyboard: open the page options, walk to the switch and press it.
  await control(page, 'Organizar').focus();
  await page.keyboard.press('Enter');
  await expect(control(page, 'Duplicar página')).toBeFocused();
  await page.keyboard.press('End');
  await expect(toggle).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.hint')).toHaveText('Agora cada desenho fica dentro da vinheta onde começa.');
  await page.keyboard.press('Escape');
  await drag(page, [300, 900], [1300, 900]);
  expect(await pixel(page, 400, 900)).toEqual(blue);
  expect(await pixel(page, 800, 900)).toEqual(white);
  expect(await pixel(page, 1200, 900)).toEqual(white);
});

test('every drawing tool is confined, while labels, Mover and whole-sheet magic are not', async ({ page }) => {
  await ready(page);
  await newWork(page, 'comic-2');
  await choose(page, 'Azul');

  await choose(page, 'Formas');
  await drag(page, [500, 150], [1100, 350]);
  expect(await pixel(page, 700, 250)).toEqual(blue);
  expect(await outside(page, left)).toBe(0);

  await choose(page, 'Linhas');
  await drag(page, [1300, 450], [300, 450]);
  expect(await inked(page, { ...right, y: 400, h: 100 })).toBeGreaterThan(500);
  expect(await inked(page, { ...left, y: 400, h: 100 })).toBe(0);
  expect(await inked(page, gutter)).toBe(0);

  await choose(page, 'Magia');
  await choose(page, 'Arco-íris');
  await drag(page, [300, 600], [1300, 600]);
  expect(await inked(page, { ...left, y: 520, h: 160 })).toBeGreaterThan(500);
  expect(await inked(page, { ...right, y: 520, h: 160 })).toBe(0);
  expect(await inked(page, gutter)).toBe(0);

  await choose(page, 'Texto');
  await tap(page, 200, 800);
  const field = page.getByRole('textbox', { name: 'Escreve aqui' });
  await expect(field).toBeFocused();
  await page.keyboard.type('Era uma vez um gato que queria ver o mar e foi a pé');
  await choose(page, 'Pousar');
  await expect(field).toBeHidden();
  const textInk = (area: Area) => page.evaluate(({ x, y, w, h }) => {
    const data = window.__garatuja!.app.surface.labels.getImageData(x, y, w, h).data;
    let count = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]) count++;
    return count;
  }, area);
  const text = { ...left, y: 700, h: 452 };
  expect(await textInk(text)).toBeGreaterThan(2000);
  // The text wraps at the frame instead of running into the next panel.
  expect(await textInk({ ...text, y: 860 })).toBeGreaterThan(500);
  expect(await textInk({ ...right, y: 700, h: 452 })).toBe(0);
  expect(await textInk(gutter)).toBe(0);
  // A tap on the margin lands the text being typed and opens no field there.
  await tap(page, 1000, 800);
  await expect(field).toBeFocused();
  await page.keyboard.type('fim');
  await tap(page, 800, 1180);
  await expect(field).toBeHidden();
  await expect(page.locator('.hint')).toHaveText(margin);
  expect(await textInk({ ...right, y: 700, h: 452 })).toBeGreaterThan(100);

  await choose(page, 'Borracha');
  await choose(page, 'Máximo');
  await drag(page, [1500, 450], [300, 450], [300, 600]);
  expect(await inked(page, { ...right, y: 430, h: 40 })).toBe(0);
  expect(await inked(page, { ...left, y: 520, h: 160 })).toBeGreaterThan(500);

  // Objects above the drawing are free: a balloon may sit on the margin and across the frame.
  await choose(page, 'Legenda');
  await tap(page, 800, 40);
  await page.keyboard.type('Entretanto');
  await choose(page, 'Pronto');
  const labels = await page.evaluate(() => window.__garatuja?.app.documents.snapshot().pages[0].labels);
  expect(labels?.map(label => label.kind)).toEqual(['text', 'text', 'callout']);

  await choose(page, 'Magia');
  await choose(page, 'Espelho');
  const before = await inked(page, { ...left, y: 100, h: 300 });
  expect(before).toBeGreaterThan(10_000);
  await tap(page, 800, 600);
  expect(await inked(page, { ...right, y: 100, h: 300 })).toBe(before);
  expect(await inked(page, { ...left, y: 100, h: 300 })).toBe(0);

  // A cutout may travel from one panel to another.
  await choose(page, 'Mover');
  await drag(page, [900, 200], [1000, 300]);
  await drag(page, [950, 250], [400, 250]);
  await tap(page, 400, 1000);
  expect(await inked(page, { x: 350, y: 200, w: 100, h: 100 })).toBe(10_000);
});

test('the keyboard cannot start a drawing on the margin either', async ({ page }) => {
  await ready(page);
  await newWork(page, 'comic-2');
  // The keyboard pointer starts in the middle of the sheet, which is the gutter between the two panels.
  await page.getByRole('group', { name: 'Folha de desenho' }).focus();
  await page.keyboard.press('Space');
  await expect(page.locator('.hint')).toHaveText(margin);
  await page.keyboard.press('Space');
  expect(await inked(page, sheet)).toBe(0);
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Space');
  expect(await inked(page, right)).toBeGreaterThan(100);
  expect(await outside(page, right)).toBe(0);
});

test('the panels travel with «Usar como modelo» and with a .garatuja file', async ({ page }, testInfo) => {
  await ready(page);
  await newWork(page, 'comic-2');
  await fillDetails(page, { title: 'O gato e o mar' });
  await choose(page, 'Azul');
  await drag(page, [300, 300], [700, 300]);
  await (await pageOptions(page)).click();
  await page.keyboard.press('Escape');
  await saved(page);
  const source = await page.evaluate(() => window.__garatuja?.app.store.get().project.id);

  await choose(page, 'Abrir');
  const downloading = page.waitForEvent('download');
  await page.getByRole('listitem').filter({ hasText: 'O gato e o mar' }).getByRole('button', { name: 'Guardar .garatuja' }).click();
  const path = testInfo.outputPath('comic.garatuja');
  await (await downloading).saveAs(path);
  const archive = JSON.parse(await readFile(path, 'utf8'));
  expect(archive.version).toBe(2);
  expect(archive.works[0].pages[0]).toMatchObject({ panelClip: false, panels: [
    { x: 48, y: 48, w: 732, h: 1104, r: 18 }, { x: 820, y: 48, w: 732, h: 1104, r: 18 },
  ] });

  // The frames become part of the paper; the new work is confined again, whatever the source page chose.
  await page.locator(`[data-project="${source}"]`).getByRole('button', { name: 'Usar como modelo' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.evaluate(() => window.__garatuja?.app.store.get().project.id)).not.toBe(source);
  expect(await panelsOf(page)).toBe(2);
  expect(await pixel(page, 400, 300)).toEqual(blue);
  await choose(page, 'Vermelho');
  await drag(page, [300, 800], [1300, 800]);
  const red = await pixel(page, 400, 800);
  expect(red).not.toEqual(white);
  expect(await pixel(page, 1200, 800)).toEqual(white);
  await choose(page, 'Borracha');
  await drag(page, [400, 700], [400, 900]);
  expect(await pixel(page, 400, 800)).toEqual(white);

  await choose(page, 'Abrir');
  const chooser = page.waitForEvent('filechooser');
  await choose(page, 'Importar .garatuja');
  await (await chooser).setFiles(path);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const imported = await page.evaluate(() => {
    const { project } = window.__garatuja!.app.store.get();
    return { title: project.title, panels: project.pages[0].panels?.length, panelClip: project.pages[0].panelClip };
  });
  expect(imported).toEqual({ title: 'O gato e o mar', panels: 2, panelClip: false });
  await choose(page, 'Pintar');
  await drag(page, [300, 600], [1300, 600]);
  expect(await pixel(page, 1200, 600)).not.toEqual(white);
});
