import { expect, test, type Page } from '@playwright/test';
import type { LabelObject } from '../../src/core/types';
import { addSamePage } from './add-page';

/**
 * What the Legenda panel shows and what a choice in it changes, one transition at a time.
 *
 * The rule, case by case:
 * - nothing selected: the panel shows the child's choices for the next label, and a choice changes them;
 * - a label with a shape (balloon, narrator) selected: the panel shows its kind and width, and a choice
 *   changes that label and is the child's last choice;
 * - a label without a shape (text, arrow, number) selected: the panel shows its kind; it has no width of
 *   its own, so the width kept for it is the child's last choice;
 * - being written (new, «Escrever», reopened by Desfazer or Refazer): as if selected;
 * - let go (free spot, Pronto, Desfazer of the writing, Apagar, another tool, another page): back to the
 *   child's choices, in the same step;
 * - converted: from no shape to a shape it takes the child's last width; between shapes it keeps its
 *   own; from a shape to none it loses it.
 */

async function ready(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Pintar', exact: true })).toBeVisible();
  await page.waitForFunction(() => Boolean(window.__garatuja));
}

const control = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const choose = (page: Page, name: string) => control(page, name).click();

async function tap(page: Page, x: number, y: number) {
  const box = await page.getByRole('group', { name: 'Folha de desenho' }).boundingBox();
  if (!box) throw new Error('Missing sheet');
  await page.mouse.click(box.x + box.width * x / 1600, box.y + box.height * y / 1200);
}

const kinds = {
  'Só texto': 'text', 'Legenda com seta': 'callout', 'Balão de fala': 'speech', Pensamento: 'thought', Grito: 'shout', Narrador: 'box',
} as const;
const widthNames = { normal: 'Estreito', wide: 'Largo', wider: 'Muito largo' } as const;
type Kind = keyof typeof kinds;
type Width = keyof typeof widthNames;
/** Kind and width of a label as the surface holds it. */
type Held = [Kind, Width | 'none'];

/** The labels of the page, oldest first, as [kind, width]. */
function labelsOf(page: Page) {
  return page.evaluate(() => {
    const surface = window.__garatuja!.app.surface as unknown as { labelObjects: LabelObject[] };
    return surface.labelObjects.map(label => [label.kind === 'balloon' ? label.shape ?? 'speech' : label.kind, label.width ?? 'none']);
  });
}

/**
 * The panel shows `kind` pressed and, for a kind with a shape, `width` pressed. For a kind without a
 * shape the width buttons are hidden and `width` is the one kept for a later conversion.
 */
async function expectPanel(page: Page, step: string, kind: Kind, width: Width) {
  await expect(control(page, kind), step).toHaveAttribute('aria-pressed', 'true');
  const toolbar = page.getByRole('toolbar', { name: 'Largura do balão' });
  if (kinds[kind] === 'text' || kinds[kind] === 'callout') await expect(toolbar, step).toHaveCount(0);
  else await expect(control(page, widthNames[width]), step).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.evaluate(() => window.__garatuja!.app.store.get().options.label?.width ?? 'normal'), { message: step }).toBe(width);
}

async function expectLabels(page: Page, step: string, ...held: Held[]) {
  expect(await labelsOf(page), step).toEqual(held.map(([kind, width]) => [kinds[kind], width]));
}

test('the Legenda panel follows one rule through every transition', async ({ page }) => {
  test.setTimeout(90_000);
  await ready(page);
  const field = page.getByRole('textbox', { name: 'Escreve aqui' });
  // A is a narrow speech balloon on the left, B a plain text on the right.
  const A = [400, 300] as const;
  const B = [1130, 300] as const;
  const free = [800, 1000] as const;
  /** Two taps on a label within half a second open it for writing: wait, then select it with one tap. */
  const select = async (at: readonly [number, number]) => {
    await page.waitForTimeout(600);
    await tap(page, ...at);
  };

  await choose(page, 'Legenda');
  await choose(page, 'Balão de fala');
  await tap(page, ...A);
  await page.keyboard.type('Olá');
  await choose(page, 'Pronto');
  await choose(page, 'Só texto');
  await tap(page, 1100, 300);
  await page.keyboard.type('uma nota');
  await choose(page, 'Pronto');
  await expectLabels(page, 'setup', ['Balão de fala', 'none'], ['Só texto', 'none']);

  // Nothing selected: the panel holds the child's choices.
  await choose(page, 'Narrador');
  await choose(page, 'Muito largo');
  await expectPanel(page, 'choices for the next label', 'Narrador', 'wider');

  // Select A, a label with a shape: the panel shows A.
  await select(A);
  await expectPanel(page, 'A selected', 'Balão de fala', 'normal');
  // Select B straight after A, a label without a shape: its kind, and the child's width, not A's.
  await select(B);
  await expectPanel(page, 'B selected after A', 'Só texto', 'wider');
  // Convert B from no shape to a shape: it takes the child's last width.
  await choose(page, 'Pensamento');
  await expectLabels(page, 'B becomes a thought', ['Balão de fala', 'none'], ['Pensamento', 'wider']);
  await expectPanel(page, 'B is a thought', 'Pensamento', 'wider');
  // Desfazer and Refazer change the selected label: the panel follows it.
  await choose(page, 'Desfazer');
  await expectLabels(page, 'undo the conversion', ['Balão de fala', 'none'], ['Só texto', 'none']);
  await expectPanel(page, 'after undoing the conversion', 'Só texto', 'wider');
  await choose(page, 'Refazer');
  await expectLabels(page, 'redo the conversion', ['Balão de fala', 'none'], ['Pensamento', 'wider']);
  await expectPanel(page, 'after redoing the conversion', 'Pensamento', 'wider');
  // Convert B from a shape to none: it loses its width; the child's last width is kept.
  await choose(page, 'Legenda com seta');
  await expectLabels(page, 'B becomes an arrow label', ['Balão de fala', 'none'], ['Legenda com seta', 'none']);
  await expectPanel(page, 'B is an arrow label', 'Legenda com seta', 'wider');

  // Select A straight after B, and convert it between shapes: it keeps its own width.
  await select(A);
  await expectPanel(page, 'A selected after B', 'Balão de fala', 'normal');
  await choose(page, 'Grito');
  await expectLabels(page, 'A becomes a shout', ['Grito', 'none'], ['Legenda com seta', 'none']);
  await expectPanel(page, 'A is a shout', 'Grito', 'normal');
  // A choice of width changes A and is the child's last choice.
  await choose(page, 'Largo');
  await expectLabels(page, 'A made wide', ['Grito', 'wide'], ['Legenda com seta', 'none']);
  await expectPanel(page, 'A is wide', 'Grito', 'wide');

  // Let go with a tap on a free spot: back to the child's choices, which are the last ones made.
  await tap(page, ...free);
  await expectPanel(page, 'let go on a free spot', 'Grito', 'wide');
  await expectLabels(page, 'nothing changed by letting go', ['Grito', 'wide'], ['Legenda com seta', 'none']);

  // Select B directly, with nothing selected before: the same result as after A.
  await choose(page, 'Narrador');
  await choose(page, 'Muito largo');
  await select(B);
  await expectPanel(page, 'B selected directly', 'Legenda com seta', 'wider');
  await choose(page, 'Narrador');
  await expectLabels(page, 'B becomes a narrator box', ['Grito', 'wide'], ['Narrador', 'wider']);
  await expectPanel(page, 'B is a narrator box', 'Narrador', 'wider');
  await choose(page, 'Largo');
  await expectLabels(page, 'B made wide', ['Grito', 'wide'], ['Narrador', 'wide']);
  await tap(page, ...free);
  await expectPanel(page, 'let go of B', 'Narrador', 'wide');

  // Writing: open B, add to it. Desfazer closes the writing, Refazer reopens it, Pronto ends it.
  await choose(page, 'Balão de fala');
  await choose(page, 'Estreito');
  await expectPanel(page, 'new choices', 'Balão de fala', 'normal');
  await select(B);
  await choose(page, 'Escrever');
  await expect(field).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.type(' mais');
  await expectPanel(page, 'writing B', 'Narrador', 'wide');
  await choose(page, 'Desfazer');
  await expect(field).toBeHidden();
  await expectPanel(page, 'the writing was undone', 'Balão de fala', 'normal');
  await choose(page, 'Refazer');
  await expect(field).toBeVisible();
  await expectPanel(page, 'the writing is back', 'Narrador', 'wide');
  await choose(page, 'Pronto');
  await expect(field).toBeHidden();
  await expectPanel(page, 'let go with Pronto', 'Balão de fala', 'normal');
  await expectLabels(page, 'after writing', ['Grito', 'wide'], ['Narrador', 'wide']);

  // The tap that closes a label being written opens the next one, with the child's choices.
  await select(A);
  await choose(page, 'Escrever');
  await expect(field).toBeFocused();
  await tap(page, 300, 950);
  await expect(field).toBeFocused();
  await expectPanel(page, 'a new label is being written', 'Balão de fala', 'normal');
  await page.keyboard.type('nova');
  // A choice while writing changes the new label and is the last choice.
  await choose(page, 'Pensamento');
  await choose(page, 'Muito largo');
  await choose(page, 'Pronto');
  await expectLabels(page, 'a third label', ['Grito', 'wide'], ['Narrador', 'wide'], ['Pensamento', 'wider']);
  await expectPanel(page, 'after the third label', 'Pensamento', 'wider');

  // Let go by leaving the tool and coming back.
  await select(A);
  await expectPanel(page, 'A selected again', 'Grito', 'wide');
  await choose(page, 'Pintar');
  await choose(page, 'Legenda');
  await expectPanel(page, 'back from another tool', 'Pensamento', 'wider');

  // Let go by going to another page and coming back.
  await select(B);
  await expectPanel(page, 'B selected again', 'Narrador', 'wide');
  await addSamePage(page);
  await expect(control(page, 'Página 2')).toHaveAttribute('aria-pressed', 'true');
  await expectPanel(page, 'on another page', 'Pensamento', 'wider');
  await choose(page, 'Página 1');
  await expect(control(page, 'Página 1')).toHaveAttribute('aria-pressed', 'true');
  await expectPanel(page, 'back on the first page', 'Pensamento', 'wider');
  await expectLabels(page, 'the first page', ['Grito', 'wide'], ['Narrador', 'wide'], ['Pensamento', 'wider']);

  // Let go by deleting the selected label; Desfazer brings it back without selecting it.
  await select(A);
  await expectPanel(page, 'A selected to delete', 'Grito', 'wide');
  await page.keyboard.press('Delete');
  await expectLabels(page, 'A deleted', ['Narrador', 'wide'], ['Pensamento', 'wider']);
  await expectPanel(page, 'after deleting', 'Pensamento', 'wider');
  await choose(page, 'Desfazer');
  await expect.poll(() => labelsOf(page)).toHaveLength(3);
  await expectPanel(page, 'after bringing A back', 'Pensamento', 'wider');
});
