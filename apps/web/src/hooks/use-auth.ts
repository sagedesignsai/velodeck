'use client';

import { useRouter } from 'next/navigation';
import {
  authClient,
  isTauriRuntime,
  setStoredBearerToken,
} from '@/lib/auth-client';

export function useAuth() {
  const router = useRouter();
  const { data, isPending, error, refetch } = authClient.useSession();

  const user = data?.user ?? null;
  const session = data?.session ?? null;

  async function signOut() {
    await authClient.signOut();
    setStoredBearerToken(null);
    await refetch();
    router.refresh();
  }

  return {
    user,
    session,
    isAuthenticated: Boolean(user),
    isPending,
    error,
    isTauri: isTauriRuntime(),
    refetch,
    signOut,
  };
}
