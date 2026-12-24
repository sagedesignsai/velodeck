import { describe, expect, it } from 'vitest';
import { MockLanguageModelV4 } from 'ai/test';
import type { GeneratedMidiStem } from '@velodeck/ai-services';
import type { StudioSnapshot } from '@velodeck/shared';
import { useStudioStore } from '@/stores/use-studio-store';
import { runHeadlessAgent, type HeadlessAgentEvent } from './headless-agent';
import {
  executeHeadlessStudioTool,
  initializeHeadlessStudio,
  restoreHeadlessStudioState,
  serializeHeadlessStudioState,
} from './headless-studio';

const usage = {
  inputTokens: {
    total: 10,
    noCache: 10,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: {
    total: 5,
    text: 5,
    reasoning: undefined,
  },
};

function chunkStream(chunks: Array<Record<string, unknown>>) {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

function toolCallChunk(
  toolCallId: string,
  toolName: string,
  input: unknown,
) {
  return {
    type: 'tool-call',
    toolCallId,
    toolName,
    input: JSON.stringify(input),
  };
}

function textChunks(text: string) {
  return [
    { type: 'text-start', id: 'text-1' },
    { type: 'text-delta', id: 'text-1', delta: text },
    { type: 'text-end', id: 'text-1' },
  ];
}

function finishChunk(finishReason: 'stop' | 'tool-calls') {
  return {
    type: 'finish',
    finishReason: { unified: finishReason, raw: undefined },
    usage,
  };
}

function responseStream(
  chunks: Array<Record<string, unknown>>,
  finishReason: 'stop' | 'tool-calls' = 'stop',
) {
  return {
    stream: chunkStream([...chunks, finishChunk(finishReason)]),
  };
}

describe('headless producer agent harness', () => {
  it('runs compose, studio edit, fresh snapshot inspection, and applies generated tracks', async () => {
    initializeHeadlessStudio({
      bpm: 120,
      musicalKey: 'C',
      scale: 'minor',
      loopBars: 4,
    });

    const persistCalls: GeneratedMidiStem[][] = [];
    const model = new MockLanguageModelV4({
      doStream: [
        // Request 1, model step 1: server-side composer.
        responseStream(
          [
            toolCallChunk('compose-1', 'compose_original_beat', {
              title: 'Headless Groove',
              bpm: 112,
              musicalKey: 'A',
              scale: 'minor',
              styleProfile: 'amapiano',
              seed: 7,
            }),
          ],
          'tool-calls',
        ),
        // Request 1, model step 2: client-side Studio command.
        responseStream(
          [
            toolCallChunk('edit-1', 'apply_studio_command', {
              command: { action: 'set_project_settings', bpm: 112 },
            }),
          ],
          'tool-calls',
        ),
        // Request 2, model step 1: server-side inspect with fresh snapshot.
        responseStream(
          [toolCallChunk('inspect-1', 'inspect_studio', {})],
          'tool-calls',
        ),
        // Request 2, model step 2: final answer.
        responseStream(
          textChunks('Created the Amapiano beat and set the tempo to 112 BPM.'),
        ),
      ],
    });

    const events: HeadlessAgentEvent[] = [];
    const result = await runHeadlessAgent({
      prompts: ['Create an Amapiano beat in A minor at 112 BPM.'],
      model,
      persistMidiStems: async (stems) => {
        persistCalls.push(stems);
        return {
          success: true,
          persisted: true,
          packId: 'pack-1',
          artifactIds: stems.map((stem) => stem.fileName),
          failedFiles: [],
        };
      },
      onEvent: (event) => {
        events.push(event);
      },
    });

    const state = useStudioStore.getState();
    expect(persistCalls).toHaveLength(1);
    expect(persistCalls[0]!.length).toBeGreaterThan(0);
    expect(state.bpm).toBe(112);
    expect(state.tracks).toHaveLength(persistCalls[0]!.length);
    expect(state.activeStyleProfile?.id).toBe('amapiano');
    expect(state.canUndo).toBe(true);
    for (const track of state.tracks) {
      expect(track.notes.length).toBeGreaterThan(0);
    }

    expect(result.requests).toBe(2);
    expect(result.texts[0]).toContain('112 BPM');

    const applied = events.find((event) => event.type === 'studio-applied');
    expect(applied).toMatchObject({
      mode: 'replace',
      toolCallId: 'compose-1',
      profile: { id: 'amapiano' },
    });

    const clientCommandResult = events.find(
      (event) =>
        event.type === 'tool-result' &&
        event.toolCallId === 'edit-1' &&
        event.source === 'headless',
    );
    expect(clientCommandResult).toBeDefined();
    expect(clientCommandResult).toMatchObject({
      output: { success: true, action: 'set_project_settings' },
    });

    const inspectResult = events.find(
      (event) =>
        event.type === 'tool-result' &&
        event.toolCallId === 'inspect-1' &&
        event.source === 'server',
    );
    expect(inspectResult).toBeDefined();
    if (inspectResult?.type === 'tool-result') {
      const snapshot = (inspectResult.output as { snapshot: StudioSnapshot })
        .snapshot;
      expect(snapshot.project.bpm).toBe(112);
      expect(snapshot.tracks).toHaveLength(state.tracks.length);
      expect(snapshot.project.selectedTrackId).toBe(state.tracks[0]!.id);
    }

    // The fresh request carried the applied Studio command result back to the model.
    expect(
      result.messages.some(
        (message) =>
          message.role === 'tool' &&
          message.content.some(
            (part) =>
              part.type === 'tool-result' &&
              part.toolName === 'apply_studio_command',
          ),
      ),
    ).toBe(true);
    expect(model.doStreamCalls).toHaveLength(4);
  });

  it('keeps conversation history across turns and restores saved Studio state', async () => {
    initializeHeadlessStudio({
      title: 'Multi Turn',
      bpm: 96,
      musicalKey: 'D',
      scale: 'major',
      loopBars: 8,
    });
    useStudioStore.getState().setTitle('Multi Turn Edited');
    const saved = serializeHeadlessStudioState();

    const model = new MockLanguageModelV4({
      doStream: [
        responseStream(textChunks('First answer.')),
        responseStream(textChunks('Second answer.')),
      ],
    });
    const result = await runHeadlessAgent({
      prompts: ['First question', 'Second question'],
      model,
    });

    expect(result.requests).toBe(2);
    expect(result.texts).toEqual(['First answer.', 'Second answer.']);
    expect(model.doStreamCalls).toHaveLength(2);
    const secondPrompt = JSON.stringify(model.doStreamCalls[1]!.prompt);
    expect(secondPrompt).toContain('First question');
    expect(secondPrompt).toContain('First answer.');
    expect(secondPrompt).toContain('Second question');

    initializeHeadlessStudio();
    restoreHeadlessStudioState(saved);
    const restored = useStudioStore.getState();
    expect(restored.title).toBe('Multi Turn Edited');
    expect(restored.bpm).toBe(96);
    expect(restored.musicalKey).toBe('D');
    expect(restored.loopBars).toBe(8);
  });

  it('enforces approval policy for gated commands', () => {
    initializeHeadlessStudio();

    const denied = executeHeadlessStudioTool(
      'apply_studio_command',
      {
        command: {
          action: 'delete_track',
          trackId: 'trk-missing',
          expectedName: 'Drums',
        },
      },
      { approvalPolicy: 'deny' },
    );
    expect(denied).toMatchObject({
      success: false,
      action: 'delete_track',
      code: 'approval_denied',
    });

    const approved = executeHeadlessStudioTool(
      'apply_studio_command',
      {
        command: {
          action: 'delete_track',
          trackId: 'trk-missing',
          expectedName: 'Drums',
        },
      },
      { approvalPolicy: 'approve' },
    );
    expect(approved).toMatchObject({
      success: false,
      action: 'delete_track',
      code: 'target_not_found',
    });
  });

  it('reports browser-only delivery and audio review as unavailable', () => {
    initializeHeadlessStudio();

    expect(
      executeHeadlessStudioTool('apply_studio_command', {
        command: { action: 'save_project' },
      }),
    ).toMatchObject({
      success: false,
      action: 'save_project',
      code: 'execution_failed',
    });

    expect(
      executeHeadlessStudioTool('review_studio_audio', { startBar: 1, bars: 4 }),
    ).toMatchObject({
      success: false,
      code: 'review_unavailable',
    });

    expect(
      executeHeadlessStudioTool('inspect_studio_notes', {
        trackId: 'missing-track',
      }),
    ).toMatchObject({
      success: false,
      code: 'target_not_found',
    });
  });
});
