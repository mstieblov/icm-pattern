import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  globalSetup: './src/runtime/global-setup.ts',
  fullyParallel: true,
  use: {
    baseURL: process.env.BASE_URL ?? 'http://localhost:3000',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'desktop-web',
      use: {
        ...devices['Desktop Chrome'],
        icmTraits: { platform: 'web', viewport: 'desktop' },
      },
    },
    {
      name: 'mobile-web',
      use: {
        ...devices['iPhone 15'],
        icmTraits: { platform: 'web', viewport: 'mobile' },
      },
    },
    {
      name: 'desktop-web-terms-v2',
      use: {
        ...devices['Desktop Chrome'],
        icmTraits: { platform: 'web', viewport: 'desktop', flags: ['terms_v2'] },
      },
    },
    {
      name: 'vip-express-checkout-v3',
      use: {
        ...devices['Desktop Chrome'],
        icmTraits: {
          platform: 'web',
          viewport: 'desktop',
          tier: 'vip',
          flags: ['express_checkout_v3', 'terms_v2'],
        },
      },
    },
  ],
});
