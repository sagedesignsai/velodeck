import type { SamplerPatch } from '../schemas/sampler';
import { SOUND_SYSTEM_VERSION, type SoundEngineId } from '../schemas/sound-engine';
import type { StudioPatch } from '../schemas/studio-session';
import {
  normalizeDrumKitPatch,
  normalizeSynthPatch,
  type DrumKitPatch,
  type SynthPatch,
} from '../schemas/synth';

export interface SoundPatchBundle {
  synthPatch?: SynthPatch;
  samplerPatch?: SamplerPatch;
  drumKit?: DrumKitPatch;
}

const INIT_MACROS = {
  cutoff: 0.65,
  punch: 0.5,
  decay: 0.5,
  drive: 0.2,
  space: 0.25,
};

function samplerInit(
  patchName: string,
  engineId: SoundEngineId,
  presetId: string,
  sampleId: string,
  envelope: SamplerPatch['envelope'],
  filter: SamplerPatch['filter'],
): SamplerPatch {
  return {
    patchName,
    engine: 'sampler',
    sampleId,
    rootNote: 60,
    keyTrack: true,
    gain: 1,
    pan: 0,
    startSec: 0,
    zones: [
      {
        id: 'zone-1',
        sampleId,
        rootNote: 60,
        keyTrack: true,
        keyRange: { low: 0, high: 127 },
        velocityRange: { low: 1, high: 127 },
        gain: 1,
        pan: 0,
        tuneSemitones: 0,
        startSec: 0,
      },
    ],
    filter,
    envelope,
    fx: [],
    macros: { ...INIT_MACROS },
    soundEngineId: engineId,
    presetId,
    soundVersion: SOUND_SYSTEM_VERSION,
  };
}

/** Clean starting sound for each engine, used by the rack Init action. */
export function createInitSoundForEngine(engineId: SoundEngineId): SoundPatchBundle {
  const presetId = `init-${engineId}`;
  switch (engineId) {
    case 'synth':
      return {
        synthPatch: normalizeSynthPatch({
          patchName: 'Init Synth',
          engine: 'fm_subtractive',
          oscillators: [
            { type: 'sawtooth', detuneCents: 0, octaveOffset: 0, gain: 0.72 },
            { type: 'square', detuneCents: 6, octaveOffset: 0, gain: 0.28 },
          ],
          filter: { type: 'lowpass', cutoffHz: 4200, resonance: 1.1 },
          envelope: { attackMs: 8, decayMs: 320, sustain: 0.62, releaseMs: 260 },
          fx: [],
          macros: { ...INIT_MACROS },
          soundEngineId: 'synth',
          presetId,
          soundVersion: SOUND_SYSTEM_VERSION,
        }),
      };
    case 'piano_keys':
      return {
        samplerPatch: samplerInit(
          'Init Keys',
          'piano_keys',
          presetId,
          'salamander-c4',
          { attackMs: 2, decayMs: 900, sustain: 0.86, releaseMs: 280 },
          { type: 'lowpass', cutoffHz: 14000, resonance: 0.4 },
        ),
      };
    case 'plucks':
      return {
        samplerPatch: samplerInit(
          'Init Pluck',
          'plucks',
          presetId,
          'pluck-marimba-c4',
          { attackMs: 2, decayMs: 620, sustain: 0.3, releaseMs: 260 },
          { type: 'lowpass', cutoffHz: 12000, resonance: 0.45 },
        ),
      };
    case 'drums_percussion':
      return {
        drumKit: normalizeDrumKitPatch({
          kitName: 'Init Kit',
          packId: 'init',
          packName: 'Init',
          pads: [
            { midiNote: 36, label: 'Kick', voice: 'kick', pitchHz: 52, decayMs: 180, tone: 0.48 },
            { midiNote: 38, label: 'Snare', voice: 'snare', pitchHz: 190, decayMs: 145, tone: 0.62 },
            { midiNote: 39, label: 'Clap', voice: 'clap', decayMs: 155, tone: 0.68 },
            { midiNote: 37, label: 'Rim', voice: 'rim', pitchHz: 420, decayMs: 55, tone: 0.7 },
            { midiNote: 42, label: 'Closed Hat', voice: 'closedHat', decayMs: 65, tone: 0.82 },
            { midiNote: 46, label: 'Open Hat', voice: 'openHat', decayMs: 230, tone: 0.74 },
            { midiNote: 45, label: 'Low Tom', voice: 'tom', pitchHz: 105, decayMs: 240, tone: 0.45 },
            { midiNote: 47, label: 'Mid Tom', voice: 'tom', pitchHz: 140, decayMs: 210, tone: 0.5 },
            { midiNote: 35, label: 'Kick 2', voice: 'kick', pitchHz: 46, decayMs: 220, tone: 0.42 },
            { midiNote: 40, label: 'Snare 2', voice: 'snare', pitchHz: 205, decayMs: 130, tone: 0.66 },
            { midiNote: 50, label: 'High Tom', voice: 'tom', pitchHz: 180, decayMs: 170, tone: 0.54 },
            { midiNote: 44, label: 'Pedal Hat', voice: 'closedHat', decayMs: 50, tone: 0.74 },
            { midiNote: 49, label: 'Crash', voice: 'perc', pitchHz: 5200, decayMs: 300, tone: 0.68 },
            { midiNote: 51, label: 'Ride', voice: 'perc', pitchHz: 6400, decayMs: 240, tone: 0.72 },
            { midiNote: 54, label: 'Shaker', voice: 'closedHat', decayMs: 80, tone: 0.76 },
            { midiNote: 56, label: 'Cowbell', voice: 'rim', pitchHz: 560, decayMs: 120, tone: 0.62 },
          ],
          bus: { drive: 0.15, tone: 0.82, glue: 0.18, room: 0.08, level: 0.92, sendA: 0.08, sendB: 0.04 },
          macros: { cutoff: 0.75, punch: 0.7, decay: 0.45, drive: 0.25, space: 0.15 },
          soundEngineId: 'drums_percussion',
          presetId,
          soundVersion: SOUND_SYSTEM_VERSION,
        }),
      };
  }
}

export function getCustomPatchSound(patch: StudioPatch): SoundPatchBundle {
  return {
    ...(patch.synthPatch ? { synthPatch: patch.synthPatch } : {}),
    ...(patch.samplerPatch ? { samplerPatch: patch.samplerPatch } : {}),
    ...(patch.drumKit ? { drumKit: patch.drumKit } : {}),
  };
}

export function isStudioPatchCompatible(
  role: 'drums' | 'bass' | 'chords' | 'melody' | 'fx',
  patch: StudioPatch,
): boolean {
  if (role === 'drums') {
    return Boolean(patch.drumKit ?? patch.samplerPatch);
  }
  return Boolean(patch.synthPatch ?? patch.samplerPatch);
}
