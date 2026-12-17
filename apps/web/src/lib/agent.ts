import {
  ToolLoopAgent,
  isStepCount,
  tool,
} from 'ai';
import {
  createAudioFxTools,
  createResearchTools,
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
  mcpTools: Record<string, unknown>;
  toolsContext: LocalToolsContext;
  modelId?: ProviderModelId;
  onEnd?: () => Promise<void> | void;
}) {
  const { projectContext, mcpTools, toolsContext, modelId, onEnd } = options;

  const saveMidiArtifacts = tool({
    description:
      'Persist generated MIDI stems and optional SynthPatch metadata for the active project.',
    inputSchema: z.object({
      packId: z.string().uuid(),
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
      if (!ctx || ctx.isGuest || !ctx.db) {
        return {
          persisted: false,
          mode: 'sandbox',
          packId,
          stemsCount: stems.length,
        };
      }

      const insertedIds: string[] = [];
      for (const stem of stems) {
        const r2Key = `projects/${ctx.projectId}/${packId}/${stem.fileName}`;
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
            packId,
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

      return { persisted: true, packId, artifactIds: insertedIds, stems };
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
  const audioFxTools = createAudioFxTools({
    onPersistSfx: async (fileName, bytes, contentType) => {
      const key = `projects/${toolsContext.projectId}/sfx/${fileName}`;
      await uploadBufferToR2(key, bytes, contentType);
      const url = await getPresignedDownloadUrl(key);
      return { key, url };
    },
  });

  return new ToolLoopAgent({
    model: getLanguageModel(modelId),
    instructions: [
      `You are VeloDeck, an encouraging AI music co-producer helping beginners build tracks in ${projectContext.targetDaw}.`,
      `Current session lock: ${projectContext.bpm} BPM, Key ${projectContext.musicalKey} ${projectContext.scale} (${projectContext.timeSignature}).`,
      'Always lock musical parameters before generating MIDI stems.',
      'Whenever you generate stems, also call save_studio_guide with accurate stock plugins for the target DAW.',
    ].join('\n'),
    tools: {
      ...(mcpTools as Record<string, never>),
      ...researchTools,
      ...audioFxTools,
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
