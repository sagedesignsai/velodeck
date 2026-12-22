import { AsyncLocalStorage } from 'node:async_hooks';

export interface AuthRequestErrorState {
  databaseError?: unknown;
}

export const authRequestErrorStore = new AsyncLocalStorage<AuthRequestErrorState>();
