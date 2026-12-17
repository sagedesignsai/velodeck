import {
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import type {
  DrumKitPatch,
  PreviewNote,
  SongSection,
  StudioGuideStep,
  SubscriptionTier,
  SynthPatch,
} from '@velodeck/shared';

export const targetDawEnum = pgEnum('target_daw', [
  'fl_desktop',
  'fl_mobile',
  'garageband',
  'general_midi',
]);

export const trackRoleEnum = pgEnum('track_role', [
  'drums',
  'bass',
  'chords',
  'melody',
  'fx',
]);

export const projects = pgTable('projects', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: text('user_id').notNull(),
  title: text('title').notNull(),
  targetDaw: targetDawEnum('target_daw').notNull().default('fl_desktop'),
  bpm: integer('bpm').notNull().default(120),
  musicalKey: text('musical_key').notNull().default('C'),
  scale: text('scale').notNull().default('minor'),
  timeSignature: text('time_signature').notNull().default('4/4'),
  songStructure: jsonb('song_structure').$type<SongSection[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const midiArtifacts = pgTable('midi_artifacts', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  packId: uuid('pack_id').notNull(),
  parentPackId: uuid('parent_pack_id'),
  version: integer('version').notNull().default(1),
  trackRole: trackRoleEnum('track_role').notNull(),
  section: text('section').notNull().default('chorus'),
  bars: integer('bars').notNull().default(4),
  fileName: text('file_name').notNull(),
  r2Key: text('r2_key').notNull(),
  audioR2Key: text('audio_r2_key'),
  previewNotes: jsonb('preview_notes').$type<PreviewNote[]>().notNull().default([]),
  synthPatch: jsonb('synth_patch').$type<SynthPatch | DrumKitPatch>(),
  dawMappingMeta: jsonb('daw_mapping_meta')
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const studioGuides = pgTable('studio_guides', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  steps: jsonb('steps').$type<StudioGuideStep[]>().notNull().default([]),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const chatMessages = pgTable('chat_messages', {
  id: text('id').primaryKey(),
  projectId: uuid('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  role: text('role').$type<'user' | 'assistant'>().notNull(),
  parts: jsonb('parts').$type<unknown[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usageLedger = pgTable('usage_ledger', {
  userId: text('user_id').primaryKey(),
  tier: text('tier').$type<SubscriptionTier>().notNull().default('free'),
  periodMonth: text('period_month').notNull(), // YYYY-MM
  aiMessagesUsed: integer('ai_messages_used').notNull().default(0),
  midiExportsUsed: integer('midi_exports_used').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
