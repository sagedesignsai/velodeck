'use client';

import { useTheme } from 'next-themes';
import { DrumPadStage } from '@velodeck/studio-stage';
import { PAD_LAYOUT } from './drum-pad-layout';
import { useDrumPadTrigger } from './use-drum-pad-trigger';

export function PixiDrumPadRack() {
  const { resolvedTheme } = useTheme();
  const { activeKey, triggerPad } = useDrumPadTrigger();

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
