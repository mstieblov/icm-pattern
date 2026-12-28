import type { APIRequestContext, Page } from '@playwright/test';

/**
 * Shared Playwright driver handle passed into every domain binding.
 * Carries `baseURL` explicitly so cookies/routes never hardcode localhost origins.
 */
export interface PlaywrightDriverHandle {
  readonly page: Page;
  readonly request: APIRequestContext;
  readonly baseURL: string;
}
