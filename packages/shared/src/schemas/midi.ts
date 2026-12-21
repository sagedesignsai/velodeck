import { z } from 'zod';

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

export const TrackScaleOverrideSchema = z.object({
  musicalKey: z.string().min(1).max(8),
  scale: z.string().min(1).max(32),
});
export type TrackScaleOverride = z.infer<typeof TrackScaleOverrideSchema>;

export const RollRateSchema = z.enum([
  '1/8',
  '1/16',
  '1/32',
  '1/64',
  '1/8T',
  '1/16T',
  '1/32T',
  '1/64T',
]);
export type RollRate = z.infer<typeof RollRateSchema>;

export const PreviewNoteSchema = z.object({
  pitch: z.number().int().min(0).max(127),
  startBeat: z.number().min(0),
  durationBeats: z.number().positive(),
  velocity: z.number().int().min(1).max(127),
  /** Legacy ratchet count; used when `roll` is absent. */
  repeat: z.number().int().min(1).max(64).optional(),
  /** Musical roll subdivision (straight or triplet) inside the note length. */
  roll: RollRateSchema.optional(),
  /** Stereo position, -1 (left) to 1 (right). */
  pan: z.number().min(-1).max(1).optional(),
  /** Fine pitch offset in semitones. */
  tune: z.number().min(-24).max(24).optional(),
});
export type PreviewNote = z.infer<typeof PreviewNoteSchema>;

export const ArrangementClipSchema = z.object({
  id: z.string().min(1).max(128),
  startBeat: z.number().min(0).max(256),
  lengthBeats: z.number().positive().max(256),
  sourceStartBeat: z.number().min(0).max(256).default(0),
  notes: z.array(PreviewNoteSchema).optional(),
});
export type ArrangementClip = z.infer<typeof ArrangementClipSchema>;

export const SongSectionTypeSchema = z.enum([
  'intro',
  'verse',
  'chorus',
  'bridge',
  'outro',
]);
export type SongSectionType = z.infer<typeof SongSectionTypeSchema>;

export const SongSectionSchema = z.object({
  section: SongSectionTypeSchema,
  bars: z.number().int().min(1).max(64),
});
export type SongSection = z.infer<typeof SongSectionSchema>;

export const BarSliceEditSchema = z.object({
  trackId: z.string().min(1),
  barStart: z.number().int().min(1),
  barEnd: z.number().int().min(1),
  notes: z.array(PreviewNoteSchema),
});
export type BarSliceEdit = z.infer<typeof BarSliceEditSchema>;

export const ProjectContextSchema = z.object({
  id: z.string().min(1),
  targetDaw: TargetDawSchema,
  bpm: z.number().int().min(40).max(240),
  musicalKey: z.string().min(1).max(8),
  scale: z.string().min(1).max(32),
  timeSignature: z.string().default('4/4'),
});
export type ProjectContext = z.infer<typeof ProjectContextSchema>;
