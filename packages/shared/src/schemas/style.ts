import { z } from 'zod';
import { DrumKitPatchSchema, SynthPatchSchema, TrackEffectSchema } from './synth';
import type { PreviewNote } from './midi';

export const StyleProfileIdSchema = z.enum([
  'amapiano',
  'sa_afropop',
  'sa_gospel',
  'gqom',
  'kwaito',
  'sa_hiphop_trap',
  'sa_hiphop_boombap',
  'sa_hiphop_local',
  'pop',
  'afrobeats',
]);
export type StyleProfileId = z.infer<typeof StyleProfileIdSchema>;

const StepGridSchema = z.array(z.number().min(0).max(1)).length(16);

export const StyleDrumLayerSchema = z.object({
  voice: z.enum(['kick', 'snare', 'clap', 'closedHat', 'openHat', 'perc', 'logDrum', 'tom', 'rim']),
  pitch: z.number().int().min(0).max(127),
  steps: StepGridSchema,
  velocity: z.number().min(0).max(1),
  durationBeats: z.number().min(0.05).max(1),
  minEnergy: z.number().min(0).max(1).default(0),
});
export type StyleDrumLayer = z.infer<typeof StyleDrumLayerSchema>;

export const StyleDrumFillSchema = z.object({
  voice: z.enum(['kick', 'snare', 'clap', 'closedHat', 'openHat', 'perc', 'logDrum', 'tom', 'rim']),
  pitch: z.number().int().min(0).max(127),
  step: z.number().int().min(0).max(15),
  velocity: z.number().min(0).max(1),
  durationBeats: z.number().min(0.05).max(1),
  minEnergy: z.number().min(0).max(1).default(0.5),
});
export type StyleDrumFill = z.infer<typeof StyleDrumFillSchema>;

export const StyleBassToneSchema = z.enum([
  'root',
  'third',
  'fifth',
  'seventh',
  'octave',
]);
export type StyleBassTone = z.infer<typeof StyleBassToneSchema>;

export const StyleBassCellSchema = z.object({
  step: z.number().int().min(0).max(15),
  lengthSteps: z.number().int().min(1).max(16),
  tone: StyleBassToneSchema,
  velocity: z.number().min(0).max(1),
  minEnergy: z.number().min(0).max(1).default(0),
});
export type StyleBassCell = z.infer<typeof StyleBassCellSchema>;

export const StyleChordQualitySchema = z.enum([
  'm',
  'maj',
  'm7',
  'maj7',
  '7',
  '6',
  'm9',
  'maj9',
  '9',
  'add9',
  'sus4',
  'm6',
]);
export type StyleChordQuality = z.infer<typeof StyleChordQualitySchema>;

export const StyleChordSchema = z.object({
  degree: z.number().int().min(0).max(14),
  quality: StyleChordQualitySchema,
});
export type StyleChord = z.infer<typeof StyleChordSchema>;

export const StyleChordHitSchema = z.object({
  step: z.number().int().min(0).max(15),
  lengthSteps: z.number().int().min(1).max(16),
  velocity: z.number().min(0).max(1),
  minEnergy: z.number().min(0).max(1).default(0),
});
export type StyleChordHit = z.infer<typeof StyleChordHitSchema>;

export const StyleMelodyCellSchema = z.object({
  step: z.number().int().min(0).max(15),
  lengthSteps: z.number().int().min(1).max(16),
  degree: z.number().int().min(0).max(14),
  velocity: z.number().min(0).max(1),
  minEnergy: z.number().min(0).max(1).default(0),
});
export type StyleMelodyCell = z.infer<typeof StyleMelodyCellSchema>;

export const StyleSectionSchema = z.object({
  section: z.string().trim().min(1).max(24),
  bars: z.number().int().min(1).max(16),
  energy: z.number().min(0).max(1),
});
export type StyleSection = z.infer<typeof StyleSectionSchema>;

const StemMixSchema = z.object({
  trackName: z.string().min(1).max(64),
  fileName: z.string().regex(/^[a-zA-Z0-9_-]+\.mid$/i),
  volume: z.number().min(0).max(1),
  effects: z.array(TrackEffectSchema).max(8),
});

export const StyleProfileSchema = z.object({
  id: StyleProfileIdSchema,
  version: z.number().int().min(1),
  label: z.string().min(1).max(64),
  description: z.string().min(1).max(400),
  bpm: z.object({
    min: z.number().int().min(40).max(240),
    max: z.number().int().min(40).max(240),
    default: z.number().int().min(40).max(240),
  }),
  defaultKey: z.string().regex(/^[A-G](?:#|b)?$/),
  defaultScale: z.string().min(1).max(32),
  preferredScales: z.array(z.string().min(1).max(32)).min(1),
  swing: z.number().min(0).max(0.35),
  progression: z.array(StyleChordSchema).min(2).max(8),
  sections: z.array(StyleSectionSchema).min(2).max(8),
  drums: z.object({
    layers: z.array(StyleDrumLayerSchema).min(1).max(16),
    fills: z.array(StyleDrumFillSchema).max(12).default([]),
  }),
  bass: z.object({
    rootOctave: z.number().int().min(0).max(3),
    cells: z.array(StyleBassCellSchema).min(1).max(12),
  }),
  chords: z.object({
    octave: z.number().int().min(1).max(6),
    hits: z.array(StyleChordHitSchema).min(1).max(8),
  }),
  melody: z.object({
    octave: z.number().int().min(1).max(7),
    phraseBars: z.number().int().min(1).max(8).default(4),
    cells: z.array(StyleMelodyCellSchema).min(1).max(12),
  }),
  sounds: z.object({
    drums: DrumKitPatchSchema,
    bass: SynthPatchSchema,
    chords: SynthPatchSchema,
    melody: SynthPatchSchema,
  }),
  mix: z.object({
    drums: StemMixSchema,
    bass: StemMixSchema,
    chords: StemMixSchema,
    melody: StemMixSchema,
  }),
  reviewFocus: z.array(z.string().min(1).max(180)).min(1).max(8),
});
export type StyleProfile = z.infer<typeof StyleProfileSchema>;

export const StyleEvidenceSchema = z.object({
  profileId: StyleProfileIdSchema,
  profileVersion: z.number().int().min(1),
  label: z.string().min(1).max(64),
  totalBars: z.number().int().min(1).max(64),
  kickStepsInFirstBar: z.array(z.number().int().min(0).max(15)).max(16),
  percussionHitsPerBar: z.number().min(0).max(128),
  bassDistinctPitches: z.number().int().min(0).max(16),
  bassRangeSemitones: z.number().int().min(0).max(48),
  chordExtensionEvents: z.number().int().min(0).max(128),
  chordAvgVoicing: z.number().min(0).max(8),
  motifRangeSemitones: z.number().int().min(0).max(48),
  inScalePercent: z.number().min(0).max(100),
});
export type StyleEvidence = z.infer<typeof StyleEvidenceSchema>;

export const ActiveStyleProfileSchema = z.object({
  id: StyleProfileIdSchema,
  version: z.number().int().min(1),
  label: z.string().min(1).max(64),
});
export type ActiveStyleProfile = z.infer<typeof ActiveStyleProfileSchema>;

export interface StyleReferenceTrack {
  role: 'drums' | 'bass' | 'chords' | 'melody' | 'fx' | 'guitar' | 'percussion';
  notes: readonly PreviewNote[];
}

const KICK_PITCH = 36;

function round(value: number, places = 1): number {
  const power = 10 ** places;
  return Math.round(value * power) / power;
}

function inScale(
  pitch: number,
  keyPitchClass: number,
  scaleIntervals: readonly number[],
): boolean {
  const relative = (((pitch % 12) - keyPitchClass) % 12 + 12) % 12;
  return scaleIntervals.includes(relative);
}

/**
 * Summarizes exact note-event evidence from the live arrangement. It is
 * intentionally descriptive rather than a genre authenticity score.
 */
export function buildStyleEvidence(options: {
  profileId: StyleProfileId;
  profileVersion: number;
  label: string;
  tracks: readonly StyleReferenceTrack[];
  musicalKeyPitchClass: number;
  scaleIntervals: readonly number[];
  totalBars?: number;
}): StyleEvidence {
  const notesByRole = new Map<string, PreviewNote[]>();
  let maxEndBeat = 0;
  let pitchedNoteCount = 0;
  let inScaleNoteCount = 0;
  for (const track of options.tracks) {
    const existing = notesByRole.get(track.role) ?? [];
    existing.push(...track.notes);
    notesByRole.set(track.role, existing);
    for (const note of track.notes) {
      maxEndBeat = Math.max(maxEndBeat, note.startBeat + note.durationBeats);
      if (track.role !== 'drums') {
        pitchedNoteCount++;
        if (inScale(note.pitch, options.musicalKeyPitchClass, options.scaleIntervals)) {
          inScaleNoteCount++;
        }
      }
    }
  }

  const drums = notesByRole.get('drums') ?? [];
  const bass = notesByRole.get('bass') ?? [];
  const chords = notesByRole.get('chords') ?? [];
  const melody = notesByRole.get('melody') ?? [];
  const derivedBars = Math.max(1, Math.ceil(maxEndBeat / 4));
  const totalBars = options.totalBars ?? derivedBars;

  const kickSteps = [
    ...new Set(
      drums
        .filter(
          (note) =>
            note.pitch === KICK_PITCH &&
            note.startBeat >= 0 &&
            note.startBeat < 4,
        )
        .map((note) => Math.max(0, Math.min(15, Math.round(note.startBeat * 4)))),
    ),
  ].sort((left, right) => left - right);
  const percussionNotes = drums.filter((note) => note.pitch !== KICK_PITCH).length;
  const bassPitches = [...new Set(bass.map((note) => note.pitch))];
  const bassRange =
    bassPitches.length > 0
      ? Math.max(...bassPitches) - Math.min(...bassPitches)
      : 0;

  const chordOnsets = new Map<number, number>();
  for (const note of chords) {
    const slot = Math.round(note.startBeat * 4);
    chordOnsets.set(slot, (chordOnsets.get(slot) ?? 0) + 1);
  }
  const voicings = [...chordOnsets.values()];
  const chordAvgVoicing =
    voicings.length > 0
      ? round(voicings.reduce((sum, count) => sum + count, 0) / voicings.length)
      : 0;
  const chordExtensionEvents = voicings.filter((count) => count >= 4).length;

  const melodyPitches = melody.map((note) => note.pitch);
  const motifRange =
    melodyPitches.length > 0
      ? Math.max(...melodyPitches) - Math.min(...melodyPitches)
      : 0;

  return StyleEvidenceSchema.parse({
    profileId: options.profileId,
    profileVersion: options.profileVersion,
    label: options.label,
    totalBars,
    kickStepsInFirstBar: kickSteps,
    percussionHitsPerBar: round(percussionNotes / totalBars, 1),
    bassDistinctPitches: Math.min(16, bassPitches.length),
    bassRangeSemitones: bassRange,
    chordExtensionEvents,
    chordAvgVoicing,
    motifRangeSemitones: motifRange,
    inScalePercent:
      pitchedNoteCount > 0
        ? round((inScaleNoteCount / pitchedNoteCount) * 100)
        : 100,
  });
}

export function formatStyleEvidenceSummary(evidence: StyleEvidence): string {
  const kick =
    evidence.kickStepsInFirstBar.length > 0
      ? `kick ${evidence.kickStepsInFirstBar.join('/')}`
      : 'no kick on bar 1';
  return `${evidence.totalBars} bars · ${kick} · ${evidence.percussionHitsPerBar} perc/bar · bass ${evidence.bassRangeSemitones} st · chords ${evidence.chordAvgVoicing} voices · motif ${evidence.motifRangeSemitones} st`;
}
