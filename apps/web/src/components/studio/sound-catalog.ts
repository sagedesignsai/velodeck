import {
  VIBE_STARTERS,
  type DrumKitPatch,
  type SynthPatch,
  type TrackRole,
} from '@velodeck/shared';

export type SoundCategory =
  | 'Keys & plucks'
  | 'Bass'
  | 'Leads'
  | 'Pads & textures'
  | 'Drums';

export interface SoundCatalogPreset {
  id: string;
  name: string;
  category: SoundCategory;
  description: string;
  source: string;
  trackRole: TrackRole;
  synthPatch?: SynthPatch;
  drumKit?: DrumKitPatch;
}

const categoryByRole: Record<TrackRole, SoundCategory> = {
  drums: 'Drums',
  bass: 'Bass',
  chords: 'Keys & plucks',
  melody: 'Leads',
  fx: 'Pads & textures',
};

const soundsFromStarters: SoundCatalogPreset[] = VIBE_STARTERS.flatMap((starter) =>
  starter.tracks.flatMap((track): SoundCatalogPreset[] => {
    if (track.role === 'drums' && track.drumKit) {
      return [{
        id: `${starter.id}-${track.drumKit.kitName}`,
        name: track.drumKit.kitName,
        category: 'Drums' as const,
        description: `${starter.title} drum kit`,
        source: starter.title,
        trackRole: track.role,
        drumKit: track.drumKit,
      }];
    }
    if (track.role !== 'drums' && track.synthPatch) {
      return [{
        id: `${starter.id}-${track.synthPatch.patchName}`,
        name: track.synthPatch.patchName,
        category: categoryByRole[track.role],
        description: track.name,
        source: starter.title,
        trackRole: track.role,
        synthPatch: track.synthPatch,
      }];
    }
    return [];
  }),
);

const padPreset: SoundCatalogPreset = {
  id: 'velodeck-glass-horizon',
  name: 'Glass Horizon',
  category: 'Pads & textures',
  description: 'A slow, open pad with a soft upper shimmer.',
  source: 'VeloDeck',
  trackRole: 'chords',
  synthPatch: {
    patchName: 'Glass Horizon',
    engine: 'fm_subtractive',
    oscillators: [
      { type: 'triangle', detuneCents: -7, octaveOffset: 0, gain: 0.62 },
      { type: 'sine', detuneCents: 8, octaveOffset: 1, gain: 0.28 },
    ],
    filter: { type: 'lowpass', cutoffHz: 2500, resonance: 0.8 },
    envelope: { attackMs: 520, decayMs: 1400, sustain: 0.72, releaseMs: 1100 },
    fx: [{ type: 'reverb', decaySec: 2.4, mix: 0.32 }],
    macros: { cutoff: 0.62, punch: 0.18, decay: 0.76, drive: 0.04, space: 0.48 },
  },
};

export const SOUND_CATALOG: SoundCatalogPreset[] = [
  ...soundsFromStarters,
  padPreset,
];

export const SOUND_CATEGORIES: SoundCategory[] = [
  'Keys & plucks',
  'Bass',
  'Leads',
  'Pads & textures',
  'Drums',
];
