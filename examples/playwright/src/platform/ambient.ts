import type { Page } from '@playwright/test';

/**
 * Ambient interrupt guards registered once per page via `page.addLocatorHandler()`.
 * Keeps cookie walls, promo overlays, and session notices completely out of Facets and tests.
 */
export async function registerAmbientGuards(page: Page): Promise<void> {
  const cookieAccept = page.getByTestId('consent-accept-all');
  await page.addLocatorHandler(cookieAccept, async () => {
    await cookieAccept.click();
  });

  const promoClose = page.getByTestId('promo-drawer-dismiss');
  await page.addLocatorHandler(promoClose, async () => {
    await promoClose.click();
  });
}
