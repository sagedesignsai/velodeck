'use client';

import { SidebarInset, SidebarProvider } from '@velodeck/ui/components/sidebar';
import { AppSidebar } from './AppSidebar';
import { AppTopbar } from './AppTopbar';

/**
 * Shell for workspace pages (projects, sandbox, pricing, future app pages).
 * Fully immersive routes such as /studio/[projectId] stay outside this
 * route group and render their own chrome.
 */
export function AppShell({
  children,
  defaultOpen = true,
}: {
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <SidebarProvider defaultOpen={defaultOpen} className="studio-canvas">
      <AppSidebar />
      <SidebarInset className="flex h-dvh flex-col overflow-hidden bg-transparent text-studio-fg">
        <AppTopbar />
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
