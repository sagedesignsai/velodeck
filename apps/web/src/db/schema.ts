import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type {
  DrumKitPatch,
  PreviewNote,
  SampleAttribution,
  SamplerPatch,
  SongSection,
  StudioGuideStep,
  StudioSessionState,
  SubscriptionTier,
  SynthPatch,
} from '@velodeck/shared';

// --- BetterAuth Core Tables ---
export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const session = pgTable('session', {
  id: text('id').primaryKey(),
  expiresAt: timestamp('expires_at').notNull(),
  token: text('token').notNull().unique(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
});

export const account = pgTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at'),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at'),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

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
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  /** Legacy column kept for existing rows. New sessions do not store a DAW. */
  targetDaw: targetDawEnum('target_daw'),
  studioState: jsonb('studio_state').$type<StudioSessionState>(),
  bpm: integer('bpm').notNull().default(120),
  loopBars: integer('loop_bars').notNull().default(4),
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
  synthPatch: jsonb('synth_patch').$type<SynthPatch | DrumKitPatch | SamplerPatch>(),
  /** Legacy artifact metadata. Studio sessions now store their own state. */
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
  /** Optional export destination for on-demand handoff guides. */
  profile: targetDawEnum('profile'),
  steps: jsonb('steps').$type<StudioGuideStep[]>().notNull().default([]),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const chatSessions = pgTable(
  'chat_sessions',
  {
    id: text('id').primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    title: text('title').notNull().default('New session'),
    activeStreamId: text('active_stream_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
);

export const chatMessages = pgTable('chat_messages', {
  id: text('id').primaryKey(),
  sessionId: text('session_id').references(() => chatSessions.id, {
    onDelete: 'cascade',
  }),
  projectId: uuid('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  role: text('role').$type<'user' | 'assistant'>().notNull(),
  parts: jsonb('parts').$type<unknown[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const chatStreams = pgTable('chat_streams', {
  id: text('id').primaryKey(),
  sessionId: text('session_id')
    .notNull()
    .references(() => chatSessions.id, { onDelete: 'cascade' }),
  status: text('status').$type<'active' | 'completed' | 'stopped' | 'failed'>().notNull(),
  lastSequence: integer('last_sequence').notNull().default(-1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const chatStreamChunks = pgTable('chat_stream_chunks', {
  streamId: text('stream_id')
    .notNull()
    .references(() => chatStreams.id, { onDelete: 'cascade' }),
  sequence: integer('sequence').notNull(),
  chunk: jsonb('chunk').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [uniqueIndex('chat_stream_chunks_stream_sequence_idx').on(table.streamId, table.sequence)]);

export const userMemories = pgTable(
  'user_memories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    path: text('path').notNull(),
    content: text('content').notNull().default(''),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_memories_user_path_idx').on(table.userId, table.path)],
);

export const usageLedger = pgTable('usage_ledger', {
  userId: text('user_id').primaryKey(),
  tier: text('tier').$type<SubscriptionTier>().notNull().default('free'),
  periodMonth: text('period_month').notNull(), // YYYY-MM
  aiMessagesUsed: integer('ai_messages_used').notNull().default(0),
  midiExportsUsed: integer('midi_exports_used').notNull().default(0),
  imageCount: integer('image_count').notNull().default(0),
  videoSeconds: integer('video_seconds').notNull().default(0),
  audioSeconds: integer('audio_seconds').notNull().default(0),
  audioCharacters: integer('audio_characters').notNull().default(0),
  toolCalls: integer('tool_calls').notNull().default(0),
  inputTokens: integer('input_tokens').notNull().default(0),
  outputTokens: integer('output_tokens').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const sampleAssets = pgTable('sample_assets', {
  id: text('id').primaryKey(),
  /** Null for built-in samples that ship with the app. */
  userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  r2Key: text('r2_key').notNull(),
  durationSec: doublePrecision('duration_sec').notNull(),
  sampleRate: integer('sample_rate'),
  attribution: jsonb('attribution').$type<SampleAttribution>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const mediaGenerationJobs = pgTable('media_generation_jobs', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull().default('alibaba'),
  model: text('model').notNull(),
  providerTaskId: text('provider_task_id').notNull().unique(),
  prompt: text('prompt').notNull(),
  status: text('status')
    .$type<'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELED' | 'UNKNOWN'>()
    .notNull()
    .default('PENDING'),
  durationSeconds: integer('duration_seconds'),
  resolution: text('resolution'),
  ratio: text('ratio'),
  outputR2Key: text('output_r2_key'),
  providerRequestId: text('provider_request_id'),
  errorCode: text('error_code'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
