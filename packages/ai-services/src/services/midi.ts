import { tool } from 'ai';
import { TargetDawSchema, type PreviewNote, type TrackRole } from '@velodeck/shared';
import dawMappings from '../../../shared/src/daw-mappings.json' with { type: 'json' };
import { z } from 'zod';

const noteToMidi = (notes: PreviewNote[], bpm: number, name: string) => {
  const encoder = new TextEncoder();
  const u16 = (value: number) => [(value >> 8) & 255, value & 255];
  const u32 = (value: number) => [
    (value >>> 24) & 255,
    (value >>> 16) & 255,
    (value >>> 8) & 255,
    value & 255,
  ];
  const variableLength = (value: number) => {
    let buffer = value & 0x7f;
    const bytes: number[] = [];
    while ((value >>= 7)) {
      buffer <<= 8;
      buffer |= (value & 0x7f) | 0x80;
    }
    while (true) {
      bytes.push(buffer & 255);
      if (buffer & 0x80) buffer >>= 8;
      else break;
    }
    return bytes;
  };

  const events: Array<{ tick: number; order: number; bytes: number[] }> = [];
  const ticksPerBeat = 480;
  for (const note of notes) {
    const start = Math.max(0, Math.round(note.startBeat * ticksPerBeat));
    const end = start + Math.max(1, Math.round(note.durationBeats * ticksPerBeat));
    events.push({ tick: start, order: 1, bytes: [0x90, note.pitch, note.velocity] });
    events.push({ tick: end, order: 0, bytes: [0x80, note.pitch, 0] });
  }
  events.sort((a, b) => a.tick - b.tick || a.order - b.order);

  const track: number[] = [];
  const nameBytes = [...encoder.encode(name)];
  track.push(0, 0xff, 0x03, ...variableLength(nameBytes.length), ...nameBytes);
  const microsecondsPerBeat = Math.round(60_000_000 / bpm);
  track.push(0, 0xff, 0x51, 3, ...[
    (microsecondsPerBeat >> 16) & 255,
    (microsecondsPerBeat >> 8) & 255,
    microsecondsPerBeat & 255,
  ]);

  let previousTick = 0;
  for (const event of events) {
    track.push(...variableLength(event.tick - previousTick), ...event.bytes);
    previousTick = event.tick;
  }
  track.push(0, 0xff, 0x2f, 0);
  return Buffer.from([
    ...encoder.encode('MThd'), ...u32(6), ...u16(0), ...u16(1), ...u16(ticksPerBeat),
    ...encoder.encode('MTrk'), ...u32(track.length), ...track,
  ]).toString('base64');
};

const createStem = (
  role: TrackRole,
  fileName: string,
  notes: PreviewNote[],
  bpm: number,
  section = 'chorus',
) => ({
  trackRole: role,
  section,
  bars: Math.max(1, Math.ceil(Math.max(0, ...notes.map((note) => note.startBeat + note.durationBeats)) / 4)),
  fileName,
  midiBase64: noteToMidi(notes, bpm, fileName.replace(/\.mid$/i, '')),
  previewNotes: notes,
});
export type GeneratedMidiStem = ReturnType<typeof createStem>;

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
