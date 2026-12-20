import { cookies } from 'next/headers';
import { AppShell } from '@/components/app-shell/AppShell';

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const sidebarCookie = cookieStore.get('sidebar_state')?.value;
  const defaultOpen = sidebarCookie !== 'false';

  return <AppShell defaultOpen={defaultOpen}>{children}</AppShell>;
}
