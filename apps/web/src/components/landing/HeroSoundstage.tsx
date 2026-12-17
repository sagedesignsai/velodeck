'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { Play, Square, Volume2, VolumeX, ArrowUpRight } from 'lucide-react';
import { Button, buttonVariants } from '@velodeck/ui/components/button';
import { cn } from '@velodeck/ui/lib/utils';
import { subscribePlayhead, useStudioStore } from '@/stores/use-studio-store';
import { TRACK_COLOR_MAP } from '@/components/studio/track-colors';

gsap.registerPlugin(useGSAP);

export function HeroSoundstage() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const beatRef = useRef(0);

  const tracks = useStudioStore((s) => s.tracks);
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const bpm = useStudioStore((s) => s.bpm);
  const musicalKey = useStudioStore((s) => s.musicalKey);
  const scale = useStudioStore((s) => s.scale);
  const togglePlay = useStudioStore((s) => s.togglePlay);
  const toggleMute = useStudioStore((s) => s.toggleMute);
  const auditionPad = useStudioStore((s) => s.auditionPad);

  // Single orchestrated hardware-boot entrance
  useGSAP(
    () => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
      tl.from('.hero-stagger', {
        y: 22,
        opacity: 0,
        duration: 0.7,
        stagger: 0.08,
      }).from(
        '.soundstage-deck',
        {
          y: 28,
          opacity: 0,
          duration: 0.8,
        },
        '-=0.45',
      );
    },
    { scope: rootRef },
  );

  useEffect(() => {
    return subscribePlayhead((beat) => {
      beatRef.current = beat;
    });
  }, []);

  // 60fps interactive spectral note-ribbon Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let rafId = 0;
    const totalBeats = 16;

    const render = () => {
      const width = container.clientWidth || 600;
      const height = 220;
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
      }

      const ctx = canvas.getContext('2d');
      if (ctx) {
        const theme = getComputedStyle(canvas);
        const themeColor = (name: string) => theme.getPropertyValue(name).trim();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = themeColor('--studio-bg');
        ctx.fillRect(0, 0, width, height);

        // Subtle 16-beat hardware grid
        const pxPerBeat = width / totalBeats;
        for (let b = 0; b <= totalBeats; b++) {
          const x = Math.round(b * pxPerBeat) + 0.5;
          ctx.strokeStyle = b % 4 === 0 ? themeColor('--studio-border') : themeColor('--studio-grid-subtle');
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, height);
          ctx.stroke();
        }

        const currentBeat = beatRef.current;
        const laneH = height / tracks.length;

        tracks.forEach((track, idx) => {
          const yBase = idx * laneH;
          const color = themeColor(TRACK_COLOR_MAP[track.role].cssVar);

          ctx.strokeStyle = themeColor('--studio-grid');
          ctx.beginPath();
          ctx.moveTo(0, yBase + laneH);
          ctx.lineTo(width, yBase + laneH);
          ctx.stroke();

          const pitches = track.notes.map((n) => n.pitch);
          const minP = pitches.length ? Math.min(...pitches) : 36;
          const maxP = pitches.length ? Math.max(...pitches, minP + 1) : 72;

          for (const n of track.notes) {
            const x = n.startBeat * pxPerBeat;
            const w = Math.max(5, n.durationBeats * pxPerBeat - 2);
            const normY = 1 - (n.pitch - minP) / (maxP - minP);
            const ny = yBase + 10 + normY * (laneH - 24);
            const isActive =
              isPlaying &&
              currentBeat >= n.startBeat &&
              currentBeat <= n.startBeat + Math.max(0.35, n.durationBeats);

            ctx.fillStyle = track.muted ? themeColor('--studio-muted') : color;
            ctx.globalAlpha = track.muted ? 0.35 : isActive ? 1 : 0.6;
            ctx.beginPath();
            ctx.roundRect(x, ny, w, isActive ? 7 : 4.5, 2.5);
            ctx.fill();

            if (isActive && !track.muted) {
              ctx.shadowColor = color;
              ctx.shadowBlur = 14;
              ctx.fillRect(x, ny, w, 6);
              ctx.shadowBlur = 0;
            }
            ctx.globalAlpha = 1;
          }
        });

        // Playhead beam
        if (isPlaying || currentBeat > 0) {
          const px = (currentBeat / totalBeats) * width;
          ctx.strokeStyle = themeColor('--studio-fg');
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(px, 0);
          ctx.lineTo(px, height);
          ctx.stroke();
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [tracks, isPlaying]);

  return (
    <section
      id="soundstage"
      ref={rootRef}
      className="border-b border-studio-border bg-studio-bg py-16 md:py-24"
    >
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 lg:grid-cols-12">
        <div className="flex flex-col items-start gap-6 lg:col-span-5">
          <div className="hero-stagger inline-flex items-center gap-2 rounded-full border border-studio-border bg-studio-card px-3 py-1 text-xs font-medium text-studio-muted">
            <span className="size-2 rounded-full bg-primary" />
            FL Studio · FL Mobile · GarageBand
          </div>

          <h1 className="hero-stagger font-display text-4xl font-bold leading-[1.08] tracking-tight text-studio-fg sm:text-5xl">
            From musical vibe to DAW-ready MIDI in one flight.
          </h1>

          <p className="hero-stagger max-w-lg text-base leading-relaxed text-studio-muted">
            Describe a groove, audition synthesized stems in your browser, shape macros with tactile knobs, and export pre-mapped `.mid` + `48kHz .wav` stems with stock plugin guides.
          </p>

          <div className="hero-stagger flex flex-wrap items-center gap-3">
            <Link
              href="/sandbox"
              className={buttonVariants({
                size: 'lg',
                className: 'h-11 gap-2 px-5 text-sm font-semibold',
              })}
            >
              Open Studio Sandbox
              <ArrowUpRight className="size-4" />
            </Link>

            <Button
              size="lg"
              variant="outline"
              onClick={togglePlay}
              className="h-11 gap-2 border-studio-border bg-studio-card px-5 text-sm font-medium text-studio-fg hover:bg-studio-elevated"
            >
              {isPlaying ? (
                <>
                  <Square className="size-4 text-track-drums" />
                  Stop Soundstage
                </>
              ) : (
                <>
                  <Play className="size-4 text-primary" />
                  Audition Live Groove
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Interactive Hardware Soundstage Deck */}
        <div className="soundstage-deck lg:col-span-7">
          <div className="overflow-hidden rounded-2xl border border-studio-border bg-studio-card shadow-2xl">
            <div className="flex items-center justify-between border-b border-studio-border bg-studio-elevated px-4 py-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={togglePlay}
                  className={cn(
                    'flex size-8 items-center justify-center rounded-full transition-colors',
                    isPlaying
                      ? 'bg-track-drums text-primary-foreground'
                      : 'bg-primary text-primary-foreground',
                  )}
                  aria-label={isPlaying ? 'Stop' : 'Play'}
                >
                  {isPlaying ? <Square className="size-3.5" /> : <Play className="size-3.5" />}
                </button>
                <div>
                  <div className="text-xs font-semibold text-studio-fg">
                    Demo_Amapiano_113BPM
                  </div>
                  <div className="font-mono text-[11px] text-studio-muted">
                    {bpm} BPM · {musicalKey} {scale} · 4-Track WebAudio Synth
                  </div>
                </div>
              </div>

              <span className="hidden font-mono text-[11px] text-studio-muted sm:inline">
                Click stem pills to mute / solo
              </span>
            </div>

            <div ref={containerRef} className="relative w-full bg-studio-bg">
              <canvas ref={canvasRef} className="block w-full" />
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-studio-border bg-studio-card p-3 sm:grid-cols-4">
              {tracks.map((track) => {
                const color = `var(${TRACK_COLOR_MAP[track.role].cssVar})`;
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => {
                      toggleMute(track.id);
                      const sampleNote = track.notes[0]?.pitch ?? 60;
                      if (track.muted) auditionPad(track.id, sampleNote, 100);
                    }}
                    className={cn(
                      'flex items-center justify-between rounded-lg border px-2.5 py-2 text-left text-xs transition-colors',
                      track.muted
                        ? 'border-studio-border bg-studio-bg text-studio-muted opacity-60'
                        : 'border-studio-border bg-studio-elevated text-studio-fg',
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ backgroundColor: color }}
                      />
                      <span className="truncate font-medium">{track.name}</span>
                    </div>
                    {track.muted ? (
                      <VolumeX className="size-3.5 shrink-0 text-studio-muted" />
                    ) : (
                      <Volume2 className="size-3.5 shrink-0" style={{ color }} />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
