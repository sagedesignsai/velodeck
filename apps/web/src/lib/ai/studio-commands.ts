import {
  DRUM_PACK_PRESETS,
  StudioCommandSchema,
  StudioNotesInspectionSchema,
  describeStudioCommand,
  getCustomPatchSound,
  getDrumPackPreset,
  getSoundEnginePreset,
  isStudioDeliveryAction,
  isStudioPatchCompatible,
  normalizeSamplerPatch,
  normalizeTrackSends,
  resolveSamplerZones,
  resolveTrackSound,
  SOUND_ENGINES,
  studioCommandRequiresApproval,
  type DrumPadSource,
  type PreviewNote,
  type SamplerZone,
  type StudioCommand,
  type StudioCommandResult,
  type StudioNotesInspectionResult,
  type StudioSnapshot,
} from '@velodeck/shared';
import { getArrangementClipPatternNotes } from '@velodeck/shared';
import { useStudioStore, type StudioState } from '@/stores/use-studio-store';

type StudioStoreState = ReturnType<typeof useStudioStore.getState>;

export interface StudioCommandReceipt {
  input: unknown;
  result: StudioCommandResult;
}

export interface StudioCommandExecutionPlan {
  kind: 'invalid' | 'delivery' | 'approval' | 'direct';
  command?: StudioCommand;
  description?: string;
}

/** Pure planner so the browser panel and tests share routing decisions. */
export function planStudioCommandExecution(input: unknown): StudioCommandExecutionPlan {
  const parsed = StudioCommandSchema.safeParse(input);
  if (!parsed.success) return { kind: 'invalid' };
  const command = parsed.data;
  const description = describeStudioCommand(command);
  if (isStudioDeliveryAction(command)) return { kind: 'delivery', command, description };
  if (studioCommandRequiresApproval(command)) {
    return { kind: 'approval', command, description };
  }
  return { kind: 'direct', command, description };
}

function readStoredReceipt(
  storage: Pick<Storage, 'getItem'> | undefined,
  key: string,
): StudioCommandReceipt | undefined {
  if (!storage) return undefined;
  try {
    const cached = storage.getItem(key);
    if (!cached) return undefined;
    const parsed = JSON.parse(cached) as { input?: unknown; result?: unknown };
    return { input: parsed.input, result: parsed.result as StudioCommandResult };
  } catch {
    return undefined;
  }
}

/**
 * Best-effort per-browser-session deduplication of non-idempotent tool calls.
 * This is not a global exactly-once guarantee.
 */
export function resolveStudioCommandReceipt(options: {
  toolCallId: string;
  sessionId: string;
  input: unknown;
  cache: Map<string, StudioCommandReceipt>;
  storage?: Pick<Storage, 'getItem'>;
}): StudioCommandReceipt | undefined {
  const fromMemory = options.cache.get(options.toolCallId);
  const candidate =
    fromMemory ??
    readStoredReceipt(
      options.storage,
      `velodeck:studio-command:${options.sessionId}:${options.toolCallId}`,
    );
  if (!candidate) return undefined;
  if (JSON.stringify(candidate.input) !== JSON.stringify(options.input)) return undefined;
  return candidate;
}

export function rememberStudioCommandReceipt(options: {
  toolCallId: string;
  sessionId: string;
  receipt: StudioCommandReceipt;
  cache: Map<string, StudioCommandReceipt>;
  storage?: Pick<Storage, 'setItem'>;
}): void {
  options.cache.set(options.toolCallId, options.receipt);
  if (!options.storage) return;
  try {
    options.storage.setItem(
      `velodeck:studio-command:${options.sessionId}:${options.toolCallId}`,
      JSON.stringify(options.receipt),
    );
  } catch {
    // The in-memory receipt still prevents duplicates during this mount.
  }
}

function noteSignature(note: PreviewNote): string {
  return JSON.stringify([
    note.pitch,
    note.startBeat,
    note.durationBeats,
    note.velocity,
    note.repeat ?? 1,
    note.roll ?? '',
    note.pan ?? 0,
    note.tune ?? 0,
  ]);
}

function notesSignature(notes: readonly PreviewNote[]): string {
  return JSON.stringify([...notes].map(noteSignature));
}

/** Structural equality that ignores object key order and undefined fields. */
function sameStructuredValue(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (typeof left !== typeof right || left === null || right === null) return false;
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
      return false;
    }
    return left.every((item, index) => sameStructuredValue(item, right[index]));
  }
  if (typeof left === 'object') {
    const leftRecord = left as Record<string, unknown>;
    const rightRecord = right as Record<string, unknown>;
    const leftKeys = Object.keys(leftRecord)
      .filter((key) => leftRecord[key] !== undefined)
      .sort();
    const rightKeys = Object.keys(rightRecord)
      .filter((key) => rightRecord[key] !== undefined)
      .sort();
    if (leftKeys.length !== rightKeys.length) return false;
    return leftKeys.every(
      (key, index) =>
        key === rightKeys[index] &&
        sameStructuredValue(leftRecord[key], rightRecord[key]),
    );
  }
  return false;
}

export interface StudioNoteStats {
  noteCount: number;
  pitchMin: number;
  pitchMax: number;
  meanVelocity: number;
}

/** Bounded musical summary used by snapshots and note inspections. */
export function summarizeNotes(
  notes: readonly PreviewNote[],
): StudioNoteStats | undefined {
  if (notes.length === 0) return undefined;
  let pitchMin = 127;
  let pitchMax = 0;
  let velocityTotal = 0;
  for (const note of notes) {
    if (note.pitch < pitchMin) pitchMin = note.pitch;
    if (note.pitch > pitchMax) pitchMax = note.pitch;
    velocityTotal += note.velocity;
  }
  return {
    noteCount: notes.length,
    pitchMin,
    pitchMax,
    meanVelocity: Math.round(velocityTotal / notes.length),
  };
}

function studioHistorySignature(state: StudioStoreState): string {
  return JSON.stringify([
    state.title,
    state.bpm,
    state.musicalKey,
    state.scale,
    state.loopBars,
    state.tracks,
    state.customPatches,
    state.sendBuses,
  ]);
}

/** Reads live note detail for one track or clip directly from the store. */
export function executeStudioNotesInspection(
  input: unknown,
  deps: Pick<StudioCommandExecutionDeps, 'getState'> = {},
): StudioNotesInspectionResult {
  const getState = deps.getState ?? (() => useStudioStore.getState());
  const parsed = StudioNotesInspectionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      code: 'invalid_state',
      message: 'The note inspection request did not pass validation.',
    };
  }
  const request = parsed.data;
  const store = getState();
  const track = store.tracks.find((item) => item.id === request.trackId);
  if (!track) {
    return {
      success: false,
      code: 'target_not_found',
      message: 'That track is no longer in the Studio.',
    };
  }

  let notes: PreviewNote[];
  let clipId: string | null;
  let clipLocalBeats: boolean;
  if (request.clipId) {
    const clip = track.arrangementClips?.find((item) => item.id === request.clipId);
    if (!clip) {
      return {
        success: false,
        code: 'target_not_found',
        message: 'That clip is no longer on the track.',
      };
    }
    notes = getArrangementClipPatternNotes(track.notes, clip);
    clipId = clip.id;
    clipLocalBeats = true;
  } else {
    const source = track.notes;
    notes =
      request.barStart !== undefined && request.barEnd !== undefined
        ? source.filter(
            (note) =>
              note.startBeat >= (request.barStart! - 1) * 4 &&
              note.startBeat < request.barEnd! * 4,
          )
        : [...source];
    clipId = null;
    clipLocalBeats = false;
  }

  const noteCount = notes.length;
  const truncated = noteCount > 2_000;
  const reported = truncated ? notes.slice(0, 2_000) : notes;
  const stats = summarizeNotes(notes);
  const bounds = stats
    ? `, pitch ${stats.pitchMin}-${stats.pitchMax}, mean velocity ${stats.meanVelocity}`
    : '';
  return {
    success: true,
    trackId: track.id,
    trackName: track.name,
    clipId,
    clipLocalBeats,
    notes: reported,
    noteCount,
    truncated,
    ...(stats ? { noteStats: stats } : {}),
    summary: `${track.name}${clipId ? ' clip pattern' : request.barStart !== undefined ? ` bars ${request.barStart}-${request.barEnd}` : ' track notes'}: ${noteCount} notes${bounds}${clipLocalBeats ? ' (clip-local beats)' : ' (timeline beats)'}.`,
  };
}

export function createStudioSnapshot(state: StudioState): StudioSnapshot {
  const selectedTrack = state.tracks.find((track) => track.id === state.selectedTrackId);
  const selectedClip =
    selectedTrack?.arrangementClips?.find((clip) => clip.id === state.selectedClipId) ??
    null;
  const selectionNotes = selectedClip
    ? getArrangementClipPatternNotes(selectedTrack!.notes, selectedClip)
    : (selectedTrack?.notes ?? []);

  return {
    project: {
      id: state.projectId,
      title: state.title,
      bpm: state.bpm,
      musicalKey: state.musicalKey,
      scale: state.scale,
      loopBars: state.loopBars,
      isPlaying: state.isPlaying,
      currentBeat: state.currentBeat,
      isDirty: state.isDirty,
      isSandbox: state.isSandbox,
      canUndo: state.canUndo,
      canRedo: state.canRedo,
      checkpoints: state.checkpoints.slice(-8).map((checkpoint) => ({
        id: checkpoint.id,
        label: checkpoint.label,
      })),
      selectedTrackId: state.selectedTrackId,
      selectedClipId: state.selectedClipId,
    },
    tracks: state.tracks.slice(0, 64).map((track) => ({
      id: track.id,
      name: track.name,
      role: track.role,
      volume: track.volume,
      muted: track.muted,
      solo: track.solo,
      noteCount: track.notes.length,
      ...(summarizeNotes(track.notes)
        ? { noteStats: summarizeNotes(track.notes)! }
        : {}),
      bars: Math.min(64, Math.max(1, track.bars)),
      effects: (track.effects ?? []).slice(0, 16),
      sends: normalizeTrackSends(track.sends),
      ...(track.synthPatch ? { synthPatch: track.synthPatch } : {}),
      ...(track.samplerPatch
        ? {
            samplerPatch: {
              ...track.samplerPatch,
              zones: resolveSamplerZones(track.samplerPatch),
            },
          }
        : {}),
      ...(track.drumKit ? { drumKit: track.drumKit } : {}),
      ...(track.synthPatch || track.samplerPatch || track.drumKit
        ? { sound: resolveTrackSound(track) }
        : {}),
      ...(track.synthPatch?.macros || track.drumKit?.macros || track.samplerPatch?.macros
        ? {
            macros:
              track.synthPatch?.macros ??
              track.drumKit?.macros ??
              track.samplerPatch?.macros,
          }
        : {}),
      clips: (track.arrangementClips ?? []).slice(0, 128).map((clip) => ({
        id: clip.id,
        startBeat: clip.startBeat,
        lengthBeats: clip.lengthBeats,
        noteCount: getArrangementClipPatternNotes(track.notes, clip).length,
      })),
    })),
    soundEngines: SOUND_ENGINES.map((engine) => ({
      id: engine.id,
      name: engine.name,
      core: engine.core,
      presets: engine.presets.map((preset) => ({
        id: preset.id,
        name: preset.name,
        role: preset.role,
        tags: preset.tags.slice(0, 12),
      })),
    })),
    drumPacks: DRUM_PACK_PRESETS.slice(0, 16).map((pack) => ({
      id: pack.id,
      packId: pack.drumKit.packId,
      packName: pack.drumKit.packName,
      name: pack.name,
      description: pack.description,
    })),
    customPatches: state.customPatches.slice(0, 128).map((patch) => ({
      id: patch.id,
      name: patch.name,
      engineId: patch.engineId,
      ...(patch.role ? { role: patch.role } : {}),
    })),
    sendBuses: state.sendBuses,
    ...(selectedTrack
      ? {
          selectionDetail: {
            trackId: selectedTrack.id,
            clipId: selectedClip?.id ?? null,
            notes: selectionNotes.slice(0, 2_000),
            clipLocalBeats: Boolean(selectedClip),
            ...(selectedTrack.drumKit
              ? { drumPads: selectedTrack.drumKit.pads.slice(0, 16) }
              : {}),
          },
        }
      : {}),
  };
}

function fail(
  action: StudioCommand['action'] | 'unknown',
  code: 'target_not_found' | 'invalid_state' | 'execution_failed' | 'approval_required',
  message: string,
): StudioCommandResult {
  return { success: false, action, code, message };
}

export interface StudioCommandExecutionDeps {
  /** Store accessor used for reads and mutations; injectable for tests. */
  getState?: () => StudioStoreState;
  /** Set by the browser approval UI after the user accepted the command. */
  approvalGranted?: boolean;
}

/**
 * Validates and executes one Studio command against live browser state and
 * verifies the resulting store before reporting success.
 */
export function executeStudioCommand(
  input: unknown,
  deps: StudioCommandExecutionDeps = {},
): StudioCommandResult {
  const getState = deps.getState ?? (() => useStudioStore.getState());
  const parsed = StudioCommandSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      action: 'unknown',
      code: 'invalid_state',
      message: 'The requested Studio command did not pass validation.',
    };
  }
  const command = parsed.data;

  if (studioCommandRequiresApproval(command) && !deps.approvalGranted) {
    return fail(
      command.action,
      'approval_required',
      'This broad or destructive change needs explicit user approval in the Studio panel before it can run.',
    );
  }

  if (command.action === 'add_track') {
    const state = getState();
    if (state.tracks.length >= 64) {
      return fail(command.action, 'invalid_state', 'The Studio has reached its track limit.');
    }
    const previousIds = new Set(state.tracks.map((item) => item.id));
    state.addTrack(command.role);
    const updatedState = getState();
    const addedTrack = updatedState.tracks.find((item) => !previousIds.has(item.id));
    if (!addedTrack || addedTrack.role !== command.role) {
      return fail(command.action, 'execution_failed', 'The track could not be added.');
    }
    return {
      success: true,
      action: command.action,
      summary: `Added ${addedTrack.name}.`,
      projectDirty: updatedState.isDirty,
      createdTrackId: addedTrack.id,
    };
  }

  if (command.action === 'save_project' || command.action === 'export_stem') {
    return fail(
      command.action,
      'execution_failed',
      'This command runs through the browser delivery workflow, not the sync store executor.',
    );
  }

  if (command.action === 'set_project_settings') {
    const settingsStore = getState();
      const applied: string[] = [];
      if (command.bpm !== undefined) {
        if (settingsStore.bpm !== command.bpm) settingsStore.setBpm(command.bpm);
        applied.push(`${command.bpm} BPM`);
      }
      if (command.musicalKey !== undefined) {
        if (settingsStore.musicalKey !== command.musicalKey) settingsStore.setMusicalKey(command.musicalKey);
        applied.push(`key ${command.musicalKey}`);
      }
      if (command.scale !== undefined) {
        if (settingsStore.scale !== command.scale) settingsStore.setScale(command.scale);
        applied.push(`${command.scale} scale`);
      }
      if (command.loopBars !== undefined) {
        if (settingsStore.loopBars !== command.loopBars) settingsStore.setLoopBars(command.loopBars);
        applied.push(`${command.loopBars}-bar loop`);
      }
      if (command.title !== undefined) {
        if (settingsStore.title !== command.title) settingsStore.setTitle(command.title);
        applied.push(`title "${command.title}"`);
      }
      const updated = getState();
      const mismatched =
        (command.bpm !== undefined && updated.bpm !== command.bpm) ||
        (command.musicalKey !== undefined && updated.musicalKey !== command.musicalKey) ||
        (command.scale !== undefined && updated.scale !== command.scale) ||
        (command.loopBars !== undefined && updated.loopBars !== command.loopBars) ||
        (command.title !== undefined && updated.title !== command.title);
      if (mismatched) {
        return fail(
          command.action,
          'execution_failed',
          'One or more project settings were rejected by the Studio.',
        );
      }
      return {
        success: true,
        action: command.action,
        summary: applied.length
          ? `Updated project settings: ${applied.join(', ')}.`
          : 'Project settings already matched.',
        projectDirty: updated.isDirty,
      };
    }
  if (command.action === 'control_transport') {
    const settingsStore = getState();
      if (command.transport === 'play') {
        if (!settingsStore.isPlaying) settingsStore.togglePlay();
      } else if (command.transport === 'stop') {
        if (settingsStore.isPlaying || settingsStore.isRecording) settingsStore.stop();
      } else {
        settingsStore.seekToBeat(command.seekBeat!);
      }
      const updated = getState();
      const verified =
        command.transport === 'play'
          ? updated.isPlaying
          : command.transport === 'stop'
            ? !updated.isPlaying && !updated.isRecording
            : Math.abs(updated.currentBeat - Math.floor(command.seekBeat!)) <= 1;
      if (!verified) {
        return fail(command.action, 'execution_failed', 'The transport change was not applied.');
      }
      return {
        success: true,
        action: command.action,
        summary:
          command.transport === 'seek'
            ? `Moved the playhead to beat ${updated.currentBeat}.`
            : command.transport === 'play'
              ? 'Started Studio playback.'
              : 'Stopped Studio playback.',
        projectDirty: updated.isDirty,
      };
    }

  if (command.action === 'undo_last_edit' || command.action === 'redo_last_edit') {
    const historyState = getState();
    const canApply =
      command.action === 'undo_last_edit' ? historyState.canUndo : historyState.canRedo;
    if (!canApply) {
      return fail(
        command.action,
        'invalid_state',
        command.action === 'undo_last_edit'
          ? 'There is no Studio edit left to undo.'
          : 'There is no undone Studio edit to redo.',
      );
    }
    const beforeSignature = studioHistorySignature(historyState);
    if (command.action === 'undo_last_edit') historyState.undo();
    else historyState.redo();
    const after = getState();
    if (studioHistorySignature(after) === beforeSignature) {
      return fail(
        command.action,
        'execution_failed',
        'The Studio history did not change after the request.',
      );
    }
    return {
      success: true,
      action: command.action,
      summary:
        command.action === 'undo_last_edit'
          ? 'Undid the last Studio edit.'
          : 'Redid the undone Studio edit.',
      projectDirty: after.isDirty,
    };
  }

  if (command.action === 'restore_checkpoint') {
    const restoreState = getState();
    const checkpoint = restoreState.checkpoints.find(
      (item) => item.id === command.checkpointId,
    );
    if (!checkpoint) {
      return fail(
        command.action,
        'target_not_found',
        'That Studio checkpoint no longer exists.',
      );
    }
    if (checkpoint.label !== command.expectedLabel) {
      return fail(
        command.action,
        'invalid_state',
        'The checkpoint list changed; inspect the Studio again before restoring.',
      );
    }
    const beforeSignature = studioHistorySignature(restoreState);
    restoreState.restoreCheckpoint(command.checkpointId);
    const after = getState();
    if (studioHistorySignature(after) === beforeSignature) {
      return fail(
        command.action,
        'execution_failed',
        'Restoring that checkpoint did not change the Studio.',
      );
    }
    return {
      success: true,
      action: command.action,
      summary: `Restored the "${checkpoint.label}" checkpoint. Use Studio undo to step back.`,
      projectDirty: after.isDirty,
    };
  }

  if (command.action === 'update_send_bus') {
    const busStore = getState();
    const currentBus = busStore.sendBuses[command.busId];
    if (!sameStructuredValue(currentBus, command.expectedBus)) {
      return fail(
        command.action,
        'invalid_state',
        'The return bus changed; inspect the Studio again before updating it.',
      );
    }
    if (!sameStructuredValue(currentBus, command.sendBus)) {
      busStore.replaceSendBus(command.busId, command.sendBus);
    }
    const updated = getState();
    if (!sameStructuredValue(updated.sendBuses[command.busId], command.sendBus)) {
      return fail(command.action, 'execution_failed', 'The return bus was not updated.');
    }
    return {
      success: true,
      action: command.action,
      summary: `Updated return bus ${command.busId.toUpperCase()} (${command.sendBus.effect.type}).`,
      projectDirty: updated.isDirty,
    };
  }

  if (command.action === 'delete_custom_patch') {
    const patchStore = getState();
    const patch = patchStore.customPatches.find(
      (item) => item.id === command.patchId,
    );
    if (!patch) {
      return fail(
        command.action,
        'target_not_found',
        'That project patch no longer exists.',
      );
    }
    if (patch.name !== command.expectedName) {
      return fail(
        command.action,
        'invalid_state',
        'The patch list changed; inspect the Studio again before deleting it.',
      );
    }
    patchStore.deleteCustomPatch(command.patchId);
    const updated = getState();
    if (updated.customPatches.some((item) => item.id === command.patchId)) {
      return fail(
        command.action,
        'execution_failed',
        'The project patch could not be deleted.',
      );
    }
    return {
      success: true,
      action: command.action,
      summary: `Deleted custom patch "${patch.name}". Use Studio undo to restore it.`,
      projectDirty: updated.isDirty,
    };
  }

  const store = getState();
  const track = store.tracks.find((item) => item.id === command.trackId);
  if (!track) return fail(command.action, 'target_not_found', 'That track is no longer in the Studio.');

  switch (command.action) {
    case 'duplicate_track': {
      if (store.tracks.length >= 64) {
        return fail(command.action, 'invalid_state', 'The Studio has reached its track limit.');
      }
      const previousIds = new Set(store.tracks.map((item) => item.id));
      store.duplicateTrack(command.trackId);
      const updatedState = getState();
      const duplicate = updatedState.tracks.find((item) => !previousIds.has(item.id));
      if (!duplicate || duplicate.role !== track.role) {
        return fail(command.action, 'execution_failed', 'The track could not be duplicated.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Duplicated ${track.name} as ${duplicate.name}.`,
        projectDirty: updatedState.isDirty,
        createdTrackId: duplicate.id,
      };
    }
    case 'delete_track': {
      if (store.tracks.length <= 1) {
        return fail(command.action, 'invalid_state', 'The Studio needs at least one track.');
      }
      if (track.name !== command.expectedName) {
        return fail(
          command.action,
          'invalid_state',
          'The track list changed; inspect the Studio again before deleting.',
        );
      }
      store.deleteTrack(command.trackId);
      const updatedState = getState();
      if (updatedState.tracks.some((item) => item.id === command.trackId)) {
        return fail(command.action, 'execution_failed', 'The track could not be deleted.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Deleted ${track.name}. Use Studio undo to restore it.`,
        projectDirty: updatedState.isDirty,
      };
    }
    case 'add_clip': {
      const clips = track.arrangementClips ?? [];
      if (clips.length >= 128) {
        return fail(command.action, 'invalid_state', 'This track has reached its clip limit.');
      }
      const previousIds = new Set(clips.map((clip) => clip.id));
      store.addArrangementClip(command.trackId);
      const updated = getState().tracks.find((item) => item.id === command.trackId);
      const addedClip = updated?.arrangementClips?.find((clip) => !previousIds.has(clip.id));
      if (!addedClip) {
        return fail(command.action, 'execution_failed', 'A new clip could not be added within the arrangement limit.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Added a clip to ${track.name} at beat ${addedClip.startBeat}.`,
        projectDirty: getState().isDirty,
        createdClipId: addedClip.id,
        startBeat: addedClip.startBeat,
      };
    }
    case 'duplicate_clip': {
      const source = track.arrangementClips?.find((clip) => clip.id === command.clipId);
      if (!source) {
        return fail(command.action, 'target_not_found', 'That clip is no longer on the track.');
      }
      if ((track.arrangementClips?.length ?? 0) >= 128) {
        return fail(command.action, 'invalid_state', 'This track has reached its clip limit.');
      }
      const previousIds = new Set((track.arrangementClips ?? []).map((clip) => clip.id));
      store.duplicateClip(command.trackId, command.clipId);
      const updated = getState().tracks.find((item) => item.id === command.trackId);
      const duplicate = updated?.arrangementClips?.find((clip) => !previousIds.has(clip.id));
      if (!duplicate) {
        return fail(command.action, 'execution_failed', 'The clip could not be duplicated.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Duplicated a clip on ${track.name} at beat ${duplicate.startBeat}.`,
        projectDirty: getState().isDirty,
        createdClipId: duplicate.id,
        startBeat: duplicate.startBeat,
      };
    }
    case 'delete_clip': {
      const clip = track.arrangementClips?.find((item) => item.id === command.clipId);
      if (!clip) {
        return fail(command.action, 'target_not_found', 'That clip is no longer on the track.');
      }
      if (
        clip.startBeat !== command.expectedStartBeat ||
        clip.lengthBeats !== command.expectedLengthBeats
      ) {
        return fail(
          command.action,
          'invalid_state',
          'The arrangement changed; inspect the Studio again before deleting this clip.',
        );
      }
      store.deleteClip(command.trackId, command.clipId);
      const updated = getState().tracks.find((item) => item.id === command.trackId);
      if (updated?.arrangementClips?.some((item) => item.id === command.clipId)) {
        return fail(command.action, 'execution_failed', 'The clip could not be deleted.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Deleted the clip at beat ${clip.startBeat} on ${track.name}. Use Studio undo to restore it.`,
        projectDirty: getState().isDirty,
      };
    }
    case 'trim_clip': {
      const clip = track.arrangementClips?.find((item) => item.id === command.clipId);
      if (!clip) {
        return fail(command.action, 'target_not_found', 'That clip is no longer on the track.');
      }
      store.trimClip(command.trackId, command.clipId, command.startBeat, command.lengthBeats);
      const updated = getState()
        .tracks.find((item) => item.id === command.trackId)
        ?.arrangementClips?.find((item) => item.id === command.clipId);
      if (!updated) {
        return fail(command.action, 'execution_failed', 'The clip trim could not be applied.');
      }
      if (
        Math.abs(updated.startBeat - command.startBeat) > 0.26 ||
        Math.abs(updated.lengthBeats - command.lengthBeats) > 0.26
      ) {
        return fail(
          command.action,
          'execution_failed',
          `The clip trim snapped to beat ${updated.startBeat} with ${updated.lengthBeats} beats.`,
        );
      }
      return {
        success: true,
        action: command.action,
        summary: `Trimmed a clip on ${track.name} to ${updated.lengthBeats} beats at beat ${updated.startBeat}.`,
        projectDirty: getState().isDirty,
      };
    }
    case 'move_clip': {
      const clip = track.arrangementClips?.find((item) => item.id === command.clipId);
      if (!clip) return fail(command.action, 'target_not_found', 'That clip is no longer on the track.');
      store.moveClip(command.trackId, command.clipId, command.startBeat);
      const updatedClip = getState()
        .tracks.find((item) => item.id === command.trackId)
        ?.arrangementClips?.find((item) => item.id === command.clipId);
      if (!updatedClip || Math.abs(updatedClip.startBeat - command.startBeat) > 0.26) {
        return fail(command.action, 'execution_failed', 'The clip could not be moved.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Moved a clip on ${track.name} to beat ${updatedClip.startBeat}.`,
        projectDirty: getState().isDirty,
      };
    }
    case 'set_track_volume': {
      store.setTrackVolume(command.trackId, command.volume);
      const updated = getState().tracks.find((item) => item.id === command.trackId);
      if (!updated || updated.volume !== command.volume) {
        return fail(command.action, 'execution_failed', 'The track volume was not applied.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Set ${updated.name} volume to ${Math.round(command.volume * 100)}%.`,
        projectDirty: getState().isDirty,
      };
    }
    case 'set_track_mute': {
      if (track.muted !== command.muted) store.toggleMute(command.trackId);
      const updated = getState().tracks.find((item) => item.id === command.trackId);
      if (!updated || updated.muted !== command.muted) {
        return fail(command.action, 'execution_failed', 'The mute state was not applied.');
      }
      return {
        success: true,
        action: command.action,
        summary: `${command.muted ? 'Muted' : 'Unmuted'} ${updated.name}.`,
        projectDirty: getState().isDirty,
      };
    }
    case 'set_track_solo': {
      if (track.solo !== command.solo) store.toggleSolo(command.trackId);
      const updated = getState().tracks.find((item) => item.id === command.trackId);
      if (!updated || updated.solo !== command.solo) {
        return fail(command.action, 'execution_failed', 'The solo state was not applied.');
      }
      return {
        success: true,
        action: command.action,
        summary: `${command.solo ? 'Soloed' : 'Un-soloed'} ${updated.name}.`,
        projectDirty: getState().isDirty,
      };
    }
    case 'set_track_macro': {
      const macros =
        track.synthPatch?.macros ?? track.drumKit?.macros ?? track.samplerPatch?.macros;
      if (!macros) {
        return fail(command.action, 'invalid_state', 'This track has no editable sound macros.');
      }
      store.updateTrackMacros(command.trackId, { [command.macro]: command.value });
      const updated = getState().tracks.find((item) => item.id === command.trackId);
      const nextMacros =
        updated?.synthPatch?.macros ??
        updated?.drumKit?.macros ??
        updated?.samplerPatch?.macros;
      if (!updated || !nextMacros || nextMacros[command.macro] !== command.value) {
        return fail(command.action, 'execution_failed', 'The sound macro was not applied.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Set ${updated.name} ${command.macro} to ${Math.round(command.value * 100)}%.`,
        projectDirty: getState().isDirty,
      };
    }
    case 'set_sound_preset': {
      const currentSound = resolveTrackSound(track);
      if (currentSound.presetId !== command.expectedPresetId) {
        return fail(
          command.action,
          'invalid_state',
          'The track sound changed; inspect the current engine and preset before replacing it.',
        );
      }
      const preset = getSoundEnginePreset(command.presetId);
      const customPatch = preset
        ? undefined
        : store.customPatches.find(
            (patch) =>
              patch.id === command.presetId &&
              patch.engineId === command.engineId,
          );
      if (!preset && !customPatch) {
        return fail(command.action, 'target_not_found', 'That sound preset is not available.');
      }
      if (preset && preset.engineId !== command.engineId) {
        return fail(command.action, 'target_not_found', 'That engine preset is not available.');
      }
      if (customPatch) {
        if (!isStudioPatchCompatible(track.role, customPatch)) {
          return fail(
            command.action,
            'invalid_state',
            `The ${customPatch.name} project patch is not compatible with the ${track.role} track.`,
          );
        }
        const bundle = getCustomPatchSound(customPatch);
        const stamped = {
          ...(bundle.synthPatch
            ? {
                synthPatch: {
                  ...bundle.synthPatch,
                  soundEngineId: customPatch.engineId,
                  presetId: customPatch.id,
                },
              }
            : {}),
          ...(bundle.samplerPatch
            ? {
                samplerPatch: {
                  ...bundle.samplerPatch,
                  soundEngineId: customPatch.engineId,
                  presetId: customPatch.id,
                },
              }
            : {}),
          ...(bundle.drumKit
            ? {
                drumKit: {
                  ...bundle.drumKit,
                  soundEngineId: customPatch.engineId,
                  presetId: customPatch.id,
                },
              }
            : {}),
        };
        store.applySoundPreset(command.trackId, stamped);
        const updated = getState().tracks.find((item) => item.id === command.trackId);
        const updatedSound = updated ? resolveTrackSound(updated) : null;
        if (
          updatedSound?.presetId !== customPatch.id ||
          updatedSound.engineId !== customPatch.engineId
        ) {
          return fail(command.action, 'execution_failed', 'The project patch was not applied.');
        }
        return {
          success: true,
          action: command.action,
          summary: `Applied project patch ${customPatch.name} to ${track.name}.`,
          projectDirty: getState().isDirty,
        };
      }
      const compatible =
        track.role === 'drums'
          ? Boolean(preset!.drumKit ?? preset!.samplerPatch)
          : Boolean(preset!.synthPatch ?? preset!.samplerPatch);
      if (!compatible) {
        return fail(
          command.action,
          'invalid_state',
          `The ${preset!.name} preset is not compatible with the ${track.role} track.`,
        );
      }
      store.applySoundPreset(command.trackId, preset!);
      const updated = getState().tracks.find((item) => item.id === command.trackId);
      const updatedSound = updated ? resolveTrackSound(updated) : null;
      if (updatedSound?.presetId !== preset!.id || updatedSound.engineId !== preset!.engineId) {
        return fail(command.action, 'execution_failed', 'The engine preset was not applied.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Applied ${preset!.name} from ${command.engineId} to ${track.name}.`,
        projectDirty: getState().isDirty,
      };
    }
    case 'save_custom_patch': {
      if (!track.synthPatch && !track.samplerPatch && !track.drumKit) {
        return fail(
          command.action,
          'invalid_state',
          'This track has no sound patch to save as a project patch.',
        );
      }
      const patchId = store.saveTrackPatch(command.trackId);
      if (!patchId) {
        return fail(
          command.action,
          'invalid_state',
          'The project patch could not be saved (limit reached or no sound patch).',
        );
      }
      const saved = getState().customPatches.find((patch) => patch.id === patchId);
      if (!saved) {
        return fail(command.action, 'execution_failed', 'The project patch was not saved.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Saved ${saved.name} as a project patch on ${track.name}.`,
        projectDirty: getState().isDirty,
        createdPatchId: patchId,
      };
    }
    case 'set_synth_patch': {
      if (!track.synthPatch || track.role === 'drums') {
        return fail(
          command.action,
          'invalid_state',
          'A synth patch can only be applied to a synth track.',
        );
      }
      if (JSON.stringify(track.synthPatch) !== JSON.stringify(command.expectedPatch)) {
        return fail(
          command.action,
          'invalid_state',
          'The synth patch changed; inspect the track again before replacing it.',
        );
      }
      if (JSON.stringify(track.synthPatch) !== JSON.stringify(command.synthPatch)) {
        store.patchSynthPreset(command.trackId, command.synthPatch);
      }
      const updated = getState().tracks.find((item) => item.id === command.trackId);
      if (JSON.stringify(updated?.synthPatch) !== JSON.stringify(command.synthPatch)) {
        return fail(command.action, 'execution_failed', 'The synth patch was not applied.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Updated the synth patch on ${track.name}.`,
        projectDirty: getState().isDirty,
      };
    }
    case 'set_sampler_patch': {
      if (!track.samplerPatch || track.role === 'drums') {
        return fail(
          command.action,
          'invalid_state',
          'A sampler patch can only be applied to a non-drum sampler track.',
        );
      }
      const current = normalizeSamplerPatch(track.samplerPatch);
      const expected = normalizeSamplerPatch(command.expectedPatch);
      if (!sameStructuredValue(current, expected)) {
        return fail(
          command.action,
          'invalid_state',
          'The sampler patch changed; inspect the track again before replacing it.',
        );
      }
      const desired = normalizeSamplerPatch(command.samplerPatch);
      if (!sameStructuredValue(current, desired)) {
        store.replaceTrackSamplerPatch(command.trackId, desired);
      }
      const updated = getState().tracks.find((item) => item.id === command.trackId);
      if (
        !updated?.samplerPatch ||
        !sameStructuredValue(updated.samplerPatch, desired)
      ) {
        return fail(command.action, 'execution_failed', 'The sampler patch was not applied.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Updated the sampler patch on ${track.name}.`,
        projectDirty: getState().isDirty,
      };
    }
    case 'update_sampler_zone': {
      if (!track.samplerPatch || track.role === 'drums') {
        return fail(
          command.action,
          'invalid_state',
          'Sampler zones can only be edited on a non-drum sampler track.',
        );
      }
      const zones = resolveSamplerZones(track.samplerPatch);
      const currentZone = zones[command.zoneIndex];
      if (!currentZone) {
        return fail(command.action, 'target_not_found', 'That sampler zone no longer exists.');
      }
      if (
        currentZone.id !== command.expectedZoneId ||
        command.zone.id !== command.expectedZoneId
      ) {
        return fail(
          command.action,
          'invalid_state',
          'The sampler zone changed; inspect the track again before updating it.',
        );
      }
      store.updateTrackSamplerZone(
        command.trackId,
        command.expectedZoneId,
        command.zone,
      );
      const updatedZones = resolveSamplerZones(
        getState().tracks.find((item) => item.id === command.trackId)?.samplerPatch ??
          track.samplerPatch,
      );
      const appliedZone = updatedZones[command.zoneIndex];
      const matches = (() => {
        if (!appliedZone || appliedZone.id !== command.zone.id) return false;
        if (appliedZone.sampleId !== command.zone.sampleId) return false;
        const checks: Array<[unknown, unknown]> = [
          [appliedZone.rootNote, command.zone.rootNote],
          [appliedZone.keyTrack, command.zone.keyTrack],
          [appliedZone.keyRange, command.zone.keyRange],
          [appliedZone.velocityRange, command.zone.velocityRange],
          [appliedZone.gain, command.zone.gain],
          [appliedZone.pan, command.zone.pan],
          [appliedZone.tuneSemitones, command.zone.tuneSemitones],
          [appliedZone.startSec, command.zone.startSec],
          [appliedZone.endSec, command.zone.endSec],
          [appliedZone.loop, command.zone.loop],
        ];
        return checks.every(([actual, expectedValue]) => {
          if (expectedValue === undefined) return true;
          return sameStructuredValue(actual, expectedValue);
        });
      })();
      if (!matches) {
        return fail(command.action, 'execution_failed', 'The sampler zone was not updated.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Updated sampler zone ${command.zoneIndex + 1} (${command.zone.id}) on ${track.name}.`,
        projectDirty: getState().isDirty,
      };
    }
    case 'set_drum_pack': {
      if (track.role !== 'drums') {
        return fail(
          command.action,
          'invalid_state',
          'Drum packs can only be loaded onto a drums track.',
        );
      }
      if (resolveTrackSound(track).presetId !== command.expectedPresetId) {
        return fail(
          command.action,
          'invalid_state',
          'The drum kit changed; inspect the track again before loading a pack.',
        );
      }
      const pack = getDrumPackPreset(command.packId);
      if (!pack) {
        return fail(command.action, 'target_not_found', 'That drum pack is not available.');
      }
      if (track.drumKit?.presetId !== pack.id) {
        store.applySoundPreset(command.trackId, {
          drumKit: structuredClone(pack.drumKit),
        });
      }
      const updated = getState().tracks.find((item) => item.id === command.trackId);
      if (!updated?.drumKit || updated.drumKit.presetId !== pack.id) {
        return fail(command.action, 'execution_failed', 'The drum pack was not applied.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Loaded ${pack.name} (${pack.drumKit.packName}) onto ${track.name}.`,
        projectDirty: getState().isDirty,
      };
    }
    case 'update_drum_bus': {
      if (!track.drumKit) {
        return fail(
          command.action,
          'invalid_state',
          'This track has no drum kit bus to update.',
        );
      }
      if (!sameStructuredValue(track.drumKit.bus, command.expectedBus)) {
        return fail(
          command.action,
          'invalid_state',
          'The drum kit bus changed; inspect the track again before updating it.',
        );
      }
      if (!sameStructuredValue(track.drumKit.bus, command.bus)) {
        store.updateTrackDrumBus(command.trackId, command.bus);
      }
      const updated = getState().tracks.find((item) => item.id === command.trackId);
      if (!sameStructuredValue(updated?.drumKit?.bus, command.bus)) {
        return fail(command.action, 'execution_failed', 'The drum kit bus was not updated.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Updated the drum kit bus on ${track.name}.`,
        projectDirty: getState().isDirty,
      };
    }
    case 'set_track_send': {
      store.setTrackSend(command.trackId, command.bus, command.level);
      const updated = getState().tracks.find((item) => item.id === command.trackId);
      if (!updated || updated.sends?.[command.bus] !== command.level) {
        return fail(command.action, 'execution_failed', 'The track send was not applied.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Set ${updated.name} send ${command.bus.toUpperCase()} to ${Math.round(command.level * 100)}%.`,
        projectDirty: getState().isDirty,
      };
    }
    case 'add_track_effect': {
      const before = track.effects?.length ?? 0;
      if (before >= 16) {
        return fail(command.action, 'invalid_state', 'This track already has the maximum number of effects.');
      }
      store.addTrackEffect(command.trackId, command.effectType);
      const updated = getState().tracks.find((item) => item.id === command.trackId);
      const addedEffect = updated?.effects?.[before];
      if (!addedEffect || addedEffect.type !== command.effectType) {
        return fail(command.action, 'execution_failed', 'The effect could not be added.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Added ${command.effectType} to ${track.name}.`,
        projectDirty: getState().isDirty,
        createdEffectIndex: before,
      };
    }
    case 'update_track_effect': {
      const current = track.effects?.[command.effectIndex];
      if (!current) {
        return fail(command.action, 'target_not_found', 'That effect is no longer on the track.');
      }
      if (current.type !== command.effect.type) {
        return fail(command.action, 'invalid_state', 'Effect type cannot be changed by an update command.');
      }
      if (JSON.stringify(current) !== JSON.stringify(command.expectedEffect)) {
        return fail(
          command.action,
          'invalid_state',
          'The effect changed; inspect the effect chain again before updating it.',
        );
      }
      if (JSON.stringify(current) !== JSON.stringify(command.effect)) {
        const { type: _type, ...patch } = command.effect;
        store.updateTrackEffect(
          command.trackId,
          command.effectIndex,
          patch as Parameters<typeof store.updateTrackEffect>[2],
        );
      }
      const updated = getState().tracks.find((item) => item.id === command.trackId);
      if (JSON.stringify(updated?.effects?.[command.effectIndex]) !== JSON.stringify(command.effect)) {
        return fail(command.action, 'execution_failed', 'The effect settings were not applied.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Updated effect ${command.effectIndex + 1} on ${track.name}.`,
        projectDirty: getState().isDirty,
      };
    }
    case 'remove_track_effect': {
      const targetEffect = track.effects?.[command.effectIndex];
      if (!targetEffect) {
        return fail(command.action, 'target_not_found', 'That effect is no longer on the track.');
      }
      if (JSON.stringify(targetEffect) !== JSON.stringify(command.expectedEffect)) {
        return fail(
          command.action,
          'invalid_state',
          'The effect list changed; inspect the Studio again before removing an effect.',
        );
      }
      store.removeTrackEffect(command.trackId, command.effectIndex);
      const updated = getState().tracks.find((item) => item.id === command.trackId);
      if ((updated?.effects?.length ?? 0) !== (track.effects?.length ?? 0) - 1) {
        return fail(command.action, 'execution_failed', 'The effect could not be removed.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Removed effect ${command.effectIndex + 1} from ${track.name}.`,
        projectDirty: getState().isDirty,
      };
    }
    case 'move_track_effect': {
      const effects = track.effects ?? [];
      if (command.fromIndex === command.toIndex) {
        return fail(command.action, 'invalid_state', 'Choose two different effect slots to reorder.');
      }
      if (
        command.fromIndex >= effects.length ||
        command.toIndex >= effects.length
      ) {
        return fail(command.action, 'target_not_found', 'One of those effect slots no longer exists.');
      }
      const movedEffect = effects[command.fromIndex]!;
      if (JSON.stringify(movedEffect) !== JSON.stringify(command.expectedEffect)) {
        return fail(
          command.action,
          'invalid_state',
          'The effect order changed; inspect the chain again before reordering it.',
        );
      }
      store.moveTrackEffect(command.trackId, command.fromIndex, command.toIndex);
      const updated = getState().tracks.find((item) => item.id === command.trackId);
      const landed = updated?.effects?.[command.toIndex];
      if (
        !landed ||
        JSON.stringify(landed) !== JSON.stringify(movedEffect) ||
        (updated?.effects?.length ?? 0) !== effects.length
      ) {
        return fail(command.action, 'execution_failed', 'The effect order was not applied.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Moved ${movedEffect.type} to effect slot ${command.toIndex + 1} on ${track.name}.`,
        projectDirty: getState().isDirty,
      };
    }
    case 'set_drum_pad': {
      const pads = track.drumKit?.pads ?? [];
      const pad = pads[command.padIndex];
      if (!pad) {
        return fail(command.action, 'target_not_found', 'That drum pad no longer exists.');
      }
      if (pad.midiNote !== command.expectedMidiNote) {
        return fail(
          command.action,
          'invalid_state',
          'The drum kit changed; inspect the Studio again before editing this pad.',
        );
      }
      let nextSource: DrumPadSource = command.source
        ? command.source
        : { ...pad.source };
      if (command.pitchHz !== undefined) {
        if (nextSource.kind !== 'synth') {
          return fail(
            command.action,
            'invalid_state',
            'pitchHz applies only to synth drum pads; use the full source object for sample pads.',
          );
        }
        nextSource = { ...nextSource, pitchHz: command.pitchHz };
      }
      if (command.decayMs !== undefined) {
        nextSource = { ...nextSource, decayMs: command.decayMs };
      }
      if (command.tone !== undefined) {
        nextSource = { ...nextSource, tone: command.tone };
      }
      const hasSourceChange =
        command.source !== undefined ||
        command.pitchHz !== undefined ||
        command.decayMs !== undefined ||
        command.tone !== undefined;
      store.updateTrackDrumPad(command.trackId, command.padIndex, {
        ...(hasSourceChange ? { source: nextSource } : {}),
        ...(command.label !== undefined ? { label: command.label } : {}),
        ...(command.enabled !== undefined ? { enabled: command.enabled } : {}),
        ...(command.level !== undefined ? { level: command.level } : {}),
        ...(command.pan !== undefined ? { pan: command.pan } : {}),
        ...(command.mute !== undefined ? { mute: command.mute } : {}),
        ...(command.solo !== undefined ? { solo: command.solo } : {}),
        ...(command.sendA !== undefined ? { sendA: command.sendA } : {}),
        ...(command.sendB !== undefined ? { sendB: command.sendB } : {}),
      });
      const updatedPad = getState().tracks.find((item) => item.id === command.trackId)
        ?.drumKit?.pads[command.padIndex];
      const currentSource = updatedPad?.source;
      const matches = (() => {
        if (!updatedPad || !currentSource) return false;
        if (hasSourceChange && !sameStructuredValue(currentSource, nextSource)) {
          return false;
        }
        const checks: Array<[unknown, unknown]> = [
          [updatedPad.label, command.label],
          [updatedPad.enabled, command.enabled],
          [updatedPad.level, command.level],
          [updatedPad.pan, command.pan],
          [updatedPad.mute, command.mute],
          [updatedPad.solo, command.solo],
          [updatedPad.sendA, command.sendA],
          [updatedPad.sendB, command.sendB],
        ];
        return checks.every(([actual, expectedValue]) => {
          if (expectedValue === undefined) return true;
          return actual === expectedValue;
        });
      })();
      if (!matches) {
        return fail(command.action, 'execution_failed', 'The drum pad change was not applied.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Adjusted ${updatedPad!.label} (pad ${command.padIndex + 1}) on ${track.name}.`,
        projectDirty: getState().isDirty,
      };
    }
    case 'select_target': {
      const clip =
        command.clipId &&
        track.arrangementClips?.find((item) => item.id === command.clipId);
      if (command.clipId && !clip) {
        return fail(command.action, 'target_not_found', 'That clip is no longer on the track.');
      }
      store.selectTrack(command.trackId);
      if (clip) store.selectClip(clip.id);
      const updated = getState();
      if (
        updated.selectedTrackId !== command.trackId ||
        (command.clipId && updated.selectedClipId !== command.clipId)
      ) {
        return fail(command.action, 'execution_failed', 'The Studio selection was not applied.');
      }
      return {
        success: true,
        action: command.action,
        summary: clip
          ? `Selected ${track.name} and its clip at beat ${clip.startBeat}.`
          : `Selected ${track.name}.`,
        projectDirty: updated.isDirty,
      };
    }
    case 'edit_clip_notes': {
      const clip = track.arrangementClips?.find((item) => item.id === command.clipId);
      if (!clip) {
        return fail(command.action, 'target_not_found', 'That clip is no longer on the track.');
      }
      const currentNotes = getArrangementClipPatternNotes(track.notes, clip);
      if (command.expectedNoteCount !== currentNotes.length) {
        return fail(
          command.action,
          'invalid_state',
          'The clip pattern changed; inspect the Studio again before replacing its notes.',
        );
      }
      if (
        command.notes.some(
          (note) => note.startBeat + note.durationBeats > clip.lengthBeats,
        )
      ) {
        return fail(
          command.action,
          'invalid_state',
          'Every edited note must fit within the target clip.',
        );
      }
      const nextNotes = [...command.notes].sort(
        (left, right) =>
          left.startBeat - right.startBeat || left.pitch - right.pitch,
      );
      if (notesSignature(currentNotes) !== notesSignature(nextNotes)) {
        store.replaceArrangementClipNotes(command.trackId, command.clipId, nextNotes);
      }
      const updatedTrack = getState().tracks.find((item) => item.id === command.trackId);
      const updatedClip = updatedTrack?.arrangementClips?.find(
        (item) => item.id === command.clipId,
      );
      const updatedNotes = updatedClip
        ? getArrangementClipPatternNotes(updatedTrack!.notes, updatedClip)
        : undefined;
      if (!updatedTrack || !updatedClip || notesSignature(updatedNotes!) !== notesSignature(nextNotes)) {
        return fail(command.action, 'execution_failed', 'The clip note edit could not be applied.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Replaced the clip pattern on ${track.name} with ${nextNotes.length} notes.`,
        projectDirty: getState().isDirty,
        noteCount: nextNotes.length,
      };
    }
    case 'edit_bar_range': {
      const sortNotes = (notes: readonly PreviewNote[]) =>
        [...notes].sort(
          (left, right) =>
            left.startBeat - right.startBeat ||
            left.pitch - right.pitch ||
            left.durationBeats - right.durationBeats,
        );
      const currentRange = sortNotes(track.notes.filter(
        (note) =>
          note.startBeat >= (command.barStart - 1) * 4 &&
          note.startBeat < command.barEnd * 4,
      ));
      const nextRange = sortNotes(command.notes);
      if (notesSignature(currentRange) !== notesSignature(nextRange)) {
        store.patchBarRange(
          command.trackId,
          command.barStart,
          command.barEnd,
          nextRange,
          `Before Agent edit · Bars ${command.barStart}–${command.barEnd}`,
        );
      }
      const updated = getState().tracks.find((item) => item.id === command.trackId);
      const updatedRange = updated && sortNotes(updated.notes.filter(
        (note) =>
          note.startBeat >= (command.barStart - 1) * 4 &&
          note.startBeat < command.barEnd * 4,
      ));
      if (!updated || notesSignature(updatedRange ?? []) !== notesSignature(nextRange)) {
        return fail(command.action, 'execution_failed', 'The note edit could not be applied.');
      }
      return {
        success: true,
        action: command.action,
        summary: `Updated ${track.name}, bars ${command.barStart}–${command.barEnd}.`,
        projectDirty: getState().isDirty,
        noteCount: nextRange.length,
      };
    }
  }

  return fail(
    'unknown',
    'execution_failed',
    'This command path is unreachable for validated Studio commands.',
  );
}
