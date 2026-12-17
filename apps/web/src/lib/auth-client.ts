'use client';

import { createAuthClient } from 'better-auth/react';

const BEARER_STORAGE_KEY = 'velodeck_bearer_token';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function getStoredBearerToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(BEARER_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredBearerToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.localStorage.setItem(BEARER_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(BEARER_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function getAuthHeaders(): Record<string, string> {
  const token = getStoredBearerToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export const authClient = createAuthClient({
  baseURL:
    typeof window !== 'undefined'
      ? window.location.origin
      : process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000',
  fetchOptions: {
    auth: {
      type: 'Bearer',
      token: () => getStoredBearerToken() ?? undefined,
    },
    onSuccess: (ctx) => {
      const token = ctx.response.headers.get('set-auth-token');
      if (token) {
        setStoredBearerToken(token);
      }
    },
  },
});

export function buildTauriDeepLinkUrl(token: string): string {
  return `velodeck://auth/callback?token=${encodeURIComponent(token)}`;
}
