import type { IcmRegistry } from '../../../../../reference/ts/resolver.ts';
import type { PlaywrightDriverHandle } from '../../platform/driver.ts';
import { Authenticate, SignOut } from './auth.intents.ts';
import { LoginFacet } from './login.facet.ts';

/**
 * Self-contained domain slice registration (squads own their own folder -> zero merge conflicts).
 */
export function registerAuthDomain(registry: IcmRegistry<PlaywrightDriverHandle>): void {
  registry.register({
    id: 'auth:api-setup',
    intent: Authenticate,
    transport: 'api',
    traits: {},
    async execute(ctx, input) {
      const resp = await ctx.driver.request.post('/api/auth/login', { data: input });
      if (!resp.ok()) {
        throw new Error(`API Authenticate failed: HTTP ${resp.status()}`);
      }
      return (await resp.json()) as { userId: string; token: string };
    },
    async syncBarrier(ctx, output) {
      await ctx.driver.page.context().addCookies([
        {
          name: 'session',
          value: output.token,
          url: ctx.driver.baseURL,
          httpOnly: true,
          sameSite: 'Lax',
        },
      ]);
    },
    async compensate(ctx) {
      await ctx.driver.request.post('/api/auth/logout');
    },
  });

  registry.register({
    id: 'auth:ui-web',
    intent: Authenticate,
    transport: 'ui',
    traits: { platform: 'web' },
    async execute(ctx, input) {
      await ctx.driver.page.goto('/login');
      const userId = await LoginFacet.bind(ctx.driver.page).signIn(input.email, input.password);
      return { userId, token: 'ui-session' };
    },
  });

  registry.register({
    id: 'signout:api-setup',
    intent: SignOut,
    transport: 'api',
    traits: {},
    async execute(ctx) {
      await ctx.driver.request.post('/api/auth/logout');
      return { signedOut: true };
    },
  });
}
