import { z } from 'zod';
import dawMappings from './daw-mappings.json' with { type: 'json' };

export const TargetDawSchema = z.enum([
  'fl_desktop',
  'fl_mobile',
  'garageband',
  'general_midi',
]);
export type TargetDaw = z.infer<typeof TargetDawSchema>;

export const TrackRoleSchema = z.enum([
  'drums',
  'bass',
  'chords',
  'melody',
  'fx',
]);
export type TrackRole = z.infer<typeof TrackRoleSchema>;

export const PreviewNoteSchema = z.object({
  pitch: z.number().int().min(0).max(127),
  startBeat: z.number().min(0),
  durationBeats: z.number().positive(),
  velocity: z.number().int().min(1).max(127),
});
export type PreviewNote = z.infer<typeof PreviewNoteSchema>;

export const SongSectionSchema = z.object({
  section: z.enum(['intro', 'verse', 'chorus', 'bridge', 'outro']),
  bars: z.number().int().min(1).max(64),
});
export type SongSection = z.infer<typeof SongSectionSchema>;

export const StudioGuideStepSchema = z.object({
  id: z.string(),
  trackRole: TrackRoleSchema,
  stockPlugin: z.string(),
  presetPath: z.string(),
  placementInstruction: z.string(),
  mixTip: z.string(),
  completed: z.boolean().default(false),
});
export type StudioGuideStep = z.infer<typeof StudioGuideStepSchema>;

export const ProjectContextSchema = z.object({
  id: z.string().uuid(),
  targetDaw: TargetDawSchema,
  bpm: z.number().int().min(40).max(240),
  musicalKey: z.string().min(1).max(8),
  scale: z.string().min(1).max(32),
});
export type ProjectContext = z.infer<typeof ProjectContextSchema>;

export { dawMappings };
