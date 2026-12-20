'use client';

import { Fragment } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@velodeck/ui/components/breadcrumb';
import { SidebarTrigger } from '@velodeck/ui/components/sidebar';
import { cn } from '@velodeck/ui/lib/utils';
import { ThemeToggle } from '@/components/ThemeToggle';
import { getBreadcrumbs } from './nav';

export function AppTopbar() {
  const pathname = usePathname();
  const trail = getBreadcrumbs(pathname);

  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-studio-border/70 bg-studio-bg/60 px-3 backdrop-blur-md sm:px-4">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <SidebarTrigger className="-ml-0.5 shrink-0 text-studio-muted hover:text-studio-fg" />
        <span aria-hidden="true" className="h-4 w-px shrink-0 bg-studio-border" />
        {trail.length > 0 && (
          <Breadcrumb className="min-w-0">
            <BreadcrumbList className="flex-nowrap gap-1.5 text-xs">
              {trail.map((crumb, index) => {
                const isLast = index === trail.length - 1;
                const isSection = index === 0 && trail.length > 1;
                return (
                  <Fragment key={`${crumb.label}-${index}`}>
                    {index > 0 && (
                      <BreadcrumbSeparator
                        className={cn(
                          'text-studio-muted/60',
                          index === 1 && isSection && 'hidden sm:block',
                        )}
                      />
                    )}
                    <BreadcrumbItem
                      className={cn('min-w-0', isSection && 'hidden sm:inline-flex')}
                    >
                      {crumb.href && !isLast ? (
                        <BreadcrumbLink
                          render={<Link href={crumb.href} />}
                          className="block truncate text-studio-muted hover:text-studio-fg"
                        >
                          {crumb.label}
                        </BreadcrumbLink>
                      ) : isLast ? (
                        <BreadcrumbPage className="block truncate font-medium text-studio-fg">
                          {crumb.label}
                        </BreadcrumbPage>
                      ) : (
                        <span className="block truncate text-studio-muted">
                          {crumb.label}
                        </span>
                      )}
                    </BreadcrumbItem>
                  </Fragment>
                );
              })}
            </BreadcrumbList>
          </Breadcrumb>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <ThemeToggle />
      </div>
    </header>
  );
}
