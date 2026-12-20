'use client';

import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import { DrumPadStage } from '@velodeck/studio-stage';
import { getLiveBeat, useStudioStore } from '@/stores/use-studio-store';
import { PAD_LAYOUT } from './drum-pad-layout';

export function PixiDrumPadRack() {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const { resolvedTheme } = useTheme();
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
    <div className="h-full min-h-0 w-full bg-studio-bg">
      <DrumPadStage
        pads={PAD_LAYOUT}
        activeKey={activeKey}
        accentVar="--track-drums"
        themeKey={resolvedTheme ?? 'dark'}
        onTrigger={(pad) => triggerPad(pad.key, pad.midi)}
      />
    </div>
  );
}
