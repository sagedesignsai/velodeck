'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  IconCreditCard,
  IconLogin,
  IconLogout,
  IconPlus,
  IconSelector,
} from '@tabler/icons-react';
import { buttonVariants } from '@velodeck/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@velodeck/ui/components/dropdown-menu';
import { Skeleton } from '@velodeck/ui/components/skeleton';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@velodeck/ui/components/sidebar';
import { cn } from '@velodeck/ui/lib/utils';
import { useAuth } from '@/hooks/use-auth';
import { APP_NAV_SECTIONS, isNavItemActive } from './nav';

function getInitials(name: string | null | undefined): string {
  const source = name?.trim();
  if (!source) return '?';
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

const navButtonClasses =
  'h-9 gap-2.5 rounded-md px-2.5 text-[13px] text-studio-muted transition-colors hover:bg-sidebar-accent hover:text-studio-fg';
const navButtonActiveClasses =
  'bg-studio-elevated font-medium text-studio-fg hover:bg-studio-elevated';

export function AppSidebar() {
  const pathname = usePathname();
  const { isAuthenticated, isPending, user, signOut } = useAuth();

  const displayName = user?.name?.trim() || user?.email || 'Account';

  return (
    <Sidebar
      collapsible="icon"
      variant="floating"
      className="[&_[data-slot=sidebar-inner]]:bg-studio-bg/70 [&_[data-slot=sidebar-inner]]:backdrop-blur-xl [&_[data-slot=sidebar-inner]]:ring-studio-border/80"
    >
      <SidebarHeader className="flex h-12 shrink-0 flex-row items-center border-b border-studio-border px-3 py-0 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
        <Link
          href="/"
          className="flex items-center gap-2.5"
          aria-label="VeloDeck home"
        >
          <img src="/icon.svg" alt="" className="size-7 rounded-md" />
          <span className="text-sm font-bold tracking-tight text-studio-fg group-data-[collapsible=icon]:hidden">
            Velo<span className="text-primary">Deck</span>
          </span>
        </Link>
      </SidebarHeader>

      <SidebarContent className="gap-0 py-2">
        <SidebarGroup className="p-2 pb-1 group-data-[collapsible=icon]:pb-3">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip="New project"
                render={<Link href="/projects?new=1" />}
                className="h-9 gap-2 rounded-md bg-primary px-2.5 text-[13px] font-semibold text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground active:bg-primary/90 active:text-primary-foreground"
              >
                <IconPlus className="size-4" stroke={2} />
                <span className="group-data-[collapsible=icon]:hidden">
                  New project
                </span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>

        {APP_NAV_SECTIONS.map((section, sectionIndex) => (
          <SidebarGroup
            key={section.id}
            className={cn('p-2 pt-1', sectionIndex > 0 && 'mt-auto')}
          >
            <SidebarGroupLabel className="h-7 px-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
              {section.label}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {section.items.map((item) => {
                  const active = isNavItemActive(pathname, item.href);
                  const Icon = item.icon;
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        isActive={active}
                        tooltip={item.label}
                        render={<Link href={item.href} />}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          navButtonClasses,
                          active && navButtonActiveClasses,
                        )}
                      >
                        <Icon
                          className={cn(
                            'size-4 shrink-0',
                            active ? 'text-primary' : 'text-studio-muted',
                          )}
                          stroke={1.75}
                        />
                        <span>{item.label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="border-t border-studio-border p-2">
        {isPending ? (
          <div
            className="flex items-center gap-2.5 p-1.5 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-1"
            role="status"
          >
            <span className="sr-only">Loading account</span>
            <Skeleton className="size-8 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-1.5 group-data-[collapsible=icon]:hidden">
              <Skeleton className="h-3 w-24 rounded-md" />
              <Skeleton className="h-2.5 w-32 rounded-md" />
            </div>
          </div>
        ) : isAuthenticated && user ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              className="flex w-full items-center gap-2.5 rounded-md p-1.5 text-left transition-colors hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-1"
              aria-label="Account menu"
            >
              <span
                aria-hidden="true"
                className="grid size-8 shrink-0 place-items-center rounded-full bg-studio-elevated text-[11px] font-semibold text-studio-fg ring-1 ring-studio-border"
              >
                {getInitials(user.name || user.email)}
              </span>
              <span className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
                <span className="block truncate text-xs font-semibold text-studio-fg">
                  {displayName}
                </span>
                <span className="block truncate text-[11px] text-studio-muted">
                  {user.email}
                </span>
              </span>
              <IconSelector
                className="size-4 shrink-0 text-studio-muted group-data-[collapsible=icon]:hidden"
                stroke={1.75}
              />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              side="top"
              align="start"
              sideOffset={6}
              className="w-56 rounded-md border border-studio-border bg-studio-card p-1 text-studio-fg shadow-lg"
            >
              <DropdownMenuLabel className="px-2 py-1.5">
                <span className="block truncate text-xs font-semibold text-studio-fg">
                  {displayName}
                </span>
                <span className="block truncate text-[11px] font-normal text-studio-muted">
                  {user.email}
                </span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator className="bg-studio-border" />
              <DropdownMenuItem
                render={<Link href="/pricing" />}
                className="gap-2 rounded-md px-2 py-1.5 text-xs text-studio-fg"
              >
                <IconCreditCard className="size-4 text-studio-muted" stroke={1.75} />
                Plans &amp; credits
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onClick={() => void signOut()}
                className="gap-2 rounded-md px-2 py-1.5 text-xs"
              >
                <IconLogout className="size-4" stroke={1.75} />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <Link
            href="/sign-in"
            className={buttonVariants({
              size: 'sm',
              variant: 'outline',
              className:
                'h-9 w-full justify-start gap-2 rounded-md border-studio-border bg-transparent px-2.5 text-xs text-studio-fg hover:bg-sidebar-accent group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0',
            })}
            aria-label="Sign in to VeloDeck"
            title="Sign in to VeloDeck"
          >
            <IconLogin className="size-4 text-primary" stroke={1.75} />
            <span className="group-data-[collapsible=icon]:hidden">Sign in</span>
          </Link>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}
