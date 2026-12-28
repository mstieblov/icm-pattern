import { defineIntent } from '../../../../reference/ts/contracts.ts';

export interface AuthInput {
  readonly email: string;
  readonly password: string;
}

export interface AuthOutput {
  readonly userId: string;
  readonly token: string;
}

export const Authenticate = defineIntent<AuthInput, AuthOutput>({
  name: 'Authenticate',
  description: 'Signs a user in and establishes an authenticated session',
  preconditions: [],
  postconditions: ['Authenticated'],
  causalEndpointPattern: /\/api\/auth\/login/,
  inputSchema: {
    type: 'object',
    required: ['email', 'password'],
    properties: {
      email: { type: 'string' },
      password: { type: 'string' },
    },
  },
});

export const SignOut = defineIntent<Record<string, never>, { signedOut: true }>({
  name: 'SignOut',
  description: 'Ends the active user session',
  preconditions: ['Authenticated'],
  postconditions: [],
  invalidates: ['Authenticated', 'CartPopulated'],
});
