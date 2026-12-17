'use client';

import { useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { dawMappings, type TargetDaw } from '@velodeck/shared';
import { cn } from '@velodeck/ui/lib/utils';
import { TRACK_COLOR_MAP } from '@/components/studio/track-colors';

gsap.registerPlugin(ScrollTrigger, useGSAP);

const DAW_TABS: { id: TargetDaw; badge: string; noteFormat: string }[] = [
  {
    id: 'fl_desktop',
    badge: 'Format 0 · C5 Channel Rack Stems',
    noteFormat: 'Splits Kick, Snare, and Hat to MIDI 60 (C5) for instant Step Sequencer drag-and-drop.',
  },
  {
    id: 'fl_mobile',
    badge: 'Format 1 · MiniSynth & Drum Sequencer',
    noteFormat: 'Pairs GM/C5 patterns with exact MiniSynth, DirectWave, and GMS stock preset paths.',
  },
  {
    id: 'garageband',
    badge: 'Format 1 · GM Drum Kit + Alchemy',
    noteFormat: 'Maps drums to GM standard (36/38/42/46) and routes synths to Alchemy & Steinway Grand.',
  },
];

export function DawTranslationShowcase() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [activeDaw, setActiveDaw] = useState<TargetDaw>('fl_desktop');

  useGSAP(
    () => {
      gsap.from('.daw-reveal', {
        y: 24,
        opacity: 0,
        duration: 0.65,
        stagger: 0.1,
        ease: 'power2.out',
        scrollTrigger: {
          trigger: sectionRef.current,
          start: 'top 78%',
          once: true,
        },
      });
    },
    { scope: sectionRef },
  );

  const currentTab = DAW_TABS.find((t) => t.id === activeDaw) ?? DAW_TABS[0]!;
  const config = dawMappings[activeDaw];

  return (
    <section
      id="daw-mapping"
      ref={sectionRef}
      className="border-b border-studio-border bg-studio-card/40 py-20"
    >
      <div className="mx-auto max-w-6xl px-6">
        <div className="daw-reveal max-w-2xl">
          <h2 className="font-display text-3xl font-bold tracking-tight text-studio-fg sm:text-4xl">
            One musical idea, translated for your exact DAW.
          </h2>
          <p className="mt-3 text-base text-studio-muted">
            Generic MIDI packs drop drums on wrong keys and leave beginners guessing which plugin to load. VeloDeck remaps note layouts and writes a stock-plugin Flight-Deck for your setup.
          </p>
        </div>

        <div className="daw-reveal mt-8 flex flex-wrap gap-2">
          {DAW_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveDaw(tab.id)}
              className={cn(
                'rounded-lg border px-4 py-2 text-sm font-medium transition-colors',
                activeDaw === tab.id
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-studio-border bg-studio-card text-studio-muted hover:text-studio-fg',
              )}
            >
              {dawMappings[tab.id].label}
            </button>
          ))}
        </div>

        <div className="daw-reveal mt-6 grid gap-6 rounded-2xl border border-studio-border bg-studio-card p-6 lg:grid-cols-12">
          <div className="flex flex-col justify-between gap-4 lg:col-span-5">
            <div>
              <span className="inline-block rounded-md border border-studio-border bg-studio-elevated px-2.5 py-1 font-mono text-xs text-track-drums">
                {currentTab.badge}
              </span>
              <h3 className="mt-4 font-display text-xl font-semibold text-studio-fg">
                {config.label} Adapter
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-studio-muted">
                {currentTab.noteFormat}
              </p>
            </div>

            <div className="rounded-lg border border-studio-border bg-studio-bg p-3 font-mono text-xs text-studio-muted">
              drumMode: <span className="text-studio-fg">{config.drumMode}</span> · midiFormat:{' '}
              <span className="text-studio-fg">{config.midiFormat}</span>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:col-span-7">
            {(
              [
                { role: 'Drums', key: 'drums' },
                { role: 'Bass', key: 'bass' },
                { role: 'Chords', key: 'chords' },
                { role: 'Melody', key: 'melody' },
              ] as const
            ).map((item) => (
              <div
                key={item.key}
                className="flex flex-col justify-between rounded-xl border border-studio-border bg-studio-elevated p-4"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="size-2.5 rounded-full"
                    style={{ backgroundColor: `var(${TRACK_COLOR_MAP[item.key].cssVar})` }}
                  />
                  <span className="text-xs font-semibold text-studio-muted">
                    {item.role} Stock Instrument
                  </span>
                </div>
                <div className="mt-3 font-display text-sm font-semibold text-studio-fg">
                  {config.stockPlugins[item.key]}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
