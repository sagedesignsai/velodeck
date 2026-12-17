'use client';

import Link from 'next/link';
import { Button } from '@velodeck/ui/components/button';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useAuth } from '@/hooks/use-auth';

export function LandingNav() {
  const { isAuthenticated, user } = useAuth();
  return (
    <header className="sticky top-0 z-40 border-b border-studio-border bg-studio-bg/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <img src="/icon.svg" alt="VeloDeck" className="size-8 rounded-lg" />
          <span className="font-display text-lg font-bold tracking-tight text-studio-fg">
            VeloDeck
          </span>
        </Link>

        <nav className="hidden items-center gap-7 text-sm font-medium text-studio-muted md:flex">
          <a href="#soundstage" className="transition-colors hover:text-studio-fg">
            Soundstage
          </a>
          <a href="#daw-mapping" className="transition-colors hover:text-studio-fg">
            DAW Flight-Deck
          </a>
          <Link href="/projects" className="transition-colors hover:text-studio-fg">
            Vibe Starters
          </Link>
          <Link href="/pricing" className="transition-colors hover:text-studio-fg">
            Pricing
          </Link>
        </nav>

        <div className="flex items-center gap-2.5">
          <ThemeToggle />
          {isAuthenticated ? (
            <Button
              variant="outline"
              size="sm"
              render={<Link href="/projects" />}
              className="hidden border-studio-border bg-studio-card text-studio-fg sm:inline-flex"
            >
              {user?.name ?? 'Projects'}
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              render={<Link href="/sign-in" />}
              className="hidden border-studio-border bg-studio-card text-studio-fg sm:inline-flex"
            >
              Sign In
            </Button>
          )}
          <Button
            size="sm"
            render={<Link href="/sandbox" />}
            className="bg-[#22C55E] font-semibold text-black hover:bg-[#22C55E]/90"
          >
            Open Studio
          </Button>
        </div>
      </div>
    </header>
  );
}
