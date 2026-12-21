import Link from 'next/link';

export function LandingFooter() {
  return (
    <footer className="border-t border-studio-border bg-studio-card py-8">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 text-xs text-studio-muted sm:flex-row">
        <div className="flex items-center gap-2">
          <img src="/icon.svg" alt="VeloDeck" className="size-5 rounded-md" />
          <span className="font-display font-semibold text-studio-fg">VeloDeck</span>
          <span>— Tactile AI MIDI &amp; Audio Co-Producer</span>
        </div>

        <div className="flex items-center gap-5">
          <Link href="/sandbox" className="hover:text-studio-fg">
            Studio Sandbox
          </Link>
          <Link href="/projects" className="hover:text-studio-fg">
            Projects
          </Link>
          <Link href="/pricing" className="hover:text-studio-fg">
            Pricing
          </Link>
        </div>
      </div>
    </footer>
  );
}
