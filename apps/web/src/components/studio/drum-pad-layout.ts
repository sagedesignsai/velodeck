import type {
  DrumKitPatch,
  DrumPadConfig,
  DrumVoiceType,
} from '@velodeck/shared';
import type { StagePad } from '@velodeck/studio-stage';

/** Computer-keyboard bindings assigned row-major across the 4×4 pad grid. */
export const DRUM_PAD_KEYS = [
  '1',
  '2',
  '3',
  '4',
  'Q',
  'W',
  'E',
  'R',
  'A',
  'S',
  'D',
  'F',
  'Z',
  'X',
  'C',
  'V',
] as const;

export const DRUM_PAD_TINTS: Record<DrumVoiceType, string> = {
  kick: 'oklch(0.72 0.18 55)',
  snare: 'oklch(0.72 0.18 25)',
  clap: 'oklch(0.72 0.16 345)',
  closedHat: 'oklch(0.78 0.14 195)',
  openHat: 'oklch(0.78 0.14 210)',
  perc: 'oklch(0.74 0.15 145)',
  logDrum: 'oklch(0.72 0.16 290)',
  tom: 'oklch(0.74 0.14 95)',
  rim: 'oklch(0.74 0.12 235)',
};

export function inferSampleVoice(sampleId: string): DrumVoiceType {
  const id = sampleId.toLowerCase();
  if (id.includes('kick') || id.includes('808')) return 'kick';
  if (id.includes('clap')) return 'clap';
  if (id.includes('snare')) return 'snare';
  if (id.includes('open') && id.includes('hat')) return 'openHat';
  if (id.includes('hat')) return 'closedHat';
  if (id.includes('log')) return 'logDrum';
  if (id.includes('tom')) return 'tom';
  if (id.includes('rim')) return 'rim';
  return 'perc';
}

export function padVoice(pad: DrumPadConfig): DrumVoiceType {
  return pad.source.kind === 'synth'
    ? pad.source.voice
    : inferSampleVoice(pad.source.sampleId);
}

export function padTint(voice: DrumVoiceType): string {
  return DRUM_PAD_TINTS[voice] ?? DRUM_PAD_TINTS.perc;
}

export interface ShapePad extends StagePad {
  padId: string;
  voice: DrumVoiceType;
  tint: string;
  sourceKind: 'synth' | 'sample';
  disabled: boolean;
  muted: boolean;
  soloed: boolean;
}

export function drumPadKeyAt(index: number): string {
  return DRUM_PAD_KEYS[index] ?? '';
}

/**
 * Builds the Shape pad grid directly from the active kit so labels, order,
 * count and MIDI notes always match the DrumPad Engine.
 */
export function buildShapePadLayout(
  kit: DrumKitPatch | undefined,
): ShapePad[] {
  if (!kit) return [];
  return kit.pads
    .slice(0, DRUM_PAD_KEYS.length)
    .map((pad, index) => {
      const voice = padVoice(pad);
      return {
        key: drumPadKeyAt(index),
        label: pad.label,
        midi: pad.midiNote,
        padId: pad.id,
        voice,
        tint: padTint(voice),
        sourceKind: pad.source.kind,
        disabled: !pad.enabled,
        muted: pad.mute,
        soloed: pad.solo,
      };
    });
}

export function resolveSelectedDrumPadMidi(
  kit: DrumKitPatch | undefined,
  storedMidi: number | undefined,
): number | null {
  if (!kit || kit.pads.length === 0) return null;
  if (
    storedMidi != null &&
    kit.pads.some((pad) => pad.midiNote === storedMidi)
  ) {
    return storedMidi;
  }
  return kit.pads[0]!.midiNote;
}
