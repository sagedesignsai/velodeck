import type { StudioGuideStep } from '../schemas/guide';
import type { PreviewNote, SongSection } from '../schemas/midi';
import type { DrumKitPatch, SynthPatch } from '../schemas/synth';
import type { StyleProfileId } from '../schemas/style';
import {
  DEMO_AMAPIANO_113BPM,
  type SandboxProjectPreset,
  type SandboxTrackPreset,
} from './demo-amapiano';

export interface VibeStarter extends SandboxProjectPreset {
  color: string;
  description: string;
  harmony: string;
  groove: string;
  styleProfileId?: StyleProfileId;
}

const fourBarArrangement: SongSection[] = [
  { section: 'intro', bars: 4 },
  { section: 'verse', bars: 8 },
  { section: 'chorus', bars: 8 },
  { section: 'bridge', bars: 4 },
  { section: 'chorus', bars: 8 },
  { section: 'outro', bars: 4 },
];

const note = (
  pitch: number,
  startBeat: number,
  durationBeats: number,
  velocity: number,
): PreviewNote => ({ pitch, startBeat, durationBeats, velocity });

const drumKit = (kitName: string, kickPitch = 52): DrumKitPatch => ({
  kitName,
  macros: { cutoff: 0.78, punch: 0.76, decay: 0.42, drive: 0.2, space: 0.12 },
  pads: [
    { midiNote: 36, label: 'Kick', voice: 'kick', pitchHz: kickPitch, decayMs: 180, tone: 0.48 },
    { midiNote: 38, label: 'Snare', voice: 'snare', pitchHz: 190, decayMs: 145, tone: 0.62 },
    { midiNote: 39, label: 'Clap', voice: 'clap', decayMs: 155, tone: 0.68 },
    { midiNote: 42, label: 'Closed Hat', voice: 'closedHat', decayMs: 65, tone: 0.82 },
    { midiNote: 46, label: 'Open Hat', voice: 'openHat', decayMs: 230, tone: 0.74 },
    { midiNote: 51, label: 'Ride', voice: 'perc', decayMs: 190, tone: 0.68 },
  ],
});

const lofiDrums = Array.from({ length: 4 }, (_, bar) => {
  const start = bar * 4;
  return [
    note(36, start, 0.32, bar === 2 ? 110 : 102),
    note(36, start + (bar % 2 === 0 ? 2.5 : 2.75), 0.28, 80),
    note(38, start + 1.04, 0.22, 105),
    note(38, start + 3.06, 0.22, 108),
    note(38, start + 3.75, 0.12, 42),
    ...[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((beat, index) =>
      note(42, start + beat + (index % 2 === 1 ? 0.045 : 0), 0.13, index % 2 === 0 ? 67 : 49),
    ),
  ];
}).flat();

const trapDrums = Array.from({ length: 4 }, (_, bar) => {
  const start = bar * 4;
  const kicks = bar === 0 ? [0, 2.75] : bar === 1 ? [0, 1.5, 3.25] : bar === 2 ? [0, 2.5] : [0, 1.75, 3.5];
  const hats = Array.from({ length: 8 }, (_, index) =>
    note(42, start + index * 0.5, 0.16, index % 2 === 0 ? 74 : 53),
  );
  const roll = bar === 1 || bar === 3
    ? [
        note(42, start + 3, 0.11, 48),
        note(42, start + 3 + 1 / 6, 0.11, 66),
        note(42, start + 3 + 2 / 6, 0.11, 86),
        note(42, start + 3.5, 0.11, 61),
        note(42, start + 3.625, 0.11, 72),
        note(42, start + 3.75, 0.11, 88),
      ]
    : [];
  return [
    ...kicks.map((beat, index) => note(36, start + beat, 0.3, index === 0 ? 112 : 94)),
    note(38, start + 2, 0.24, 108),
    note(39, start + 2.015, 0.2, 66),
    ...hats,
    ...roll,
  ];
}).flat();

const houseDrums = Array.from({ length: 4 }, (_, bar) => {
  const start = bar * 4;
  return [
    ...[0, 1, 2, 3].map((beat) => note(36, start + beat, 0.34, beat === 0 ? 112 : 103)),
    note(39, start + 1, 0.22, 93),
    note(39, start + 3, 0.22, 96),
    ...[0.5, 1.5, 2.5].map((beat, index) => note(42, start + beat, 0.15, index === 1 ? 78 : 68)),
    note(46, start + 3.5, 0.3, 78),
    ...[1.75, 3.75].map((beat) => note(51, start + beat, 0.12, 39)),
  ];
}).flat();

const bassPatch = (patchName: string, cutoffHz: number, decayMs: number): SynthPatch => ({
  patchName,
  engine: 'fm_subtractive',
  oscillators: [
    { type: 'sine', detuneCents: 0, octaveOffset: 0, gain: 0.86 },
    { type: 'triangle', detuneCents: -4, octaveOffset: 0, gain: 0.3 },
  ],
  filter: { type: 'lowpass', cutoffHz, resonance: 1.1 },
  envelope: { attackMs: 5, decayMs, sustain: 0.24, releaseMs: 100 },
  fx: [{ type: 'saturation', drive: 0.16 }],
  macros: { cutoff: 0.45, punch: 0.82, decay: 0.5, drive: 0.2, space: 0.06 },
});

const chordPatch = (patchName: string, cutoffHz: number, decayMs: number): SynthPatch => ({
  patchName,
  engine: 'fm_subtractive',
  oscillators: [
    { type: 'sine', detuneCents: 0, octaveOffset: 0, gain: 0.7 },
    { type: 'triangle', detuneCents: 5, octaveOffset: 1, gain: 0.24 },
  ],
  filter: { type: 'lowpass', cutoffHz, resonance: 1.05 },
  envelope: { attackMs: 14, decayMs, sustain: 0.42, releaseMs: 360 },
  fx: [{ type: 'reverb', decaySec: 1.6, mix: 0.2 }],
  macros: { cutoff: 0.6, punch: 0.36, decay: 0.62, drive: 0.1, space: 0.32 },
});

const leadPatch = (patchName: string, cutoffHz: number): SynthPatch => ({
  patchName,
  engine: 'fm_subtractive',
  oscillators: [
    { type: 'triangle', detuneCents: -3, octaveOffset: 0, gain: 0.66 },
    { type: 'sine', detuneCents: 4, octaveOffset: 1, gain: 0.24 },
  ],
  filter: { type: 'lowpass', cutoffHz, resonance: 1.7 },
  envelope: { attackMs: 6, decayMs: 230, sustain: 0.12, releaseMs: 190 },
  fx: [
    { type: 'delay', timeMs: 280, feedback: 0.24, mix: 0.2 },
    { type: 'reverb', decaySec: 1.35, mix: 0.16 },
  ],
  macros: { cutoff: 0.7, punch: 0.52, decay: 0.38, drive: 0.08, space: 0.25 },
});

function makeGuideSteps(
  style: string,
  tracks: SandboxTrackPreset[],
  details: Record<'drums' | 'bass' | 'chords' | 'melody', { preset: string; mixTip: string }>,
): StudioGuideStep[] {
  return tracks.map((track) => {
    const detail = details[track.role as keyof typeof details];
    return {
      id: `step-${track.role}`,
      trackRole: track.role,
      stockPlugin: track.role === 'drums' ? 'Drum Machine' : 'Instrument',
      presetPath: `${style} / ${detail.preset}`,
      placementInstruction: `Import ${track.fileName} as a four-bar loop. Preserve the MIDI velocities; the syncopation and phrase ending are part of the arrangement.`,
      mixTip: detail.mixTip,
      completed: false,
    };
  });
}

const lofiTracks: SandboxTrackPreset[] = [
  {
    id: 'trk-drums',
    name: 'Dusty Boom Bap',
    role: 'drums',
    fileName: '01_Dusty_BoomBap.mid',
    bars: 4,
    volume: 0.78,
    muted: false,
    solo: false,
    drumKit: drumKit('Dusty Boom Bap Kit', 48),
    notes: lofiDrums,
  },
  {
    id: 'trk-bass',
    name: 'Warm Upright Bass',
    role: 'bass',
    fileName: '02_Warm_Bass.mid',
    bars: 4,
    volume: 0.72,
    muted: false,
    solo: false,
    synthPatch: bassPatch('Muted Upright Bass', 560, 420),
    notes: [
      note(33, 0, 1.5, 91), note(40, 2.5, 0.65, 72), note(31, 3.25, 0.5, 58),
      note(29, 4, 1.5, 88), note(36, 6.5, 0.65, 69), note(38, 7.25, 0.45, 54),
      note(38, 8, 1.45, 89), note(45, 10.5, 0.65, 70), note(43, 11.25, 0.5, 56),
      note(31, 12, 1.45, 90), note(38, 14.5, 0.65, 72), note(35, 15.25, 0.5, 57),
    ],
  },
  {
    id: 'trk-chords',
    name: 'Rhodes Extensions',
    role: 'chords',
    fileName: '03_Rhodes_Am9_Fmaj9_Dm9_G13.mid',
    bars: 4,
    volume: 0.62,
    muted: false,
    solo: false,
    synthPatch: chordPatch('Worn Rhodes 9ths', 2100, 700),
    notes: [
      ...[57, 60, 64, 67, 71].map((pitch) => note(pitch, 0, 3.45, 76)),
      ...[53, 57, 60, 64, 67].map((pitch) => note(pitch, 4, 3.45, 73)),
      ...[50, 53, 57, 60, 64].map((pitch) => note(pitch, 8, 3.45, 75)),
      ...[43, 59, 62, 65, 69].map((pitch) => note(pitch, 12, 3.45, 77)),
    ],
  },
  {
    id: 'trk-melody',
    name: 'Tape-Worn Motif',
    role: 'melody',
    fileName: '04_Tape_Worn_Motif.mid',
    bars: 4,
    volume: 0.48,
    muted: false,
    solo: false,
    synthPatch: leadPatch('Soft Tape Bell', 2450),
    notes: [
      note(72, 0.5, 0.45, 71), note(76, 1.25, 0.6, 75), note(79, 2.5, 0.8, 78),
      note(76, 4.5, 0.45, 69), note(74, 5.25, 0.55, 74), note(72, 7, 0.75, 76),
      note(71, 8.5, 0.5, 72), note(74, 9.5, 0.5, 76), note(76, 10.75, 0.9, 79),
      note(74, 12.5, 0.5, 70), note(72, 13.5, 0.5, 72), note(67, 15, 0.7, 67),
    ],
  },
];

const trapTracks: SandboxTrackPreset[] = [
  {
    id: 'trk-drums',
    name: 'Half-Time Trap Kit',
    role: 'drums',
    fileName: '01_HalfTime_Trap_Drums.mid',
    bars: 4,
    volume: 0.82,
    muted: false,
    solo: false,
    drumKit: drumKit('Dark Trap Kit', 46),
    notes: trapDrums,
  },
  {
    id: 'trk-bass',
    name: 'Tuned 808',
    role: 'bass',
    fileName: '02_D_Minor_808.mid',
    bars: 4,
    volume: 0.86,
    muted: false,
    solo: false,
    synthPatch: {
      patchName: 'D1 808 Glide Starter',
      engine: 'fm_subtractive',
      oscillators: [
        { type: 'sine', detuneCents: 0, octaveOffset: 0, gain: 0.9, pitchEnv: { startSemitones: 12, decayMs: 72 } },
        { type: 'triangle', detuneCents: -2, octaveOffset: -1, gain: 0.24 },
      ],
      filter: { type: 'lowpass', cutoffHz: 360, resonance: 1.4 },
      envelope: { attackMs: 3, decayMs: 620, sustain: 0.3, releaseMs: 170 },
      fx: [{ type: 'saturation', drive: 0.28 }],
      macros: { cutoff: 0.36, punch: 0.88, decay: 0.68, drive: 0.3, space: 0.04 },
    },
    notes: [
      note(26, 0, 1.4, 114), note(26, 2.75, 0.45, 90), note(38, 3.5, 0.42, 84),
      note(34, 4, 1.35, 110), note(41, 6.5, 0.45, 86), note(34, 7.25, 0.4, 82),
      note(36, 8, 1.4, 112), note(43, 10.5, 0.5, 88), note(36, 11.5, 0.4, 80),
      note(26, 12, 1.45, 113), note(38, 14.5, 0.48, 91), note(26, 15.25, 0.42, 100),
    ],
  },
  {
    id: 'trk-chords',
    name: 'Dark Minor Stabs',
    role: 'chords',
    fileName: '03_Dm_Bb_C_Minor_Stabs.mid',
    bars: 4,
    volume: 0.48,
    muted: false,
    solo: false,
    synthPatch: chordPatch('Muted Noir Piano', 1450, 430),
    notes: [
      ...[50, 57, 62, 65].map((pitch) => note(pitch, 0, 2.5, 66)),
      ...[50, 53, 58, 62].map((pitch) => note(pitch, 4, 2.5, 64)),
      ...[48, 55, 60, 64].map((pitch) => note(pitch, 8, 2.5, 67)),
      ...[50, 57, 62, 65].map((pitch) => note(pitch, 12, 2.5, 65)),
    ],
  },
  {
    id: 'trk-melody',
    name: 'Distant Bell Motif',
    role: 'melody',
    fileName: '04_D_Minor_Bell_Motif.mid',
    bars: 4,
    volume: 0.43,
    muted: false,
    solo: false,
    synthPatch: leadPatch('Hollow Minor Bell', 2900),
    notes: [
      note(69, 0.5, 0.55, 77), note(65, 2.25, 0.6, 69),
      note(62, 4.5, 0.65, 72), note(65, 6.75, 0.7, 75),
      note(72, 8.5, 0.55, 79), note(69, 10.25, 0.6, 70),
      note(65, 12.5, 0.6, 72), note(62, 14.75, 0.9, 76),
    ],
  },
];

const houseTracks: SandboxTrackPreset[] = [
  {
    id: 'trk-drums',
    name: 'Four-on-the-Floor',
    role: 'drums',
    fileName: '01_FourOnTheFloor_Drums.mid',
    bars: 4,
    volume: 0.8,
    muted: false,
    solo: false,
    drumKit: drumKit('Deep House Kit', 50),
    notes: houseDrums,
  },
  {
    id: 'trk-bass',
    name: 'Offbeat Sub Bass',
    role: 'bass',
    fileName: '02_A_Minor_Offbeat_Bass.mid',
    bars: 4,
    volume: 0.76,
    muted: false,
    solo: false,
    synthPatch: bassPatch('Round House Sub', 510, 360),
    notes: [
      note(33, 0, 0.8, 95), note(40, 1.5, 0.55, 79), note(33, 2.5, 0.7, 86), note(40, 3.5, 0.5, 76),
      note(29, 4, 0.8, 93), note(36, 5.5, 0.55, 77), note(29, 6.5, 0.7, 84), note(36, 7.5, 0.5, 75),
      note(36, 8, 0.8, 94), note(43, 9.5, 0.55, 78), note(36, 10.5, 0.7, 85), note(43, 11.5, 0.5, 76),
      note(31, 12, 0.8, 95), note(38, 13.5, 0.55, 79), note(31, 14.5, 0.7, 86), note(38, 15.5, 0.4, 78),
    ],
  },
  {
    id: 'trk-chords',
    name: 'Offbeat Organ Stabs',
    role: 'chords',
    fileName: '03_Am7_Fmaj7_Cmaj7_G6_Stabs.mid',
    bars: 4,
    volume: 0.58,
    muted: false,
    solo: false,
    synthPatch: chordPatch('Airy House Organ', 2600, 480),
    notes: [
      ...[57, 60, 64, 67].map((pitch) => note(pitch, 0.5, 0.42, 73)),
      ...[57, 60, 64, 67].map((pitch) => note(pitch, 2.5, 0.42, 78)),
      ...[53, 57, 60, 64].map((pitch) => note(pitch, 4.5, 0.42, 72)),
      ...[53, 57, 60, 64].map((pitch) => note(pitch, 6.5, 0.42, 77)),
      ...[55, 60, 64, 67].map((pitch) => note(pitch, 8.5, 0.42, 73)),
      ...[55, 60, 64, 67].map((pitch) => note(pitch, 10.5, 0.42, 78)),
      ...[55, 59, 62, 64].map((pitch) => note(pitch, 12.5, 0.42, 74)),
      ...[55, 59, 62, 64].map((pitch) => note(pitch, 14.5, 0.42, 80)),
    ],
  },
  {
    id: 'trk-melody',
    name: 'Four-Note Vocal Lead',
    role: 'melody',
    fileName: '04_A_Minor_House_Hook.mid',
    bars: 4,
    volume: 0.46,
    muted: false,
    solo: false,
    synthPatch: leadPatch('Soft Vocal Pluck', 3400),
    notes: [
      note(72, 1.5, 0.5, 72), note(76, 3, 0.65, 78),
      note(69, 5.5, 0.5, 70), note(72, 7, 0.65, 75),
      note(67, 9.5, 0.5, 72), note(72, 11, 0.7, 79),
      note(74, 13.5, 0.5, 74), note(72, 15, 0.8, 82),
    ],
  },
];

const lofiGuides = makeGuideSteps('Lo-Fi Study', lofiTracks, {
  drums: { preset: 'Boom-bap / soft kick and snare', mixTip: 'Keep the snare warm and slightly behind the beat; trim low rumble below the kick fundamental.' },
  bass: { preset: 'Muted upright / rounded low end', mixTip: 'Keep the bass centered and short enough to leave the kick transient clear.' },
  chords: { preset: 'Rhodes / Am9–Fmaj9–Dm9–G13', mixTip: 'Let the 9ths ring, but high-pass below 120 Hz so the bass owns the low end.' },
  melody: { preset: 'Soft bell / tape-worn motif', mixTip: 'Keep the motif behind the Rhodes; use the delay return quietly rather than washing out the chord changes.' },
});

const trapGuides = makeGuideSteps('Dark Trap Bounce', trapTracks, {
  drums: { preset: 'Trap kit / half-time snare and hat rolls', mixTip: 'Keep the clap secondary to the snare and vary hat-roll velocity; leave beat three readable.' },
  bass: { preset: '808 / D1 root with pitch transient', mixTip: 'Tune the 808 to D; shorten notes where the next root arrives and check mono compatibility below 120 Hz.' },
  chords: { preset: 'Muted piano / Dm–Bb–C–Dm', mixTip: 'Keep chord attacks short and quiet so the sustained 808 and vocal pocket stay forward.' },
  melody: { preset: 'Hollow bell / sparse Aeolian motif', mixTip: 'Use the rests as part of the hook; avoid adding notes over the snare on beat three.' },
});

const houseGuides = makeGuideSteps('Deep House', houseTracks, {
  drums: { preset: 'House kit / four-on-the-floor', mixTip: 'Keep the kick consistent, with claps on beats two and four and a small gap before each kick transient.' },
  bass: { preset: 'Round sub / offbeat A-minor roots', mixTip: 'Keep the sub mono and use short notes; let the kick own the downbeats.' },
  chords: { preset: 'Organ / offbeat seventh-chord stabs', mixTip: 'High-pass the organ and keep its offbeat attacks even; avoid stacking low chord roots over the bass.' },
  melody: { preset: 'Vocal-style pluck / four-note hook', mixTip: 'Keep the hook simple and slightly behind the organ; automate its filter to build arrangement energy.' },
});

const amapianoStarter: VibeStarter = {
  ...DEMO_AMAPIANO_113BPM,
  id: 'amapiano',
  title: 'Amapiano Log Groove',
  styleProfileId: 'amapiano',
  color: 'text-[#22C55E]',
  description: 'A patient 113 BPM piano-house pocket: steady shaker pulse, syncopated log-drum answers, and open Rhodes voicings.',
  harmony: 'Fm7 – Dbmaj7 – Eb6 – Cm7  ·  i – ♭VI – ♭VII – v',
  groove: 'Four-on-the-floor foundation; log drum leaves gaps and answers the percussion.',
};

export const VIBE_STARTERS: VibeStarter[] = [
  amapianoStarter,
  {
    id: 'lofi',
    title: 'Lo-Fi Tape Study',
    targetDaw: 'fl_mobile',
    bpm: 85,
    musicalKey: 'C',
    scale: 'major',
    timeSignature: '4/4',
    songStructure: fourBarArrangement,
    tracks: lofiTracks,
    guideSteps: lofiGuides,
    color: 'text-[#FB923C]',
    description: 'A swung boom-bap loop with a warm Rhodes extension progression, restrained bass movement, and a short answering motif.',
    harmony: 'Am9 – Fmaj9 – Dm9 – G13  ·  vi9 – IVmaj9 – ii9 – V13',
    groove: '85 BPM; softened backbeat, ghost snare, alternating hat accents, and a lightly delayed offbeat.',
  },
  {
    id: 'trap',
    title: 'Dark Trap Bounce',
    targetDaw: 'fl_mobile',
    bpm: 140,
    musicalKey: 'D',
    scale: 'minor',
    timeSignature: '4/4',
    songStructure: fourBarArrangement,
    tracks: trapTracks,
    guideSteps: trapGuides,
    color: 'text-[#F59E0B]',
    description: 'A half-time D-minor beat with a tuned, pitch-transient 808, sparse minor stabs, and two deliberate hat-roll fills.',
    harmony: 'Dm – Bb – C – Dm  ·  i – ♭VI – ♭VII – i',
    groove: '140 BPM felt in half-time; snare on beat three, varied 808 syncopation, eighth-note hats, and short triplet/32nd rolls.',
  },
  {
    id: 'house',
    title: 'Deep House 124',
    targetDaw: 'fl_mobile',
    bpm: 124,
    musicalKey: 'A',
    scale: 'minor',
    timeSignature: '4/4',
    songStructure: fourBarArrangement,
    tracks: houseTracks,
    guideSteps: houseGuides,
    color: 'text-[#EC4899]',
    description: 'A club-ready four-on-the-floor foundation with an offbeat sub, clipped organ chords, and a compact vocal-style hook.',
    harmony: 'Am7 – Fmaj7 – Cmaj7 – G6  ·  i7 – ♭VImaj7 – ♭IIImaj7 – ♭VII6',
    groove: '124 BPM; kick on every beat, claps on two and four, offbeat hats and bass, with short syncopated organ stabs.',
  },
];

export const VIBE_STARTER_IDS = VIBE_STARTERS.map((starter) => starter.id);

export function getVibeStarterPreset(starterId: string): VibeStarter | undefined {
  return VIBE_STARTERS.find((starter) => starter.id === starterId);
}