import type {
  ArrangementClip,
  PreviewNote,
  SongSection,
  TargetDaw,
  TrackRole,
  TrackScaleOverride,
} from '../schemas/midi';
import type { DrumKitPatch, SynthPatch, TrackEffect } from '../schemas/synth';
import type { SamplerPatch } from '../schemas/sampler';
import type { StudioGuideStep } from '../schemas/guide';

export interface SandboxTrackPreset {
  id: string;
  name: string;
  role: TrackRole;
  fileName: string;
  bars: number;
  volume: number;
  muted: boolean;
  solo: boolean;
  notes: PreviewNote[];
  arrangementClips?: ArrangementClip[];
  synthPatch?: SynthPatch;
  samplerPatch?: SamplerPatch;
  drumKit?: DrumKitPatch;
  effects?: TrackEffect[];
  scaleOverride?: TrackScaleOverride;
}

export interface SandboxProjectPreset {
  id: string;
  title: string;
  targetDaw: TargetDaw;
  bpm: number;
  musicalKey: string;
  scale: string;
  timeSignature: string;
  songStructure?: SongSection[];
  tracks: SandboxTrackPreset[];
  guideSteps: StudioGuideStep[];
}

export const DEMO_AMAPIANO_113BPM: SandboxProjectPreset = {
  id: 'demo-amapiano-113',
  title: 'Demo_Amapiano_113BPM',
  targetDaw: 'fl_mobile',
  bpm: 113,
  musicalKey: 'F',
  scale: 'minor',
  timeSignature: '4/4',
  songStructure: [
    { section: 'intro', bars: 4 },
    { section: 'verse', bars: 8 },
    { section: 'chorus', bars: 8 },
    { section: 'bridge', bars: 4 },
    { section: 'chorus', bars: 8 },
    { section: 'outro', bars: 4 },
  ],
  tracks: [
    {
      id: 'trk-drums',
      name: 'Drums 1',
      role: 'drums',
      fileName: '01_Drums_Amapiano.mid',
      bars: 4,
      volume: 0.88,
      muted: false,
      solo: false,
      drumKit: {
        kitName: 'Amapiano_Shaker_Kit_v1',
        macros: { cutoff: 0.8, punch: 0.75, decay: 0.4, drive: 0.25, space: 0.15 },
        pads: [
          { midiNote: 36, label: 'Kick', voice: 'kick', pitchHz: 52, decayMs: 220, tone: 0.5 },
          { midiNote: 38, label: 'Rim/Snare', voice: 'snare', pitchHz: 210, decayMs: 140, tone: 0.6 },
          { midiNote: 39, label: 'Clap', voice: 'clap', decayMs: 160, tone: 0.7 },
          { midiNote: 42, label: 'Shaker', voice: 'closedHat', decayMs: 75, tone: 0.8 },
          { midiNote: 46, label: 'Open Hat', voice: 'openHat', decayMs: 240, tone: 0.75 },
        ],
      },
      notes: [
        // 4-bar four-on-the-floor kick + syncopated rim & shaker groove
        ...[0, 1, 2, 3].flatMap((bar) => {
          const b = bar * 4;
          return [
            { pitch: 36, startBeat: b + 0, durationBeats: 0.5, velocity: 112 },
            { pitch: 36, startBeat: b + 1, durationBeats: 0.5, velocity: 104 },
            { pitch: 36, startBeat: b + 2, durationBeats: 0.5, velocity: 110 },
            { pitch: 36, startBeat: b + 3, durationBeats: 0.5, velocity: 104 },
            { pitch: 38, startBeat: b + 0.75, durationBeats: 0.25, velocity: 88 },
            { pitch: 38, startBeat: b + 2.5, durationBeats: 0.25, velocity: 94 },
            { pitch: 39, startBeat: b + 1, durationBeats: 0.25, velocity: 82 },
            { pitch: 39, startBeat: b + 3, durationBeats: 0.25, velocity: 84 },
            { pitch: 42, startBeat: b + 0.25, durationBeats: 0.25, velocity: 72 },
            { pitch: 42, startBeat: b + 0.5, durationBeats: 0.25, velocity: 90 },
            { pitch: 42, startBeat: b + 1.25, durationBeats: 0.25, velocity: 70 },
            { pitch: 42, startBeat: b + 1.5, durationBeats: 0.25, velocity: 92 },
            { pitch: 42, startBeat: b + 2.25, durationBeats: 0.25, velocity: 72 },
            { pitch: 42, startBeat: b + 2.5, durationBeats: 0.25, velocity: 90 },
            { pitch: 42, startBeat: b + 3.25, durationBeats: 0.25, velocity: 74 },
            { pitch: 46, startBeat: b + 3.5, durationBeats: 0.5, velocity: 86 },
          ];
        }),
      ],
    },
    {
      id: 'trk-bass',
      name: 'Log Bass',
      role: 'bass',
      fileName: '02_LogBass_Fmin.mid',
      bars: 4,
      volume: 0.85,
      muted: false,
      solo: false,
      synthPatch: {
        patchName: 'Sub_Log_Drum_v1',
        engine: 'fm_subtractive',
        oscillators: [
          {
            type: 'sine',
            detuneCents: 0,
            octaveOffset: 0,
            gain: 0.9,
            pitchEnv: { startSemitones: 24, decayMs: 65 },
          },
          { type: 'triangle', detuneCents: -5, octaveOffset: 0, gain: 0.4 },
        ],
        filter: { type: 'lowpass', cutoffHz: 420, resonance: 2.8 },
        envelope: { attackMs: 4, decayMs: 320, sustain: 0.15, releaseMs: 160 },
        fx: [{ type: 'saturation', drive: 0.35 }],
        macros: { cutoff: 0.4, punch: 0.85, decay: 0.55, drive: 0.35, space: 0.08 },
      },
      notes: [
        // F1 (29), Db1 (25), Eb1 (27), C1 (24) syncopated log drum bounce
        { pitch: 29, startBeat: 0, durationBeats: 0.75, velocity: 115 },
        { pitch: 29, startBeat: 1.5, durationBeats: 0.5, velocity: 105 },
        { pitch: 41, startBeat: 2.75, durationBeats: 0.5, velocity: 110 },
        { pitch: 25, startBeat: 4, durationBeats: 0.75, velocity: 112 },
        { pitch: 25, startBeat: 5.5, durationBeats: 0.5, velocity: 102 },
        { pitch: 37, startBeat: 6.75, durationBeats: 0.5, velocity: 108 },
        { pitch: 27, startBeat: 8, durationBeats: 0.75, velocity: 114 },
        { pitch: 27, startBeat: 9.5, durationBeats: 0.5, velocity: 104 },
        { pitch: 39, startBeat: 10.75, durationBeats: 0.5, velocity: 110 },
        { pitch: 24, startBeat: 12, durationBeats: 0.75, velocity: 112 },
        { pitch: 29, startBeat: 13.75, durationBeats: 0.5, velocity: 108 },
        { pitch: 36, startBeat: 15, durationBeats: 0.5, velocity: 115 },
      ],
    },
    {
      id: 'trk-chords',
      name: 'Rhodes Chords',
      role: 'chords',
      fileName: '03_Chords_Fmin.mid',
      bars: 4,
      volume: 0.65,
      muted: false,
      solo: false,
      synthPatch: {
        patchName: 'Dusty_Rhodes_v2',
        engine: 'fm_subtractive',
        oscillators: [
          { type: 'sine', detuneCents: 0, octaveOffset: 0, gain: 0.75 },
          { type: 'triangle', detuneCents: 6, octaveOffset: 1, gain: 0.25 },
        ],
        filter: { type: 'lowpass', cutoffHz: 1850, resonance: 1.1 },
        envelope: { attackMs: 12, decayMs: 650, sustain: 0.45, releaseMs: 420 },
        fx: [{ type: 'reverb', decaySec: 1.8, mix: 0.28 }],
        macros: { cutoff: 0.62, punch: 0.35, decay: 0.65, drive: 0.15, space: 0.35 },
      },
      notes: [
        // Fm7 (F3=53, Ab3=56, C4=60, Eb4=63)
        ...[53, 56, 60, 63].map((p) => ({ pitch: p, startBeat: 0, durationBeats: 3.5, velocity: 84 })),
        // Dbmaj7 (Db3=49, F3=53, Ab3=56, C4=60)
        ...[49, 53, 56, 60].map((p) => ({ pitch: p, startBeat: 4, durationBeats: 3.5, velocity: 80 })),
        // Eb6 (Eb3=51, G3=55, Bb3=58, C4=60)
        ...[51, 55, 58, 60].map((p) => ({ pitch: p, startBeat: 8, durationBeats: 3.5, velocity: 82 })),
        // Cm7 (C3=48, Eb3=51, G3=55, Bb3=58)
        ...[48, 51, 55, 58].map((p) => ({ pitch: p, startBeat: 12, durationBeats: 3.5, velocity: 80 })),
      ],
    },
    {
      id: 'trk-melody',
      name: 'Lead Arp',
      role: 'melody',
      fileName: '04_Melody_Pluck.mid',
      bars: 4,
      volume: 0.58,
      muted: false,
      solo: false,
      synthPatch: {
        patchName: 'Glass_Pluck_v1',
        engine: 'fm_subtractive',
        oscillators: [
          { type: 'triangle', detuneCents: -4, octaveOffset: 0, gain: 0.7 },
          { type: 'sine', detuneCents: 4, octaveOffset: 1, gain: 0.35 },
        ],
        filter: { type: 'lowpass', cutoffHz: 3200, resonance: 1.8 },
        envelope: { attackMs: 5, decayMs: 240, sustain: 0.1, releaseMs: 180 },
        fx: [
          { type: 'delay', timeMs: 265, feedback: 0.32, mix: 0.25 },
          { type: 'reverb', decaySec: 1.5, mix: 0.22 },
        ],
        macros: { cutoff: 0.74, punch: 0.6, decay: 0.4, drive: 0.1, space: 0.32 },
      },
      notes: [
        { pitch: 65, startBeat: 0.5, durationBeats: 0.5, velocity: 86 },
        { pitch: 68, startBeat: 1.5, durationBeats: 0.5, velocity: 90 },
        { pitch: 72, startBeat: 2.5, durationBeats: 0.75, velocity: 94 },
        { pitch: 70, startBeat: 5, durationBeats: 0.5, velocity: 85 },
        { pitch: 68, startBeat: 6, durationBeats: 0.5, velocity: 82 },
        { pitch: 65, startBeat: 7, durationBeats: 0.75, velocity: 88 },
        { pitch: 67, startBeat: 9, durationBeats: 0.5, velocity: 86 },
        { pitch: 70, startBeat: 10, durationBeats: 0.5, velocity: 90 },
        { pitch: 75, startBeat: 11, durationBeats: 1, velocity: 96 },
        { pitch: 72, startBeat: 13.5, durationBeats: 0.5, velocity: 88 },
        { pitch: 68, startBeat: 14.5, durationBeats: 1, velocity: 84 },
      ],
    },
  ],
  guideSteps: [
    {
      id: 'step-drums',
      trackRole: 'drums',
      stockPlugin: 'Drum Sequencer',
      presetPath: 'Amapiano Shaker Kit',
      placementInstruction: 'Import 01_Drums_Amapiano.mid onto a Drum Sequencer track.',
      mixTip: 'Keep kick peaking around -6 dB and high-pass shakers at 300 Hz.',
      completed: false,
    },
    {
      id: 'step-bass',
      trackRole: 'bass',
      stockPlugin: 'MiniSynth',
      presetPath: 'Sub Log Drum',
      placementInstruction: 'Drop 02_LogBass_Fmin.mid onto MiniSynth and enable mono/legato.',
      mixTip: 'Roll off above 600 Hz so the log drum leaves room for the Rhodes chords.',
      completed: false,
    },
    {
      id: 'step-chords',
      trackRole: 'chords',
      stockPlugin: 'DirectWave',
      presetPath: 'Vintage Rhodes',
      placementInstruction: 'Place 03_Chords_Fmin.mid on DirectWave Rhodes.',
      mixTip: 'Cut 250 Hz by -2 dB to keep the low-mids clean.',
      completed: false,
    },
    {
      id: 'step-melody',
      trackRole: 'melody',
      stockPlugin: 'GMS',
      presetPath: 'Glass Pluck',
      placementInstruction: 'Layer 04_Melody_Pluck.mid on GMS with 1/8 dotted delay.',
      mixTip: 'Tuck -4 dB below the chords and pan slightly right (+12%).',
      completed: false,
    },
  ],
};
