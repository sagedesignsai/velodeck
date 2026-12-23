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
} from './synth';
import { SamplerPatchSchema } from './sampler';
import { SoundEngineIdSchema } from './sound-engine';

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
});
export type StudioSessionState = z.infer<typeof StudioSessionStateSchema>;
