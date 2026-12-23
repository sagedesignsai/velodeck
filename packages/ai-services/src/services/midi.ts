import { tool } from 'ai';
import {
  getVibeStarterPreset,
  getStyleProfile,
  StyleProfileIdSchema,
  StudioMusicalKeySchema,
  StudioScaleSchema,
  TargetDawSchema,
  type DrumKitPatch,
  type PreviewNote,
  type TrackEffect,
  type SynthPatch,
} from '@velodeck/shared';
import dawMappings from '../../../shared/src/daw-mappings.json' with { type: 'json' };
import { z } from 'zod';
import { buildStyleProfileBeat } from './style-composer';
import { createStem, type GeneratedMidiStem } from './stem-builder';

export { createStem, type GeneratedMidiStem };

export interface MidiPersistenceResult {
  success: boolean;
  persisted: boolean;
  packId?: string;
  artifactIds?: string[];
  failedFiles?: string[];
  reason?: string;
}

const NOTE_NAMES: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5,
  'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
};
const PITCH_CLASS_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const SCALE_INTERVALS: Record<string, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  pentatonic_minor: [0, 3, 5, 7, 10],
  pentatonic_major: [0, 2, 4, 7, 9],
  blues: [0, 3, 5, 6, 7, 10],
};
const CHORD_SYMBOL_SCHEMA = z
  .string()
  .trim()
  .regex(/^[A-G](?:#|b)?(?:maj7|m7|dim|aug|m|min|7|6)?$/i);

function normalizeNoteName(note: string): string {
  const trimmed = note.trim();
  return trimmed.length > 1
    ? `${trimmed[0]!.toUpperCase()}${trimmed.slice(1)}`
    : trimmed.toUpperCase();
}

function getKeyRoot(note: string): number {
  const root = note.trim().match(/^[A-G](?:#|b)?/i)?.[0] ?? note;
  return NOTE_NAMES[normalizeNoteName(root)] ?? 0;
}

function defaultChordProgression(key: string, scaleName: string): string[] {
  const intervals = SCALE_INTERVALS[scaleName.trim().toLowerCase()] ?? SCALE_INTERVALS.minor!;
  const root = getKeyRoot(key);
  const degrees = [0, 5, 3, 4];
  return degrees.map((degree) => {
    const position = degree % intervals.length;
    const octave = Math.floor(degree / intervals.length) * 12;
    const rootInterval = intervals[position]! + octave;
    const thirdPosition = (position + 2) % intervals.length;
    const fifthPosition = (position + 4) % intervals.length;
    const third = intervals[thirdPosition]! + (position + 2 >= intervals.length ? 12 : 0);
    const fifth = intervals[fifthPosition]! + (position + 4 >= intervals.length ? 12 : 0);
    const thirdInterval = third - intervals[position]!;
    const fifthInterval = fifth - intervals[position]!;
    const quality =
      thirdInterval === 3 && fifthInterval === 6
        ? 'dim'
        : thirdInterval === 4 && fifthInterval === 8
          ? 'aug'
          : thirdInterval === 3
            ? 'm'
            : '';
    return `${PITCH_CLASS_NAMES[(root + rootInterval) % 12]}${quality}`;
  });
}

function chordPitches(symbol: string, octave = 3) {
  const match = symbol.trim().match(/^([A-G](?:#|b)?)(.*)$/i);
  const rootName = normalizeNoteName(match?.[1] ?? 'C');
  const quality = (match?.[2] ?? '').toLowerCase();
  const root = 12 * (octave + 1) + (NOTE_NAMES[rootName] ?? 0);
  const intervals =
    ['m7', 'min7'].includes(quality) ? [0, 3, 7, 10]
      : ['maj7', 'm7maj'].includes(quality) ? [0, 4, 7, 11]
        : quality === 'dim' ? [0, 3, 6]
          : quality === 'aug' ? [0, 4, 8]
        : ['m', 'min'].includes(quality) ? [0, 3, 7]
          : quality === '7' ? [0, 4, 7, 10]
            : quality === '6' ? [0, 4, 7, 9] : [0, 4, 7];
  return intervals.map((interval) => root + interval);
}

export interface BeatSectionPlan {
  section: string;
  bars: number;
  energy: number;
}

export interface OriginalBeatPlan {
  title: string;
  bpm: number;
  musicalKey: string;
  scale: string;
  groove: 'boom_bap' | 'neo_soul' | 'broken_beat' | 'lofi_hip_hop';
  swing: number;
  chordProgression: string[];
  motifDegrees: number[];
  structure: BeatSectionPlan[];
}

const CHILL_TRACK_EFFECTS: Record<'drums' | 'bass' | 'chords' | 'melody', TrackEffect[]> = {
  drums: [
    { type: 'reverb', enabled: true, decaySec: 0.55, mix: 0.1 },
  ],
  bass: [
    { type: 'filter', enabled: true, mode: 'lowpass', cutoffHz: 2_600, resonance: 0.8, mix: 0.35 },
  ],
  chords: [
    { type: 'chorus', enabled: true, rateHz: 0.32, depthMs: 8, mix: 0.18 },
    { type: 'reverb', enabled: true, decaySec: 1.8, mix: 0.2 },
  ],
  melody: [
    { type: 'tapeEcho', enabled: true, timeMs: 360, feedback: 0.28, toneHz: 4_600, mix: 0.2 },
    { type: 'reverb', enabled: true, decaySec: 1.5, mix: 0.16 },
  ],
};

function soundForRole(
  role: 'drums' | 'bass' | 'chords' | 'melody',
): {
  name: string;
  volume: number;
  synthPatch?: SynthPatch;
  drumKit?: DrumKitPatch;
  effects: TrackEffect[];
} {
  const template = getVibeStarterPreset('lofi')?.tracks.find((track) => track.role === role);
  if (!template) throw new Error(`No sound template exists for the ${role} role.`);
  return {
    name: template.name,
    volume: role === 'drums' ? 0.78 : role === 'bass' ? 0.72 : role === 'chords' ? 0.58 : 0.44,
    ...(template.synthPatch ? { synthPatch: structuredClone(template.synthPatch) } : {}),
    ...(template.drumKit ? { drumKit: structuredClone(template.drumKit) } : {}),
    effects: structuredClone(CHILL_TRACK_EFFECTS[role]),
  };
}

function scalePitchClasses(key: string, scaleName: string): number[] {
  const intervals = SCALE_INTERVALS[scaleName.toLowerCase()] ?? SCALE_INTERVALS.minor!;
  const root = getKeyRoot(key);
  return intervals.map((interval) => (root + interval) % 12);
}

/** Creates one section-aware, sound-designed four-part arrangement. */
export function buildOriginalBeatStems(
  plan: OriginalBeatPlan,
): GeneratedMidiStem[] {
  const totalBars = plan.structure.reduce((sum, section) => sum + section.bars, 0);
  if (totalBars < 8 || totalBars > 32) {
    throw new RangeError('Original beat arrangements must be 8–32 bars long.');
  }
  if (plan.chordProgression.length === 0 || plan.motifDegrees.length < 3) {
    throw new Error('A chord progression and a short melodic motif are required.');
  }

  const drums: PreviewNote[] = [];
  const bass: PreviewNote[] = [];
  const chords: PreviewNote[] = [];
  const melody: PreviewNote[] = [];
  const scalePitches = scalePitchClasses(plan.musicalKey, plan.scale);
  const subdivisions = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];
  let absoluteBar = 0;

  for (const section of plan.structure) {
    const sectionName = section.section.toLowerCase();
    for (let localBar = 0; localBar < section.bars; localBar++, absoluteBar++) {
      const barBeat = absoluteBar * 4;
      const isLastBar = localBar === section.bars - 1;
      const isSparse = sectionName.includes('intro') || sectionName.includes('outro') ||
        sectionName.includes('bridge');
      const isBrokenBeat = plan.groove === 'broken_beat';
      const isNeoSoul = plan.groove === 'neo_soul';
      const energy = Math.max(0, Math.min(1, section.energy));
      const chord = plan.chordProgression[absoluteBar % plan.chordProgression.length]!;
      const chordTones = chordPitches(chord, 3);
      const root = chordTones[0]!;
      const fifth = chordTones[2] ?? root + 7;
      const barVariant = (absoluteBar + localBar) % 4;

      // Boom-bap backbeat with energy-based kick variation and understated ghost notes.
      const kickBeats = isBrokenBeat
        ? [0, ...(energy > 0.48 ? [1.75, 3.25] : [2.75])]
        : [0, ...(energy > 0.48 ? [2.5] : [])];
      if (barVariant === 1 && energy > 0.62) kickBeats.push(3.25);
      if (barVariant === 3 && energy > 0.55) kickBeats.push(1.75);
      for (const [index, beat] of kickBeats.entries()) {
        drums.push({
          pitch: 36,
          startBeat: barBeat + beat,
          durationBeats: 0.28,
          velocity: Math.round(84 + energy * 24 - index * 6),
        });
      }
      for (const beat of isBrokenBeat ? [1.5, 3.25] : [1, 3]) {
        drums.push({
          pitch: 38,
          startBeat: barBeat + beat + (beat > 2 ? plan.swing * 0.12 : 0),
          durationBeats: 0.22,
          velocity: Math.round(89 + energy * 20 + (beat > 2 ? 2 : 0)),
        });
      }
      if (barVariant === 2 || isLastBar && !isSparse) {
        drums.push({
          pitch: 38,
          startBeat: barBeat + 3.72,
          durationBeats: 0.12,
          velocity: Math.round(36 + energy * 16),
          roll: isLastBar ? '1/16' : undefined,
        });
      }
      if (!isSparse || localBar > 0) {
        for (const [index, beat] of subdivisions.entries()) {
          if (energy < 0.35 && index % 2 === 1) continue;
          if (barVariant === 0 && index === 6) continue;
          drums.push({
            pitch: index === 7 && energy > 0.72 && barVariant === 3 ? 46 : 42,
            startBeat: barBeat + beat + (index % 2 ? plan.swing * 0.16 : 0),
            durationBeats: 0.12,
            velocity: Math.round((index % 2 ? 43 : 65) + energy * 20 + ((index + barVariant) % 3) * 4),
          });
        }
      }

      // Voiced, syncopated chord stabs; the section's energy changes their density.
      const chordHits = isSparse
        ? [0]
        : isNeoSoul
          ? [0, 1.75 + plan.swing * 0.12, 3.25]
        : energy > 0.72
          ? [0, 1.5 + plan.swing * 0.12, 2.75]
          : [0, 2.5 + plan.swing * 0.12];
      for (const hit of chordHits) {
        const inversion = barVariant % chordTones.length;
        const voiced = chordTones.map((pitch, index) =>
          pitch + (index < inversion ? 12 : 0),
        );
        for (const [voice, pitch] of voiced.entries()) {
          chords.push({
            pitch,
            startBeat: barBeat + hit,
            durationBeats: isSparse ? 3.65 : hit === 0 ? 1.35 : 0.62,
            velocity: Math.round((hit === 0 ? 68 : 56) + energy * 17 - voice * 2),
          });
        }
      }

      // Bass alternates root, fifth, and chord-tone pickups instead of repeating one note.
      bass.push({
        pitch: root - 12,
        startBeat: barBeat,
        durationBeats: 1.1 + (barVariant % 2) * 0.2,
        velocity: Math.round(91 + energy * 18),
      });
      bass.push({
        pitch: (barVariant % 2 === 0 ? fifth : chordTones[1] ?? fifth) - 12,
        startBeat: barBeat + (barVariant === 2 ? 1.75 : 2.5 + plan.swing * 0.1),
        durationBeats: 0.58,
        velocity: Math.round(68 + energy * 20),
      });
      if (energy > 0.58 && barVariant !== 0) {
        bass.push({
          pitch: (barVariant === 3 ? root + 12 : fifth) - 12,
          startBeat: barBeat + 3.45,
          durationBeats: 0.32,
          velocity: Math.round(54 + energy * 18),
          tune: barVariant === 3 ? 0.04 : undefined,
        });
      }

      // A recurring motif gets small phrase endings and section-dependent space.
      const melodyHitBeats = energy < 0.38
        ? [0.75, 2.75]
        : energy > 0.72
          ? [0.5, 1.75, 2.75, 3.5]
          : [0.5, 1.75, 3];
      for (const [index, beat] of melodyHitBeats.entries()) {
        const degreeIndex = (localBar * 2 + index + (barVariant === 2 ? 1 : 0)) % plan.motifDegrees.length;
        const degree = plan.motifDegrees[degreeIndex]!;
        const pitch = 72 + scalePitches[degree % scalePitches.length]!;
        melody.push({
          pitch: pitch + (isLastBar && index === melodyHitBeats.length - 1 ? -12 : 0),
          startBeat: barBeat + beat + (index % 2 ? plan.swing * 0.08 : 0),
          durationBeats: index === melodyHitBeats.length - 1 ? 0.7 : 0.38,
          velocity: Math.round(55 + energy * 24 + (degreeIndex % 3) * 3),
          ...(isLastBar && index === melodyHitBeats.length - 1
            ? { roll: '1/16' as const }
            : {}),
          pan: index % 2 ? 0.08 : -0.08,
        });
      }
    }
  }

  const stemConfig = [
    {
      role: 'drums' as const,
      fileName: '01_Dusty_Drums.mid',
      notes: drums,
      name: 'Dusty Pocket Drums',
      template: soundForRole('drums'),
    },
    {
      role: 'bass' as const,
      fileName: '02_Warm_Bass.mid',
      notes: bass,
      name: 'Warm Sub Bass',
      template: soundForRole('bass'),
    },
    {
      role: 'chords' as const,
      fileName: '03_Soul_Chords.mid',
      notes: chords,
      name: 'Worn Rhodes Chords',
      template: soundForRole('chords'),
    },
    {
      role: 'melody' as const,
      fileName: '04_Answering_Motif.mid',
      notes: melody,
      name: 'Soft Answering Motif',
      template: soundForRole('melody'),
    },
  ];
  return stemConfig.map(({ role, fileName, notes, name, template }) =>
    createStem(role, fileName, notes, plan.bpm, 'full_arrangement', {
      ...template,
      name,
    }),
  );
}

export function createMidiTools(
  context: {
    targetDaw: z.infer<typeof TargetDawSchema>;
    bpm: number;
    musicalKey: string;
    scale: string;
  },
  options?: {
    onGenerateStems?: (
      stems: GeneratedMidiStem[],
    ) => Promise<MidiPersistenceResult>;
    /** Hide the legacy parameter-lock tool when the host has no target DAW. */
    includeParameterLock?: boolean;
  },
) {
  const { targetDaw, bpm, musicalKey, scale } = context;
  const mapping = dawMappings[targetDaw];
  const finishGeneratedStems = async (stems: GeneratedMidiStem[]) => {
    const persistence =
      (await options?.onGenerateStems?.(stems)) ??
      ({
        success: true,
        persisted: false,
        reason: 'Generated for preview only.',
      } satisfies MidiPersistenceResult);
    const previewStems = stems.map(({ midiBase64: _midiBase64, ...stem }) => stem);
    return { ...persistence, previewStems };
  };

  return {
    ...(options?.includeParameterLock === false
      ? {}
      : {
          lock_project_parameters: tool({
            description: 'Validate and return the active project musical settings and canonical DAW mapping before creating MIDI.',
            inputSchema: z.object({
              structure: z.array(z.object({ section: z.string(), bars: z.number().int().min(1).max(64) })).optional(),
            }),
            execute: async ({ structure = [{ section: 'chorus', bars: 4 }] }) => ({
              targetDaw,
              dawLabel: mapping.label,
              bpm,
              key: musicalKey,
              scale,
              structure,
              dawConfig: mapping,
            }),
          }),
        }),

    compose_original_beat: tool({
      description:
        'Compose a complete original, section-aware 8–32 bar beat as four coordinated MIDI stems. Prefer a styleProfile for genre requests: amapiano, sa_afropop, sa_gospel, gqom, kwaito, sa_hiphop_trap, sa_hiphop_boombap, sa_hiphop_local, pop, or afrobeats. The profile deterministically supplies the voicings, groove, bass cells, motif, sound patches, and review evidence, and returns styleEvidence alongside the stems. A custom structure may override the profile sections. Legacy custom writing uses one of the groove enum values with chordProgression, motifDegrees, and structure. Use this instead of the one-loop MIDI generators for complete beats.',
      inputSchema: z
        .object({
          title: z.string().trim().min(1).max(80),
          bpm: z.number().int().min(40).max(240),
          musicalKey: StudioMusicalKeySchema,
          scale: StudioScaleSchema,
          styleProfile: StyleProfileIdSchema.optional(),
          groove: z.enum(['boom_bap', 'neo_soul', 'broken_beat', 'lofi_hip_hop']).optional(),
          swing: z.number().min(0).max(0.35).optional(),
          seed: z.number().int().min(0).max(2_147_483_647).optional(),
          chordProgression: z.array(CHORD_SYMBOL_SCHEMA).min(2).max(16).optional(),
          motifDegrees: z.array(z.number().int().min(0).max(6)).min(3).max(8).optional(),
          structure: z.array(
            z.object({
              section: z.string().trim().min(1).max(24),
              bars: z.number().int().min(1).max(16),
              energy: z.number().min(0).max(1),
            }),
          ).min(2).max(8).refine(
            (sections) => {
              const total = sections.reduce((sum, section) => sum + section.bars, 0);
              return total >= 8 && total <= 32;
            },
            'The complete arrangement must be 8–32 bars long.',
          ).optional(),
        })
        .superRefine((value, ctx) => {
          if (value.styleProfile) return;
          if (!value.groove) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['groove'],
              message: 'Provide a styleProfile or a legacy groove.',
            });
          }
          if (!value.chordProgression) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['chordProgression'],
              message: 'chordProgression is required without a styleProfile.',
            });
          }
          if (!value.motifDegrees) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['motifDegrees'],
              message: 'motifDegrees is required without a styleProfile.',
            });
          }
          if (!value.structure) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['structure'],
              message: 'structure is required without a styleProfile.',
            });
          }
        }),
      execute: async (plan) => {
        try {
          if (plan.styleProfile) {
            const result = buildStyleProfileBeat({
              title: plan.title,
              bpm: plan.bpm,
              musicalKey: plan.musicalKey,
              scale: plan.scale,
              styleProfile: plan.styleProfile,
              ...(plan.seed !== undefined ? { seed: plan.seed } : {}),
              ...(plan.swing !== undefined ? { swing: plan.swing } : {}),
              ...(plan.structure ? { structure: plan.structure } : {}),
            });
            const persistence = await finishGeneratedStems(result.stems);
            return {
              title: plan.title,
              bpm: plan.bpm,
              musicalKey: plan.musicalKey,
              scale: plan.scale,
              styleProfile: result.profile,
              styleProfileId: result.profile.id,
              styleEvidence: result.evidence,
              structure: plan.structure ?? getStyleProfile(plan.styleProfile)?.sections ?? [],
              totalBars: result.totalBars,
              ...persistence,
            };
          }
          if (
            !plan.groove ||
            !plan.chordProgression ||
            !plan.motifDegrees ||
            !plan.structure
          ) {
            throw new Error('A legacy beat requires groove, chords, motif, and structure.');
          }
          const legacyPlan: OriginalBeatPlan = {
            title: plan.title,
            bpm: plan.bpm,
            musicalKey: plan.musicalKey,
            scale: plan.scale,
            groove: plan.groove,
            swing: plan.swing ?? 0.08,
            chordProgression: plan.chordProgression,
            motifDegrees: plan.motifDegrees,
            structure: plan.structure,
          };
          const stems = buildOriginalBeatStems(legacyPlan);
          const persistence = await finishGeneratedStems(stems);
          return {
            title: plan.title,
            bpm: plan.bpm,
            musicalKey: plan.musicalKey,
            scale: plan.scale,
            structure: legacyPlan.structure,
            totalBars: legacyPlan.structure.reduce(
              (sum, section) => sum + section.bars,
              0,
            ),
            ...persistence,
          };
        } catch (error) {
          return {
            success: false,
            persisted: false,
            reason: error instanceof Error
              ? error.message.slice(0, 300)
              : 'The original beat could not be composed.',
            previewStems: [],
          };
        }
      },
    }),

    generate_drum_midi: tool({
      description: 'Generate deterministic drum MIDI notes and a playable base64 Standard MIDI file for the active DAW.',
      inputSchema: z.object({
        genre: z.string().min(1),
        section: z.string().default('chorus'),
        bars: z.number().int().min(1).max(32).default(4),
        swing: z.number().min(0).max(0.5).default(0.08),
      }),
      execute: async ({ genre, section, bars, swing }) => {
        const notes: PreviewNote[] = [];
        const house = /house|amapiano/i.test(genre);
        for (let bar = 0; bar < bars; bar++) {
          const base = bar * 4;
          for (const step of (house ? [0, 1, 2, 3] : [0, 1.5, 2.5])) {
            notes.push({ pitch: 36, startBeat: base + step, durationBeats: 0.5, velocity: 110 });
          }
          for (const step of [1, 3]) {
            notes.push({ pitch: 38, startBeat: base + step, durationBeats: 0.25, velocity: 100 });
          }
          for (let eighth = 0; eighth < 8; eighth++) {
            const offset = eighth * 0.5 + (eighth % 2 ? swing * 0.25 : 0);
            notes.push({ pitch: 42, startBeat: base + offset, durationBeats: 0.25, velocity: eighth % 2 ? 76 : 90 });
          }
        }

        const stems =
          targetDaw === 'fl_desktop'
              ? ([['Kick', 36], ['Snare', 38], ['Hat', 42]] as const).map(([name, pitch]) =>
                createStem('drums', `01_${name}_${section}_C5.mid`, notes.filter((n) => n.pitch === pitch).map((n) => ({ ...n, pitch: 'defaultRootMidi' in mapping ? mapping.defaultRootMidi : 60 })), bpm, section),
              )
            : [createStem('drums', `01_Drums_${section}.mid`, notes, bpm, section)];
        const result = await finishGeneratedStems(stems);
        return {
          trackRole: 'drums',
          mode: mapping.drumMode,
          previewNotes: notes,
          ...result,
        };
      },
    }),

    generate_harmonic_midi: tool({
      description: 'Generate a chord progression MIDI stem and preview notes in the active key.',
      inputSchema: z.object({
        chordProgression: z.array(CHORD_SYMBOL_SCHEMA).min(1).max(16).optional(),
        rhythmStyle: z.enum(['sustained', 'chopped']).default('sustained'),
        bars: z.number().int().min(1).max(32).default(4),
      }),
      execute: async ({ chordProgression, rhythmStyle, bars }) => {
        const progression = chordProgression ?? defaultChordProgression(musicalKey, scale);
        const notes: PreviewNote[] = [];
        for (let bar = 0; bar < bars; bar++) {
          const pitches = chordPitches(progression[bar % progression.length]!);
          for (const hit of (rhythmStyle === 'chopped' ? [0, 1.5, 3] : [0])) {
            for (const pitch of pitches) {
              notes.push({ pitch, startBeat: bar * 4 + hit, durationBeats: rhythmStyle === 'chopped' ? 0.75 : 3.5, velocity: 84 });
            }
          }
        }
        const result = await finishGeneratedStems([
          createStem('chords', '03_Chords.mid', notes, bpm),
        ]);
        return { trackRole: 'chords', ...result };
      },
    }),

    generate_bass_and_melody_midi: tool({
      description: 'Generate a scale-locked bass line and counter-melody MIDI stems.',
      inputSchema: z.object({
        chordProgression: z.array(CHORD_SYMBOL_SCHEMA).min(1).max(16).optional(),
        bars: z.number().int().min(1).max(32).default(4),
        style: z.string().default('amapiano'),
      }),
      execute: async ({ chordProgression, bars, style }) => {
        const progression = chordProgression ?? defaultChordProgression(musicalKey, scale);
        const bass: PreviewNote[] = [];
        const melody: PreviewNote[] = [];
        const intervals = SCALE_INTERVALS[scale.toLowerCase()] ?? SCALE_INTERVALS.minor;
        const keyRoot = getKeyRoot(musicalKey);
        const scalePitches = intervals.map((interval) => 60 + keyRoot + interval);
        for (let bar = 0; bar < bars; bar++) {
          const root = chordPitches(progression[bar % progression.length]!, 2)[0]! - 12;
          for (const [offset, duration, velocity] of [[0, 0.75, 112], [1.5, 0.5, 102], [2.75, 0.5, 108]]) {
            bass.push({ pitch: root, startBeat: bar * 4 + offset!, durationBeats: duration!, velocity: velocity! });
          }
          [0.5, 1.5, 2.5].forEach((offset, index) => {
            melody.push({ pitch: scalePitches[(bar + index) % scalePitches.length]!, startBeat: bar * 4 + offset, durationBeats: 0.5, velocity: 88 });
          });
        }
        const result = await finishGeneratedStems([
          createStem('bass', '02_Bass.mid', bass, bpm),
          createStem('melody', '04_Melody.mid', melody, bpm),
        ]);
        return { style, ...result };
      },
    }),
  };
}
