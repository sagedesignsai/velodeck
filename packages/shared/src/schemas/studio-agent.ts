import { z } from 'zod';
import {
  PreviewNoteSchema,
  TargetDawSchema,
  TrackRoleSchema,
  type PreviewNote,
  type TrackRole,
} from './midi';
import {
  DrumBusConfigSchema,
  DrumKitPatchSchema,
  DrumPadConfigSchema,
  DrumPadSourceSchema,
  SynthPatchSchema,
  TrackEffectSchema,
} from './synth';
import { SamplerPatchSchema, SamplerZoneSchema } from './sampler';
import { SoundEngineIdSchema } from './sound-engine';
import {
  SendBusConfigSchema,
  SendBusIdSchema,
  SendBusesSchema,
  TrackSendsSchema,
} from './studio-session';
import { StyleEvidenceSchema } from './style';

/** Every track insert effect type supported by Studio commands. */
export const StudioTrackEffectTypeSchema = z.enum([
  'filter',
  'delay',
  'reverb',
  'chorus',
  'tapeEcho',
  'saturation',
  'eq',
  'compressor',
  'phaser',
]);

/**
 * Canonical musical keys accepted by Studio project settings commands.
 * Mirrors the browser studio option list so the command contract stays strict.
 */
export const StudioMusicalKeySchema = z.enum([
  'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B',
]);

export const StudioScaleSchema = z.enum([
  'major',
  'minor',
  'dorian',
  'phrygian',
  'lydian',
  'mixolydian',
  'pentatonic_minor',
  'pentatonic_major',
  'blues',
]);

export const StudioLoopBarsSchema = z.number().int().min(1).max(16);

const MAX_SNAPSHOT_NOTES = 2_000;
const MAX_COMMAND_NOTES = 2_000;

export const StudioSnapshotSelectionDetailSchema = z.object({
  trackId: z.string().min(1),
  clipId: z.string().nullable(),
  /** Pattern notes for the selected track/clip, bounded in size. */
  notes: z.array(PreviewNoteSchema).max(MAX_SNAPSHOT_NOTES),
  /** True when the reported notes use clip-local beats instead of timeline beats. */
  clipLocalBeats: z.boolean(),
  drumPads: z.array(DrumPadConfigSchema).max(16).optional(),
});

/** Bounded musical summary so whole-arrangement reasoning stays cheap. */
export const StudioNoteStatsSchema = z.object({
  noteCount: z.number().int().min(0),
  pitchMin: z.number().int().min(0).max(127),
  pitchMax: z.number().int().min(0).max(127),
  meanVelocity: z.number().int().min(0).max(127),
});

export const StudioSnapshotCheckpointSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(160),
});

export const StudioSnapshotSchema = z.object({
  project: z.object({
    id: z.string(),
    title: z.string(),
    bpm: z.number().int().min(40).max(240),
    musicalKey: z.string(),
    scale: z.string(),
    loopBars: StudioLoopBarsSchema,
    isPlaying: z.boolean(),
    currentBeat: z.number().min(0),
    isDirty: z.boolean(),
    isSandbox: z.boolean(),
    canUndo: z.boolean(),
    canRedo: z.boolean(),
    checkpoints: z.array(StudioSnapshotCheckpointSchema).max(16),
    selectedTrackId: z.string(),
    selectedClipId: z.string().nullable(),
  }),
  tracks: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      role: TrackRoleSchema,
      volume: z.number().min(0).max(1),
      muted: z.boolean(),
      solo: z.boolean(),
      noteCount: z.number().int().min(0),
      noteStats: StudioNoteStatsSchema.optional(),
      bars: z.number().int().min(1).max(64),
      effects: z.array(TrackEffectSchema).max(16),
      sends: TrackSendsSchema.optional(),
      synthPatch: SynthPatchSchema.optional(),
      samplerPatch: SamplerPatchSchema.optional(),
      drumKit: DrumKitPatchSchema.optional(),
      sound: z.object({
        engineId: z.enum(['piano_keys', 'drums_percussion', 'plucks', 'synth']),
        presetId: z.string(),
        engineName: z.string(),
        presetName: z.string(),
        isCustom: z.boolean(),
      }).optional(),
      macros: z
        .object({
          cutoff: z.number().optional(),
          punch: z.number().optional(),
          decay: z.number().optional(),
          drive: z.number().optional(),
          space: z.number().optional(),
        })
        .optional(),
      clips: z.array(
        z.object({
          id: z.string(),
          startBeat: z.number().min(0),
          lengthBeats: z.number().positive(),
          noteCount: z.number().int().min(0),
        }),
      ).max(128),
    }),
  ).max(64),
  soundEngines: z.array(
    z.object({
      id: z.enum(['piano_keys', 'drums_percussion', 'plucks', 'synth']),
      name: z.string(),
      core: z.enum(['sampler', 'drum_pad', 'synth']),
      presets: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          role: TrackRoleSchema,
          tags: z.array(z.string()).max(12),
        }),
      ).max(64),
    }),
  ).max(4).optional(),
  drumPacks: z.array(
    z.object({
      id: z.string().min(1).max(128),
      packId: z.string().min(1).max(64),
      packName: z.string().max(64),
      name: z.string().max(120),
      description: z.string().max(400),
    }),
  ).max(16).optional(),
  customPatches: z.array(
    z.object({
      id: z.string().min(1).max(128),
      name: z.string().min(1).max(64),
      engineId: SoundEngineIdSchema,
      role: TrackRoleSchema.optional(),
    }),
  ).max(128).optional(),
  sendBuses: SendBusesSchema.optional(),
  selectionDetail: StudioSnapshotSelectionDetailSchema.optional(),
});

export const StudioCommandSchema = z.union([
  z.object({
    action: z.literal('add_track'),
    role: TrackRoleSchema,
  }),
  z.object({
    action: z.literal('duplicate_track'),
    trackId: z.string().min(1),
  }),
  z.object({
    action: z.literal('delete_track'),
    trackId: z.string().min(1),
    /** Track name observed at inspection time; a mismatch blocks deletion. */
    expectedName: z.string().min(1).max(160),
  }),
  z.object({
    action: z.literal('add_clip'),
    trackId: z.string().min(1),
  }),
  z.object({
    action: z.literal('duplicate_clip'),
    trackId: z.string().min(1),
    clipId: z.string().min(1),
  }),
  z.object({
    action: z.literal('delete_clip'),
    trackId: z.string().min(1),
    clipId: z.string().min(1),
    /** Clip placement observed at inspection time; mismatches block deletion. */
    expectedStartBeat: z.number().min(0).max(255.75),
    expectedLengthBeats: z.number().positive().max(256),
  }),
  z.object({
    action: z.literal('trim_clip'),
    trackId: z.string().min(1),
    clipId: z.string().min(1),
    startBeat: z.number().min(0).max(255.75),
    lengthBeats: z.number().positive().max(256),
  }),
  z.object({
    action: z.literal('move_clip'),
    trackId: z.string().min(1),
    clipId: z.string().min(1),
    startBeat: z.number().min(0).max(255.75),
  }),
  z.object({
    action: z.literal('set_track_volume'),
    trackId: z.string().min(1),
    volume: z.number().min(0).max(1),
  }),
  z.object({
    action: z.literal('set_track_mute'),
    trackId: z.string().min(1),
    muted: z.boolean(),
  }),
  z.object({
    action: z.literal('set_track_solo'),
    trackId: z.string().min(1),
    solo: z.boolean(),
  }),
  z.object({
    action: z.literal('set_track_macro'),
    trackId: z.string().min(1),
    macro: z.enum(['cutoff', 'punch', 'decay', 'drive', 'space']),
    value: z.number().min(0).max(1),
  }),
  z.object({
    action: z.literal('set_sound_preset'),
    trackId: z.string().min(1),
    expectedPresetId: z.string().min(1),
    engineId: z.enum(['piano_keys', 'drums_percussion', 'plucks', 'synth']),
    presetId: z.string().min(1).max(128),
  }),
  z.object({
    action: z.literal('set_synth_patch'),
    trackId: z.string().min(1),
    expectedPatch: SynthPatchSchema,
    synthPatch: SynthPatchSchema,
  }),
  z.object({
    action: z.literal('set_sampler_patch'),
    trackId: z.string().min(1),
    expectedPatch: SamplerPatchSchema,
    samplerPatch: SamplerPatchSchema,
  }),
  z.object({
    action: z.literal('update_sampler_zone'),
    trackId: z.string().min(1),
    zoneIndex: z.number().int().min(0).max(127),
    expectedZoneId: z.string().min(1).max(80),
    zone: SamplerZoneSchema,
  }),
  z.object({
    action: z.literal('set_drum_pack'),
    trackId: z.string().min(1),
    packId: z.string().min(1).max(64),
    expectedPresetId: z.string().min(1).max(128),
  }),
  z.object({
    action: z.literal('update_drum_bus'),
    trackId: z.string().min(1),
    expectedBus: DrumBusConfigSchema,
    bus: DrumBusConfigSchema,
  }),
  z.object({
    action: z.literal('add_track_effect'),
    trackId: z.string().min(1),
    effectType: StudioTrackEffectTypeSchema,
  }),
  z.object({
    action: z.literal('update_track_effect'),
    trackId: z.string().min(1),
    effectIndex: z.number().int().min(0).max(15),
    expectedEffect: TrackEffectSchema,
    effect: TrackEffectSchema,
  }),
  z.object({
    action: z.literal('remove_track_effect'),
    trackId: z.string().min(1),
    effectIndex: z.number().int().min(0).max(15),
    expectedEffect: TrackEffectSchema,
  }),
  z.object({
    action: z.literal('move_track_effect'),
    trackId: z.string().min(1),
    fromIndex: z.number().int().min(0).max(15),
    toIndex: z.number().int().min(0).max(15),
    expectedEffect: TrackEffectSchema,
  }),
  z.object({
    action: z.literal('set_drum_pad'),
    trackId: z.string().min(1),
    padIndex: z.number().int().min(0).max(15),
    /** Pad MIDI note observed at inspection time; a mismatch blocks the edit. */
    expectedMidiNote: z.number().int().min(0).max(127),
    label: z.string().min(1).max(24).optional(),
    enabled: z.boolean().optional(),
    /** Full DrumKit v3 source: synth voice or sample one-shot. */
    source: DrumPadSourceSchema.optional(),
    level: z.number().min(0).max(2).optional(),
    pan: z.number().min(-1).max(1).optional(),
    mute: z.boolean().optional(),
    solo: z.boolean().optional(),
    sendA: z.number().min(0).max(1).optional(),
    sendB: z.number().min(0).max(1).optional(),
    /** Legacy synth-pad shortcuts merged into the pad source. */
    pitchHz: z.number().min(30).max(8000).optional(),
    decayMs: z.number().min(15).max(1500).optional(),
    tone: z.number().min(0).max(1).optional(),
  }),
  z.object({
    action: z.literal('set_track_send'),
    trackId: z.string().min(1),
    bus: SendBusIdSchema,
    level: z.number().min(0).max(1),
  }),
  z.object({
    action: z.literal('update_send_bus'),
    busId: SendBusIdSchema,
    expectedBus: SendBusConfigSchema,
    sendBus: SendBusConfigSchema,
  }),
  z.object({
    action: z.literal('save_custom_patch'),
    trackId: z.string().min(1),
  }),
  z.object({
    action: z.literal('delete_custom_patch'),
    patchId: z.string().min(1).max(128),
    expectedName: z.string().min(1).max(64),
  }),
  z.object({
    action: z.literal('select_target'),
    trackId: z.string().min(1),
    clipId: z.string().min(1).optional(),
  }),
  z.object({
    action: z.literal('restore_checkpoint'),
    checkpointId: z.string().min(1),
    /** Checkpoint label observed at inspection time; a mismatch blocks restore. */
    expectedLabel: z.string().min(1).max(160),
  }),
  z.object({
    action: z.literal('undo_last_edit'),
  }),
  z.object({
    action: z.literal('redo_last_edit'),
  }),
  z.object({
    action: z.literal('edit_clip_notes'),
    trackId: z.string().min(1),
    clipId: z.string().min(1),
    expectedNoteCount: z.number().int().min(0).max(MAX_COMMAND_NOTES),
    /** Clip-local beat coordinates (0 <= startBeat < clip length). */
    notes: z.array(PreviewNoteSchema).max(MAX_COMMAND_NOTES),
  }),
  z.object({
    action: z.literal('edit_bar_range'),
    trackId: z.string().min(1),
    barStart: z.number().int().min(1).max(64),
    barEnd: z.number().int().min(1).max(64),
    notes: z.array(PreviewNoteSchema).max(MAX_COMMAND_NOTES),
  }),
  z.object({
    action: z.literal('set_project_settings'),
    bpm: z.number().int().min(40).max(240).optional(),
    musicalKey: StudioMusicalKeySchema.optional(),
    scale: StudioScaleSchema.optional(),
    loopBars: StudioLoopBarsSchema.optional(),
    title: z.string().min(1).max(80).optional(),
  }),
  z
    .object({
      action: z.literal('control_transport'),
      transport: z.enum(['play', 'stop', 'seek']),
      seekBeat: z.number().min(0).max(1024).optional(),
    })
    .superRefine((command, ctx) => {
      if (command.transport === 'seek' && command.seekBeat === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['seekBeat'],
          message: 'seekBeat is required when transport is "seek".',
        });
      }
      if (command.transport !== 'seek' && command.seekBeat !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['seekBeat'],
          message: 'seekBeat may only be supplied when transport is "seek".',
        });
      }
    }),
  z.object({
    action: z.literal('save_project'),
  }),
  z.object({
    action: z.literal('export_stem'),
    trackId: z.string().min(1),
    format: z.enum(['midi', 'wav']),
    /** Optional destination profile for MIDI export only. */
    exportProfile: TargetDawSchema.optional(),
  }),
]).superRefine((command, ctx) => {
  if (command.action === 'edit_bar_range') {
    const rangeStartBeat = (command.barStart - 1) * 4;
    const rangeEndBeat = command.barEnd * 4;
    if (
      command.barEnd < command.barStart ||
      command.notes.some(
        (note) =>
          note.startBeat < rangeStartBeat ||
          note.startBeat + note.durationBeats > rangeEndBeat,
      )
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['notes'],
        message: 'Edited notes must stay inside the requested bar range.',
      });
    }
  }
  if (
    command.action === 'edit_clip_notes' &&
    command.notes.some((note) => note.startBeat < 0 || note.startBeat >= 256)
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['notes'],
      message: 'Edited clip notes must use non-negative clip-local beats.',
    });
  }
  if (command.action === 'set_project_settings') {
    const hasSetting = [
      command.bpm,
      command.musicalKey,
      command.scale,
      command.loopBars,
      command.title,
    ].some((value) => value !== undefined);
    if (!hasSetting) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [],
        message: 'At least one project setting value is required.',
      });
    }
  }
  if (command.action === 'set_drum_pad') {
    const hasPadValue = [
      command.pitchHz,
      command.decayMs,
      command.tone,
      command.label,
      command.enabled,
      command.source,
      command.level,
      command.pan,
      command.mute,
      command.solo,
      command.sendA,
      command.sendB,
    ].some((value) => value !== undefined);
    if (!hasPadValue) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [],
        message: 'At least one drum pad value is required.',
      });
    }
  }
});

/**
 * Tool providers require the function parameters themselves to be an object.
 * Keep the command union nested instead of exposing a root-level union schema.
 */
export const StudioCommandToolInputSchema = z.object({
  command: StudioCommandSchema,
});

export const StudioAudioReviewInputSchema = z.object({
  startBar: z.number().int().min(1).max(64),
  bars: z.number().int().min(1).max(8),
});
export type StudioAudioReviewInput = z.infer<typeof StudioAudioReviewInputSchema>;

export const StudioAudioReviewContextSchema = z.object({
  bpm: z.number().int().min(40).max(240),
  musicalKey: StudioMusicalKeySchema,
  scale: StudioScaleSchema,
  pitchClassCounts: z.array(
    z.object({
      pitchClass: z.number().int().min(0).max(11),
      count: z.number().int().min(0).max(1_000_000),
    }),
  ).length(12).superRefine((counts, ctx) => {
    if (new Set(counts.map(({ pitchClass }) => pitchClass)).size !== 12) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Each pitch class must appear exactly once.',
      });
    }
  }),
  pitchedNoteCount: z.number().int().min(0).max(1_000_000),
  styleEvidence: StyleEvidenceSchema.optional(),
});
export type StudioAudioReviewContext = z.infer<typeof StudioAudioReviewContextSchema>;

export const StudioAudioReviewResultSchema = z.discriminatedUnion('success', [
  z.object({
    success: z.literal(true),
    startBar: z.number().int().min(1).max(64),
    bars: z.number().int().min(1).max(8),
    review: z.string().min(1).max(2_500),
    settings: z.object({
      bpm: z.number().int().min(40).max(240),
      musicalKey: StudioMusicalKeySchema,
      scale: StudioScaleSchema,
    }),
    pitchProfile: StudioAudioReviewContextSchema.pick({
      pitchClassCounts: true,
      pitchedNoteCount: true,
    }).extend({
      inScaleNoteCount: z.number().int().min(0).max(1_000_000),
      inScalePercent: z.number().min(0).max(100),
    }),
    styleEvidence: StyleEvidenceSchema.optional(),
    metrics: z.object({
      peakDb: z.number().min(-120).max(20),
      rmsDb: z.number().min(-120).max(20),
      clippedPercent: z.number().min(0).max(100),
    }),
  }),
  z.object({
    success: z.literal(false),
    code: z.enum([
      'invalid_state',
      'silent_preview',
      'render_failed',
      'review_unavailable',
    ]),
    message: z.string().max(500),
  }),
]);
export type StudioAudioReviewResult = z.infer<typeof StudioAudioReviewResultSchema>;

export const STUDIO_COMMAND_ACTIONS = [
  'add_track',
  'duplicate_track',
  'delete_track',
  'add_clip',
  'duplicate_clip',
  'delete_clip',
  'trim_clip',
  'move_clip',
  'set_track_volume',
  'set_track_mute',
  'set_track_solo',
  'set_track_macro',
  'set_sound_preset',
  'set_synth_patch',
  'set_sampler_patch',
  'update_sampler_zone',
  'set_drum_pack',
  'update_drum_bus',
  'set_track_send',
  'update_send_bus',
  'save_custom_patch',
  'delete_custom_patch',
  'add_track_effect',
  'update_track_effect',
  'remove_track_effect',
  'move_track_effect',
  'set_drum_pad',
  'select_target',
  'restore_checkpoint',
  'undo_last_edit',
  'redo_last_edit',
  'edit_clip_notes',
  'edit_bar_range',
  'set_project_settings',
  'control_transport',
  'save_project',
  'export_stem',
] as const;

export type StudioCommandAction = (typeof STUDIO_COMMAND_ACTIONS)[number];

/**
 * Destructive or broad commands that the browser executes only after an
 * explicit user approval bound to the exact command and expected targets.
 */
export const STUDIO_APPROVAL_REQUIRED_ACTIONS: readonly StudioCommandAction[] = [
  'delete_track',
  'delete_clip',
  'restore_checkpoint',
  'delete_custom_patch',
];

export function studioCommandRequiresApproval(command: {
  action: StudioCommandAction;
  bpm?: unknown;
  musicalKey?: unknown;
  scale?: unknown;
  loopBars?: unknown;
  title?: unknown;
  barStart?: unknown;
  barEnd?: unknown;
  notes?: unknown;
}): boolean {
  if (STUDIO_APPROVAL_REQUIRED_ACTIONS.includes(command.action)) return true;
  if (command.action === 'set_project_settings') {
    return [
      command.bpm,
      command.musicalKey,
      command.scale,
      command.loopBars,
      command.title,
    ].filter((value) => value !== undefined).length > 1;
  }
  if (command.action === 'edit_bar_range') {
    const barCount =
      typeof command.barStart === 'number' && typeof command.barEnd === 'number'
        ? command.barEnd - command.barStart + 1
        : 0;
    const noteCount = Array.isArray(command.notes) ? command.notes.length : 0;
    return barCount > 4 || noteCount > 128;
  }
  if (command.action === 'edit_clip_notes') {
    return Array.isArray(command.notes) && command.notes.length > 256;
  }
  return false;
}

/** Delivery commands executed through browser-only workflows (save/export). */
export const STUDIO_DELIVERY_ACTIONS: readonly StudioCommandAction[] = [
  'save_project',
  'export_stem',
];

export function isStudioDeliveryAction(
  command: Pick<StudioCommand, 'action'>,
): boolean {
  return STUDIO_DELIVERY_ACTIONS.includes(command.action as StudioCommandAction);
}

const STUDIO_COMMAND_RESULT_ACTIONS = [
  'unknown',
  ...STUDIO_COMMAND_ACTIONS,
] as const;

const StudioCommandActionResultSchema = z.enum(STUDIO_COMMAND_RESULT_ACTIONS);

export const StudioCommandResultSchema = z.discriminatedUnion('success', [
  z.object({
    success: z.literal(true),
    action: StudioCommandActionResultSchema,
    summary: z.string().max(500),
    projectDirty: z.boolean(),
    createdTrackId: z.string().optional(),
    createdClipId: z.string().optional(),
    createdEffectIndex: z.number().int().min(0).max(15).optional(),
    createdPatchId: z.string().optional(),
    startBeat: z.number().min(0).optional(),
    noteCount: z.number().int().min(0).optional(),
    savedProjectId: z.string().optional(),
    downloadStarted: z.boolean().optional(),
  }),
  z.object({
    success: z.literal(false),
    action: StudioCommandActionResultSchema,
    code: z.enum([
      'target_not_found',
      'invalid_state',
      'execution_failed',
      'approval_required',
      'approval_denied',
    ]),
    message: z.string().max(500),
  }),
]);

export type StudioSnapshot = z.infer<typeof StudioSnapshotSchema>;
export type StudioCommand = z.infer<typeof StudioCommandSchema>;
export type StudioCommandToolInput = z.infer<typeof StudioCommandToolInputSchema>;
export type StudioNotesInspection = z.infer<typeof StudioNotesInspectionSchema>;
export type StudioNotesInspectionResult = z.infer<
  typeof StudioNotesInspectionResultSchema
>;

/**
 * Client-executed live note inspection: the browser reads the current store,
 * so this works mid-conversation after a select_target or applied edit.
 */
export const StudioNotesInspectionSchema = z
  .object({
    trackId: z.string().min(1),
    clipId: z.string().min(1).optional(),
    barStart: z.number().int().min(1).max(64).optional(),
    barEnd: z.number().int().min(1).max(64).optional(),
  })
  .superRefine((input, ctx) => {
    const hasStart = input.barStart !== undefined;
    const hasEnd = input.barEnd !== undefined;
    if (hasStart !== hasEnd) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['barStart'],
        message: 'barStart and barEnd must be supplied together.',
      });
      return;
    }
    if (hasStart && hasEnd && input.barEnd! < input.barStart!) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['barEnd'],
        message: 'barEnd must be greater than or equal to barStart.',
      });
    }
  });

export const StudioNotesInspectionResultSchema = z.discriminatedUnion('success', [
  z.object({
    success: z.literal(true),
    trackId: z.string().min(1),
    trackName: z.string().max(160),
    clipId: z.string().nullable(),
    /** True when notes use clip-local beats; false means timeline beats. */
    clipLocalBeats: z.boolean(),
    notes: z.array(PreviewNoteSchema).max(MAX_SNAPSHOT_NOTES),
    noteCount: z.number().int().min(0),
    truncated: z.boolean(),
    noteStats: StudioNoteStatsSchema.optional(),
    summary: z.string().max(300),
  }),
  z.object({
    success: z.literal(false),
    code: z.enum(['target_not_found', 'invalid_state']),
    message: z.string().max(500),
  }),
]);
export type StudioCommandResult = z.infer<typeof StudioCommandResultSchema>;
export type StudioCommandFailureCode = Extract<
  StudioCommandResult,
  { success: false }
>['code'];

/** Human-readable command label used by the browser approval card and logs. */
export function describeStudioCommand(command: StudioCommand): string {
  switch (command.action) {
    case 'add_track':
      return `Add a ${command.role} track`;
    case 'duplicate_track':
      return 'Duplicate a track';
    case 'delete_track':
      return `Delete track "${command.expectedName}"`;
    case 'add_clip':
      return 'Add an arrangement clip';
    case 'duplicate_clip':
      return 'Duplicate an arrangement clip';
    case 'delete_clip':
      return `Delete the clip at beat ${command.expectedStartBeat}`;
    case 'trim_clip':
      return `Trim a clip to ${command.lengthBeats} beats`;
    case 'move_clip':
      return `Move a clip to beat ${command.startBeat}`;
    case 'set_track_volume':
      return `Set track volume to ${Math.round(command.volume * 100)}%`;
    case 'set_track_mute':
      return command.muted ? 'Mute a track' : 'Unmute a track';
    case 'set_track_solo':
      return command.solo ? 'Solo a track' : 'Clear track solo';
    case 'set_track_macro':
      return `Set the ${command.macro} sound macro`;
    case 'set_sound_preset':
      return `Apply the ${command.presetId} preset from the ${command.engineId} engine`;
    case 'set_synth_patch':
      return 'Replace a synth patch';
    case 'set_sampler_patch':
      return 'Replace a sampler patch';
    case 'update_sampler_zone':
      return `Update sampler zone "${command.expectedZoneId}"`;
    case 'set_drum_pack':
      return `Load the ${command.packId} drum pack`;
    case 'update_drum_bus':
      return 'Update the drum kit bus';
    case 'set_track_send':
      return `Set send ${command.bus.toUpperCase()} to ${Math.round(command.level * 100)}%`;
    case 'update_send_bus':
      return `Update return bus ${command.busId.toUpperCase()}`;
    case 'save_custom_patch':
      return 'Save the track sound as a project patch';
    case 'delete_custom_patch':
      return `Delete custom patch "${command.expectedName}"`;
    case 'add_track_effect':
      return `Add a ${command.effectType} effect`;
    case 'update_track_effect':
      return 'Update a track effect';
    case 'remove_track_effect':
      return 'Remove a track effect';
    case 'move_track_effect':
      return 'Reorder track effects';
    case 'set_drum_pad':
      return 'Adjust a drum pad';
    case 'select_target':
      return 'Select a Studio target';
    case 'restore_checkpoint':
      return `Restore the "${command.expectedLabel}" checkpoint`;
    case 'undo_last_edit':
      return 'Undo the last Studio edit';
    case 'redo_last_edit':
      return 'Redo the undone Studio edit';
    case 'edit_clip_notes':
      return `Edit clip notes (${command.notes.length} notes)`;
    case 'edit_bar_range':
      return `Edit bars ${command.barStart}-${command.barEnd}`;
    case 'set_project_settings':
      return `Change project settings: ${[
        command.bpm !== undefined ? `${command.bpm} BPM` : undefined,
        command.musicalKey !== undefined ? `key ${command.musicalKey}` : undefined,
        command.scale !== undefined ? `${command.scale} scale` : undefined,
        command.loopBars !== undefined ? `${command.loopBars}-bar loop` : undefined,
        command.title !== undefined ? `title "${command.title}"` : undefined,
      ]
        .filter(Boolean)
        .join(', ')}`;
    case 'control_transport':
      return command.transport === 'seek'
        ? `Seek playback to beat ${command.seekBeat}`
        : command.transport === 'play'
          ? 'Start playback'
          : 'Stop playback';
    case 'save_project':
      return 'Save the project';
    case 'export_stem':
      return `Export a ${command.format.toUpperCase()} stem${
        command.exportProfile ? ` for ${command.exportProfile}` : ''
      }`;
  }
}

export type StudioAgentPreviewTrack = {
  id: string;
  role: TrackRole;
  notes: PreviewNote[];
};
