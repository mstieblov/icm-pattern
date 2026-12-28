import { defineFacet, slot } from '../../../../../reference/ts/playwright-facet.ts';

/**
 * Stateless UI Facet for login interactions.
 * Replaces a monolithic LoginPage class; holds zero mutable state.
 */
export const LoginFacet = defineFacet({
  name: 'LoginFacet',
  slots: {
    emailInput: slot({
      locate: (page) => page.getByLabel('Email'),
      contract: { role: 'textbox', intent: 'Account email input field', mustBeEnabled: true },
    }),
    passwordInput: slot({
      locate: (page) => page.getByLabel('Password'),
      contract: { role: 'textbox', intent: 'Account password input field', mustBeEnabled: true },
    }),
    submitButton: slot({
      locate: (page) => page.getByRole('button', { name: 'Sign in' }),
      contract: { role: 'button', intent: 'Submit login credentials', mustBeEnabled: true },
    }),
    userMenu: slot({
      locate: (page) => page.getByTestId('header-user-menu'),
      contract: { role: 'button', intent: 'Authenticated account menu' },
    }),
  },
  actions: {
    async signIn(ui, email: string, password: string) {
      await ui.emailInput.fill(email);
      await ui.passwordInput.fill(password);
      await ui.submitButton.click();
      return (await ui.userMenu.innerText()).trim();
    },
  },
});
