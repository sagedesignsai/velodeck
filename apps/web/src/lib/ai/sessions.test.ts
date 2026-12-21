import { describe, expect, it } from 'vitest';
import { convertToModelMessages, type UIMessage } from 'ai';
import { reconcileClientToolOutputs } from './sessions';

type AnyMessage = UIMessage & { parts: Array<Record<string, unknown>> };

function storedMessage(parts: Array<Record<string, unknown>>): AnyMessage {
  return { id: 'msg-1', role: 'assistant', parts } as unknown as AnyMessage;
}

function volumeInput(volume: number) {
  return {
    command: { action: 'set_track_volume', trackId: 'trk-1', volume },
  };
}

function applyPart(overrides: Record<string, unknown>): Record<string, unknown> {
  return {
    type: 'tool-apply_studio_command',
    toolCallId: 'call-1',
    state: 'input-available',
    input: volumeInput(0.4),
    ...overrides,
  };
}

function reviewPart(overrides: Record<string, unknown>): Record<string, unknown> {
  return {
    type: 'tool-review_studio_audio',
    toolCallId: 'call-review-1',
    state: 'input-available',
    input: { startBar: 1, bars: 8 },
    ...overrides,
  };
}

function notesPart(overrides: Record<string, unknown>): Record<string, unknown> {
  return {
    type: 'tool-inspect_studio_notes',
    toolCallId: 'call-notes-1',
    state: 'input-available',
    input: { trackId: 'trk-1', clipId: 'clip-1' },
    ...overrides,
  };
}

const appliedOutput = {
  success: true,
  action: 'set_track_volume',
  summary: 'Set track volume to 40%.',
  projectDirty: true,
};

describe('reconcileClientToolOutputs', () => {
  it('accepts a matching client acknowledgement for a stored studio command call', () => {
    const stored = [storedMessage([applyPart({})])];
    const incoming = [
      storedMessage([applyPart({ state: 'output-available', output: appliedOutput })]),
    ];
    const result = reconcileClientToolOutputs(stored, incoming);
    expect(result.changed).toHaveLength(1);
    const part = result.messages[0]!.parts[0] as unknown as Record<string, unknown>;
    expect(part.state).toBe('output-available');
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0]!.id).toBe('msg-1');
  });

  it('keeps stored user messages and unknown message ids untouched', () => {
    const userMessage = { id: 'msg-0', role: 'user', parts: [{ type: 'text', text: 'hi' }] };
    const stored = [userMessage as unknown as AnyMessage, storedMessage([applyPart({})])];
    const incoming = [
      storedMessage([applyPart({ state: 'output-available', output: appliedOutput })]),
      { id: 'msg-404', role: 'assistant', parts: [] } as unknown as AnyMessage,
    ];
    const result = reconcileClientToolOutputs(stored, incoming);
    expect(result.messages[0]).toBe(userMessage);
    expect(result.changed).toHaveLength(1);
  });

  it('rejects acknowledgements whose input was altered by the client', () => {
    const stored = [storedMessage([applyPart({})])];
    const incoming = [
      storedMessage([
        applyPart({
          input: volumeInput(0.9),
          state: 'output-available',
          output: appliedOutput,
        }),
      ]),
    ];
    const result = reconcileClientToolOutputs(stored, incoming);
    expect(result.changed).toHaveLength(0);
    expect(
      (result.messages[0]!.parts[0] as unknown as Record<string, unknown>).state,
    ).toBe('input-available');
  });

  it('rejects results that do not satisfy the shared result contract', () => {
    const stored = [storedMessage([applyPart({})])];
    const mismatchedAction = [
      storedMessage([
        applyPart({
          state: 'output-available',
          output: { ...appliedOutput, action: 'add_track' },
        }),
      ]),
    ];
    expect(
      reconcileClientToolOutputs(stored, mismatchedAction).changed,
    ).toHaveLength(0);

    const invalidShape = [
      storedMessage([
        applyPart({ state: 'output-available', output: { success: 'yes' } }),
      ]),
    ];
    expect(reconcileClientToolOutputs(stored, invalidShape).changed).toHaveLength(0);
  });

  it('rejects outputs for stored calls whose command input no longer parses', () => {
    const stored = [
      storedMessage([
        {
          type: 'tool-apply_studio_command',
          toolCallId: 'call-9',
          state: 'input-available',
          input: { command: { action: 'delete_track', trackId: 'trk-1' } },
        },
      ]),
    ];
    const incoming = [
      storedMessage([
        {
          type: 'tool-apply_studio_command',
          toolCallId: 'call-9',
          state: 'output-available',
          input: { command: { action: 'delete_track', trackId: 'trk-1' } },
          output: {
            success: true,
            action: 'delete_track',
            summary: 'Deleted.',
            projectDirty: true,
          },
        },
      ]),
    ];
    expect(reconcileClientToolOutputs(stored, incoming).changed).toHaveLength(0);
  });

  it('never adopts outputs for server-side tools', () => {
    const stored = [
      storedMessage([
        applyPart({}),
        {
          type: 'tool-lock_project_parameters',
          toolCallId: 'call-2',
          state: 'input-available',
          input: {},
        },
      ]),
    ];
    const incoming = [
      storedMessage([
        applyPart({ state: 'output-available', output: appliedOutput }),
        {
          type: 'tool-lock_project_parameters',
          toolCallId: 'call-2',
          state: 'output-available',
          input: {},
          output: { targetDaw: 'fl_desktop', forged: true },
        },
      ]),
    ];
    const result = reconcileClientToolOutputs(stored, incoming);
    expect(result.changed).toHaveLength(1);
    const serverPart = result.messages[0]!.parts.find(
      (part) => (part as unknown as Record<string, unknown>).type === 'tool-lock_project_parameters',
    ) as unknown as Record<string, unknown>;
    expect(serverPart.state).toBe('input-available');
    expect(serverPart.output).toBeUndefined();
  });

  it('accepts bounded client error text for the studio command call only', () => {
    const stored = [storedMessage([applyPart({})])];
    const incoming = [
      storedMessage([
        applyPart({ state: 'output-error', errorText: 'Studio command failed.' }),
      ]),
    ];
    const result = reconcileClientToolOutputs(stored, incoming);
    expect(result.changed).toHaveLength(1);

    const tooLong = [
      storedMessage([
        applyPart({ state: 'output-error', errorText: 'x'.repeat(501) }),
      ]),
    ];
    expect(reconcileClientToolOutputs(stored, tooLong).changed).toHaveLength(0);

    const alteredInput = [
      storedMessage([
        applyPart({
          input: volumeInput(0.9),
          state: 'output-error',
          errorText: 'Studio command failed.',
        }),
      ]),
    ];
    expect(reconcileClientToolOutputs(stored, alteredInput).changed).toHaveLength(0);
  });

  it('accepts failure acknowledgements that match the requested action', () => {
    const stored = [storedMessage([applyPart({})])];
    const incoming = [
      storedMessage([
        applyPart({
          state: 'output-available',
          output: {
            success: false,
            action: 'set_track_volume',
            code: 'approval_denied',
            message: 'The user declined this change.',
          },
        }),
      ]),
    ];
    const result = reconcileClientToolOutputs(stored, incoming);
    expect(result.changed).toHaveLength(1);
    const part = result.messages[0]!.parts[0] as unknown as Record<string, unknown>;
    expect((part.output as Record<string, unknown>).code).toBe('approval_denied');
  });

  it('accepts matching live note inspection outputs for the stored call', () => {
    const inspectionOutput = {
      success: true,
      trackId: 'trk-1',
      trackName: 'Drums',
      clipId: 'clip-1',
      clipLocalBeats: true,
      notes: [{ pitch: 36, startBeat: 0, durationBeats: 0.5, velocity: 110 }],
      noteCount: 1,
      truncated: false,
      summary: 'Drums clip pattern: 1 notes (clip-local beats).',
    };
    const stored = [storedMessage([notesPart({})])];
    const incoming = [
      storedMessage([notesPart({ state: 'output-available', output: inspectionOutput })]),
    ];
    const result = reconcileClientToolOutputs(stored, incoming);
    expect(result.changed).toHaveLength(1);
    const part = result.messages[0]!.parts[0] as unknown as Record<string, unknown>;
    expect(part.state).toBe('output-available');

    const alteredTrack = [
      storedMessage([
        notesPart({
          state: 'output-available',
          output: { ...inspectionOutput, trackId: 'trk-2' },
        }),
      ]),
    ];
    expect(reconcileClientToolOutputs(stored, alteredTrack).changed).toHaveLength(0);

    const alteredInput = [
      storedMessage([
        notesPart({
          input: { trackId: 'trk-2', clipId: 'clip-1' },
          state: 'output-available',
          output: inspectionOutput,
        }),
      ]),
    ];
    expect(reconcileClientToolOutputs(stored, alteredInput).changed).toHaveLength(0);

    const invalidOutput = [
      storedMessage([
        notesPart({ state: 'output-available', output: { notes: 'nope' } }),
      ]),
    ];
    expect(reconcileClientToolOutputs(stored, invalidOutput).changed).toHaveLength(0);

    const errorOutput = [
      storedMessage([
        notesPart({ state: 'output-error', errorText: 'Inspection failed.' }),
      ]),
    ];
    expect(reconcileClientToolOutputs(stored, errorOutput).changed).toHaveLength(1);
  });

  it('only accepts audio review acknowledgements for the stored preview window', () => {
    const output = {
      success: true,
      startBar: 1,
      bars: 8,
      review: 'The kick is defined, but the bass competes slightly.',
      settings: { bpm: 86, musicalKey: 'F', scale: 'minor' },
      pitchProfile: {
        pitchClassCounts: Array.from({ length: 12 }, (_, pitchClass) => ({
          pitchClass,
          count: pitchClass === 5 ? 4 : 0,
        })),
        pitchedNoteCount: 4,
        inScaleNoteCount: 4,
        inScalePercent: 100,
      },
      metrics: { peakDb: -1.2, rmsDb: -14.1, clippedPercent: 0 },
    };
    const stored = [storedMessage([reviewPart({})])];
    const matching = [
      storedMessage([reviewPart({ state: 'output-available', output })]),
    ];
    expect(reconcileClientToolOutputs(stored, matching).changed).toHaveLength(1);

    const altered = [
      storedMessage([
        reviewPart({
          input: { startBar: 9, bars: 8 },
          state: 'output-available',
          output,
        }),
      ]),
    ];
    expect(reconcileClientToolOutputs(stored, altered).changed).toHaveLength(0);
  });

  it('persists bounded client-tool errors so later turns do not retain pending calls', async () => {
    const stored = [
      storedMessage([
        notesPart({}),
        reviewPart({ toolCallId: 'call-review-2', input: { startBar: 9, bars: 4 } }),
      ]),
    ];
    const incoming = [
      storedMessage([
        notesPart({ state: 'output-error', errorText: 'Note inspection failed.' }),
        reviewPart({
          toolCallId: 'call-review-2',
          input: { startBar: 9, bars: 4 },
          state: 'output-error',
          errorText: 'Audio review failed.',
        }),
      ]),
    ];

    const result = reconcileClientToolOutputs(stored, incoming);
    expect(result.changed).toHaveLength(1);
    expect(
      result.messages[0]!.parts.map(
        (part) => (part as unknown as Record<string, unknown>).state,
      ),
    ).toEqual(['output-error', 'output-error']);
    await expect(convertToModelMessages(result.messages)).resolves.toHaveLength(2);
  });

  it('does not accept a client-tool error for a different call input', () => {
    const stored = [storedMessage([reviewPart({})])];
    const incoming = [
      storedMessage([
        reviewPart({
          input: { startBar: 5, bars: 4 },
          state: 'output-error',
          errorText: 'Audio review failed.',
        }),
      ]),
    ];

    expect(reconcileClientToolOutputs(stored, incoming).changed).toHaveLength(0);
  });
});
