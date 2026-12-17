import {
  ToolLoopAgent,
  isStepCount,
  tool,
} from 'ai';
import {
  createAudioFxTools,
  createMidiTools,
  createResearchTools,
  createSpeechTools,
  getLanguageModel,
  type ProviderModelId,
} from '@velodeck/ai-services';
import { z } from 'zod';
import {
  BarSliceEditSchema,
  PreviewNoteSchema,
  StudioGuideStepSchema,
  SynthPatchSchema,
  TrackRoleSchema,
  type ProjectContext,
} from '@velodeck/shared';
import type { VeloDeckDb } from '@/db';
import { midiArtifacts, studioGuides } from '@/db/schema';
import { getPresignedDownloadUrl, uploadBufferToR2 } from './r2';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';

export interface LocalToolsContext {
  db: VeloDeckDb | null;
  userId: string;
  projectId: string;
  isGuest: boolean;
}

const LocalContextSchema = z.object({
  db: z.custom<VeloDeckDb | null>(),
  userId: z.string(),
  projectId: z.string(),
  isGuest: z.boolean(),
});

export function createProducerAgent(options: {
  projectContext: ProjectContext;
  toolsContext: LocalToolsContext;
  modelId?: ProviderModelId;
  onEnd?: () => Promise<void> | void;
}) {
  const { projectContext, toolsContext, modelId, onEnd } = options;

  const saveMidiArtifacts = tool({
    description:
      'Persist generated MIDI stems and optional SynthPatch metadata for the active project.',
    inputSchema: z.object({
      packId: z.string().uuid().optional(),
      parentPackId: z.string().uuid().optional(),
      stems: z.array(
        z.object({
          trackRole: TrackRoleSchema,
          section: z.string().default('chorus'),
          bars: z.number().int().min(1).default(4),
          fileName: z.string(),
          midiBase64: z.string(),
          previewNotes: z.array(PreviewNoteSchema),
          synthPatch: SynthPatchSchema.optional(),
        }),
      ),
    }),
    contextSchema: LocalContextSchema,
    execute: async ({ packId, parentPackId, stems }, execOptions) => {
      const ctx = (execOptions as unknown as { toolsContext?: LocalToolsContext }).toolsContext;
      const resolvedPackId = packId ?? randomUUID();
      if (!ctx || ctx.isGuest || !ctx.db) {
        return {
          persisted: false,
          mode: 'sandbox',
          packId: resolvedPackId,
          stemsCount: stems.length,
          stems,
        };
      }

      const insertedIds: string[] = [];
      for (const stem of stems) {
        const r2Key = `projects/${ctx.projectId}/${resolvedPackId}/${stem.fileName}`;
        try {
          const buf = Buffer.from(stem.midiBase64, 'base64');
          await uploadBufferToR2(r2Key, buf, 'audio/midi');
        } catch {
          // Continue DB persistence even if R2 bucket credentials are not yet set
        }

        const [row] = await ctx.db
          .insert(midiArtifacts)
          .values({
            projectId: ctx.projectId,
            packId: resolvedPackId,
            parentPackId: parentPackId ?? null,
            trackRole: stem.trackRole,
            section: stem.section,
            bars: stem.bars,
            fileName: stem.fileName,
            r2Key,
            previewNotes: stem.previewNotes,
            synthPatch: stem.synthPatch,
          })
          .returning({ id: midiArtifacts.id });

        if (row) insertedIds.push(row.id);
      }

      return { persisted: true, packId: resolvedPackId, artifactIds: insertedIds, stems };
    },
  });

  const saveStudioGuide = tool({
    description:
      'Persist the interactive DAW Flight-Deck checklist tailored to the user target DAW.',
    inputSchema: z.object({
      steps: z.array(StudioGuideStepSchema),
    }),
    contextSchema: LocalContextSchema,
    execute: async ({ steps }, execOptions) => {
      const ctx = (execOptions as unknown as { toolsContext?: LocalToolsContext }).toolsContext;
      if (!ctx || ctx.isGuest || !ctx.db) {
        return { persisted: false, mode: 'sandbox', steps };
      }

      const [existing] = await ctx.db
        .select()
        .from(studioGuides)
        .where(eq(studioGuides.projectId, ctx.projectId));

      if (existing) {
        await ctx.db
          .update(studioGuides)
          .set({ steps, updatedAt: new Date() })
          .where(eq(studioGuides.id, existing.id));
      } else {
        await ctx.db.insert(studioGuides).values({
          projectId: ctx.projectId,
          steps,
        });
      }
      return { persisted: true, stepCount: steps.length, steps };
    },
  });

  const patchSynthPreset = tool({
    description:
      'Return an updated declarative SynthPatch JSON for a track in the browser WebAudio engine.',
    inputSchema: z.object({
      trackId: z.string(),
      synthPatch: SynthPatchSchema,
    }),
    execute: async ({ trackId, synthPatch }) => {
      return { applied: true, trackId, synthPatch };
    },
  });

  const patchBarRange = tool({
    description:
      'Replace notes within a specific bar range (e.g., Bars 5-8) for lasso-to-edit workflows.',
    inputSchema: BarSliceEditSchema,
    execute: async (edit) => {
      return { patched: true, ...edit };
    },
  });

  const injectDawFiles = tool({
    description:
      'Request Tauri Desktop client approval to write exported .mid/.wav files into a local DAW folder.',
    inputSchema: z.object({
      targetFolder: z.string(),
      fileNames: z.array(z.string()),
    }),
  });

  const researchTools = createResearchTools();
  const midiTools = createMidiTools({
    targetDaw: projectContext.targetDaw,
    bpm: projectContext.bpm,
    musicalKey: projectContext.musicalKey,
    scale: projectContext.scale,
  });
  const canPersistAudio = Boolean(
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY &&
    (process.env.R2_S3_API || process.env.R2_ACCOUNT_ID),
  );
  const audioFxTools = createAudioFxTools({
    ...(canPersistAudio && {
      onPersistSfx: async (fileName, bytes, contentType) => {
        const key = `projects/${toolsContext.projectId}/sfx/${fileName}`;
        await uploadBufferToR2(key, bytes, contentType);
        const url = await getPresignedDownloadUrl(key);
        return { key, url };
      },
    }),
  });
  const speechTools = createSpeechTools({
    ...(canPersistAudio && {
      onPersistAudio: async (fileName, bytes, contentType) => {
        const key = `projects/${toolsContext.projectId}/voice/${fileName}`;
        await uploadBufferToR2(key, bytes, contentType);
        const url = await getPresignedDownloadUrl(key);
        return { key, url };
      },
    }),
  });

  return new ToolLoopAgent({
    model: getLanguageModel(modelId),
    instructions: [
      `You are VeloDeck, an encouraging AI music co-producer helping beginners build tracks in ${projectContext.targetDaw}.`,
      `Current session lock: ${projectContext.bpm} BPM, Key ${projectContext.musicalKey} ${projectContext.scale} (${projectContext.timeSignature}).`,
      'Use lock_project_parameters before generating MIDI. Use the native MIDI tools to generate drum, chord, bass, or melody stems; then call save_midi_artifacts with those exact stems so the browser preview and project library are updated.',
      'After generating MIDI stems, also call save_studio_guide with accurate stock plugins for the target DAW.',
      'Use search_daw_guides, discover_music_references, and scrape_production_doc for factual research. Use generate_sfx_riser for custom audio and speak_text when the user requests spoken guidance.',
    ].join('\n'),
    tools: {
      ...midiTools,
      ...researchTools,
      ...audioFxTools,
      ...speechTools,
      save_midi_artifacts: saveMidiArtifacts,
      save_studio_guide: saveStudioGuide,
      patch_synth_preset: patchSynthPreset,
      patch_bar_range: patchBarRange,
      inject_daw_files: injectDawFiles,
    },
    toolsContext: {
      save_midi_artifacts: toolsContext,
      save_studio_guide: toolsContext,
    },
    toolApproval: {
      inject_daw_files: 'user-approval',
    },
    stopWhen: isStepCount(10),
    onEnd,
  });
}
