import { readFile, writeFile } from 'node:fs/promises';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { fillDetails } from './work-details';

// «Banda desenhada: 3 tiras»: three panels of 1504 × 341, at y 48, 429 and 811.
const strips = [48, 429, 811].map(y => ({ x: 48, y, w: 1504, h: 341 }));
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

/** Painted pixels of a page rectangle and the rows they span. */
const ink = (page: Page, area: Area) => page.evaluate(({ x, y, w, h }) => {
  const { ctx, labels } = window.__garatuja!.app.surface;
  const data = ctx.getImageData(x, y, w, h).data;
  const writing = labels.getImageData(x, y, w, h).data;
  let count = 0;
  let top = -1;
  let bottom = -1;
  for (let i = 0; i < data.length; i += 4) {
    if (!writing[i + 3] && data[i] === 255 && data[i + 1] === 255 && data[i + 2] === 255) continue;
    count++;
    const row = y + Math.floor(i / 4 / w);
    if (top < 0) top = row;
    bottom = row;
  }
  return { count, top, bottom };
}, area);

/** How many overlay pixels are painted: the transient layer for cursors and previews. */
const overlayInk = (page: Page) => page.evaluate(() => {
  const data = window.__garatuja!.app.surface.overlay.getImageData(0, 0, 1600, 1200).data;
  let count = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i]) count++;
  return count;
});

async function sheetPoint(page: Page, x: number, y: number) {
  const box = await page.getByRole('group', { name: 'Folha de desenho' }).boundingBox();
  if (!box) throw new Error('Missing sheet');
  return { x: box.x + box.width * x / 1600, y: box.y + box.height * y / 1200 };
}

async function tap(page: Page, x: number, y: number) {
  const point = await sheetPoint(page, x, y);
  await page.mouse.click(point.x, point.y);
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

async function newWork(page: Page, model: string) {
  await choose(page, 'Novo');
  const dialog = page.getByRole('dialog', { name: 'Novo trabalho' });
  await dialog.locator(`[data-starter="${model}"]`).click();
  await dialog.getByRole('button', { name: 'Começar' }).click();
  await expect(dialog).toHaveCount(0);
}

test('Texto never drops lines: a block too tall for its panel stays open, and a block that fits moves up into it', async ({ page }) => {
  await ready(page);
  await newWork(page, 'comic-strips-3');
  await choose(page, 'Texto');
  await tap(page, 800, 600);
  const field = page.getByRole('textbox', { name: 'Escreve aqui' });
  await expect(field).toBeFocused();
  for (const [index, word] of ['um', 'dois', 'três', 'quatro', 'cinco'].entries()) {
    if (index) await page.keyboard.press('Enter');
    await page.keyboard.type(word);
  }
  // Five lines of the default size are taller than a strip: nothing lands and the child is told.
  const warning = page.locator('.label-fit-warning');
  await expect(warning).toBeVisible();
  await expect(warning).toHaveText('Não cabe na vinheta. Escolhe uma letra mais pequena.');
  await choose(page, 'Pousar');
  await expect(field).toBeVisible();
  await expect(field).toHaveValue('um\ndois\ntrês\nquatro\ncinco');
  await expect(page.locator('.hint')).toHaveText('Não cabe na vinheta. Escolhe uma letra mais pequena.');
  expect((await ink(page, sheet)).count).toBe(0);

  // With smaller letters the five lines fit, and all five are painted inside the strip.
  await choose(page, 'Mínimo');
  await expect(warning).toBeHidden();
  await choose(page, 'Pousar');
  await expect(field).toBeHidden();
  const landed = await ink(page, sheet);
  expect(landed.count).toBeGreaterThan(1000);
  expect(landed.top).toBeGreaterThanOrEqual(strips[1].y);
  expect(landed.bottom).toBeLessThan(strips[1].y + strips[1].h);
  // Five lines of 40 px letters span more than four line heights.
  expect(landed.bottom - landed.top).toBeGreaterThan(200);

  // A text started at the bottom of a panel moves up as it grows, instead of being cut by the frame.
  await tap(page, 300, 1140);
  await expect(field).toBeFocused();
  await page.keyboard.type('seis');
  await page.keyboard.press('Enter');
  await page.keyboard.type('sete');
  await page.keyboard.press('Enter');
  await page.keyboard.type('oito');
  await choose(page, 'Pousar');
  await expect(field).toBeHidden();
  const last = await ink(page, strips[2]);
  expect(last.bottom - last.top).toBeGreaterThan(100);
  expect((await ink(page, sheet)).count).toBe(landed.count + last.count);
});

test('a cancelled text comes back to the panel it was started in, whatever the letter size became', async ({ page }) => {
  await ready(page);
  await newWork(page, 'comic-strips-3');
  await choose(page, 'Texto');
  await choose(page, 'Mínimo');
  await tap(page, 400, 375);
  const field = page.getByRole('textbox', { name: 'Escreve aqui' });
  await expect(field).toBeFocused();
  await page.keyboard.type('ab');
  await choose(page, 'Máximo');
  await choose(page, 'Cancelar');
  await expect(field).toBeHidden();
  await choose(page, 'Desfazer');
  await expect(field).toBeVisible();
  await expect(field).toHaveValue('ab');
  const draft = await page.evaluate(() => {
    const app = window.__garatuja!.app;
    app.input.flushPending();
    return app.documents.page.writingDraft;
  });
  expect(draft).toBeUndefined();
  expect((await ink(page, strips[0])).count).toBeGreaterThan(500);
  expect((await ink(page, strips[1])).count).toBe(0);
});

test('a brush that reads the drawing gives the same result however the browser groups the pointer samples', async ({ page }) => {
  await ready(page);
  await newWork(page, 'comic-2');
  await choose(page, 'Azul');
  await choose(page, 'Máximo');
  await drag(page, [500, 600], [760, 600]);
  await choose(page, 'Magia');
  await choose(page, 'Esborratar');
  await choose(page, 'Máximo');
  const start = await sheetPoint(page, 700, 600);
  await page.mouse.move(start.x, start.y);

  /** One smudge that leaves the panel and comes back, as one grouped event or as separate ones. */
  const smudge = (grouped: boolean) => page.evaluate(({ grouped }) => {
    const surface = window.__garatuja!.app.surface;
    const element = surface.element;
    const box = element.getBoundingClientRect();
    const event = (type: string, [x, y]: number[], more: PointerEventInit = {}) => new PointerEvent(type, {
      pointerId: 1, pointerType: 'mouse', isPrimary: true, bubbles: true, cancelable: true, button: type === 'pointermove' ? -1 : 0,
      buttons: type === 'pointerup' ? 0 : 1, pressure: type === 'pointerup' ? 0 : .5,
      clientX: box.left + x * box.width / 1600, clientY: box.top + y * box.height / 1200, ...more,
    });
    const path = [[900, 600], [700, 600], [600, 600]];
    element.dispatchEvent(event('pointerdown', [700, 600]));
    if (grouped) {
      element.dispatchEvent(event('pointermove', path[path.length - 1], { coalescedEvents: path.map(point => event('pointermove', point)) }));
    } else {
      for (const point of path) element.dispatchEvent(event('pointermove', point));
    }
    element.dispatchEvent(event('pointerup', path[path.length - 1]));
    const data = surface.ctx.getImageData(0, 0, 1600, 1200).data;
    let hash = 2166136261;
    for (let i = 0; i < data.length; i++) hash = Math.imul(hash ^ data[i], 16777619);
    return hash >>> 0;
  }, { grouped });

  const before = await page.evaluate(() => window.__garatuja!.pixel(700, 600));
  const separate = await smudge(false);
  await choose(page, 'Desfazer');
  expect(await page.evaluate(() => window.__garatuja!.pixel(700, 600))).toEqual(before);
  const grouped = await smudge(true);
  expect(grouped).toBe(separate);
  // The smudge did change the panel, and nothing outside it.
  await choose(page, 'Desfazer');
  const clean = await ink(page, sheet);
  await choose(page, 'Refazer');
  expect((await ink(page, sheet)).count).not.toBe(clean.count);
  expect((await ink(page, { x: 780, y: 0, w: 820, h: 1200 })).count).toBe(0);
});

test('on the margin no tool shows a preview of a mark the tap would refuse', async ({ page }) => {
  await ready(page);
  await newWork(page, 'comic-strips-3');
  await choose(page, 'Carimbo');
  const inside = await sheetPoint(page, 800, 600);
  await expect(async () => {
    await page.mouse.move(inside.x + 1, inside.y);
    await page.mouse.move(inside.x, inside.y);
    expect(await overlayInk(page)).toBeGreaterThan(1000);
  }).toPass();
  const between = await sheetPoint(page, 800, 409);
  await page.mouse.move(between.x, between.y);
  expect(await overlayInk(page)).toBe(0);
  await page.mouse.move(inside.x, inside.y);
  expect(await overlayInk(page)).toBeGreaterThan(1000);

  // The keyboard pointer starts at the centre of the sheet; nine steps up is between two strips.
  await page.mouse.move(2, 2);
  await page.getByRole('group', { name: 'Folha de desenho' }).focus();
  await page.keyboard.press('ArrowUp');
  expect(await overlayInk(page)).toBeGreaterThan(1000);
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowUp');
  expect(await overlayInk(page)).toBe(0);
  await page.keyboard.press('Space');
  await expect(page.locator('.hint')).toHaveText(margin);
  expect(await overlayInk(page)).toBe(0);
  expect((await ink(page, sheet)).count).toBe(0);

  await choose(page, 'Pintar');
  await page.mouse.move(inside.x, inside.y);
  expect(await overlayInk(page)).toBeGreaterThan(0);
  await page.mouse.move(between.x, between.y);
  expect(await overlayInk(page)).toBe(0);
});

/** Open a one-panel comic whose panel was replaced in the file, as an imported work may carry any panel. */
async function importWithPanel(page: Page, testInfo: TestInfo, name: string, panel: Area & { r: number }) {
  await newWork(page, 'comic-1');
  await fillDetails(page, { title: name });
  await page.waitForFunction(() => window.__garatuja?.app.documents.hasUnsavedChanges === false);
  await choose(page, 'Abrir');
  const downloading = page.waitForEvent('download');
  await page.getByRole('listitem').filter({ hasText: name }).getByRole('button', { name: 'Guardar .garatuja' }).click();
  const path = testInfo.outputPath(name + '.garatuja');
  await (await downloading).saveAs(path);
  const archive = JSON.parse(await readFile(path, 'utf8'));
  archive.works[0].pages[0].panels = [panel];
  await writeFile(path, JSON.stringify(archive));
  const chooser = page.waitForEvent('filechooser');
  await choose(page, 'Importar .garatuja');
  await (await chooser).setFiles(path);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  return page.evaluate(() => window.__garatuja!.app.documents.page.panels);
}

test('Texto never loses ink to the frame: round corners are tamed and a glyph that reaches out of its line moves in', async ({ page }, testInfo) => {
  await ready(page);
  const field = page.getByRole('textbox', { name: 'Escreve aqui' });
  const write = async (x: number, y: number, text: string) => {
    await tap(page, x, y);
    await expect(field).toBeFocused();
    await page.keyboard.type(text);
    await choose(page, 'Pousar');
    await expect(field).toBeHidden();
    return (await ink(page, sheet)).count;
  };

  // In a square panel the word fits near the top and in the middle.
  expect(await importWithPanel(page, testInfo, 'quadrada', { x: 100, y: 100, w: 600, h: 600, r: 0 }))
    .toEqual([{ x: 100, y: 100, w: 600, h: 600, r: 0 }]);
  await choose(page, 'Texto');
  await choose(page, 'Mínimo');
  const top = await write(370, 190, 'MMMMMMMM');
  expect(top).toBeGreaterThan(1000);
  await choose(page, 'Desfazer');
  expect(await write(300, 400, 'MMMMMMMM')).toBe(top);

  // A file may ask for a circle: the corners are reduced to 48 px, and the same word is painted whole.
  expect(await importWithPanel(page, testInfo, 'redonda', { x: 100, y: 100, w: 600, h: 600, r: 300 }))
    .toEqual([{ x: 100, y: 100, w: 600, h: 600, r: 48 }]);
  await choose(page, 'Texto');
  expect(await write(370, 190, 'MMMMMMMM')).toBe(top);
  await choose(page, 'Desfazer');

  // The tail of a handwritten j reaches left of its line box. Started next to the frame, it is
  // painted with as much ink as in the middle of the panel.
  await choose(page, 'Letra manuscrita');
  await choose(page, 'Grande');
  await page.waitForFunction(() => document.fonts.check('116px "Playwrite PT"'));
  const middle = await write(400, 391, 'j');
  expect(middle).toBeGreaterThan(500);
  await choose(page, 'Desfazer');
  expect(await write(130, 391, 'j')).toBe(middle);
  await choose(page, 'Desfazer');
  // The same at the bottom and at the right of the panel.
  expect(await write(400, 690, 'j')).toBe(middle);
  await choose(page, 'Desfazer');
  expect(await write(690, 391, 'j')).toBe(middle);
});

test('a text draft that belongs to no panel lands inside the nearest one, never on the margin', async ({ page }) => {
  await ready(page);
  await newWork(page, 'comic-2');
  // A draft kept from before the page confined drawing, or written by another device: its block starts in the gutter.
  await page.evaluate(() => window.__garatuja!.app.documents.setWritingDraft(
    { x: 790, y: 500, text: 'gato', font: 'Andika', size: 84, color: '#497dbb' }));
  await choose(page, 'Texto');
  const field = page.getByRole('textbox', { name: 'Escreve aqui' });
  await expect(field).toBeVisible();
  await expect(field).toHaveValue('gato');
  await choose(page, 'Pousar');
  await expect(field).toBeHidden();
  const all = (await ink(page, sheet)).count;
  expect(all).toBeGreaterThan(500);
  const left = (await ink(page, { x: 48, y: 48, w: 732, h: 1104 })).count;
  const right = (await ink(page, { x: 820, y: 48, w: 732, h: 1104 })).count;
  expect([left, right].sort((a, b) => a - b)).toEqual([0, all]);
});
