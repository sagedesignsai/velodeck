'use client';

import { useRef } from 'react';
import Link from 'next/link';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { TRACK_COLOR_MAP } from '@/components/studio/track-colors';

gsap.registerPlugin(useGSAP);

const PASS_TRACKS = [
  { name: 'Drums · C5 / GM', role: 'drums', width: '78%' },
  { name: 'Log Bass · Sub', role: 'bass', width: '64%' },
  { name: 'Rhodes · Voicings', role: 'chords', width: '88%' },
  { name: 'Lead · Scale Lock', role: 'melody', width: '52%' },
] as const;

export function AuthStudioShell({ children }: { children: React.ReactNode }) {
  const rootRef = useRef<HTMLDivElement | null>(null);

  useGSAP(
    () => {
      gsap.from('.auth-stagger', {
        y: 18,
        opacity: 0,
        duration: 0.6,
        stagger: 0.08,
        ease: 'power2.out',
      });
    },
    { scope: rootRef },
  );

  return (
    <div
      ref={rootRef}
      className="grid min-h-screen bg-studio-bg text-studio-fg lg:grid-cols-12"
    >
      {/* Left Hardware Console Pass */}
      <aside className="relative hidden flex-col justify-between border-r border-studio-border bg-studio-card p-10 lg:col-span-5 lg:flex">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <img src="/icon.svg" alt="VeloDeck" className="size-8 rounded-lg" />
            <span className="font-display text-lg font-bold tracking-tight">
              VeloDeck
            </span>
          </Link>
          <ThemeToggle />
        </div>

        <div className="auth-stagger flex flex-col gap-6">
          <div>
            <h2 className="font-display text-3xl font-bold leading-tight tracking-tight">
              Your Studio Pass across Web, PWA, and Desktop.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-studio-muted">
              One BetterAuth session syncs your Neon Postgres projects, Cloudflare R2 stem packs, and Tauri Keychain Bearer auth.
            </p>
          </div>

          {/* Hardware Pass Card */}
          <div className="rounded-2xl border border-studio-border bg-studio-bg p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-studio-border pb-3">
              <span className="font-mono text-xs font-semibold text-studio-fg">
                STUDIO_PASS // READY
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-primary">
                <span className="size-1.5 rounded-full bg-primary" />
                Cookies + Bearer
              </span>
            </div>

            <div className="mt-4 flex flex-col gap-3">
              {PASS_TRACKS.map((t) => (
                <div key={t.name} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-studio-fg">{t.name}</span>
                    <span className="font-mono text-studio-muted">{t.width}</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-studio-elevated">
                    <div
                      className={`h-full rounded-full ${TRACK_COLOR_MAP[t.role].bgClass}`}
                      style={{ width: t.width }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-studio-muted">
          <span>FL Studio · FL Mobile · GarageBand</span>
          <Link href="/sandbox" className="font-medium text-studio-fg hover:underline">
            Back to Sandbox
          </Link>
        </div>
      </aside>

      {/* Right Auth Form Column */}
      <main className="flex flex-col justify-between p-6 sm:p-10 lg:col-span-7">
        <div className="flex items-center justify-between lg:hidden">
          <Link href="/" className="flex items-center gap-2">
            <img src="/icon.svg" alt="VeloDeck" className="size-7 rounded-lg" />
            <span className="font-display text-base font-bold">VeloDeck</span>
          </Link>
          <ThemeToggle />
        </div>

        <div className="auth-stagger mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-8">
          {children}
        </div>

        <div className="text-center text-xs text-studio-muted lg:text-left">
          Protected by BetterAuth · Bearer &amp; Cookie Sessions
        </div>
      </main>
    </div>
  );
}
