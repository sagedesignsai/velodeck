export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col items-center justify-center px-6 py-16 text-center">
      <div className="mb-6 flex items-center gap-3 rounded-2xl border border-studio-border bg-studio-card px-5 py-3">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 64 64"
          className="h-9 w-9"
          fill="none"
          aria-hidden="true"
        >
          <rect width="64" height="64" rx="16" fill="#0E1015" />
          <rect x="1.5" y="1.5" width="61" height="61" rx="14.5" stroke="#252A37" strokeWidth="1.5" />
          <line x1="36" y1="12" x2="36" y2="52" stroke="#F8FAFC" strokeOpacity="0.22" strokeWidth="1.5" strokeLinecap="round" />
          <rect x="13" y="16" width="18" height="6" rx="3" fill="#F59E0B" />
          <rect x="35" y="16" width="16" height="6" rx="3" fill="#F59E0B" fillOpacity="0.45" />
          <rect x="17" y="25" width="24" height="6" rx="3" fill="#3B82F6" />
          <rect x="44" y="25" width="7" height="6" rx="3" fill="#3B82F6" fillOpacity="0.5" />
          <rect x="22" y="34" width="14" height="6" rx="3" fill="#10B981" />
          <rect x="39" y="34" width="12" height="6" rx="3" fill="#10B981" />
          <rect x="13" y="43" width="28" height="6" rx="3" fill="#8B5CF6" />
          <circle cx="36" cy="12" r="2.5" fill="#10B981" />
        </svg>
        <span className="text-xl font-bold tracking-tight">
          Velo<span className="text-track-melody">Deck</span>
        </span>
      </div>

      <h1 className="max-w-2xl text-4xl font-bold tracking-tight sm:text-5xl">
        From vibe to DAW-ready MIDI in one flight.
      </h1>
      <p className="mt-4 max-w-xl text-base text-studio-muted">
        Agentic MIDI co-producer for FL Studio, FL Studio Mobile, and GarageBand.
        Generate harmonized stems, audition in-browser, and follow your stock-plugin Flight-Deck.
      </p>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-3 text-xs font-medium">
        <span className="rounded-full border border-studio-border bg-studio-card px-3 py-1.5 text-track-drums">
          Drums • C5 / GM
        </span>
        <span className="rounded-full border border-studio-border bg-studio-card px-3 py-1.5 text-track-bass">
          Bass • Glide &amp; Sub
        </span>
        <span className="rounded-full border border-studio-border bg-studio-card px-3 py-1.5 text-track-chords">
          Chords • Voice-Led
        </span>
        <span className="rounded-full border border-studio-border bg-studio-card px-3 py-1.5 text-track-melody">
          Melody • Scale-Locked
        </span>
      </div>
    </main>
  );
}
