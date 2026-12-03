import { expect, type Page } from '@playwright/test';

/** «Adicionar» opens «Página nova»; «Igual a esta» adds a page with the paper of the page in view. */
export async function addSamePage(page: Page) {
  await page.getByRole('button', { name: 'Adicionar página', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Página nova' });
  await dialog.getByRole('button', { name: 'Igual a esta', exact: true }).click();
  await expect(dialog).toHaveCount(0);
}
