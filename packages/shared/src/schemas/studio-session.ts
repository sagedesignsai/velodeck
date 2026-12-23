import { z } from 'zod';
import {
  ArrangementClipSchema,
  PreviewNoteSchema,
  TrackRoleSchema,
  TrackScaleOverrideSchema,
} from './midi';
import {
  DrumKitPatchSchema,
  SynthPatchSchema,
  TrackEffectSchema,
  type TrackEffect,
} from './synth';
import { SamplerPatchSchema } from './sampler';
import { SoundEngineIdSchema } from './sound-engine';

/** Per-track send levels into the session's fixed A/B return buses. */
export const TrackSendsSchema = z.object({
  a: z.number().min(0).max(1).default(0),
  b: z.number().min(0).max(1).default(0),
});
export type TrackSends = z.infer<typeof TrackSendsSchema>;

export const SendBusIdSchema = z.enum(['a', 'b']);
export type SendBusId = z.infer<typeof SendBusIdSchema>;

/** One fixed send/return bus: wet effect processing + return level/pan/bypass. */
export const SendBusConfigSchema = z.object({
  enabled: z.boolean().default(true),
  level: z.number().min(0).max(1.5).default(0.8),
  pan: z.number().min(-1).max(1).default(0),
  effect: TrackEffectSchema,
});
export type SendBusConfig = z.infer<typeof SendBusConfigSchema>;

export const SendBusesSchema = z.object({
  a: SendBusConfigSchema.default({
    enabled: true,
    level: 0.8,
    pan: 0,
    effect: {
      type: 'reverb',
      enabled: true,
      decaySec: 2,
      mix: 1,
    },
  }),
  b: SendBusConfigSchema.default({
    enabled: true,
    level: 0.75,
    pan: 0,
    effect: {
      type: 'delay',
      enabled: true,
      timeMs: 320,
      feedback: 0.35,
      mix: 1,
    },
  }),
});
export type SendBuses = z.infer<typeof SendBusesSchema>;

export const DEFAULT_SEND_BUSES: SendBuses = {
  a: {
    enabled: true,
    level: 0.8,
    pan: 0,
    effect: { type: 'reverb', enabled: true, decaySec: 2, mix: 1 },
  },
  b: {
    enabled: true,
    level: 0.75,
    pan: 0,
    effect: { type: 'delay', enabled: true, timeMs: 320, feedback: 0.35, mix: 1 },
  },
};

export function createDefaultSendBuses(): SendBuses {
  return {
    a: {
      ...DEFAULT_SEND_BUSES.a,
      effect: { ...DEFAULT_SEND_BUSES.a.effect } as TrackEffect,
    },
    b: {
      ...DEFAULT_SEND_BUSES.b,
      effect: { ...DEFAULT_SEND_BUSES.b.effect } as TrackEffect,
    },
  };
}

export function normalizeTrackSends(
  input?: Partial<TrackSends> | null,
): TrackSends {
  return TrackSendsSchema.parse(input ?? {});
}

export function normalizeSendBuses(input?: unknown): SendBuses {
  if (input == null) return createDefaultSendBuses();
  return SendBusesSchema.parse(input);
}

/** One editable track in a saved Studio session. */
export const StudioTrackStateSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().min(1).max(160),
  role: TrackRoleSchema,
  fileName: z.string().min(1).max(255),
  bars: z.number().int().min(1).max(64),
  volume: z.number().min(0).max(1),
  muted: z.boolean().default(false),
  solo: z.boolean().default(false),
  notes: z.array(PreviewNoteSchema).max(20_000),
  arrangementClips: z.array(ArrangementClipSchema).max(128).optional(),
  synthPatch: SynthPatchSchema.optional(),
  samplerPatch: SamplerPatchSchema.optional(),
  drumKit: DrumKitPatchSchema.optional(),
  effects: z.array(TrackEffectSchema).max(16).optional(),
  sends: TrackSendsSchema.optional(),
  scaleOverride: TrackScaleOverrideSchema.optional(),
});
export type StudioTrackState = z.infer<typeof StudioTrackStateSchema>;

/** Project-local custom sound patch saved from the rack patch bar. */
export const StudioPatchSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().min(1).max(64),
  engineId: SoundEngineIdSchema,
  role: TrackRoleSchema.optional(),
  createdAt: z.number().int().optional(),
  synthPatch: SynthPatchSchema.optional(),
  samplerPatch: SamplerPatchSchema.optional(),
  drumKit: DrumKitPatchSchema.optional(),
});
export type StudioPatch = z.infer<typeof StudioPatchSchema>;

/**
 * Project-owned Studio state. This is the source of truth for editable tracks.
 * MIDI artifacts and export files are derived from it.
 */
export const StudioSessionStateSchema = z.object({
  version: z.union([z.literal(1), z.literal(2)]).default(2),
  tracks: z.array(StudioTrackStateSchema).max(64).default([]),
  customPatches: z.array(StudioPatchSchema).max(128).optional(),
  sendBuses: SendBusesSchema.optional(),
});
export type StudioSessionState = z.infer<typeof StudioSessionStateSchema>;
