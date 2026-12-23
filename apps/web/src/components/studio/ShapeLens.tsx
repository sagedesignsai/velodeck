'use client';

import { useEffect } from 'react';
import { useStudioStore } from '@/stores/use-studio-store';
import { PianoRollCanvas } from './PianoRollCanvas';
import { DrumPadWorkspace } from './DrumPadWorkspace';

interface ShapeLensProps {
  onAskAiEditBars: (trackId: string, barStart: number, barEnd: number) => void;
}

export function ShapeLens({ onAskAiEditBars }: ShapeLensProps) {
  const tracks = useStudioStore((s) => s.tracks);
  const selectedTrackId = useStudioStore((s) => s.selectedTrackId);
  const isInKeyMode = useStudioStore((s) => s.isInKeyMode);
  const setInKeyMode = useStudioStore((s) => s.setInKeyMode);

  const activeTrack = tracks.find((track) => track.id === selectedTrackId) ?? tracks[0];
  const showDrumPads = activeTrack?.role === 'drums';

  useEffect(() => {
    if (isInKeyMode && showDrumPads) setInKeyMode(false);
  }, [isInKeyMode, setInKeyMode, showDrumPads]);

  return (
    <section
      aria-label="Shape editor"
      className="flex h-full min-h-0 flex-col overflow-hidden bg-studio-card"
    >
      {showDrumPads ? (
        <DrumPadWorkspace />
      ) : (
        <PianoRollCanvas onAskAiEditBars={onAskAiEditBars} />
      )}
    </section>
  );
}
