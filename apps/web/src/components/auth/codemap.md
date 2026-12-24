# apps/web/src/components/auth/

## Responsibility
Sign-in and sign-up forms and the auth studio shell.

## Design
`AuthForm` calls better-auth `signIn.email` / `signUp.email`. `?redirect=` defaults to `/projects`. `?tauri=1` can deep-link a bearer token.

## Flow
Page → `AuthStudioShell` → `AuthForm` → `authClient`.

## Integration
Bearer storage is `lib/auth-client.ts`.
