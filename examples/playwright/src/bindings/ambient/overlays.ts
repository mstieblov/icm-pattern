import type { Page } from '@playwright/test';

/**
 * Ambient interrupt guards registered once per page via `page.addLocatorHandler()`.
 * Keeps cookie walls and promotional overlays completely out of Facets and tests.
 */
export async function registerAmbientGuards(page: Page): Promise<void> {
  const cookieAccept = page.getByRole('button', { name: /accept all cookies/i });
  await page.addLocatorHandler(cookieAccept, async () => {
    await cookieAccept.click();
  });

  const promoClose = page.getByRole('button', { name: /close promotion/i });
  await page.addLocatorHandler(promoClose, async () => {
    await promoClose.click();
  });
}
