'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@velodeck/ui/components/alert';
import { Button } from '@velodeck/ui/components/button';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@velodeck/ui/components/field';
import { Input } from '@velodeck/ui/components/input';
import { Spinner } from '@velodeck/ui/components/spinner';
import {
  authClient,
  buildTauriDeepLinkUrl,
  getStoredBearerToken,
} from '@/lib/auth-client';

interface AuthFormProps {
  mode: 'sign-in' | 'sign-up';
}

export function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isTauriDeepLink = searchParams.get('tauri') === '1';
  const redirectTo = searchParams.get('redirect') ?? '/projects';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const isSignUp = mode === 'sign-up';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setPending(true);

    try {
      if (isSignUp) {
        const res = await authClient.signUp.email({
          name: name.trim(),
          email: email.trim(),
          password,
        });
        if (res.error) {
          setErrorMsg(res.error.message ?? 'Could not create account.');
          return;
        }
      } else {
        const res = await authClient.signIn.email({
          email: email.trim(),
          password,
        });
        if (res.error) {
          setErrorMsg(res.error.message ?? 'Invalid email or password.');
          return;
        }
      }

      if (isTauriDeepLink) {
        const token = getStoredBearerToken();
        if (token) {
          window.location.href = buildTauriDeepLinkUrl(token);
          return;
        }
      }

      router.push(redirectTo);
      router.refresh();
    } catch (err) {
      setErrorMsg((err as Error).message || 'Authentication failed.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-studio-fg">
          {isSignUp ? 'Create your Studio Pass' : 'Sign in to VeloDeck'}
        </h1>
        <p className="mt-1.5 text-sm text-studio-muted">
          {isSignUp
            ? 'Save your grooves, unlock AI sound design, and export DAW-ready packs.'
            : 'Welcome back. Pick up your projects, stems, and DAW Flight-Decks.'}
        </p>
      </div>

      {isTauriDeepLink && (
        <Alert className="border-[#22C55E]/40 bg-[#22C55E]/10 text-studio-fg">
          <AlertDescription className="text-xs">
            Signing in for VeloDeck Desktop — your session token will hand off automatically.
          </AlertDescription>
        </Alert>
      )}

      {errorMsg && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertDescription className="text-xs">{errorMsg}</AlertDescription>
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <FieldGroup>
          {isSignUp && (
            <Field>
              <FieldLabel htmlFor="name">Producer Name</FieldLabel>
              <Input
                id="name"
                type="text"
                required
                placeholder="e.g. Kay Beats"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="border-studio-border bg-studio-card"
              />
            </Field>
          )}

          <Field>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input
              id="email"
              type="email"
              required
              placeholder="producer@studio.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="border-studio-border bg-studio-card"
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <Input
              id="password"
              type="password"
              required
              minLength={8}
              placeholder="At least 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="border-studio-border bg-studio-card"
            />
            <FieldDescription>
              Minimum 8 characters. Synced across Web, PWA, and Tauri.
            </FieldDescription>
          </Field>
        </FieldGroup>

        <Button
          type="submit"
          disabled={pending}
          className="h-10 w-full bg-[#22C55E] font-semibold text-black hover:bg-[#22C55E]/90"
        >
          {pending && <Spinner data-icon="inline-start" />}
          {isSignUp ? 'Create Studio Pass' : 'Sign In'}
        </Button>
      </form>

      <div className="text-center text-xs text-studio-muted">
        {isSignUp ? (
          <>
            Already have a Studio Pass?{' '}
            <Link href="/sign-in" className="font-semibold text-studio-fg hover:underline">
              Sign in
            </Link>
          </>
        ) : (
          <>
            New to VeloDeck?{' '}
            <Link href="/sign-up" className="font-semibold text-studio-fg hover:underline">
              Create an account
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
