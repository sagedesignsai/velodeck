import { AppShellSidebar } from '@/components/AppShellSidebar';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AppShellSidebar>{children}</AppShellSidebar>;
}
