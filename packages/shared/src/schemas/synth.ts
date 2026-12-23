import { z } from 'zod';
import { SoundIdentityShape } from './sound-engine';

export const WaveformSchema = z.enum([
  'sine',
  'triangle',
  'sawtooth',
  'square',
]);
export type Waveform = z.infer<typeof WaveformSchema>;

export const SynthWaveformSchema = z.enum([
  'sine',
  'triangle',
  'sawtooth',
  'square',
  'pulse',
  'noise',
]);
export type SynthWaveform = z.infer<typeof SynthWaveformSchema>;

export const PitchEnvSchema = z.object({
  startSemitones: z.number().min(-48).max(48),
  decayMs: z.number().min(1).max(2000),
});
export type PitchEnv = z.infer<typeof PitchEnvSchema>;

export const SynthOscModeSchema = z.enum(['analog', 'fm', 'wavetable']);
export type SynthOscMode = z.infer<typeof SynthOscModeSchema>;

export const FmConfigSchema = z.object({
  ratio: z.number().min(0.25).max(16).default(2),
  index: z.number().min(0).max(12).default(2),
  feedback: z.number().min(0).max(1).default(0),
});
export type FmConfig = z.infer<typeof FmConfigSchema>;

export const SynthOscillatorConfigSchema = z.object({
  id: z.string().min(1).max(32).default('osc-1'),
  enabled: z.boolean().default(true),
  mode: SynthOscModeSchema.default('analog'),
  waveform: SynthWaveformSchema.default('sawtooth'),
  wavetableId: z.string().min(1).max(32).default('warm-saw'),
  wtPosition: z.number().min(0).max(1).default(0.35),
  fm: FmConfigSchema.default({ ratio: 2, index: 2, feedback: 0 }),
  octaveOffset: z.number().int().min(-3).max(3).default(0),
  semitoneOffset: z.number().int().min(-12).max(12).default(0),
  detuneCents: z.number().min(-100).max(100).default(0),
  gain: z.number().min(0).max(1).default(0.8),
  pan: z.number().min(-1).max(1).default(0),
  unisonVoices: z.number().int().min(1).max(5).default(1),
  unisonSpread: z.number().min(0).max(1).default(0.25),
  pitchEnv: PitchEnvSchema.optional(),
});
export type SynthOscillatorConfig = z.infer<typeof SynthOscillatorConfigSchema>;
/** Backwards-compatible alias for the v3 oscillator shape. */
export type OscillatorConfig = SynthOscillatorConfig;

export const FilterConfigSchema = z.object({
  type: z.enum(['lowpass', 'highpass', 'bandpass']).default('lowpass'),
  cutoffHz: z.number().min(40).max(18000).default(2400),
  resonance: z.number().min(0.1).max(20).default(1.2),
});
export type FilterConfig = z.infer<typeof FilterConfigSchema>;

export const SynthFilterTypeSchema = z.enum([
  'lowpass',
  'highpass',
  'bandpass',
  'notch',
]);
export type SynthFilterType = z.infer<typeof SynthFilterTypeSchema>;

export const SynthFilterConfigSchema = z.object({
  id: z.string().min(1).max(32).default('filter-1'),
  enabled: z.boolean().default(true),
  type: SynthFilterTypeSchema.default('lowpass'),
  cutoffHz: z.number().min(40).max(18000).default(2400),
  resonance: z.number().min(0.1).max(20).default(1.2),
  keyTrack: z.number().min(-1).max(1).default(0),
  drive: z.number().min(0).max(1).default(0),
});
export type SynthFilterConfig = z.infer<typeof SynthFilterConfigSchema>;

export const EnvelopeConfigSchema = z.object({
  attackMs: z.number().min(1).max(4000).default(10),
  decayMs: z.number().min(1).max(6000).default(250),
  sustain: z.number().min(0).max(1).default(0.6),
  releaseMs: z.number().min(5).max(8000).default(220),
});
export type EnvelopeConfig = z.infer<typeof EnvelopeConfigSchema>;

export const ModEnvelopeSchema = EnvelopeConfigSchema.extend({
  amount: z.number().min(0).max(1).default(0),
  destination: z.enum(['filter1', 'filter2']).default('filter1'),
});
export type ModEnvelopeConfig = z.infer<typeof ModEnvelopeSchema>;

export const SynthSubConfigSchema = z.object({
  enabled: z.boolean().default(false),
  waveform: WaveformSchema.default('sine'),
  octave: z.union([z.literal(-1), z.literal(-2)]).default(-1),
  gain: z.number().min(0).max(1).default(0.3),
});
export type SynthSubConfig = z.infer<typeof SynthSubConfigSchema>;

export const SynthNoiseConfigSchema = z.object({
  enabled: z.boolean().default(false),
  gain: z.number().min(0).max(1).default(0.12),
  color: z.number().min(0).max(1).default(0.5),
});
export type SynthNoiseConfig = z.infer<typeof SynthNoiseConfigSchema>;

/**
 * Optional recorded-sample voice played alongside oscillators for a hybrid
 * synth preset. This is deliberately a single lightweight layer; full sample
 * mapping stays in the sampler engine.
 */
export const SynthSampleLayerSchema = z.object({
  enabled: z.boolean().default(false),
  sampleId: z.string().min(1).max(128).default('public-bowed-cymbal'),
  rootNote: z.number().int().min(0).max(127).default(60),
  keyTrack: z.boolean().default(true),
  gain: z.number().min(0).max(1).default(0.35),
  pan: z.number().min(-1).max(1).default(0),
  tuneSemitones: z.number().min(-24).max(24).default(0),
  startSec: z.number().min(0).max(120).default(0),
  endSec: z.number().min(0.01).max(120).optional(),
  loop: z.boolean().default(false),
  loopStartSec: z.number().min(0).max(120).default(0),
  loopEndSec: z.number().min(0.01).max(120).optional(),
});
export type SynthSampleLayer = z.infer<typeof SynthSampleLayerSchema>;

export const SynthLfoWaveformSchema = z.enum([
  'sine',
  'triangle',
  'sawtooth',
  'square',
  'sampleHold',
]);
export type SynthLfoWaveform = z.infer<typeof SynthLfoWaveformSchema>;

export const SynthLfoSyncDivisionSchema = z.enum([
  '1/1',
  '1/2',
  '1/4',
  '1/8',
  '1/16',
]);
export type SynthLfoSyncDivision = z.infer<typeof SynthLfoSyncDivisionSchema>;

export const SynthLfoConfigSchema = z.object({
  id: z.string().min(1).max(32).default('lfo-1'),
  waveform: SynthLfoWaveformSchema.default('sine'),
  rateHz: z.number().min(0.05).max(20).default(1),
  sync: z.boolean().default(false),
  syncDivision: SynthLfoSyncDivisionSchema.default('1/4'),
  amount: z.number().min(0).max(1).default(0.5),
  retrigger: z.boolean().default(true),
  phase: z.number().min(0).max(1).default(0),
});
export type SynthLfoConfig = z.infer<typeof SynthLfoConfigSchema>;

export const SynthModSourceSchema = z.enum([
  'lfo1',
  'lfo2',
  'ampEnv',
  'modEnv',
  'velocity',
  'modWheel',
  'pitchBend',
  'keytrack',
  'macroCutoff',
  'macroPunch',
  'macroDecay',
  'macroDrive',
  'macroSpace',
]);
export type SynthModSource = z.infer<typeof SynthModSourceSchema>;

export const SynthModDestinationSchema = z.enum([
  'osc1Pitch',
  'osc2Pitch',
  'osc3Pitch',
  'osc1Level',
  'osc2Level',
  'osc3Level',
  'osc1Pan',
  'osc2Pan',
  'osc3Pan',
  'osc1FmIndex',
  'osc2FmIndex',
  'osc3FmIndex',
  'osc1WtPosition',
  'osc2WtPosition',
  'osc3WtPosition',
  'filter1Cutoff',
  'filter2Cutoff',
  'amp',
  'fx',
]);
export type SynthModDestination = z.infer<typeof SynthModDestinationSchema>;

export const SynthModRouteSchema = z.object({
  id: z.string().min(1).max(32).default('route-1'),
  source: SynthModSourceSchema.default('lfo1'),
  destination: SynthModDestinationSchema.default('filter1Cutoff'),
  amount: z.number().min(-1).max(1).default(0.5),
});
export type SynthModRoute = z.infer<typeof SynthModRouteSchema>;

export const SynthVoiceConfigSchema = z.object({
  mode: z.enum(['poly', 'mono', 'legato']).default('poly'),
  maxVoices: z.number().int().min(1).max(16).default(8),
  glideMs: z.number().min(0).max(2000).default(0),
  pitchBendRange: z.number().min(0).max(24).default(2),
});
export type SynthVoiceConfig = z.infer<typeof SynthVoiceConfigSchema>;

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
    type: z.literal('saturation'),
    enabled: z.boolean().default(true),
    mode: z.enum(['saturation', 'distortion']).default('saturation'),
    drive: z.number().min(0).max(1).default(0.35),
    tone: z.number().min(0).max(1).default(0.65),
    mix: z.number().min(0).max(1).default(1),
  }),
  z.object({
    type: z.literal('eq'),
    enabled: z.boolean().default(true),
    lowGainDb: z.number().min(-18).max(18).default(0),
    midGainDb: z.number().min(-18).max(18).default(0),
    midFreqHz: z.number().min(150).max(8000).default(1000),
    highGainDb: z.number().min(-18).max(18).default(0),
    mix: z.number().min(0).max(1).default(1),
  }),
  z.object({
    type: z.literal('compressor'),
    enabled: z.boolean().default(true),
    thresholdDb: z.number().min(-60).max(0).default(-18),
    ratio: z.number().min(1).max(20).default(4),
    attackMs: z.number().min(0.1).max(200).default(10),
    releaseMs: z.number().min(10).max(1000).default(180),
    makeupDb: z.number().min(0).max(24).default(0),
    mix: z.number().min(0).max(1).default(1),
  }),
  z.object({
    type: z.literal('phaser'),
    enabled: z.boolean().default(true),
    mode: z.enum(['phaser', 'flanger']).default('phaser'),
    rateHz: z.number().min(0.05).max(8).default(0.45),
    depth: z.number().min(0).max(1).default(0.6),
    feedback: z.number().min(0).max(0.85).default(0.35),
    mix: z.number().min(0).max(1).default(0.35),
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

const DEFAULT_SYNTH_FILTER_2 = {
  id: 'filter-2',
  enabled: false,
  type: 'lowpass' as const,
  cutoffHz: 2400,
  resonance: 1.2,
  keyTrack: 0,
  drive: 0,
};

const DEFAULT_SYNTH_LFOS = [
  {
    id: 'lfo-1',
    waveform: 'sine' as const,
    rateHz: 1,
    sync: false,
    syncDivision: '1/4' as const,
    amount: 0.5,
    retrigger: true,
    phase: 0,
  },
  {
    id: 'lfo-2',
    waveform: 'triangle' as const,
    rateHz: 0.35,
    sync: false,
    syncDivision: '1/2' as const,
    amount: 0.35,
    retrigger: true,
    phase: 0,
  },
];

const CanonicalSynthPatchSchema = z.object({
  patchName: z.string().min(1).max(64),
  engine: z.enum(['fm_subtractive', 'drum_kit']).default('fm_subtractive'),
  oscillators: z.array(SynthOscillatorConfigSchema).min(1).max(3),
  sub: SynthSubConfigSchema.default({
    enabled: false,
    waveform: 'sine',
    octave: -1,
    gain: 0.3,
  }),
  noise: SynthNoiseConfigSchema.default({
    enabled: false,
    gain: 0.12,
    color: 0.5,
  }),
  sampleLayer: SynthSampleLayerSchema.optional(),
  filters: z.array(SynthFilterConfigSchema).min(1).max(2),
  filterRouting: z.enum(['serial', 'parallel']).default('serial'),
  envelope: EnvelopeConfigSchema,
  modEnvelope: ModEnvelopeSchema,
  lfos: z.array(SynthLfoConfigSchema).length(2),
  modMatrix: z.array(SynthModRouteSchema).max(16).default([]),
  voice: SynthVoiceConfigSchema.default({
    mode: 'poly',
    maxVoices: 8,
    glideMs: 0,
    pitchBendRange: 2,
  }),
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

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function recordOrEmpty(value: unknown): UnknownRecord {
  return isRecord(value) ? value : {};
}

function normalizeOscillatorInput(value: unknown, index: number): unknown {
  const input = recordOrEmpty(value);
  const legacyType = typeof input.type === 'string' ? input.type : undefined;
  const fm = recordOrEmpty(input.fm);
  return {
    id: typeof input.id === 'string' ? input.id : `osc-${index + 1}`,
    enabled: typeof input.enabled === 'boolean' ? input.enabled : true,
    mode: input.mode ?? 'analog',
    waveform: input.waveform ?? legacyType ?? 'sawtooth',
    wavetableId: input.wavetableId ?? 'warm-saw',
    wtPosition: input.wtPosition ?? 0.35,
    fm: {
      ratio: fm.ratio ?? input.fmRatio ?? 2,
      index: fm.index ?? input.fmIndex ?? 2,
      feedback: fm.feedback ?? input.fmFeedback ?? 0,
    },
    octaveOffset: input.octaveOffset ?? 0,
    semitoneOffset: input.semitoneOffset ?? 0,
    detuneCents: input.detuneCents ?? 0,
    gain: input.gain ?? 0.8,
    pan: input.pan ?? 0,
    unisonVoices: input.unisonVoices ?? 1,
    unisonSpread: input.unisonSpread ?? 0.25,
    ...(input.pitchEnv !== undefined ? { pitchEnv: input.pitchEnv } : {}),
  };
}

function normalizeFilterInput(
  value: unknown,
  index: number,
  enabledDefault: boolean,
): unknown {
  const input = recordOrEmpty(value);
  return {
    id: typeof input.id === 'string' ? input.id : `filter-${index + 1}`,
    enabled: typeof input.enabled === 'boolean' ? input.enabled : enabledDefault,
    type: input.type ?? 'lowpass',
    cutoffHz: input.cutoffHz ?? 2400,
    resonance: input.resonance ?? 1.2,
    keyTrack: input.keyTrack ?? 0,
    drive: input.drive ?? 0,
  };
}

function normalizeLfoInput(value: unknown, index: number): unknown {
  const input = recordOrEmpty(value);
  const fallback = DEFAULT_SYNTH_LFOS[index] ?? DEFAULT_SYNTH_LFOS[0]!;
  return {
    id: typeof input.id === 'string' ? input.id : `lfo-${index + 1}`,
    waveform: input.waveform ?? fallback.waveform,
    rateHz: input.rateHz ?? fallback.rateHz,
    sync: input.sync ?? fallback.sync,
    syncDivision: input.syncDivision ?? fallback.syncDivision,
    amount: input.amount ?? fallback.amount,
    retrigger: input.retrigger ?? fallback.retrigger,
    phase: input.phase ?? fallback.phase,
  };
}

function migrateSynthPatchInput(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  const rawOscillators = Array.isArray(raw.oscillators) ? raw.oscillators : [];
  const oscillators = rawOscillators
    .slice(0, 3)
    .map((item, index) => normalizeOscillatorInput(item, index));
  if (oscillators.length === 0) {
    oscillators.push(normalizeOscillatorInput({}, 0));
  }

  const rawFilters = Array.isArray(raw.filters)
    ? raw.filters.slice(0, 2)
    : isRecord(raw.filter)
      ? [raw.filter]
      : [];
  const filters = rawFilters.map((item, index) =>
    normalizeFilterInput(item, index, index === 0),
  );
  if (filters.length === 0) {
    filters.push(normalizeFilterInput({}, 0, true));
  }
  if (filters.length === 1) {
    filters.push({ ...DEFAULT_SYNTH_FILTER_2 });
  }

  const rawSub = recordOrEmpty(raw.sub);
  const sub = {
    enabled: rawSub.enabled ?? false,
    waveform: rawSub.waveform ?? 'sine',
    octave: rawSub.octave ?? -1,
    gain: rawSub.gain ?? 0.3,
  };

  const rawNoise = recordOrEmpty(raw.noise);
  const noise = {
    enabled: rawNoise.enabled ?? false,
    gain: rawNoise.gain ?? 0.12,
    color: rawNoise.color ?? 0.5,
  };

  const rawEnvelope = recordOrEmpty(raw.envelope);
  const rawModEnvelope = recordOrEmpty(
    raw.modEnvelope ?? (raw.filterEnvelope as unknown),
  );
  const modEnvelope = {
    attackMs: rawModEnvelope.attackMs ?? 10,
    decayMs: rawModEnvelope.decayMs ?? 320,
    sustain: rawModEnvelope.sustain ?? 0.25,
    releaseMs: rawModEnvelope.releaseMs ?? 220,
    amount: rawModEnvelope.amount ?? 0,
    destination: rawModEnvelope.destination ?? 'filter1',
  };

  const rawLfos = Array.isArray(raw.lfos) ? raw.lfos.slice(0, 2) : [];
  const lfos = rawLfos.map((item, index) => normalizeLfoInput(item, index));
  for (let index = lfos.length; index < 2; index++) {
    lfos.push(normalizeLfoInput({}, index));
  }

  const rawModMatrix = Array.isArray(raw.modMatrix) ? raw.modMatrix.slice(0, 16) : [];
  const modMatrix = rawModMatrix.map((item, index) => {
    const input = recordOrEmpty(item);
    return {
      id: typeof input.id === 'string' ? input.id : `route-${index + 1}`,
      source: input.source ?? 'lfo1',
      destination: input.destination ?? 'filter1Cutoff',
      amount: input.amount ?? 0.5,
    };
  });

  const rawVoice = recordOrEmpty(raw.voice);
  const voice = {
    mode: rawVoice.mode ?? 'poly',
    maxVoices: rawVoice.maxVoices ?? 8,
    glideMs: rawVoice.glideMs ?? 0,
    pitchBendRange: rawVoice.pitchBendRange ?? 2,
  };

  const rest: UnknownRecord = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key === 'filter' || key === 'filterEnvelope') continue;
    rest[key] = value;
  }

  return {
    ...rest,
    oscillators,
    sub,
    noise,
    filters,
    filterRouting: raw.filterRouting ?? 'serial',
    envelope: rawEnvelope,
    modEnvelope,
    lfos,
    modMatrix,
    voice,
  };
}

export const SynthPatchSchema = z.preprocess(
  migrateSynthPatchInput,
  CanonicalSynthPatchSchema,
);
export type SynthPatch = z.infer<typeof SynthPatchSchema>;

/** Normalizes legacy and partial synth patches into the canonical v3 shape. */
export function normalizeSynthPatch(input: unknown): SynthPatch {
  return SynthPatchSchema.parse(input);
}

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

export const DrumSynthSourceSchema = z.object({
  kind: z.literal('synth'),
  voice: DrumVoiceTypeSchema.default('perc'),
  pitchHz: z.number().min(30).max(8000).optional(),
  decayMs: z.number().min(15).max(1500).default(180),
  tone: z.number().min(0).max(1).default(0.5),
});
export type DrumSynthSource = z.infer<typeof DrumSynthSourceSchema>;

export const DrumSampleSourceSchema = z.object({
  kind: z.literal('sample'),
  sampleId: z.string().min(1).max(128),
  tuneSemitones: z.number().min(-48).max(48).default(0),
  decayMs: z.number().min(15).max(1500).default(500),
  tone: z.number().min(0).max(1).default(0.5),
});
export type DrumSampleSource = z.infer<typeof DrumSampleSourceSchema>;

export const DrumPadSourceSchema = z.discriminatedUnion('kind', [
  DrumSynthSourceSchema,
  DrumSampleSourceSchema,
]);
export type DrumPadSource = z.infer<typeof DrumPadSourceSchema>;

function migrateDrumPadInput(rawPad: unknown, index?: number): unknown {
  if (!isRecord(rawPad)) return rawPad;
  const rawSource = recordOrEmpty(rawPad.source);
  const sampleId =
    typeof rawSource.sampleId === 'string'
      ? rawSource.sampleId
      : typeof rawPad.sampleId === 'string'
        ? rawPad.sampleId
        : undefined;
  const isSample =
    rawSource.kind === 'sample' ||
    (rawSource.kind === undefined && sampleId !== undefined);

  const source: UnknownRecord = isSample
    ? {
        kind: 'sample',
        sampleId: sampleId ?? 'drum-kick-amapiano',
        tuneSemitones:
          rawSource.tuneSemitones ?? rawPad.tuneSemitones ?? 0,
        decayMs: rawSource.decayMs ?? rawPad.decayMs ?? 500,
        tone: rawSource.tone ?? rawPad.tone ?? 0.5,
      }
    : {
        kind: 'synth',
        voice:
          rawSource.voice ??
          rawPad.voice ??
          rawPad.voiceType ??
          'perc',
        ...(rawSource.pitchHz !== undefined || rawPad.pitchHz !== undefined
          ? { pitchHz: rawSource.pitchHz ?? rawPad.pitchHz }
          : {}),
        decayMs: rawSource.decayMs ?? rawPad.decayMs ?? 180,
        tone: rawSource.tone ?? rawPad.tone ?? 0.5,
      };

  const midiNote =
    typeof rawPad.midiNote === 'number' ? rawPad.midiNote : 36;
  const fallbackId =
    index !== undefined
      ? `pad-${index + 1}-${midiNote}`
      : `pad-${midiNote}`;

  return {
    id:
      typeof rawPad.id === 'string' && rawPad.id.length > 0
        ? rawPad.id
        : fallbackId,
    midiNote: rawPad.midiNote,
    label: rawPad.label ?? 'Pad',
    enabled: rawPad.enabled ?? true,
    source,
    level: rawPad.level ?? 1,
    pan: rawPad.pan ?? 0,
    mute: rawPad.mute ?? false,
    solo: rawPad.solo ?? false,
    sendA: rawPad.sendA ?? 0,
    sendB: rawPad.sendB ?? 0,
  };
}

export const DrumPadConfigSchema = z.preprocess(
  (raw) => migrateDrumPadInput(raw),
  z.object({
    id: z.string().min(1).max(40),
    midiNote: z.number().int().min(0).max(127),
    label: z.string().min(1).max(24),
    enabled: z.boolean().default(true),
    source: DrumPadSourceSchema,
    level: z.number().min(0).max(2).default(1),
    pan: z.number().min(-1).max(1).default(0),
    mute: z.boolean().default(false),
    solo: z.boolean().default(false),
    sendA: z.number().min(0).max(1).default(0),
    sendB: z.number().min(0).max(1).default(0),
  }),
);
export type DrumPadConfig = z.infer<typeof DrumPadConfigSchema>;

export const DrumBusConfigSchema = z.object({
  drive: z.number().min(0).max(1).default(0.2),
  tone: z.number().min(0).max(1).default(0.75),
  glue: z.number().min(0).max(1).default(0.2),
  room: z.number().min(0).max(1).default(0.12),
  level: z.number().min(0).max(1.5).default(0.9),
  sendA: z.number().min(0).max(1).default(0.1),
  sendB: z.number().min(0).max(1).default(0.06),
});
export type DrumBusConfig = z.infer<typeof DrumBusConfigSchema>;

export const DEFAULT_DRUM_BUS: DrumBusConfig = {
  drive: 0.2,
  tone: 0.75,
  glue: 0.2,
  room: 0.12,
  level: 0.9,
  sendA: 0.1,
  sendB: 0.06,
};

/** Neutral bus used when migrating legacy machine kits without a bus. */
export const LEGACY_DRUM_BUS: DrumBusConfig = {
  drive: 0,
  tone: 1,
  glue: 0,
  room: 0,
  level: 1,
  sendA: 0,
  sendB: 0,
};

function migrateDrumKitInput(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  const rawPads = Array.isArray(raw.pads) ? raw.pads.slice(0, 16) : [];
  const pads = rawPads.map((item, index) => {
    const record = recordOrEmpty(item);
    const withId =
      typeof record.id === 'string' && record.id.length > 0
        ? record
        : {
            ...record,
            id: `pad-${index + 1}-${
              typeof record.midiNote === 'number' ? record.midiNote : 36
            }`,
          };
    return migrateDrumPadInput(withId, index);
  });

  const rawBus = recordOrEmpty(raw.bus);
  const bus = isRecord(raw.bus)
    ? {
        drive: rawBus.drive ?? DEFAULT_DRUM_BUS.drive,
        tone: rawBus.tone ?? DEFAULT_DRUM_BUS.tone,
        glue: rawBus.glue ?? DEFAULT_DRUM_BUS.glue,
        room: rawBus.room ?? DEFAULT_DRUM_BUS.room,
        level: rawBus.level ?? DEFAULT_DRUM_BUS.level,
        sendA: rawBus.sendA ?? DEFAULT_DRUM_BUS.sendA,
        sendB: rawBus.sendB ?? DEFAULT_DRUM_BUS.sendB,
      }
    : { ...LEGACY_DRUM_BUS };

  const rawMacros = recordOrEmpty(raw.macros);
  const macros = {
    cutoff: rawMacros.cutoff ?? 0.75,
    punch: rawMacros.punch ?? 0.7,
    decay: rawMacros.decay ?? 0.45,
    drive: rawMacros.drive ?? 0.25,
    space: rawMacros.space ?? 0.15,
  };

  const kitName =
    typeof raw.kitName === 'string' && raw.kitName.length > 0
      ? raw.kitName
      : 'Drum Kit';

  return {
    ...raw,
    kitName,
    packId:
      typeof raw.packId === 'string' && raw.packId.length > 0
        ? raw.packId
        : 'custom',
    packName:
      typeof raw.packName === 'string' && raw.packName.length > 0
        ? raw.packName
        : kitName,
    pads,
    bus,
    macros,
  };
}

export const DrumKitPatchSchema = z.preprocess(
  migrateDrumKitInput,
  z.object({
    kitName: z.string().min(1).max(64),
    packId: z.string().min(1).max(64).default('custom'),
    packName: z.string().min(1).max(64).default('Custom Kit'),
    pads: z.array(DrumPadConfigSchema).min(1).max(16),
    bus: DrumBusConfigSchema.default(DEFAULT_DRUM_BUS),
    macros: SynthMacrosSchema.default({
      cutoff: 0.75,
      punch: 0.7,
      decay: 0.45,
      drive: 0.25,
      space: 0.15,
    }),
    ...SoundIdentityShape,
  }),
);
export type DrumKitPatch = z.infer<typeof DrumKitPatchSchema>;

/** Normalizes legacy and partial drum kits into the canonical v3 shape. */
export function normalizeDrumKitPatch(input: unknown): DrumKitPatch {
  return DrumKitPatchSchema.parse(input);
}
