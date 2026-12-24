import {
  createProducerAgent as createCoreProducerAgent,
  type GeneratedMidiStem,
  type MidiPersistenceResult,
  type ProducerAgentContext,
  type ProducerAgentMemoryPort,
  type ProducerUITools,
  type ProviderModelId,
} from '@velodeck/ai-services';
import type { ProjectContext, StudioSnapshot } from '@velodeck/shared';
import type { VeloDeckDb } from '@/db';
import { midiArtifacts } from '@/db/schema';
import { getPresignedDownloadUrl, uploadBufferToR2 } from './r2';
import { incrementMediaUsage } from './quota';
import {
  listMemoryFiles,
  readMemoryFile,
  searchPastConversations,
  searchMemoryFiles,
  writeMemoryFile,
} from './ai/memory';

export type { ProducerUITools };

export interface LocalToolsContext {
  db: VeloDeckDb | null;
  userId: string;
  projectId: string;
  isGuest: boolean;
  studioSnapshot?: StudioSnapshot;
}

function hasObjectStorage(): boolean {
  return Boolean(
    process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
      (process.env.R2_S3_API || process.env.R2_ACCOUNT_ID),
  );
}

function createMemoryPort(
  db: VeloDeckDb,
  userId: string,
): ProducerAgentMemoryPort {
  return {
    listFiles: () => listMemoryFiles(db, userId),
    readFile: (path) => readMemoryFile(db, userId, path),
    writeFile: (path, content, mode) =>
      writeMemoryFile(db, userId, path, content, mode),
    searchFiles: (query) => searchMemoryFiles(db, userId, query),
    searchConversations: (query) => searchPastConversations(db, userId, query),
  };
}

async function persistGeneratedMidiStems(
  ctx: LocalToolsContext & { db: VeloDeckDb },
  stems: GeneratedMidiStem[],
  packId: string,
): Promise<MidiPersistenceResult> {
  const artifactIds: string[] = [];
  const failedFiles: string[] = [];
  for (const stem of stems) {
    if (!/^[a-zA-Z0-9_-]+\.mid$/i.test(stem.fileName)) {
      failedFiles.push(stem.fileName);
      continue;
    }
    const r2Key = `projects/${ctx.projectId}/${packId}/${stem.fileName}`;
    try {
      const bytes = Buffer.from(stem.midiBase64, 'base64');
      await uploadBufferToR2(r2Key, bytes, 'audio/midi');
      const [row] = await ctx.db
        .insert(midiArtifacts)
        .values({
          projectId: ctx.projectId,
          packId,
          parentPackId: null,
          trackRole: stem.trackRole,
          section: stem.section,
          bars: stem.bars,
          fileName: stem.fileName,
          r2Key,
          previewNotes: stem.previewNotes,
          synthPatch: stem.synthPatch ?? stem.drumKit,
        })
        .returning({ id: midiArtifacts.id });
      if (row) artifactIds.push(row.id);
    } catch (error) {
      console.error('Generated MIDI stem could not be persisted.', {
        errorName: error instanceof Error ? error.name : 'UnknownError',
        fileName: stem.fileName,
      });
      failedFiles.push(stem.fileName);
    }
  }

  return {
    success: artifactIds.length === stems.length,
    persisted: artifactIds.length > 0,
    packId,
    artifactIds,
    failedFiles,
    ...(failedFiles.length > 0
      ? { reason: 'Some stems could not be saved. The previews are still available.' }
      : {}),
  };
}

function createServerAgentContext(
  toolsContext: LocalToolsContext,
): ProducerAgentContext {
  const context: ProducerAgentContext = {
    userId: toolsContext.userId,
    projectId: toolsContext.projectId,
    isGuest: toolsContext.isGuest,
    ...(toolsContext.studioSnapshot !== undefined
      ? { studioSnapshot: toolsContext.studioSnapshot }
      : {}),
    memory:
      !toolsContext.isGuest && toolsContext.db
        ? createMemoryPort(toolsContext.db, toolsContext.userId)
        : null,
  };

  if (hasObjectStorage()) {
    const signedInDb =
      !toolsContext.isGuest && toolsContext.db ? toolsContext.db : null;
    if (signedInDb) {
      context.persistMidiStems = (stems, { packId }) =>
        persistGeneratedMidiStems(
          { ...toolsContext, db: signedInDb },
          stems,
          packId,
        );
    }
    context.persistSfx = async (fileName, bytes, contentType) => {
      const key = `projects/${toolsContext.projectId}/sfx/${fileName}`;
      await uploadBufferToR2(key, bytes, contentType);
      const url = await getPresignedDownloadUrl(key);
      return { key, url };
    };
    context.persistSpeechAudio = async (
      fileName,
      bytes,
      contentType,
      usage,
    ) => {
      const key = `projects/${toolsContext.projectId}/voice/${fileName}`;
      await uploadBufferToR2(key, bytes, contentType);
      const url = await getPresignedDownloadUrl(key);
      if (!toolsContext.isGuest && toolsContext.db) {
        await incrementMediaUsage(toolsContext.db, toolsContext.userId, {
          audioCharacters: usage?.audioCharacters,
          toolCalls: 1,
          inputTokens: usage?.inputTokens,
          outputTokens: usage?.outputTokens,
        });
      }
      return { key, url };
    };
  }

  return context;
}

export function createProducerAgent(options: {
  projectContext: ProjectContext;
  toolsContext: LocalToolsContext;
  modelId?: ProviderModelId;
  onEnd?: () => Promise<void> | void;
}) {
  return createCoreProducerAgent({
    projectContext: options.projectContext,
    toolsContext: createServerAgentContext(options.toolsContext),
    modelId: options.modelId,
    onEnd: options.onEnd,
  });
}
