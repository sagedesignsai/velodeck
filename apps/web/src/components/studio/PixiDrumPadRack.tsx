'use client';

import { useTheme } from 'next-themes';
import { DrumPadStage, type StagePad } from '@velodeck/studio-stage';
import type { PadPattern } from './drum-pattern';
import { useDrumPadTrigger } from './use-drum-pad-trigger';

interface PixiDrumPadRackProps {
  pattern?: PadPattern;
  pads: readonly StagePad[];
  trackId: string;
  selectedMidi?: number | null;
  flashPulses?: Readonly<Record<number, number>>;
}

export function PixiDrumPadRack({
  pattern,
  pads,
  trackId,
  selectedMidi,
  flashPulses,
}: PixiDrumPadRackProps) {
  const { resolvedTheme } = useTheme();
  const { activeKey, triggerPad } = useDrumPadTrigger(pads, trackId);

  return (
    <div className="h-full min-h-0 w-full bg-studio-bg">
      <DrumPadStage
        pads={pads}
        activeKey={activeKey}
        selectedMidi={selectedMidi}
        flashPulses={flashPulses}
        accentVar="--track-drums"
        themeKey={resolvedTheme ?? 'dark'}
        patternBeats={pattern?.totalBeats}
        padHitsByMidi={pattern?.hitsByMidi}
        onTrigger={(pad) => triggerPad(pad.key, pad.midi)}
      />
    </div>
  );
}
