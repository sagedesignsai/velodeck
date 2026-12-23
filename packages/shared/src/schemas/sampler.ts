import { z } from 'zod';
import { SOUND_SYSTEM_VERSION, SoundIdentityShape } from './sound-engine';
import {
  EnvelopeConfigSchema,
  FilterConfigSchema,
  FxNodeSchema,
  SynthMacrosSchema,
} from './synth';

export const SampleLicenseSchema = z.enum([
  'CC0-1.0',
  'CC-BY-4.0',
  'CC-BY-3.0',
  'original',
]);
export type SampleLicense = z.infer<typeof SampleLicenseSchema>;

export const SampleAttributionSchema = z.object({
  author: z.string().min(1).max(120),
  sourceUrl: z.string().url().max(500).optional(),
  license: SampleLicenseSchema,
  licenseUrl: z.string().url().max(500).optional(),
  creditText: z.string().min(1).max(300).optional(),
});
export type SampleAttribution = z.infer<typeof SampleAttributionSchema>;

export const SampleAssetSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().min(1).max(64),
  fileName: z.string().min(1).max(200),
  mimeType: z.enum(['audio/wav', 'audio/mpeg', 'audio/ogg', 'audio/flac']),
  durationSec: z.number().positive().max(120),
  sampleRate: z.number().int().min(8000).max(192000).optional(),
  /** URL the browser can fetch the audio from. */
  audioUrl: z.string().min(1).max(500).optional(),
  attribution: SampleAttributionSchema,
});
export type SampleAsset = z.infer<typeof SampleAssetSchema>;

export const SampleLoopSchema = z.object({
  enabled: z.boolean().default(false),
  startSec: z.number().min(0).max(120).default(0),
  endSec: z.number().min(0.01).max(120).optional(),
  /** Crossfade length in ms applied at the loop boundary (uses tail after loopEnd). */
  crossfadeMs: z.number().min(0).max(250).optional(),
});
export type SampleLoop = z.infer<typeof SampleLoopSchema>;

export const SamplerGranularSchema = z.object({
  enabled: z.boolean().default(false),
  grainSizeMs: z.number().min(10).max(500).default(120),
  densityHz: z.number().min(1).max(80).default(18),
  /** Normalized scan position within the usable sample range. */
  position: z.number().min(0).max(1).default(0.35),
  positionJitter: z.number().min(0).max(1).default(0.15),
  pitchSpreadSemitones: z.number().min(0).max(24).default(2),
});
export type SamplerGranular = z.infer<typeof SamplerGranularSchema>;

export const SamplerKeyRangeSchema = z
  .object({
    low: z.number().int().min(0).max(127),
    high: z.number().int().min(0).max(127),
  })
  .refine((range) => range.high >= range.low, {
    message: 'Key range high must be greater than or equal to low.',
  });
export type SamplerKeyRange = z.infer<typeof SamplerKeyRangeSchema>;

export const SamplerVelocityRangeSchema = z
  .object({
    low: z.number().int().min(1).max(127),
    high: z.number().int().min(1).max(127),
  })
  .refine((range) => range.high >= range.low, {
    message: 'Velocity range high must be greater than or equal to low.',
  });
export type SamplerVelocityRange = z.infer<typeof SamplerVelocityRangeSchema>;

/**
 * One sampler zone. Undefined fields inherit the parent patch defaults, which
 * keeps legacy single-sample patches valid with zero zones declared.
 */
export const SamplerZoneSchema = z.object({
  id: z.string().min(1).max(80),
  sampleId: z.string().min(1).max(128),
  rootNote: z.number().int().min(0).max(127).optional(),
  keyTrack: z.boolean().optional(),
  keyRange: SamplerKeyRangeSchema.optional(),
  velocityRange: SamplerVelocityRangeSchema.optional(),
  gain: z.number().min(0).max(2).optional(),
  pan: z.number().min(-1).max(1).optional(),
  tuneSemitones: z.number().min(-48).max(48).optional(),
  reverse: z.boolean().optional(),
  granular: SamplerGranularSchema.optional(),
  startSec: z.number().min(0).max(120).optional(),
  endSec: z.number().min(0.01).max(120).optional(),
  loop: SampleLoopSchema.optional(),
});
export type SamplerZone = z.infer<typeof SamplerZoneSchema>;

/** Fully resolved zone used by playback and UI after applying fallbacks. */
export interface ResolvedSamplerZone {
  id: string;
  sampleId: string;
  rootNote: number;
  keyTrack: boolean;
  keyRange: SamplerKeyRange;
  velocityRange: SamplerVelocityRange;
  gain: number;
  pan: number;
  tuneSemitones: number;
  reverse?: boolean;
  granular?: SamplerGranular;
  startSec: number;
  endSec?: number;
  loop?: SampleLoop;
}

export const SamplerPatchSchema = z.object({
  patchName: z.string().min(1).max(64),
  engine: z.literal('sampler'),
  sampleId: z.string().min(1).max(128),
  rootNote: z.number().int().min(0).max(127).default(60),
  keyTrack: z.boolean().default(true),
  gain: z.number().min(0).max(2).default(1),
  pan: z.number().min(-1).max(1).optional(),
  startSec: z.number().min(0).max(120).default(0),
  endSec: z.number().min(0.01).max(120).optional(),
  loop: SampleLoopSchema.optional(),
  /** Multi-zone / velocity-layer layout. Legacy patches omit zones. */
  zones: z.array(SamplerZoneSchema).max(128).optional(),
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
export type SamplerPatch = z.infer<typeof SamplerPatchSchema>;

/**
 * Resolves the effective zone list for any sampler patch, migrating legacy
 * single-sample patches into one full-range zone on the fly.
 */
export function resolveSamplerZones(patch: SamplerPatch): ResolvedSamplerZone[] {
  if (patch.zones && patch.zones.length > 0) {
    return patch.zones.map((zone, index) => {
      const rootNote = zone.rootNote ?? patch.rootNote;
      return {
        id: zone.id || `zone-${index + 1}`,
        sampleId: zone.sampleId,
        rootNote,
        keyTrack: zone.keyTrack ?? patch.keyTrack,
        keyRange: zone.keyRange ?? { low: 0, high: 127 },
        velocityRange: zone.velocityRange ?? { low: 1, high: 127 },
        gain: zone.gain ?? patch.gain,
        pan: zone.pan ?? patch.pan ?? 0,
        tuneSemitones: zone.tuneSemitones ?? 0,
        ...(zone.reverse ? { reverse: true } : {}),
        ...(zone.granular ? { granular: zone.granular } : {}),
        startSec: zone.startSec ?? patch.startSec,
        ...(zone.endSec !== undefined
          ? { endSec: zone.endSec }
          : patch.endSec !== undefined
            ? { endSec: patch.endSec }
            : {}),
        ...(zone.loop ?? patch.loop
          ? { loop: zone.loop ?? patch.loop }
          : {}),
      };
    });
  }

  return [
    {
      id: 'legacy-zone',
      sampleId: patch.sampleId,
      rootNote: patch.rootNote,
      keyTrack: patch.keyTrack,
      keyRange: { low: 0, high: 127 },
      velocityRange: { low: 1, high: 127 },
      gain: patch.gain,
      pan: patch.pan ?? 0,
      tuneSemitones: 0,
      startSec: patch.startSec,
      // Legacy single-sample patches have no per-zone reverse setting.
      ...(patch.endSec !== undefined ? { endSec: patch.endSec } : {}),
      ...(patch.loop ? { loop: patch.loop } : {}),
    },
  ];
}

/**
 * Selects the best zone for a note. Key ranges narrow the candidates first,
 * then velocity layers; when nothing matches, the nearest zone is used so an
 * incomplete custom key map still responds musically.
 */
export function selectSamplerZone(
  patch: SamplerPatch,
  midiNote: number,
  velocity: number,
): ResolvedSamplerZone | undefined {
  const zones = resolveSamplerZones(patch);
  if (zones.length === 0) return undefined;

  const keyCandidates = zones.filter(
    (zone) =>
      midiNote >= zone.keyRange.low && midiNote <= zone.keyRange.high,
  );
  const keyPool =
    keyCandidates.length > 0
      ? keyCandidates
      : [...zones].sort((left, right) => {
          const leftDistance =
            midiNote < left.keyRange.low
              ? left.keyRange.low - midiNote
              : midiNote > left.keyRange.high
                ? midiNote - left.keyRange.high
                : 0;
          const rightDistance =
            midiNote < right.keyRange.low
              ? right.keyRange.low - midiNote
              : midiNote > right.keyRange.high
                ? midiNote - right.keyRange.high
                : 0;
          return leftDistance - rightDistance;
        });

  const safeVelocity = Math.max(1, Math.min(127, Math.round(velocity)));
  const velocityCandidates = keyPool.filter(
    (zone) =>
      safeVelocity >= zone.velocityRange.low &&
      safeVelocity <= zone.velocityRange.high,
  );
  if (velocityCandidates.length > 0) return velocityCandidates[0];

  const velocityDistance = (zone: ResolvedSamplerZone) =>
    safeVelocity < zone.velocityRange.low
      ? zone.velocityRange.low - safeVelocity
      : safeVelocity > zone.velocityRange.high
        ? safeVelocity - zone.velocityRange.high
        : 0;
  return [...keyPool].sort(
    (left, right) => velocityDistance(left) - velocityDistance(right),
  )[0];
}

/** Migrates a patch into the current versioned, zone-aware shape. */
export function normalizeSamplerPatch(patch: SamplerPatch): SamplerPatch {
  const zones = resolveSamplerZones(patch);
  const first = zones[0]!;
  return {
    ...patch,
    sampleId: first.sampleId,
    rootNote: first.rootNote,
    keyTrack: first.keyTrack,
    startSec: first.startSec,
    zones,
    soundVersion: patch.soundVersion ?? SOUND_SYSTEM_VERSION,
  };
}
