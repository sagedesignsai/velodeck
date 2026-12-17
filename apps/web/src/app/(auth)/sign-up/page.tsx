import { Suspense } from 'react';
import { AuthStudioShell } from '@/components/auth/AuthStudioShell';
import { AuthForm } from '@/components/auth/AuthForm';

export default function SignUpPage() {
  return (
    <AuthStudioShell>
      <Suspense fallback={null}>
        <AuthForm mode="sign-up" />
      </Suspense>
    </AuthStudioShell>
  );
}
