'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Play, Plus, Sparkles } from 'lucide-react';
import { dawMappings, type TargetDaw } from '@velodeck/shared';
import { Badge } from '@velodeck/ui/components/badge';
import { Button } from '@velodeck/ui/components/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@velodeck/ui/components/card';
import { cn } from '@velodeck/ui/lib/utils';

const VIBE_STARTERS = [
  {
    id: 'amapiano',
    title: 'Amapiano Log Groove',
    bpm: 113,
    musicalKey: 'F',
    scale: 'minor',
    color: 'text-[#22C55E]',
    description: 'Syncopated shaker groove, sub log-drum bass, and dusty Rhodes chords.',
  },
  {
    id: 'lofi',
    title: 'Lo-Fi Tape Study',
    bpm: 85,
    musicalKey: 'C',
    scale: 'major',
    color: 'text-[#FB923C]',
    description: 'Swung boom-bap drums with warm jazz 7th voicings and vinyl pluck.',
  },
  {
    id: 'trap',
    title: 'Dark Trap Bounce',
    bpm: 140,
    musicalKey: 'D',
    scale: 'minor',
    color: 'text-[#F59E0B]',
    description: 'Half-time 808 slides, crisp triplet hi-hat rolls, and eerie bell arp.',
  },
  {
    id: 'house',
    title: 'Deep House 124',
    bpm: 124,
    musicalKey: 'A',
    scale: 'minor',
    color: 'text-[#EC4899]',
    description: 'Four-on-the-floor punch, organ bassline, and uplifting M1-style stabs.',
  },
];

const DAW_LIST: { id: TargetDaw; label: string }[] = [
  { id: 'fl_desktop', label: dawMappings.fl_desktop.label },
  { id: 'fl_mobile', label: dawMappings.fl_mobile.label },
  { id: 'garageband', label: dawMappings.garageband.label },
  { id: 'general_midi', label: dawMappings.general_midi.label },
];

export default function ProjectsPage() {
  const router = useRouter();
  const [selectedDaw, setSelectedDaw] = useState<TargetDaw>('fl_mobile');
  const [creatingId, setCreatingId] = useState<string | null>(null);

  async function launchStarter(starter: (typeof VIBE_STARTERS)[number]) {
    setCreatingId(starter.id);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: starter.title,
          targetDaw: selectedDaw,
          bpm: starter.bpm,
          musicalKey: starter.musicalKey,
          scale: starter.scale,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { project: { id: string } };
        router.push(`/studio/${data.project.id}`);
        return;
      }
      // Unauthenticated fallback opens the instant sandbox studio
      router.push('/sandbox');
    } finally {
      setCreatingId(null);
    }
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Project Lobby &amp; Vibe Launcher
          </h1>
          <p className="text-sm text-studio-muted">
            Pick your target DAW and launch a pre-configured studio session.
          </p>
        </div>

        <Button render={<Link href="/sandbox" />} className="gap-1.5 bg-[#22C55E] text-black hover:bg-[#22C55E]/90">
          <Play className="size-3.5" />
          Open Instant Sandbox
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {DAW_LIST.map((daw) => (
          <button
            key={daw.id}
            type="button"
            onClick={() => setSelectedDaw(daw.id)}
            className={cn(
              'rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors',
              selectedDaw === daw.id
                ? 'border-[#22C55E] bg-[#22C55E]/15 text-[#22C55E]'
                : 'border-studio-border bg-studio-card text-studio-muted hover:text-studio-fg',
            )}
          >
            {daw.label}
          </button>
        ))}
      </div>

      <section className="grid gap-4 sm:grid-cols-2">
        {VIBE_STARTERS.map((starter) => (
          <Card
            key={starter.id}
            className="border-studio-border bg-studio-card text-studio-fg"
          >
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className={cn('text-base', starter.color)}>
                  {starter.title}
                </CardTitle>
                <div className="flex gap-1.5">
                  <Badge variant="secondary" className="font-mono text-[11px]">
                    {starter.bpm} BPM
                  </Badge>
                  <Badge variant="outline" className="font-mono text-[11px] border-studio-border">
                    {starter.musicalKey} {starter.scale}
                  </Badge>
                </div>
              </div>
              <CardDescription className="text-xs text-studio-muted">
                {starter.description}
              </CardDescription>
            </CardHeader>
            <CardContent />
            <CardFooter className="justify-between">
              <span className="text-[11px] text-studio-muted">
                Target: {dawMappings[selectedDaw].label}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={creatingId === starter.id}
                className="gap-1.5 border-studio-border bg-studio-elevated text-xs"
                onClick={() => launchStarter(starter)}
              >
                {creatingId === starter.id ? (
                  'Launching...'
                ) : (
                  <>
                    <Plus className="size-3.5" />
                    Launch Studio
                  </>
                )}
              </Button>
            </CardFooter>
          </Card>
        ))}
      </section>

      <Card className="border-studio-border bg-studio-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Sparkles className="size-4 text-[#EC4899]" />
            Recent Cloud Sessions
          </CardTitle>
          <CardDescription className="text-xs text-studio-muted">
            Sign in with BetterAuth to sync projects, stem versions, and Flight-Deck progress across Web, PWA, and Tauri.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
