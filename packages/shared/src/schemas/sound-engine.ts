import { z } from 'zod';

/**
 * Product-level sound engines exposed in the Studio. Engines are curated
 * surfaces over a small set of playback cores (synth, sampler, drum/pad), so
 * projects and the AI agent can refer to stable engine + preset identities.
 */
export const SoundEngineIdSchema = z.enum([
  'piano_keys',
  'drums_percussion',
  'plucks',
  'synth',
]);
export type SoundEngineId = z.infer<typeof SoundEngineIdSchema>;

export const SOUND_SYSTEM_VERSION = 2;

/**
 * Optional identity metadata persisted inside synth/drum/sampler patches.
 * Older patches without these fields are migrated when they are loaded.
 */
export const SoundIdentityShape = {
  soundEngineId: SoundEngineIdSchema.optional(),
  presetId: z.string().min(1).max(128).optional(),
  soundVersion: z.number().int().min(1).max(16).optional(),
};

export type SoundIdentity = {
  soundEngineId?: SoundEngineId;
  presetId?: string;
  soundVersion?: number;
};
