import {
  normalizeDrumKitPatch,
  normalizeSynthPatch,
  type DrumKitPatch,
  type SynthPatch,
  type TrackEffect,
  type Waveform,
} from '../schemas/synth';

export function createBassPatch(options: {
  patchName: string;
  cutoffHz: number;
  resonance: number;
  decayMs: number;
  drive?: number;
  pitchEnvSemitones?: number;
  pitchEnvDecayMs?: number;
  subGain?: number;
}): SynthPatch {
  return normalizeSynthPatch({
    patchName: options.patchName,
    engine: 'fm_subtractive',
    oscillators: [
      {
        type: 'sine',
        detuneCents: 0,
        octaveOffset: 0,
        gain: 0.9,
        ...(options.pitchEnvSemitones
          ? {
              pitchEnv: {
                startSemitones: options.pitchEnvSemitones,
                decayMs: options.pitchEnvDecayMs ?? 70,
              },
            }
          : {}),
      },
      {
        type: 'triangle',
        detuneCents: -4,
        octaveOffset: 0,
        gain: options.subGain ?? 0.32,
      },
    ],
    filter: {
      type: 'lowpass',
      cutoffHz: options.cutoffHz,
      resonance: options.resonance,
    },
    envelope: {
      attackMs: 4,
      decayMs: options.decayMs,
      sustain: 0.2,
      releaseMs: 140,
    },
    fx: [{ type: 'saturation', drive: options.drive ?? 0.22 }],
    macros: { cutoff: 0.42, punch: 0.84, decay: 0.56, drive: 0.28, space: 0.05 },
  });
}

export function createKeysPatch(options: {
  patchName: string;
  cutoffHz: number;
  resonance?: number;
  decayMs: number;
  sustain?: number;
  waveform?: Waveform;
  reverbMix?: number;
  detuneCents?: number;
  upperGain?: number;
}): SynthPatch {
  return normalizeSynthPatch({
    patchName: options.patchName,
    engine: 'fm_subtractive',
    oscillators: [
      {
        type: options.waveform ?? 'sine',
        detuneCents: 0,
        octaveOffset: 0,
        gain: 0.74,
      },
      {
        type: 'triangle',
        detuneCents: options.detuneCents ?? 5,
        octaveOffset: 1,
        gain: options.upperGain ?? 0.24,
      },
    ],
    filter: {
      type: 'lowpass',
      cutoffHz: options.cutoffHz,
      resonance: options.resonance ?? 1.05,
    },
    envelope: {
      attackMs: 12,
      decayMs: options.decayMs,
      sustain: options.sustain ?? 0.44,
      releaseMs: 380,
    },
    fx: [
      {
        type: 'reverb',
        decaySec: 1.7,
        mix: options.reverbMix ?? 0.24,
      },
    ],
    macros: { cutoff: 0.62, punch: 0.36, decay: 0.62, drive: 0.12, space: 0.34 },
  });
}

export function createPluckPatch(options: {
  patchName: string;
  cutoffHz: number;
  resonance?: number;
  decayMs: number;
  waveform?: Waveform;
  delayMix?: number;
  reverbMix?: number;
}): SynthPatch {
  return normalizeSynthPatch({
    patchName: options.patchName,
    engine: 'fm_subtractive',
    oscillators: [
      {
        type: options.waveform ?? 'triangle',
        detuneCents: -3,
        octaveOffset: 0,
        gain: 0.68,
      },
      {
        type: 'sine',
        detuneCents: 4,
        octaveOffset: 1,
        gain: 0.3,
      },
    ],
    filter: {
      type: 'lowpass',
      cutoffHz: options.cutoffHz,
      resonance: options.resonance ?? 1.5,
    },
    envelope: {
      attackMs: 5,
      decayMs: options.decayMs,
      sustain: 0.12,
      releaseMs: 190,
    },
    fx: [
      {
        type: 'delay',
        timeMs: 290,
        feedback: 0.28,
        mix: options.delayMix ?? 0.22,
      },
      {
        type: 'reverb',
        decaySec: 1.5,
        mix: options.reverbMix ?? 0.2,
      },
    ],
    macros: { cutoff: 0.72, punch: 0.56, decay: 0.4, drive: 0.08, space: 0.28 },
  });
}

export function createPadPatch(options: {
  patchName: string;
  cutoffHz: number;
  attackMs: number;
  decayMs: number;
  sustain: number;
  reverbMix?: number;
  waveform?: Waveform;
}): SynthPatch {
  return normalizeSynthPatch({
    patchName: options.patchName,
    engine: 'fm_subtractive',
    oscillators: [
      {
        type: options.waveform ?? 'triangle',
        detuneCents: -6,
        octaveOffset: 0,
        gain: 0.64,
      },
      {
        type: 'sine',
        detuneCents: 7,
        octaveOffset: 1,
        gain: 0.26,
      },
    ],
    filter: {
      type: 'lowpass',
      cutoffHz: options.cutoffHz,
      resonance: 0.9,
    },
    envelope: {
      attackMs: options.attackMs,
      decayMs: options.decayMs,
      sustain: options.sustain,
      releaseMs: 900,
    },
    fx: [
      {
        type: 'reverb',
        decaySec: 2.2,
        mix: options.reverbMix ?? 0.3,
      },
    ],
    macros: { cutoff: 0.6, punch: 0.2, decay: 0.74, drive: 0.05, space: 0.46 },
  });
}

export function createDrumKit(options: {
  kitName: string;
  kickHz: number;
  kickDecayMs?: number;
  /** Legacy or canonical pad inputs; normalized into DrumKitPatch v3. */
  pads?: unknown[];
}): DrumKitPatch {
  return normalizeDrumKitPatch({
    kitName: options.kitName,
    packId: 'custom',
    packName: options.kitName,
    bus: { drive: 0, tone: 1, glue: 0, room: 0, level: 1, sendA: 0, sendB: 0 },
    macros: { cutoff: 0.8, punch: 0.76, decay: 0.42, drive: 0.22, space: 0.13 },
    pads: options.pads ?? [
      {
        midiNote: 36,
        label: 'Kick',
        voice: 'kick',
        pitchHz: options.kickHz,
        decayMs: options.kickDecayMs ?? 220,
        tone: 0.5,
      },
      { midiNote: 37, label: 'Rim', voice: 'rim', pitchHz: 420, decayMs: 55, tone: 0.7 },
      { midiNote: 38, label: 'Snare', voice: 'snare', pitchHz: 195, decayMs: 145, tone: 0.6 },
      { midiNote: 39, label: 'Clap', voice: 'clap', decayMs: 160, tone: 0.68 },
      { midiNote: 42, label: 'Closed Hat', voice: 'closedHat', decayMs: 70, tone: 0.8 },
      { midiNote: 45, label: 'Tom', voice: 'tom', pitchHz: 110, decayMs: 240, tone: 0.45 },
      { midiNote: 46, label: 'Open Hat', voice: 'openHat', decayMs: 240, tone: 0.74 },
      { midiNote: 51, label: 'Perc', voice: 'perc', pitchHz: 320, decayMs: 120, tone: 0.6 },
    ],
  });
}

export const DRUM_MIX_REVERB = (mix: number): TrackEffect => ({
  type: 'reverb',
  enabled: true,
  decaySec: 0.6,
  mix,
});
