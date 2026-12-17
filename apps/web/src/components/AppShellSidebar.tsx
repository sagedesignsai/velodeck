'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Disc3,
  FolderKanban,
  CreditCard,
  LogIn,
  LogOut,
} from 'lucide-react';
import { Button } from '@velodeck/ui/components/button';
import { useAuth } from '@/hooks/use-auth';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from '@velodeck/ui/components/sidebar';
import { ThemeToggle } from '@/components/ThemeToggle';

const NAV_ITEMS = [
  { href: '/sandbox', label: 'Studio Sandbox', icon: Disc3 },
  { href: '/projects', label: 'Projects & Vibes', icon: FolderKanban },
  { href: '/pricing', label: 'Plans & Credits', icon: CreditCard },
];

export function AppShellSidebar({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { isAuthenticated, user, signOut } = useAuth();

  return (
    <SidebarProvider>
      <Sidebar className="border-r border-studio-border bg-studio-card">
        <SidebarHeader className="border-b border-studio-border px-3 py-3">
          <Link href="/" className="flex items-center gap-2.5">
            <img
              src="/icon.svg"
              alt="VeloDeck"
              className="size-7 rounded-lg"
            />
            <span className="text-sm font-bold tracking-tight text-studio-fg">
              Velo<span className="text-[#22C55E]">Deck</span>
            </span>
          </Link>
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        isActive={active}
                        render={<Link href={item.href} />}
                      >
                        <Icon className="size-4" />
                        <span>{item.label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="border-t border-studio-border p-3">
          {isAuthenticated ? (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-studio-fg">
                  {user?.name}
                </div>
                <div className="truncate text-[11px] text-studio-muted">
                  {user?.email}
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="size-7 shrink-0"
                onClick={() => void signOut()}
                aria-label="Sign out"
              >
                <LogOut className="size-3.5" />
              </Button>
            </div>
          ) : (
            <Button
              size="sm"
              variant="outline"
              render={<Link href="/sign-in" />}
              className="w-full justify-start gap-2 border-studio-border bg-studio-bg text-xs"
            >
              <LogIn className="size-3.5 text-[#22C55E]" />
              Sign In to VeloDeck
            </Button>
          )}
        </SidebarFooter>
      </Sidebar>

      <SidebarInset className="flex min-h-screen flex-col bg-studio-bg text-studio-fg">
        <header className="flex h-12 items-center justify-between border-b border-studio-border bg-studio-card px-4">
          <div className="flex items-center gap-2">
            <SidebarTrigger />
            <span className="text-xs font-medium text-studio-muted">
              VeloDeck Studio
            </span>
          </div>
          <ThemeToggle />
        </header>
        <main className="flex-1 p-6">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}
