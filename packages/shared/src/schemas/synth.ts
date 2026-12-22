import { z } from 'zod';
import { SoundIdentityShape } from './sound-engine';

export const WaveformSchema = z.enum([
  'sine',
  'triangle',
  'sawtooth',
  'square',
]);
export type Waveform = z.infer<typeof WaveformSchema>;

export const PitchEnvSchema = z.object({
  startSemitones: z.number().min(-48).max(48),
  decayMs: z.number().min(1).max(2000),
});

export const OscillatorConfigSchema = z.object({
  type: WaveformSchema,
  detuneCents: z.number().min(-100).max(100).default(0),
  octaveOffset: z.number().int().min(-3).max(3).default(0),
  gain: z.number().min(0).max(1).default(0.8),
  pitchEnv: PitchEnvSchema.optional(),
});
export type OscillatorConfig = z.infer<typeof OscillatorConfigSchema>;

export const FilterConfigSchema = z.object({
  type: z.enum(['lowpass', 'highpass', 'bandpass']).default('lowpass'),
  cutoffHz: z.number().min(40).max(18000).default(2400),
  resonance: z.number().min(0.1).max(20).default(1.2),
});
export type FilterConfig = z.infer<typeof FilterConfigSchema>;

export const EnvelopeConfigSchema = z.object({
  attackMs: z.number().min(1).max(4000).default(10),
  decayMs: z.number().min(1).max(6000).default(250),
  sustain: z.number().min(0).max(1).default(0.6),
  releaseMs: z.number().min(5).max(8000).default(220),
});
export type EnvelopeConfig = z.infer<typeof EnvelopeConfigSchema>;

export const FxNodeSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('saturation'),
    drive: z.number().min(0).max(1).default(0.2),
  }),
  z.object({
    type: z.literal('delay'),
    timeMs: z.number().min(20).max(1200).default(280),
    feedback: z.number().min(0).max(0.85).default(0.3),
    mix: z.number().min(0).max(1).default(0.2),
  }),
  z.object({
    type: z.literal('reverb'),
    decaySec: z.number().min(0.2).max(6).default(1.4),
    mix: z.number().min(0).max(1).default(0.2),
  }),
]);
export type FxNode = z.infer<typeof FxNodeSchema>;

export const TrackEffectSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('filter'),
    enabled: z.boolean().default(true),
    mode: z.enum(['lowpass', 'highpass', 'bandpass']).default('lowpass'),
    cutoffHz: z.number().min(40).max(18000).default(12000),
    resonance: z.number().min(0.1).max(20).default(0.8),
    mix: z.number().min(0).max(1).default(1),
  }),
  z.object({
    type: z.literal('delay'),
    enabled: z.boolean().default(true),
    timeMs: z.number().min(20).max(1200).default(280),
    feedback: z.number().min(0).max(0.85).default(0.3),
    mix: z.number().min(0).max(1).default(0.2),
  }),
  z.object({
    type: z.literal('reverb'),
    enabled: z.boolean().default(true),
    decaySec: z.number().min(0.2).max(6).default(1.4),
    mix: z.number().min(0).max(1).default(0.2),
  }),
  z.object({
    type: z.literal('chorus'),
    enabled: z.boolean().default(true),
    rateHz: z.number().min(0.05).max(8).default(0.8),
    depthMs: z.number().min(1).max(30).default(9),
    mix: z.number().min(0).max(1).default(0.25),
  }),
  z.object({
    type: z.literal('tapeEcho'),
    enabled: z.boolean().default(true),
    timeMs: z.number().min(40).max(1200).default(360),
    feedback: z.number().min(0).max(0.8).default(0.42),
    toneHz: z.number().min(300).max(12000).default(4800),
    mix: z.number().min(0).max(1).default(0.24),
  }),
]);
export type TrackEffect = z.infer<typeof TrackEffectSchema>;

/** Normalized 0..1 macro knobs exposed in the Right Rack Sound & FX tab */
export const SynthMacrosSchema = z.object({
  cutoff: z.number().min(0).max(1).default(0.65),
  punch: z.number().min(0).max(1).default(0.5),
  decay: z.number().min(0).max(1).default(0.5),
  drive: z.number().min(0).max(1).default(0.2),
  space: z.number().min(0).max(1).default(0.25),
});
export type SynthMacros = z.infer<typeof SynthMacrosSchema>;

export const SynthPatchSchema = z.object({
  patchName: z.string().min(1).max(64),
  engine: z.enum(['fm_subtractive', 'drum_kit']).default('fm_subtractive'),
  oscillators: z.array(OscillatorConfigSchema).min(1).max(4),
  filter: FilterConfigSchema,
  envelope: EnvelopeConfigSchema,
  fx: z.array(FxNodeSchema).default([]),
  macros: SynthMacrosSchema.default({
    cutoff: 0.65,
    punch: 0.5,
    decay: 0.5,
    drive: 0.2,
    space: 0.25,
  }),
  ...SoundIdentityShape,
});
export type SynthPatch = z.infer<typeof SynthPatchSchema>;

export const DrumVoiceTypeSchema = z.enum([
  'kick',
  'snare',
  'clap',
  'closedHat',
  'openHat',
  'perc',
  'logDrum',
  'tom',
  'rim',
]);
export type DrumVoiceType = z.infer<typeof DrumVoiceTypeSchema>;

export const DrumPadConfigSchema = z.object({
  midiNote: z.number().int().min(0).max(127),
  label: z.string().min(1).max(24),
  voice: DrumVoiceTypeSchema,
  pitchHz: z.number().min(30).max(8000).optional(),
  decayMs: z.number().min(15).max(1500).default(180),
  tone: z.number().min(0).max(1).default(0.5),
});
export type DrumPadConfig = z.infer<typeof DrumPadConfigSchema>;

export const DrumKitPatchSchema = z.object({
  kitName: z.string().min(1).max(64),
  pads: z.array(DrumPadConfigSchema).min(1).max(16),
  macros: SynthMacrosSchema.default({
    cutoff: 0.75,
    punch: 0.7,
    decay: 0.45,
    drive: 0.25,
    space: 0.15,
  }),
  ...SoundIdentityShape,
});
export type DrumKitPatch = z.infer<typeof DrumKitPatchSchema>;
