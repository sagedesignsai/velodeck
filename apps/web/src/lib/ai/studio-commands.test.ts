import { beforeAll, describe, expect, it } from 'vitest';
import type {
  DrumKitPatch,
  PreviewNote,
  SandboxTrackPreset,
  StudioCommandResult,
  SynthPatch,
  TrackEffect,
} from '@velodeck/shared';
import {
  SOUND_ENGINE_PRESETS,
  normalizeDrumKitPatch,
  normalizeSynthPatch,
  resolveTrackSound,
  StudioCommandResultSchema,
  StudioNotesInspectionResultSchema,
  StudioSnapshotSchema,
} from '@velodeck/shared';
import { useStudioStore } from '@/stores/use-studio-store';
import {
  createStudioSnapshot,
  executeStudioCommand,
  executeStudioNotesInspection,
  planStudioCommandExecution,
  rememberStudioCommandReceipt,
  resolveStudioCommandReceipt,
  type StudioCommandReceipt,
} from './studio-commands';

const synthPatch: SynthPatch = normalizeSynthPatch({
  patchName: 'Warm Bass',
  engine: 'fm_subtractive',
  oscillators: [{ type: 'sawtooth', detuneCents: 0, octaveOffset: 0, gain: 0.8 }],
  filter: { type: 'lowpass', cutoffHz: 2400, resonance: 1.2 },
  envelope: { attackMs: 10, decayMs: 250, sustain: 0.6, releaseMs: 220 },
  fx: [],
  macros: { cutoff: 0.65, punch: 0.5, decay: 0.5, drive: 0.2, space: 0.25 },
});

const drumKit: DrumKitPatch = normalizeDrumKitPatch({
  kitName: 'Amapiano Kit',
  pads: [
    { midiNote: 36, label: 'Kick', voice: 'kick', pitchHz: 60, decayMs: 180, tone: 0.4 },
    { midiNote: 38, label: 'Snare', voice: 'snare', decayMs: 200, tone: 0.5 },
  ],
  macros: { cutoff: 0.75, punch: 0.7, decay: 0.45, drive: 0.25, space: 0.15 },
});

function timelineNotes(): PreviewNote[] {
  return [
    { pitch: 36, startBeat: 0, durationBeats: 0.5, velocity: 110 },
    { pitch: 36, startBeat: 4, durationBeats: 0.5, velocity: 105 },
    { pitch: 42, startBeat: 8, durationBeats: 0.25, velocity: 90 },
  ];
}

function bassNotes(): PreviewNote[] {
  return [
    { pitch: 40, startBeat: 0, durationBeats: 0.75, velocity: 112 },
    { pitch: 40, startBeat: 4, durationBeats: 0.5, velocity: 100 },
  ];
}

const DRUMS_ID = 'trk-drums';
const BASS_ID = 'trk-bass';

function drumClipId(): string {
  const clip = useStudioStore
    .getState()
    .tracks.find((track) => track.id === DRUMS_ID)?.arrangementClips?.[0];
  if (!clip) throw new Error('drum clip missing');
  return clip.id;
}

function trackById(trackId: string): SandboxTrackPreset {
  const track = useStudioStore.getState().tracks.find((item) => item.id === trackId);
  if (!track) throw new Error(`track ${trackId} missing`);
  return track;
}

beforeAll(() => {
  const tracks: SandboxTrackPreset[] = [
    {
      id: DRUMS_ID,
      name: 'Drums',
      role: 'drums',
      fileName: '01_Drums.mid',
      bars: 4,
      volume: 0.8,
      muted: false,
      solo: false,
      notes: timelineNotes(),
      drumKit,
      effects: [],
    },
    {
      id: BASS_ID,
      name: 'Bass',
      role: 'bass',
      fileName: '02_Bass.mid',
      bars: 4,
      volume: 0.75,
      muted: false,
      solo: false,
      notes: bassNotes(),
      synthPatch,
      effects: [],
    },
  ];
  useStudioStore.getState().hydrateProject({
    projectId: 'proj-1',
    title: 'Agent Test Session',
    bpm: 113,
    loopBars: 4,
    musicalKey: 'A',
    scale: 'minor',
    tracks,
    isSandbox: true,
  });
});

describe('executeStudioCommand against the live store', () => {
  it('applies a catalog sound by engine and preset identity without changing notes', () => {
    const before = trackById(BASS_ID);
    const preset = SOUND_ENGINE_PRESETS.find(
      (item) => item.engineId === 'synth' && item.role === 'bass',
    );
    expect(preset).toBeDefined();
    const expectedPresetId = resolveTrackSound(before).presetId;
    const result = executeStudioCommand({
      action: 'set_sound_preset',
      trackId: BASS_ID,
      expectedPresetId,
      engineId: 'synth',
      presetId: preset!.id,
    });

    expect(result.success).toBe(true);
    const after = trackById(BASS_ID);
    expect(after.notes).toEqual(before.notes);
    expect(after.synthPatch?.presetId).toBe(preset!.id);
    expect(after.synthPatch?.soundEngineId).toBe('synth');
  });

  it('applies and verifies a mixer command', () => {
    const result = executeStudioCommand({
      action: 'set_track_volume',
      trackId: BASS_ID,
      volume: 0.42,
    });
    expect(result).toMatchObject({ success: true, action: 'set_track_volume' });
    expect(trackById(BASS_ID).volume).toBe(0.42);
    expect(useStudioStore.getState().isDirty).toBe(true);
  });

  it('is idempotent for explicit mute state', () => {
    const before = trackById(DRUMS_ID).muted;
    const result = executeStudioCommand({
      action: 'set_track_mute',
      trackId: DRUMS_ID,
      muted: before,
    });
    expect(result.success).toBe(true);
    expect(trackById(DRUMS_ID).muted).toBe(before);
  });

  it('reports missing targets instead of guessing', () => {
    const result = executeStudioCommand({
      action: 'set_track_solo',
      trackId: 'missing-track',
      solo: true,
    });
    expect(result).toEqual({
      success: false,
      action: 'set_track_solo',
      code: 'target_not_found',
      message: expect.any(String),
    } satisfies StudioCommandResult);
  });

  it('rejects commands that fail schema validation', () => {
    const result = executeStudioCommand({ action: 'set_track_volume', trackId: BASS_ID, volume: 9 });
    expect(result).toMatchObject({ success: false, action: 'unknown', code: 'invalid_state' });
  });

  it('adds and duplicates tracks and clips with created IDs', () => {
    const added = executeStudioCommand({ action: 'add_track', role: 'melody' });
    expect(added.success).toBe(true);
    if (!added.success) return;
    expect(added.createdTrackId).toBeTruthy();

    const duplicated = executeStudioCommand({
      action: 'duplicate_track',
      trackId: added.createdTrackId!,
    });
    expect(duplicated.success).toBe(true);

    const clipAdded = executeStudioCommand({ action: 'add_clip', trackId: BASS_ID });
    expect(clipAdded.success).toBe(true);
    if (!clipAdded.success) return;
    expect(clipAdded.createdClipId).toBeTruthy();
    expect(typeof clipAdded.startBeat).toBe('number');

    const clipDuplicated = executeStudioCommand({
      action: 'duplicate_clip',
      trackId: BASS_ID,
      clipId: clipAdded.createdClipId!,
    });
    expect(clipDuplicated.success).toBe(true);

    const moved = executeStudioCommand({
      action: 'move_clip',
      trackId: BASS_ID,
      clipId: clipAdded.createdClipId!,
      startBeat: 24,
    });
    expect(moved.success).toBe(true);

    const trimmed = executeStudioCommand({
      action: 'trim_clip',
      trackId: BASS_ID,
      clipId: clipAdded.createdClipId!,
      startBeat: 24,
      lengthBeats: 8,
    });
    expect(trimmed.success).toBe(true);
  });

  it('manages the effect chain and blocks stale removals', () => {
    const added = executeStudioCommand({
      action: 'add_track_effect',
      trackId: BASS_ID,
      effectType: 'filter',
    });
    expect(added).toMatchObject({ success: true, createdEffectIndex: 0 });

    const updated = executeStudioCommand({
      action: 'update_track_effect',
      trackId: BASS_ID,
      effectIndex: 0,
      expectedEffect: {
        type: 'filter',
        enabled: true,
        mode: 'lowpass',
        cutoffHz: 12000,
        resonance: 0.8,
        mix: 1,
      },
      effect: {
        type: 'filter',
        enabled: true,
        mode: 'lowpass',
        cutoffHz: 9000,
        resonance: 0.8,
        mix: 1,
      } satisfies TrackEffect,
    });
    expect(updated.success).toBe(true);

    const stale = executeStudioCommand({
      action: 'remove_track_effect',
      trackId: BASS_ID,
      effectIndex: 0,
      expectedEffect: {
        type: 'filter',
        enabled: true,
        mode: 'highpass',
        cutoffHz: 12000,
        resonance: 0.8,
        mix: 1,
      } satisfies TrackEffect,
    });
    expect(stale).toMatchObject({ success: false, code: 'invalid_state' });

    const reordered = executeStudioCommand({
      action: 'add_track_effect',
      trackId: BASS_ID,
      effectType: 'delay',
    });
    expect(reordered).toMatchObject({ success: true, createdEffectIndex: 1 });
    const effectsBeforeMove = trackById(BASS_ID).effects ?? [];

    const moved = executeStudioCommand({
      action: 'move_track_effect',
      trackId: BASS_ID,
      fromIndex: 0,
      toIndex: 1,
      expectedEffect: effectsBeforeMove[0]!,
    });
    expect(moved.success).toBe(true);
    const effects = trackById(BASS_ID).effects ?? [];
    expect(effects[1]!.type).toBe('filter');
    expect(effects[0]!.type).toBe('delay');

    const removed = executeStudioCommand({
      action: 'remove_track_effect',
      trackId: BASS_ID,
      effectIndex: 1,
      expectedEffect: effects[1]!,
    });
    expect(removed.success).toBe(true);
    expect((trackById(BASS_ID).effects ?? []).length).toBe(1);
  });

  it('applies sound macros and drum pad edits with staleness guards', () => {
    const macro = executeStudioCommand({
      action: 'set_track_macro',
      trackId: BASS_ID,
      macro: 'punch',
      value: 0.8,
    });
    expect(macro.success).toBe(true);
    expect(trackById(BASS_ID).synthPatch?.macros.punch).toBe(0.8);

    const pad = executeStudioCommand({
      action: 'set_drum_pad',
      trackId: DRUMS_ID,
      padIndex: 0,
      expectedMidiNote: 36,
      decayMs: 320,
      tone: 0.7,
    });
    expect(pad.success).toBe(true);
    expect(
      trackById(DRUMS_ID).drumKit?.pads[0]!.source.kind === 'synth'
        ? trackById(DRUMS_ID).drumKit?.pads[0]!.source.decayMs
        : undefined,
    ).toBe(320);

    const stalePad = executeStudioCommand({
      action: 'set_drum_pad',
      trackId: DRUMS_ID,
      padIndex: 0,
      expectedMidiNote: 38,
      decayMs: 500,
    });
    expect(stalePad).toMatchObject({ success: false, code: 'invalid_state' });
  });

  it('replaces clip notes and blocks stale clip edits', () => {
    const clipId = drumClipId();
    const patternCount = 3;
    const stale = executeStudioCommand({
      action: 'edit_clip_notes',
      trackId: DRUMS_ID,
      clipId,
      expectedNoteCount: patternCount + 5,
      notes: [],
    });
    expect(stale).toMatchObject({ success: false, code: 'invalid_state' });

    const nextNotes: PreviewNote[] = [
      { pitch: 36, startBeat: 0, durationBeats: 0.5, velocity: 110 },
      { pitch: 42, startBeat: 2, durationBeats: 0.25, velocity: 88 },
    ];
    const applied = executeStudioCommand({
      action: 'edit_clip_notes',
      trackId: DRUMS_ID,
      clipId,
      expectedNoteCount: patternCount,
      notes: nextNotes,
    });
    expect(applied).toMatchObject({ success: true, noteCount: 2 });
    expect(
      trackById(DRUMS_ID).arrangementClips?.find((clip) => clip.id === clipId)?.notes,
    ).toHaveLength(2);

    const outOfBounds = executeStudioCommand({
      action: 'edit_clip_notes',
      trackId: DRUMS_ID,
      clipId,
      expectedNoteCount: 2,
      notes: [{ pitch: 40, startBeat: 15.5, durationBeats: 1, velocity: 90 }],
    });
    expect(outOfBounds).toMatchObject({ success: false, code: 'invalid_state' });
    expect(
      trackById(DRUMS_ID).arrangementClips?.find((clip) => clip.id === clipId)?.notes,
    ).toHaveLength(2);
  });

  it('edits bar ranges on timeline beats', () => {
    const result = executeStudioCommand({
      action: 'edit_bar_range',
      trackId: BASS_ID,
      barStart: 1,
      barEnd: 1,
      notes: [{ pitch: 45, startBeat: 1, durationBeats: 1, velocity: 96 }],
    });
    expect(result).toMatchObject({ success: true, noteCount: 1 });
    const barOne = trackById(BASS_ID).notes.filter(
      (note) => note.startBeat >= 0 && note.startBeat < 4,
    );
    expect(barOne).toHaveLength(1);
    expect(barOne[0]!.pitch).toBe(45);
  });

  it('selects explicit targets', () => {
    const clipId = drumClipId();
    const result = executeStudioCommand({
      action: 'select_target',
      trackId: DRUMS_ID,
      clipId,
    });
    expect(result.success).toBe(true);
    expect(useStudioStore.getState().selectedTrackId).toBe(DRUMS_ID);
    expect(useStudioStore.getState().selectedClipId).toBe(clipId);
  });

  it('applies project settings and transport state', () => {
    const settings = executeStudioCommand(
      {
        action: 'set_project_settings',
        bpm: 124,
        musicalKey: 'D',
        scale: 'dorian',
        loopBars: 8,
        title: 'Agent Session v2',
      },
      { approvalGranted: true },
    );
    expect(settings.success).toBe(true);
    const state = useStudioStore.getState();
    expect(state.bpm).toBe(124);
    expect(state.musicalKey).toBe('D');
    expect(state.scale).toBe('dorian');
    expect(state.loopBars).toBe(8);
    expect(state.title).toBe('Agent Session v2');

    const seek = executeStudioCommand({
      action: 'control_transport',
      transport: 'seek',
      seekBeat: 6,
    });
    expect(seek.success).toBe(true);
    expect(Math.abs(useStudioStore.getState().currentBeat - 6)).toBeLessThanOrEqual(1);

    const stopped = executeStudioCommand({ action: 'control_transport', transport: 'stop' });
    expect(stopped.success).toBe(true);
    expect(useStudioStore.getState().isPlaying).toBe(false);
  });

  it('blocks broad project-setting changes until approval', () => {
    const before = useStudioStore.getState();
    const original = {
      bpm: before.bpm,
      musicalKey: before.musicalKey,
      scale: before.scale,
    };
    const settings = {
      action: 'set_project_settings',
      bpm: before.bpm === 124 ? 125 : 124,
      musicalKey: before.musicalKey === 'D' ? 'E' : 'D',
      scale: before.scale === 'dorian' ? 'phrygian' : 'dorian',
    } as const;
    const blocked = executeStudioCommand(settings);
    expect(blocked).toMatchObject({
      success: false,
      action: 'set_project_settings',
      code: 'approval_required',
    });
    expect(useStudioStore.getState()).toMatchObject(original);
  });

  it('requires approval for destructive commands and verifies expected targets', () => {
    const clipId = drumClipId();
    const blocked = executeStudioCommand({
      action: 'delete_clip',
      trackId: DRUMS_ID,
      clipId,
      expectedStartBeat: 0,
      expectedLengthBeats: 16,
    });
    expect(blocked).toMatchObject({ success: false, code: 'approval_required' });
    expect(
      trackById(DRUMS_ID).arrangementClips?.some((clip) => clip.id === clipId),
    ).toBe(true);

    const stalePlacement = executeStudioCommand(
      {
        action: 'delete_clip',
        trackId: DRUMS_ID,
        clipId,
        expectedStartBeat: 4,
        expectedLengthBeats: 16,
      },
      { approvalGranted: true },
    );
    expect(stalePlacement).toMatchObject({ success: false, code: 'invalid_state' });

    const approved = executeStudioCommand(
      {
        action: 'delete_clip',
        trackId: DRUMS_ID,
        clipId,
        expectedStartBeat: 0,
        expectedLengthBeats: 16,
      },
      { approvalGranted: true },
    );
    expect(approved.success).toBe(true);
    expect(
      trackById(DRUMS_ID).arrangementClips?.some((clip) => clip.id === clipId),
    ).toBe(false);

    const trackBlocked = executeStudioCommand({
      action: 'delete_track',
      trackId: BASS_ID,
      expectedName: 'Bass',
    });
    expect(trackBlocked).toMatchObject({ success: false, code: 'approval_required' });
    expect(useStudioStore.getState().tracks.some((track) => track.id === BASS_ID)).toBe(
      true,
    );

    const renamed = executeStudioCommand(
      { action: 'delete_track', trackId: BASS_ID, expectedName: 'Wrong name' },
      { approvalGranted: true },
    );
    expect(renamed).toMatchObject({ success: false, code: 'invalid_state' });

    const deleted = executeStudioCommand(
      { action: 'delete_track', trackId: BASS_ID, expectedName: 'Bass' },
      { approvalGranted: true },
    );
    expect(deleted.success).toBe(true);
    expect(useStudioStore.getState().tracks.some((track) => track.id === BASS_ID)).toBe(
      false,
    );
  });

  it('routes delivery commands away from the sync executor', () => {
    expect(planStudioCommandExecution({ action: 'save_project' }).kind).toBe('delivery');
    expect(
      planStudioCommandExecution({ action: 'export_stem', trackId: DRUMS_ID, format: 'midi' })
        .kind,
    ).toBe('delivery');
    expect(
      executeStudioCommand({ action: 'save_project' }),
    ).toMatchObject({ success: false, code: 'execution_failed' });
  });
});

describe('createStudioSnapshot', () => {
  it('projects bounded state with clip-scoped note counts and selection detail', () => {
    const snapshot = createStudioSnapshot(useStudioStore.getState());
    const parsed = StudioSnapshotSchema.safeParse(snapshot);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    const drums = parsed.data.tracks.find((track) => track.id === DRUMS_ID)!;
    expect(drums.drumKit?.pads[0]!.label).toBe('Kick');
    expect(parsed.data.project.isSandbox).toBe(true);
    expect(typeof parsed.data.project.canUndo).toBe('boolean');
    expect(typeof parsed.data.project.canRedo).toBe('boolean');
    expect(Array.isArray(parsed.data.project.checkpoints)).toBe(true);
    const detail = parsed.data.selectionDetail;
    expect(Array.isArray(detail?.notes)).toBe(true);
    expect(typeof detail?.clipLocalBeats).toBe('boolean');
    if (detail?.clipId) {
      expect(detail.clipLocalBeats).toBe(true);
    }
    for (const track of parsed.data.tracks) {
      if (track.noteCount > 0) {
        expect(track.noteStats?.noteCount).toBe(track.noteCount);
        expect(track.noteStats?.pitchMin).toBeLessThanOrEqual(
          track.noteStats?.pitchMax ?? 0,
        );
      }
      for (const clip of track.clips) {
        expect(clip.noteCount).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe('live note inspection', () => {
  it('reads clip patterns in clip-local beats with bounded stats', () => {
    const state = useStudioStore.getState();
    if (!state.tracks.find((track) => track.id === DRUMS_ID)?.arrangementClips?.length) {
      state.addArrangementClip(DRUMS_ID);
    }
    const clipId = drumClipId();
    const result = executeStudioNotesInspection({
      trackId: DRUMS_ID,
      clipId,
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.clipId).toBe(clipId);
    expect(result.clipLocalBeats).toBe(true);
    expect(result.noteCount).toBeGreaterThan(0);
    expect(result.noteStats?.pitchMin).toBeLessThanOrEqual(
      result.noteStats?.pitchMax ?? 0,
    );
    expect(
      StudioNotesInspectionResultSchema.safeParse(result).success,
    ).toBe(true);
  });

  it('reads track timeline notes for a bar window', () => {
    const result = executeStudioNotesInspection({
      trackId: DRUMS_ID,
      barStart: 1,
      barEnd: 1,
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.clipId).toBeNull();
    expect(result.clipLocalBeats).toBe(false);
    expect(result.noteCount).toBe(1);
    expect(result.notes[0]!.pitch).toBe(36);
  });

  it('blocks invalid inspection requests and missing targets', () => {
    expect(
      executeStudioNotesInspection({ trackId: DRUMS_ID, barStart: 1 }),
    ).toMatchObject({ success: false, code: 'invalid_state' });
    expect(
      executeStudioNotesInspection({ trackId: 'missing-track' }),
    ).toMatchObject({ success: false, code: 'target_not_found' });
    expect(
      executeStudioNotesInspection({ trackId: DRUMS_ID, clipId: 'missing-clip' }),
    ).toMatchObject({ success: false, code: 'target_not_found' });
  });
});

describe('history commands', () => {
  it('undoes and redoes the last edit with verified state changes', () => {
    const set = executeStudioCommand({
      action: 'set_project_settings',
      title: 'Undo Probe',
    });
    expect(set.success).toBe(true);
    expect(useStudioStore.getState().title).toBe('Undo Probe');

    const undone = executeStudioCommand({ action: 'undo_last_edit' });
    expect(undone.success).toBe(true);
    expect(useStudioStore.getState().title).not.toBe('Undo Probe');

    const redone = executeStudioCommand({ action: 'redo_last_edit' });
    expect(redone.success).toBe(true);
    expect(useStudioStore.getState().title).toBe('Undo Probe');
  });

  it('restores checkpoints only after approval and label verification', () => {
    const checkpoint =
      useStudioStore.getState().checkpoints[
        useStudioStore.getState().checkpoints.length - 1
      ];
    expect(checkpoint).toBeTruthy();

    const blocked = executeStudioCommand({
      action: 'restore_checkpoint',
      checkpointId: checkpoint!.id,
      expectedLabel: checkpoint!.label,
    });
    expect(blocked).toMatchObject({ success: false, code: 'approval_required' });

    const staleLabel = executeStudioCommand(
      {
        action: 'restore_checkpoint',
        checkpointId: checkpoint!.id,
        expectedLabel: 'Wrong label',
      },
      { approvalGranted: true },
    );
    expect(staleLabel).toMatchObject({ success: false, code: 'invalid_state' });

    const restored = executeStudioCommand(
      {
        action: 'restore_checkpoint',
        checkpointId: checkpoint!.id,
        expectedLabel: checkpoint!.label,
      },
      { approvalGranted: true },
    );
    expect(restored.success).toBe(true);
    expect(
      useStudioStore.getState().checkpoints.some((item) => item.id === checkpoint!.id),
    ).toBe(true);
  });

  it('reports invalid history state when nothing can be undone', () => {
    useStudioStore.getState().hydrateProject({
      projectId: 'proj-1',
      title: 'Agent Test Session',
      bpm: 113,
      loopBars: 4,
      musicalKey: 'A',
      scale: 'minor',
      tracks: [
        {
          id: DRUMS_ID,
          name: 'Drums',
          role: 'drums',
          fileName: '01_Drums.mid',
          bars: 4,
          volume: 0.8,
          muted: false,
          solo: false,
          notes: timelineNotes(),
          drumKit,
          effects: [],
        },
      ],
      isSandbox: true,
    });
    expect(useStudioStore.getState().canUndo).toBe(false);
    expect(executeStudioCommand({ action: 'undo_last_edit' })).toMatchObject({
      success: false,
      code: 'invalid_state',
    });
    expect(
      planStudioCommandExecution({
        action: 'restore_checkpoint',
        checkpointId: 'cp',
        expectedLabel: 'x',
      }).kind,
    ).toBe('approval');
    expect(planStudioCommandExecution({ action: 'undo_last_edit' }).kind).toBe(
      'direct',
    );
  });
});

describe('command receipts', () => {
  it('reuses receipts for replayed tool calls and ignores mismatched inputs', () => {
    const cache = new Map<string, StudioCommandReceipt>();
    const storage = new Map<string, string>();
    const input = { action: 'add_track', role: 'fx' };
    const result: StudioCommandResult = {
      success: true,
      action: 'add_track',
      summary: 'Added track.',
      projectDirty: true,
    };

    expect(
      resolveStudioCommandReceipt({
        toolCallId: 'call-1',
        sessionId: 'session-1',
        input,
        cache,
        storage: {
          getItem: (key: string) => storage.get(key) ?? null,
        },
      }),
    ).toBeUndefined();

    rememberStudioCommandReceipt({
      toolCallId: 'call-1',
      sessionId: 'session-1',
      receipt: { input, result },
      cache,
      storage: {
        setItem: (key: string, value: string) => void storage.set(key, value),
      },
    });

    const replayed = resolveStudioCommandReceipt({
      toolCallId: 'call-1',
      sessionId: 'session-1',
      input,
      cache: new Map<string, StudioCommandReceipt>(),
      storage: {
        getItem: (key: string) => storage.get(key) ?? null,
      },
    });
    expect(replayed?.result).toEqual(result);
    expect(StudioCommandResultSchema.safeParse(replayed?.result).success).toBe(true);

    const mismatched = resolveStudioCommandReceipt({
      toolCallId: 'call-1',
      sessionId: 'session-1',
      input: { action: 'add_track', role: 'bass' },
      cache,
      storage: {
        getItem: (key: string) => storage.get(key) ?? null,
      },
    });
    expect(mismatched).toBeUndefined();

    expect(planStudioCommandExecution({ action: 'delete_clip' }).kind).toBe('invalid');
    expect(
      planStudioCommandExecution({
        action: 'delete_track',
        trackId: 'x',
        expectedName: 'X',
      }).kind,
    ).toBe('approval');
  });
});
