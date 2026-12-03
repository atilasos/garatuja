import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import type { LabelObject } from '../../src/core/types';
import { fillDetails } from './work-details';

async function ready(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Pintar', exact: true })).toBeVisible();
  await page.waitForFunction(() => Boolean(window.__garatuja));
}

const control = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const choose = (page: Page, name: string) => control(page, name).click();
const widths = (page: Page) => page.getByRole('toolbar', { name: 'Largura do balão' });

async function tap(page: Page, x: number, y: number) {
  const box = await page.getByRole('group', { name: 'Folha de desenho' }).boundingBox();
  if (!box) throw new Error('Missing sheet');
  await page.mouse.click(box.x + box.width * x / 1600, box.y + box.height * y / 1200);
}

/** The labels as the surface holds them (private at compile time, plain data at run time). */
function labelsOf(page: Page) {
  return page.evaluate(() => {
    const surface = window.__garatuja!.app.surface as unknown as { labelObjects: LabelObject[] };
    return structuredClone(surface.labelObjects);
  });
}

/** The outline of a label on the sheet, in page pixels. */
async function shape(page: Page, name: RegExp) {
  const sheet = await page.getByRole('group', { name: 'Folha de desenho' }).boundingBox();
  const item = await page.getByRole('button', { name }).boundingBox();
  if (!sheet || !item) throw new Error('Missing label');
  const scale = 1600 / sheet.width;
  return { x: (item.x - sheet.x) * scale, y: (item.y - sheet.y) * scale, w: item.width * scale, h: item.height * scale };
}

const question = 'E se pedíssemos uma avaliação?';

test('«Largura do balão» widens a balloon when it is made, selected or being typed, and the choice is undone and saved', async ({ page }, testInfo) => {
  await ready(page);
  await fillDetails(page, { title: 'A avaliação' });
  await choose(page, 'Legenda');
  // Only balloons and the narrator box have a width to choose.
  await expect(widths(page)).toHaveCount(0);
  for (const kind of ['Só texto', 'Número']) {
    await choose(page, kind);
    await expect(widths(page)).toHaveCount(0);
  }
  for (const kind of ['Pensamento', 'Grito', 'Narrador', 'Balão de fala']) {
    await choose(page, kind);
    await expect(widths(page).getByRole('button')).toHaveText(['Estreito', 'Largo', 'Muito largo']);
    await expect(control(page, 'Estreito')).toHaveAttribute('aria-pressed', 'true');
  }

  // The narrow default is how balloons were always drawn: the field is absent.
  await tap(page, 800, 400);
  await page.keyboard.type(question);
  await choose(page, 'Pronto');
  let labels = await labelsOf(page);
  expect(labels).toHaveLength(1);
  expect('width' in labels[0]).toBe(false);
  const item = /Balão de fala: E se pedíssemos/;
  const narrow = await shape(page, item);

  // Selected: the panel shows its width, and another choice re-wraps it around the same centre.
  await tap(page, 800, 400);
  await expect(control(page, 'Estreito')).toHaveAttribute('aria-pressed', 'true');
  await choose(page, 'Largo');
  await expect(control(page, 'Largo')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.hint')).toHaveText('Balão largo: cabem mais palavras em cada linha.');
  expect((await labelsOf(page))[0].width).toBe('wide');
  const wide = await shape(page, item);
  expect(wide.w).toBeGreaterThan(narrow.w * 1.4);
  expect(wide.h).toBeLessThan(narrow.h * .8);
  expect(Math.abs(wide.x + wide.w / 2 - narrow.x - narrow.w / 2)).toBeLessThan(3);
  expect(Math.abs(wide.y + wide.h / 2 - narrow.y - narrow.h / 2)).toBeLessThan(3);

  await choose(page, 'Desfazer');
  expect('width' in (await labelsOf(page))[0] && (await labelsOf(page))[0].width !== undefined).toBe(false);
  expect((await shape(page, item)).w).toBeCloseTo(narrow.w, 0);
  await choose(page, 'Refazer');
  expect((await labelsOf(page))[0].width).toBe('wide');

  await choose(page, 'Muito largo');
  expect((await labelsOf(page))[0].width).toBe('wider');
  const wider = await shape(page, item);
  expect(wider.w).toBeGreaterThan(wide.w * 1.2);
  // At the largest letters the balloon stops at the edges of the sheet.
  await choose(page, 'Máximo');
  const largest = await shape(page, item);
  expect(largest.x).toBeGreaterThanOrEqual(0);
  expect(largest.x + largest.w).toBeLessThanOrEqual(1600);
  await choose(page, 'Desfazer');

  // A label that stops being a balloon loses the field; back as a balloon, it takes the choice in the panel.
  await choose(page, 'Legenda com seta');
  await expect(widths(page)).toHaveCount(0);
  expect((await labelsOf(page))[0]).toMatchObject({ kind: 'callout' });
  expect((await labelsOf(page))[0].width).toBeUndefined();
  await choose(page, 'Narrador');
  await expect(control(page, 'Muito largo')).toHaveAttribute('aria-pressed', 'true');
  expect((await labelsOf(page))[0]).toMatchObject({ kind: 'balloon', shape: 'box', width: 'wider' });
  await choose(page, 'Balão de fala');
  expect((await labelsOf(page))[0]).toMatchObject({ kind: 'balloon', shape: 'speech', width: 'wider' });
  // A tap on a free spot lets go of the selected balloon; from then on the panel sets the next one.
  await tap(page, 1450, 1100);
  expect(await labelsOf(page)).toHaveLength(1);

  // A new balloon takes the choice in the panel, and the choice can change while typing.
  await choose(page, 'Largo');
  expect((await labelsOf(page))[0].width).toBe('wider');
  await tap(page, 800, 950);
  await page.keyboard.type('Boa ideia, vamos perguntar à professora.');
  await choose(page, 'Pronto');
  labels = await labelsOf(page);
  expect(labels.map(label => label.width)).toEqual(['wider', 'wide']);
  await tap(page, 250, 130);
  await page.keyboard.type('Entretanto, na sala ao lado.');
  await choose(page, 'Estreito');
  await choose(page, 'Pronto');
  labels = await labelsOf(page);
  expect(labels.map(label => label.width)).toEqual(['wider', 'wide', undefined]);
  expect('width' in labels[2] && labels[2].width !== undefined).toBe(false);

  // Saved with the page, copied with it, and carried by the file.
  await page.waitForFunction(() => window.__garatuja?.app.documents.hasUnsavedChanges === false);
  await page.reload();
  await page.waitForFunction(() => Boolean(window.__garatuja));
  expect((await labelsOf(page)).map(label => label.width)).toEqual(['wider', 'wide', undefined]);
  await choose(page, 'Organizar');
  await choose(page, 'Duplicar página');
  await expect(control(page, 'Página 2')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  expect((await labelsOf(page)).map(label => label.width)).toEqual(['wider', 'wide', undefined]);

  await page.waitForFunction(() => window.__garatuja?.app.documents.hasUnsavedChanges === false);
  await choose(page, 'Abrir');
  const downloading = page.waitForEvent('download');
  await page.getByRole('listitem').filter({ hasText: 'A avaliação' }).getByRole('button', { name: 'Guardar .garatuja' }).click();
  const path = testInfo.outputPath('balloons.garatuja');
  await (await downloading).saveAs(path);
  const archive = JSON.parse(await readFile(path, 'utf8'));
  expect(archive.version).toBe(2);
  expect(archive.works[0].pages[0].labels.map((label: LabelObject) => label.width ?? null)).toEqual(['wider', 'wide', null]);
  const chooser = page.waitForEvent('filechooser');
  await choose(page, 'Importar .garatuja');
  await (await chooser).setFiles(path);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await labelsOf(page)).map(label => label.width)).toEqual(['wider', 'wide', undefined]);
});

test('the panel follows the selected balloon through Desfazer and Refazer', async ({ page }) => {
  await ready(page);
  await choose(page, 'Legenda');
  await choose(page, 'Balão de fala');
  await tap(page, 800, 400);
  await page.keyboard.type(question);
  await choose(page, 'Pronto');
  await tap(page, 800, 400);
  await expect(control(page, 'Estreito')).toHaveAttribute('aria-pressed', 'true');
  await choose(page, 'Largo');
  expect((await labelsOf(page))[0].width).toBe('wide');

  await choose(page, 'Desfazer');
  expect((await labelsOf(page))[0].width).toBeUndefined();
  await expect(control(page, 'Estreito')).toHaveAttribute('aria-pressed', 'true');
  await expect(control(page, 'Largo')).toHaveAttribute('aria-pressed', 'false');
  // The choice can be made again straight away.
  await choose(page, 'Largo');
  expect((await labelsOf(page))[0].width).toBe('wide');
  await choose(page, 'Desfazer');
  await expect(control(page, 'Estreito')).toHaveAttribute('aria-pressed', 'true');
  await choose(page, 'Refazer');
  expect((await labelsOf(page))[0].width).toBe('wide');
  await expect(control(page, 'Largo')).toHaveAttribute('aria-pressed', 'true');

  // The same holds for the other choices of the panel: letter size and kind.
  await choose(page, 'Máximo');
  expect((await labelsOf(page))[0].size).toBe(108);
  await choose(page, 'Desfazer');
  expect((await labelsOf(page))[0].size).toBe(60);
  await expect(control(page, 'Médio')).toHaveAttribute('aria-pressed', 'true');
  await choose(page, 'Grito');
  expect((await labelsOf(page))[0].shape).toBe('shout');
  await choose(page, 'Desfazer');
  await expect(control(page, 'Balão de fala')).toHaveAttribute('aria-pressed', 'true');
  await expect(control(page, 'Largo')).toHaveAttribute('aria-pressed', 'true');
});

test('a new label takes the last choices made in the panel, not those of the last label selected', async ({ page }) => {
  await ready(page);
  const color = () => page.evaluate(() => window.__garatuja!.app.store.get().color);
  await choose(page, 'Legenda');
  await choose(page, 'Balão de fala');
  await tap(page, 800, 300);
  await page.keyboard.type(question);
  await choose(page, 'Pronto');
  const old = (await labelsOf(page))[0];
  expect(old).toMatchObject({ size: 60, font: 'Andika', shape: 'speech' });
  expect(old.width).toBeUndefined();

  // The choices for the next label: very wide, large blue handwriting in a narrator box.
  await choose(page, 'Narrador');
  await choose(page, 'Muito largo');
  await choose(page, 'Grande');
  await choose(page, 'Letra manuscrita');
  await choose(page, 'Azul');
  const chosen = await color();

  // While the old balloon is selected the panel shows its choices.
  await tap(page, 800, 300);
  await expect(control(page, 'Estreito')).toHaveAttribute('aria-pressed', 'true');
  await expect(control(page, 'Balão de fala')).toHaveAttribute('aria-pressed', 'true');
  await expect(control(page, 'Médio')).toHaveAttribute('aria-pressed', 'true');
  await expect(control(page, 'Letra de imprensa')).toHaveAttribute('aria-pressed', 'true');
  expect(await color()).toBe(old.color);

  // Letting go of it brings back the choices for the next label, and the old balloon is untouched.
  await tap(page, 1450, 1100);
  await expect(control(page, 'Muito largo')).toHaveAttribute('aria-pressed', 'true');
  await expect(control(page, 'Narrador')).toHaveAttribute('aria-pressed', 'true');
  await expect(control(page, 'Grande')).toHaveAttribute('aria-pressed', 'true');
  await expect(control(page, 'Letra manuscrita')).toHaveAttribute('aria-pressed', 'true');
  expect(await color()).toBe(chosen);
  expect((await labelsOf(page))[0]).toEqual(old);
  await tap(page, 800, 900);
  await page.keyboard.type('Entretanto, na sala ao lado.');
  await choose(page, 'Pronto');
  let labels = await labelsOf(page);
  expect(labels).toHaveLength(2);
  expect(labels[0]).toEqual(old);
  expect(labels[1]).toMatchObject({ kind: 'balloon', shape: 'box', width: 'wider', size: 80, font: 'Playwrite PT', color: chosen });

  // A choice made while a label is selected changes that label and is the last choice made:
  // the next label takes it too. (Two taps on a label within half a second open it for writing: wait.)
  await page.waitForTimeout(600);
  await tap(page, 800, 300);
  await expect(control(page, 'Estreito')).toHaveAttribute('aria-pressed', 'true');
  await choose(page, 'Largo');
  expect((await labelsOf(page))[0].width).toBe('wide');
  await tap(page, 1450, 1100);
  await expect(control(page, 'Largo')).toHaveAttribute('aria-pressed', 'true');
  await expect(control(page, 'Narrador')).toHaveAttribute('aria-pressed', 'true');
  await expect(control(page, 'Grande')).toHaveAttribute('aria-pressed', 'true');
  expect(await color()).toBe(chosen);

  // Leaving the tool with a label selected lets go of it as well.
  await page.waitForTimeout(600);
  await tap(page, 800, 300);
  await expect(control(page, 'Balão de fala')).toHaveAttribute('aria-pressed', 'true');
  await choose(page, 'Pintar');
  expect(await color()).toBe(chosen);
  await choose(page, 'Legenda');
  await expect(control(page, 'Narrador')).toHaveAttribute('aria-pressed', 'true');
  await expect(control(page, 'Largo')).toHaveAttribute('aria-pressed', 'true');
  labels = await labelsOf(page);
  expect(labels[0]).toMatchObject({ shape: 'speech', width: 'wide', size: 60, color: old.color });
});

test('however a label is let go, the very next gesture uses the choices made in the panel', async ({ page }) => {
  await ready(page);
  const color = () => page.evaluate(() => window.__garatuja!.app.store.get().color);
  /** Two taps on a label within half a second open it for writing: wait, then select it with one tap. */
  const selectOld = async () => {
    await page.waitForTimeout(600);
    await tap(page, 800, 300);
    await expect(control(page, 'Balão de fala')).toHaveAttribute('aria-pressed', 'true');
    await expect(control(page, 'Estreito')).toHaveAttribute('aria-pressed', 'true');
  };
  const expectChoices = async () => {
    for (const name of ['Narrador', 'Muito largo', 'Grande', 'Letra manuscrita']) {
      await expect(control(page, name)).toHaveAttribute('aria-pressed', 'true');
    }
    expect(await color()).toBe(chosen);
  };
  /** The label a gesture has just opened, made permanent with a few letters. */
  const finishNew = async (count: number) => {
    await page.keyboard.type('fim');
    await choose(page, 'Pronto');
    const labels = await labelsOf(page);
    expect(labels).toHaveLength(count);
    expect(labels[count - 1]).toMatchObject({ kind: 'balloon', shape: 'box', width: 'wider', size: 80, font: 'Playwrite PT', color: chosen, text: 'fim' });
    expect(labels[0]).toMatchObject({ kind: 'balloon', shape: 'speech', size: 60, font: 'Andika', color: old.color });
    expect(labels[0].width).toBeUndefined();
  };

  await choose(page, 'Legenda');
  await choose(page, 'Balão de fala');
  await tap(page, 800, 300);
  await page.keyboard.type('Olá!');
  await choose(page, 'Pronto');
  const old = (await labelsOf(page))[0];
  await choose(page, 'Narrador');
  await choose(page, 'Muito largo');
  await choose(page, 'Grande');
  await choose(page, 'Letra manuscrita');
  await choose(page, 'Azul');
  const chosen = await color();

  // Open the old balloon with «Escrever» and tap a free spot: the tap closes it and opens the next label.
  await selectOld();
  await choose(page, 'Escrever');
  await expect(page.getByRole('textbox', { name: 'Escreve aqui' })).toBeFocused();
  await tap(page, 300, 900);
  await expectChoices();
  await finishNew(2);

  // Close the old balloon with «Pronto», then tap a free spot.
  await selectOld();
  await choose(page, 'Escrever');
  await choose(page, 'Pronto');
  await expectChoices();
  await tap(page, 700, 900);
  await finishNew(3);

  // Let go of a selected balloon with a tap on a free spot, then tap again for the next label.
  await selectOld();
  await tap(page, 1500, 600);
  await expectChoices();
  await tap(page, 1100, 900);
  await finishNew(4);

  // Leave the tool with the old balloon selected and come back.
  await selectOld();
  await choose(page, 'Pintar');
  expect(await color()).toBe(chosen);
  await choose(page, 'Legenda');
  await expectChoices();
  await tap(page, 1450, 900);
  await finishNew(5);

  // Delete a selected label: the panel goes back to the choices at once.
  await page.waitForTimeout(600);
  await tap(page, 1450, 900);
  await expect(control(page, 'Narrador')).toHaveAttribute('aria-pressed', 'true');
  await choose(page, 'Estreito');
  await page.keyboard.press('Delete');
  expect(await labelsOf(page)).toHaveLength(4);
  await expect(control(page, 'Estreito')).toHaveAttribute('aria-pressed', 'true');
  await choose(page, 'Muito largo');
  expect((await labelsOf(page)).map(label => label.width)).toEqual([undefined, 'wider', 'wider', 'wider']);
});

test('a wide balloon whose long tail bulges off the sheet comes back whole from a .garatuja file', async ({ page }, testInfo) => {
  await ready(page);
  await fillDetails(page, { title: 'A cauda' });
  /** Painted pixels of the label layer in its top rows: a tail cut by the edge of the sheet leaves ink there. */
  const topInk = () => page.evaluate(() => {
    const data = window.__garatuja!.app.surface.labels.getImageData(0, 0, 1600, 2).data;
    let count = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]) count++;
    return count;
  });
  await choose(page, 'Legenda');
  await choose(page, 'Balão de fala');
  await choose(page, 'Largo');
  // Drag from what the balloon points at, in the top-left corner, to where its text goes.
  const sheet = await page.getByRole('group', { name: 'Folha de desenho' }).boundingBox();
  if (!sheet) throw new Error('Missing sheet');
  const at = (x: number, y: number) => [sheet.x + sheet.width * x / 1600, sheet.y + sheet.height * y / 1200] as const;
  await page.mouse.move(...at(20, 20));
  await page.mouse.down();
  await page.mouse.move(...at(1450, 80), { steps: 8 });
  await page.mouse.up();
  await page.keyboard.type('Olá');
  await choose(page, 'Pronto');
  const made = (await labelsOf(page))[0];
  expect(made).toMatchObject({ shape: 'speech', width: 'wide', text: 'Olá' });
  // In the editor the edge of this long tail swings above the sheet.
  expect(await topInk()).toBeGreaterThan(0);

  await page.waitForFunction(() => window.__garatuja?.app.documents.hasUnsavedChanges === false);
  await choose(page, 'Abrir');
  const downloading = page.waitForEvent('download');
  await page.getByRole('listitem').filter({ hasText: 'A cauda' }).getByRole('button', { name: 'Guardar .garatuja' }).click();
  const path = testInfo.outputPath('tail.garatuja');
  await (await downloading).saveAs(path);
  const chooser = page.waitForEvent('filechooser');
  await choose(page, 'Importar .garatuja');
  await (await chooser).setFiles(path);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const imported = (await labelsOf(page))[0];
  expect(imported).toMatchObject({ shape: 'speech', width: 'wide', text: 'Olá' });
  expect(await topInk()).toBe(0);
  // Balloon and tail moved down together, by no more than the bulge.
  const down = imported.y - made.y;
  expect(down).toBeGreaterThan(20);
  expect(down).toBeLessThan(90);
  expect((imported.target?.y ?? 0) - (made.target?.y ?? 0)).toBe(down);
  expect(imported.x).toBe(made.x);
});

test('while a label is being written the panel shows its choices, also when Desfazer and Refazer close and reopen it', async ({ page }) => {
  await ready(page);
  const field = page.getByRole('textbox', { name: 'Escreve aqui' });
  const expectPressed = async (...names: string[]) => {
    for (const name of names) await expect(control(page, name)).toHaveAttribute('aria-pressed', 'true');
  };
  await choose(page, 'Legenda');
  await choose(page, 'Balão de fala');
  await tap(page, 800, 300);
  await page.keyboard.type('Olá!');
  await choose(page, 'Pronto');
  // The choices for the next label.
  await choose(page, 'Narrador');
  await choose(page, 'Muito largo');

  // Open the old balloon and add to its text: the panel shows the balloon.
  await page.waitForTimeout(600);
  await tap(page, 800, 300);
  await choose(page, 'Escrever');
  await expect(field).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.type(' mundo');
  await expectPressed('Balão de fala', 'Estreito');

  // Desfazer closes the writing: the panel goes back to the choices for the next label.
  await choose(page, 'Desfazer');
  await expect(field).toBeHidden();
  await expectPressed('Narrador', 'Muito largo');
  expect((await labelsOf(page))[0]).toMatchObject({ shape: 'speech', text: 'Olá!' });

  // Refazer reopens it: the panel shows the balloon again, so its choices can be changed.
  await choose(page, 'Refazer');
  await expect(field).toBeVisible();
  await expect(field).toHaveValue('Olá! mundo');
  await expectPressed('Balão de fala', 'Estreito');
  await choose(page, 'Narrador');
  await choose(page, 'Largo');
  await choose(page, 'Pronto');
  await expect(field).toBeHidden();
  let labels = await labelsOf(page);
  expect(labels).toHaveLength(1);
  expect(labels[0]).toMatchObject({ kind: 'balloon', shape: 'box', width: 'wide', text: 'Olá! mundo' });
  // Both were choices made in the panel: they are the last ones, for the next label too.
  await expectPressed('Narrador', 'Largo');

  // The same when the writing was cancelled: Desfazer brings it back with its own choices.
  await choose(page, 'Grito');
  await choose(page, 'Muito largo');
  await page.waitForTimeout(600);
  await tap(page, 800, 300);
  await expectPressed('Narrador', 'Largo');
  await choose(page, 'Escrever');
  await expect(field).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.type(' inteiro');
  await page.keyboard.press('Escape');
  await expect(field).toBeHidden();
  await expectPressed('Grito', 'Muito largo');
  await choose(page, 'Desfazer');
  await expect(field).toBeVisible();
  await expect(field).toHaveValue('Olá! mundo inteiro');
  await expectPressed('Narrador', 'Largo');
  await choose(page, 'Refazer');
  await expect(field).toBeHidden();
  await expectPressed('Grito', 'Muito largo');
  expect((await labelsOf(page))[0]).toMatchObject({ shape: 'box', width: 'wide', text: 'Olá! mundo' });

  // A new label too: it comes back with the choices it was made with, not with the ones chosen since.
  await tap(page, 800, 900);
  await expect(field).toBeFocused();
  await page.keyboard.type('Ai!');
  await choose(page, 'Desfazer');
  await expect(field).toBeHidden();
  await choose(page, 'Pensamento');
  await choose(page, 'Estreito');
  await choose(page, 'Refazer');
  await expect(field).toBeVisible();
  await expect(field).toHaveValue('Ai!');
  await expectPressed('Grito', 'Muito largo');
  await choose(page, 'Pronto');
  labels = await labelsOf(page);
  expect(labels).toHaveLength(2);
  expect(labels[1]).toMatchObject({ kind: 'balloon', shape: 'shout', width: 'wider', text: 'Ai!' });
  await expectPressed('Pensamento', 'Estreito');
});
