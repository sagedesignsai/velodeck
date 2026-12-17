'use client';

import { useEffect, useState } from 'react';
import { cn } from '@velodeck/ui/lib/utils';
import { getLiveBeat, useStudioStore } from '@/stores/use-studio-store';

const PAD_LAYOUT = [
  { key: '1', label: 'Crash', midi: 49 },
  { key: '2', label: 'Ride', midi: 51 },
  { key: '3', label: 'Perc 1', midi: 56 },
  { key: '4', label: 'Perc 2', midi: 54 },
  { key: 'Q', label: 'Tom Hi', midi: 50 },
  { key: 'W', label: 'Tom Mid', midi: 47 },
  { key: 'E', label: 'Tom Lo', midi: 45 },
  { key: 'R', label: 'Open Hat', midi: 46 },
  { key: 'A', label: 'Clap', midi: 39 },
  { key: 'S', label: 'Rim', midi: 37 },
  { key: 'D', label: 'Shaker', midi: 42 },
  { key: 'F', label: 'Closed Hat', midi: 42 },
  { key: 'Z', label: 'Kick 1', midi: 36 },
  { key: 'X', label: 'Kick 2', midi: 35 },
  { key: 'C', label: 'Snare 1', midi: 38 },
  { key: 'V', label: 'Snare 2', midi: 40 },
];

export function DrumPadRack() {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const tracks = useStudioStore((s) => s.tracks);
  const selectedTrackId = useStudioStore((s) => s.selectedTrackId);
  const isRecording = useStudioStore((s) => s.isRecording);
  const loopBars = useStudioStore((s) => s.loopBars);
  const auditionPad = useStudioStore((s) => s.auditionPad);
  const replaceTrackNotes = useStudioStore((s) => s.replaceTrackNotes);

  const drumTrack =
    tracks.find((t) => t.id === selectedTrackId && t.role === 'drums') ??
    tracks.find((t) => t.role === 'drums') ??
    tracks[0];

  function triggerPad(key: string, midi: number) {
    if (!drumTrack) return;
    setActiveKey(key);
    auditionPad(drumTrack.id, midi, 114);
    if (isRecording) {
      const totalBeats = loopBars * 4;
      const quantizedBeat = (Math.round(getLiveBeat() * 4) / 4) % totalBeats;
      const exists = drumTrack.notes.some(
        (n) => n.pitch === midi && Math.abs(n.startBeat - quantizedBeat) < 0.05,
      );
      if (!exists) {
        replaceTrackNotes(drumTrack.id, [
          ...drumTrack.notes,
          { pitch: midi, startBeat: quantizedBeat, durationBeats: 0.25, velocity: 112 },
        ]);
      }
    }
    setTimeout(() => setActiveKey((curr) => (curr === key ? null : curr)), 120);
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const k = e.key.toUpperCase();
      const pad = PAD_LAYOUT.find((p) => p.key === k);
      if (pad) {
        triggerPad(pad.key, pad.midi);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <div className="flex h-full items-center justify-center bg-studio-bg p-3">
      <div className="grid w-full max-w-xl grid-cols-4 gap-2">
        {PAD_LAYOUT.map((pad) => {
          const isLit = activeKey === pad.key;
          return (
            <button
              key={pad.key}
              type="button"
              onPointerDown={() => triggerPad(pad.key, pad.midi)}
              className={cn(
                'flex h-12 flex-col justify-between rounded-lg border p-2 text-left transition-all select-none',
                isLit
                  ? 'border-track-drums bg-track-drums/25 scale-[0.98]'
                  : 'border-studio-border bg-studio-elevated hover:border-track-drums/60',
              )}
            >
              <span className="font-mono text-[10px] font-bold text-track-drums">
                {pad.key}
              </span>
              <span className="truncate text-xs font-medium text-studio-fg">
                {pad.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
