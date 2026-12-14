import { expect, test, type Page } from '@playwright/test';
import { addSamePage } from './add-page';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const choose = (page: Page, name: string) => button(page, name).click();
const field = (page: Page) => page.getByRole('textbox', { name: 'Escreve aqui' });

async function start(page: Page, model?: string) {
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.__garatuja));
  await page.evaluate(() => document.fonts.ready);
  if (!model) return;
  await choose(page, 'Novo');
  await page.locator(`[data-starter="${model}"]`).click();
  await choose(page, 'Começar');
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function tap(page: Page, x: number, y: number) {
  const box = (await page.locator('.sheet').boundingBox())!;
  await page.mouse.click(box.x + x / 1600 * box.width, box.y + y / 1200 * box.height);
}

const saved = (page: Page) => page.evaluate(() => {
  const app = window.__garatuja!.app;
  return app.documents.snapshot().pages.find(item => item.id === app.documents.page.id)!.labels;
});

test('both ends of a cover title box open the same centred title, and the author has a separate line', async ({ page }, info) => {
  await start(page, 'book-cover');
  await expect(button(page, 'Texto')).toHaveAttribute('aria-pressed', 'true');
  await tap(page, 263, 172);
  await expect(field(page)).toBeFocused();
  await field(page).fill('O jardim da avó');
  await expect(field(page)).toHaveCSS('text-align', 'center');
  await page.screenshot({ path: info.outputPath('title.png') });
  await choose(page, 'Pousar');
  const [title] = await saved(page);
  expect(title.writing?.centered).toBe(true);
  const titleInk = await page.evaluate(() => {
    const data = window.__garatuja!.app.surface.labels.getImageData(0, 0, 1600, 300).data;
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] === 0) continue;
      xs.push(Math.floor(i / 4) % 1600);
      ys.push(Math.floor(i / 6400));
    }
    return { center: (Math.min(...xs) + Math.max(...xs)) / 2, top: Math.min(...ys), bottom: Math.max(...ys) };
  });
  expect(Math.abs(titleInk.center - 800)).toBeLessThan(8);
  expect(titleInk.top).toBeGreaterThan(100);
  expect(titleInk.bottom).toBeLessThan(270);
  await tap(page, 1320, 220);
  await expect(field(page)).toHaveValue(title.text);
  await field(page).fill('O jardim da Joana');
  await choose(page, 'Pousar');
  await tap(page, 1050, 1080);
  await field(page).fill('Inês');
  await choose(page, 'Pousar');
  const blocks = await saved(page);
  expect(blocks).toHaveLength(2);
  expect(blocks[0]).toMatchObject({ id: title.id, y: title.y, text: 'O jardim da Joana' });
  expect(blocks[1]).toMatchObject({ text: 'Inês', writing: { centered: true } });
  await page.screenshot({ path: info.outputPath('cover.png') });
});

test('ruled writing, including a pending edit, survives same-paper pages, export and import', async ({ page }, info) => {
  await start(page, 'notebook');
  await tap(page, 1120, 194);
  await field(page).fill('Na escola\nAprendemos juntos');
  await choose(page, 'Pousar');
  const [first] = await saved(page);
  expect(first.writing?.spacing).toBe(94);
  expect(first.x).toBeLessThan(210);
  await addSamePage(page);
  await expect(button(page, 'Página 2')).toHaveAttribute('aria-pressed', 'true');
  await tap(page, 430, 382);
  await field(page).fill('Até amanhã!');
  await choose(page, 'Exportar');
  const dialog = page.getByRole('dialog', { name: 'Exportar' });
  await expect(dialog).toBeVisible();
  await page.screenshot({ path: info.outputPath('export.png') });
  const download = page.waitForEvent('download');
  await choose(page, 'Guardar .garatuja');
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.garatuja$/);
  await choose(page, 'Abrir');
  const input = page.waitForEvent('filechooser');
  await choose(page, 'Importar .garatuja');
  await (await input).setFiles(await file.path());
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await saved(page))[0]).toMatchObject({ text: first.text, writing: first.writing });
  await choose(page, 'Página 2');
  await expect(button(page, 'Página 2')).toHaveAttribute('aria-pressed', 'true');
  const [second] = await saved(page);
  expect(second).toMatchObject({ text: 'Até amanhã!', x: first.x, y: first.y + 188 });
  await tap(page, 1300, 382);
  await expect(field(page)).toHaveValue(second.text);
});

test('moving and correcting free text preserves the drawing, undo and keyboard movement', async ({ page }) => {
  await start(page);
  await tap(page, 300, 240);
  await choose(page, 'Texto');
  await tap(page, 270, 240);
  await field(page).fill('maçã');
  await choose(page, 'Mover texto');
  await expect(field(page)).toBeHidden();
  const [original] = await saved(page);
  const item = button(page, 'Texto: maçã');
  const box = (await item.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 220, box.y + 145, { steps: 6 });
  await page.mouse.up();
  const [moved] = await saved(page);
  expect(moved.x).toBeGreaterThan(original.x + 150);
  expect(moved.y).toBeGreaterThan(original.y + 100);
  expect(await page.evaluate(() => window.__garatuja!.pixel(300, 240))).toEqual([41, 42, 51, 255]);
  await choose(page, 'Desfazer');
  expect(await saved(page)).toEqual([original]);
  await choose(page, 'Refazer');
  expect(await saved(page)).toEqual([moved]);
  await item.focus();
  await page.keyboard.press('ArrowDown');
  expect((await saved(page))[0].y).toBe(moved.y + 20);
  await page.keyboard.press('Enter');
  await expect(field(page)).toHaveValue('maçã');
  await field(page).fill('pera');
  await choose(page, 'Pousar');
  await page.reload();
  await expect(button(page, 'Texto: pera')).toBeVisible();
  await tap(page, moved.x + 22, moved.y + 50);
  await expect(field(page)).toHaveValue('pera');
  await choose(page, 'Apagar texto');
  expect(await saved(page)).toEqual([]);
  await choose(page, 'Desfazer');
  expect((await saved(page))[0].text).toBe('pera');
});

test('template filters show the writable models and a short word fits inside a cycle shape', async ({ page }, info) => {
  await start(page);
  await choose(page, 'Novo');
  await choose(page, 'Com espaço para escrever');
  await expect(page.locator('[data-starter="comic-2"]')).toBeHidden();
  await expect(page.locator('[data-starter="ideas"]')).toBeVisible();
  await expect(page.locator('[data-starter="book-cover"]')).toBeVisible();
  await page.screenshot({ path: info.outputPath('writable.png') });
  await choose(page, 'Ciclo');
  await choose(page, 'Começar');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await choose(page, 'Texto');
  await tap(page, 715, 210);
  await field(page).fill('semente');
  await choose(page, 'Pousar');
  const [block] = await saved(page);
  expect(block.writing?.centered).toBe(true);
  expect(block.size).toBeLessThan(84);
  const item = (await button(page, 'Texto: semente').boundingBox())!;
  const sheet = (await page.locator('.sheet').boundingBox())!;
  expect(Math.abs(item.x + item.width / 2 - sheet.x - sheet.width / 2)).toBeLessThan(1);
  expect(Math.abs(item.y + item.height / 2 - sheet.y - sheet.height * 235 / 1200)).toBeLessThan(1);
});

test('the stamp search finds names without accents and the new categories draw offline', async ({ page, context }, info) => {
  await start(page);
  await context.setOffline(true);
  await choose(page, 'Carimbo');
  await choose(page, 'Categorias');
  const search = page.getByRole('searchbox', { name: 'Procurar carimbo' });
  await search.fill('estrelicia');
  await choose(page, 'Estrelícia');
  await expect(button(page, 'Estrelícia')).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: info.outputPath('island.png') });
  for (const [i, name] of ['Na ilha', 'Fundo do mar', 'Matemática'].entries()) {
    await choose(page, 'Categorias');
    await choose(page, name);
    const tiles = page.locator('.stamp-gallery .stamp-tile');
    await expect.poll(() => tiles.evaluateAll(items => items.length > 0 && items.every(item => {
      const canvas = item.querySelector('canvas')!;
      return canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data.some(value => value > 0);
    }))).toBe(true);
    await page.screenshot({ path: info.outputPath('stamps-' + i + '.png') });
    await tap(page, 300 + 350 * i, 450);
    expect(await page.evaluate(() => window.__garatuja!.app.surface.canUndo)).toBe(true);
  }
});

test('writing above an occupied row protects it, and clicking a continuation reopens the paragraph', async ({ page }) => {
  await start(page, 'notebook');
  await tap(page, 600, 288);
  await field(page).fill('Terceira');
  await choose(page, 'Pousar');
  await tap(page, 1280, 100);
  await field(page).fill('Primeira\nSegunda\nNão cabe');
  await choose(page, 'Pousar');
  await expect(page.locator('.label-fit-warning')).toContainText('Não cabe');
  await field(page).fill('Primeira\nSegunda');
  await choose(page, 'Pousar');
  await tap(page, 1460, 194);
  await expect(field(page)).toHaveValue('Primeira\nSegunda');
  await choose(page, 'Cancelar');
  expect((await saved(page)).map(label => label.text)).toEqual(['Terceira', 'Primeira\nSegunda']);
});

test('correcting a moved title keeps the new centre and the optional outline', async ({ page }) => {
  await start(page, 'book-cover');
  await tap(page, 1330, 189);
  await field(page).fill('O barco');
  await choose(page, 'Contorno das letras');
  await choose(page, 'Pousar');
  await choose(page, 'Mover texto');
  const item = button(page, 'Texto: O barco');
  const original = (await item.boundingBox())!;
  const x = original.x + original.width / 2;
  const y = original.y + original.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 90, y + 100, { steps: 6 });
  await page.mouse.up();
  const [moved] = await saved(page);
  expect(moved.writing?.anchor).toBeUndefined();
  expect(moved.writing?.outline).toBe(true);
  await choose(page, 'Mover texto');
  await page.mouse.click(x - 90, y + 100);
  await expect(field(page)).toHaveValue('O barco');
  await expect(button(page, 'Contorno das letras')).toHaveAttribute('aria-pressed', 'true');
  await field(page).fill('A caravela');
  await choose(page, 'Pousar');
  const box = (await button(page, 'Texto: A caravela').boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - (x - 90))).toBeLessThan(2);
  expect(Math.abs(box.y + box.height / 2 - (y + 100))).toBeLessThan(2);
  await tap(page, 270, 192);
  await expect(field(page)).toHaveValue('');
});

test('a small screen allows a long heading to become free text without retyping', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page, 'book-cover');
  await tap(page, 1315, 193);
  const title = 'O jardim\nda nossa escola';
  await field(page).fill(title);
  await expect(page.locator('.label-fit-warning')).toBeVisible();
  await page.screenshot({ path: info.outputPath('mobile-title.png') });
  await choose(page, 'Texto livre');
  await expect(field(page)).toHaveValue(title);
  await choose(page, 'Pousar');
  const [placed] = await saved(page);
  expect(placed.text).toBe(title);
  expect(placed.writing?.anchor).toBeUndefined();
  await choose(page, 'Exportar');
  await expect(button(page, 'Guardar .garatuja')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
