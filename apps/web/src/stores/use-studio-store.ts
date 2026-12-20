'use client';

import { create } from 'zustand';
import {
  DEMO_AMAPIANO_113BPM,
  getVibeStarterPreset,
  type PreviewNote,
  type SandboxTrackPreset,
  type StudioGuideStep,
  type SynthMacros,
  type SynthPatch,
  type TargetDaw,
} from '@velodeck/shared';
import { TransportScheduler } from '@velodeck/audio-engine';
import {
  STUDIO_MAX_TITLE_LENGTH,
  STUDIO_MUSICAL_KEYS,
  STUDIO_SCALE_OPTIONS,
  clampStudioBpm,
} from '@/lib/session-options';

export interface StudioCheckpoint {
  id: string;
  label: string;
  createdAt: number;
  tracks: SandboxTrackPreset[];
}

type StudioEditSnapshot = Pick<
  StudioState,
  | 'title'
  | 'targetDaw'
  | 'bpm'
  | 'musicalKey'
  | 'scale'
  | 'loopBars'
  | 'tracks'
  | 'guideSteps'
>;

const MAX_EDIT_HISTORY = 50;

function captureEditSnapshot(state: StudioState): StudioEditSnapshot {
  return structuredClone({
    title: state.title,
    targetDaw: state.targetDaw,
    bpm: state.bpm,
    musicalKey: state.musicalKey,
    scale: state.scale,
    loopBars: state.loopBars,
    tracks: state.tracks,
    guideSteps: state.guideSteps,
  });
}

export interface StudioState {
  projectId: string;
  title: string;
  targetDaw: TargetDaw;
  bpm: number;
  musicalKey: string;
  scale: string;
  loopBars: number;
  isPlaying: boolean;
  isRecording: boolean;
  currentBeat: number;
  masterVolume: number;
  selectedTrackId: string;
  tracks: SandboxTrackPreset[];
  guideSteps: StudioGuideStep[];
  checkpoints: StudioCheckpoint[];
  canUndo: boolean;
  canRedo: boolean;

  isSandbox: boolean;
  isDirty: boolean;
  isSaving: boolean;

  hydrateProject: (payload: {
    projectId: string;
    title: string;
    targetDaw: TargetDaw;
    bpm: number;
    loopBars?: number;
    musicalKey: string;
    scale: string;
    tracks: SandboxTrackPreset[];
    guideSteps: StudioGuideStep[];
    isSandbox?: boolean;
  }) => void;
  applyVibeStarter: (starterId: string) => void;
  undo: () => void;
  redo: () => void;
  beginEditHistory: () => void;
  endEditHistory: () => void;
  setGuideSteps: (steps: StudioGuideStep[]) => void;
  setTracks: (tracks: SandboxTrackPreset[]) => void;
  markSaved: () => void;
  setSaving: (saving: boolean) => void;
  togglePlay: () => void;
  toggleRecord: () => void;
  seekToBeat: (beat: number) => void;
  stop: () => void;
  setTitle: (title: string) => void;
  setBpm: (bpm: number) => void;
  setMusicalKey: (key: string) => void;
  setScale: (scale: string) => void;
  setLoopBars: (bars: number) => void;
  setTargetDaw: (daw: TargetDaw) => void;
  setMasterVolume: (vol: number) => void;
  selectTrack: (trackId: string) => void;
  toggleMute: (trackId: string) => void;
  toggleSolo: (trackId: string) => void;
  setTrackVolume: (trackId: string, volume: number) => void;
  updateTrackMacros: (trackId: string, macros: Partial<SynthMacros>) => void;
  patchSynthPreset: (trackId: string, synthPatch: SynthPatch) => void;
  replaceTrackNotes: (trackId: string, notes: PreviewNote[]) => void;
  patchBarRange: (
    trackId: string,
    barStart: number,
    barEnd: number,
    newNotes: PreviewNote[],
    checkpointLabel?: string,
  ) => void;
  restoreCheckpoint: (checkpointId: string) => void;
  toggleGuideStep: (stepId: string) => void;
  auditionPad: (trackId: string, midiNote: number, velocity?: number) => void;
}

const scheduler = new TransportScheduler();
const playheadListeners = new Set<(beat: number) => void>();
let liveBeat = 0;

export function subscribePlayhead(listener: (beat: number) => void): () => void {
  playheadListeners.add(listener);
  listener(liveBeat);
  return () => {
    playheadListeners.delete(listener);
  };
}

export function getLiveBeat(): number {
  return liveBeat;
}

export const useStudioStore = create<StudioState>((set, get) => {
  const undoStack: StudioEditSnapshot[] = [];
  const redoStack: StudioEditSnapshot[] = [];
  let groupedSnapshot: StudioEditSnapshot | null = null;

  function updateHistoryAvailability() {
    set({ canUndo: undoStack.length > 0, canRedo: redoStack.length > 0 });
  }

  function pushUndoSnapshot(snapshot: StudioEditSnapshot) {
    undoStack.push(snapshot);
    if (undoStack.length > MAX_EDIT_HISTORY) undoStack.shift();
    redoStack.length = 0;
    updateHistoryAvailability();
  }

  function recordEdit() {
    if (groupedSnapshot) return;
    pushUndoSnapshot(captureEditSnapshot(get()));
  }

  function applyEditSnapshot(snapshot: StudioEditSnapshot) {
    const currentSelectedTrackId = get().selectedTrackId;
    const selectedTrackId = snapshot.tracks.some(
      (track) => track.id === currentSelectedTrackId,
    )
      ? currentSelectedTrackId
      : snapshot.tracks[0]?.id ?? 'trk-drums';
    const clampedBeat = Math.min(liveBeat, Math.max(0, snapshot.loopBars * 4 - 0.25));
    if (clampedBeat !== liveBeat) {
      liveBeat = clampedBeat;
      for (const listener of playheadListeners) listener(clampedBeat);
    }
    scheduler.setTracks(snapshot.tracks);
    scheduler.updateConfig({ bpm: snapshot.bpm, loopBars: snapshot.loopBars });
    set({
      ...snapshot,
      selectedTrackId,
      currentBeat: Math.floor(clampedBeat),
      isDirty: true,
    });
  }

  scheduler.setTracks(DEMO_AMAPIANO_113BPM.tracks);
  scheduler.updateConfig({
    bpm: DEMO_AMAPIANO_113BPM.bpm,
    loopBars: 4,
    onBeat: (beat) => {
      liveBeat = beat;
      for (const listener of playheadListeners) {
        listener(beat);
      }
      // Only trigger React state update when integer beat changes (for TransportBar 1:1 readout)
      const prevBeatInt = Math.floor(get().currentBeat);
      const nextBeatInt = Math.floor(beat);
      if (prevBeatInt !== nextBeatInt || (beat === 0 && get().currentBeat !== 0)) {
        set({ currentBeat: nextBeatInt });
      }
    },
  });

  return {
    projectId: DEMO_AMAPIANO_113BPM.id,
    title: DEMO_AMAPIANO_113BPM.title,
    targetDaw: DEMO_AMAPIANO_113BPM.targetDaw,
    bpm: DEMO_AMAPIANO_113BPM.bpm,
    musicalKey: DEMO_AMAPIANO_113BPM.musicalKey,
    scale: DEMO_AMAPIANO_113BPM.scale,
    loopBars: 4,
    isPlaying: false,
    isRecording: false,
    currentBeat: 0,
    masterVolume: 0.85,
    selectedTrackId: DEMO_AMAPIANO_113BPM.tracks[0]!.id,
    tracks: DEMO_AMAPIANO_113BPM.tracks,
    guideSteps: DEMO_AMAPIANO_113BPM.guideSteps,
    checkpoints: [],
    canUndo: false,
    canRedo: false,
    isSandbox: true,
    isDirty: false,
    isSaving: false,

    hydrateProject: (payload) => {
      scheduler.stop();
      undoStack.length = 0;
      redoStack.length = 0;
      groupedSnapshot = null;
      liveBeat = 0;
      for (const listener of playheadListeners) listener(0);
      const loopBars = Math.max(
        1,
        Math.min(
          16,
          payload.loopBars ?? Math.max(4, ...payload.tracks.map((t) => t.bars || 4)),
        ),
      );
      scheduler.setTracks(payload.tracks);
      scheduler.updateConfig({ bpm: payload.bpm, loopBars });
      set({
        projectId: payload.projectId,
        title: payload.title,
        targetDaw: payload.targetDaw,
        bpm: payload.bpm,
        musicalKey: payload.musicalKey,
        scale: payload.scale,
        loopBars,
        isPlaying: false,
        isRecording: false,
        currentBeat: 0,
        selectedTrackId: payload.tracks[0]?.id ?? 'trk-drums',
        tracks: payload.tracks,
        guideSteps: payload.guideSteps,
        checkpoints: [],
        canUndo: false,
        canRedo: false,
        isSandbox: payload.isSandbox ?? false,
        isDirty: false,
      });
    },

    applyVibeStarter: (starterId) => {
      const starter = getVibeStarterPreset(starterId);
      if (!starter) return;
      recordEdit();
      const previousTracks = get().tracks;
      const tracks = structuredClone(starter.tracks);
      const guideSteps = structuredClone(starter.guideSteps);
      const loopBars = Math.max(4, ...tracks.map((track) => track.bars || 4));
      const checkpoint: StudioCheckpoint = {
        id: crypto.randomUUID(),
        label: `Before ${starter.title}`,
        createdAt: Date.now(),
        tracks: structuredClone(previousTracks),
      };

      scheduler.stop();
      liveBeat = 0;
      for (const listener of playheadListeners) listener(0);
      scheduler.setTracks(tracks);
      scheduler.updateConfig({ bpm: starter.bpm, loopBars });

      set((state) => ({
        title: starter.title,
        targetDaw: starter.targetDaw,
        bpm: starter.bpm,
        musicalKey: starter.musicalKey,
        scale: starter.scale,
        loopBars,
        isPlaying: false,
        isRecording: false,
        currentBeat: 0,
        selectedTrackId: tracks[0]?.id ?? 'trk-drums',
        tracks,
        guideSteps,
        checkpoints: [...state.checkpoints, checkpoint],
        isDirty: true,
      }));
    },

    undo: () => {
      const previous = undoStack.pop();
      if (!previous) return;
      redoStack.push(captureEditSnapshot(get()));
      applyEditSnapshot(previous);
      updateHistoryAvailability();
    },

    redo: () => {
      const next = redoStack.pop();
      if (!next) return;
      undoStack.push(captureEditSnapshot(get()));
      applyEditSnapshot(next);
      updateHistoryAvailability();
    },

    beginEditHistory: () => {
      if (!groupedSnapshot) groupedSnapshot = captureEditSnapshot(get());
    },

    endEditHistory: () => {
      if (!groupedSnapshot) return;
      const before = groupedSnapshot;
      groupedSnapshot = null;
      if (JSON.stringify(before) !== JSON.stringify(captureEditSnapshot(get()))) {
        pushUndoSnapshot(before);
      }
    },

    setGuideSteps: (guideSteps) => {
      recordEdit();
      set({ guideSteps, isDirty: true });
    },
    setTracks: (tracks) => {
      recordEdit();
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },
    markSaved: () => set({ isDirty: false, isSaving: false }),
    setSaving: (isSaving) => set({ isSaving }),

    togglePlay: () => {
      const { isPlaying, tracks, bpm, loopBars } = get();
      if (isPlaying) {
        scheduler.stop();
        liveBeat = 0;
        for (const listener of playheadListeners) listener(0);
        set({ isPlaying: false, isRecording: false, currentBeat: 0 });
      } else {
        scheduler.setTracks(tracks);
        scheduler.updateConfig({ bpm, loopBars });
        scheduler.start(liveBeat);
        set({ isPlaying: true });
      }
    },

    toggleRecord: () => set((s) => ({ isRecording: !s.isRecording })),

    seekToBeat: (beat) => {
      const clamped = Math.max(0, Math.min(get().loopBars * 4 - 0.25, beat));
      liveBeat = clamped;
      for (const listener of playheadListeners) listener(clamped);
      set({ currentBeat: Math.floor(clamped) });
      if (get().isPlaying) {
        scheduler.stop();
        scheduler.start(clamped);
      }
    },

    stop: () => {
      scheduler.stop();
      liveBeat = 0;
      for (const listener of playheadListeners) listener(0);
      set({ isPlaying: false, isRecording: false, currentBeat: 0 });
    },

    setTitle: (title) => {
      if (get().title === title.slice(0, STUDIO_MAX_TITLE_LENGTH)) return;
      recordEdit();
      set({ title: title.slice(0, STUDIO_MAX_TITLE_LENGTH), isDirty: true });
    },

    setBpm: (bpm) => {
      const clamped = clampStudioBpm(bpm);
      if (get().bpm === clamped) return;
      recordEdit();
      scheduler.updateConfig({ bpm: clamped });
      set({ bpm: clamped, isDirty: true });
    },

    setMusicalKey: (musicalKey) => {
      if (!(STUDIO_MUSICAL_KEYS as readonly string[]).includes(musicalKey)) return;
      if (get().musicalKey === musicalKey) return;
      recordEdit();
      set({ musicalKey, isDirty: true });
    },

    setScale: (scale) => {
      if (!STUDIO_SCALE_OPTIONS.some((option) => option.value === scale)) return;
      if (get().scale === scale) return;
      recordEdit();
      set({ scale, isDirty: true });
    },

    setLoopBars: (bars) => {
      const loopBars = Math.max(1, Math.min(16, Math.round(bars)));
      if (get().loopBars === loopBars) return;
      recordEdit();
      const maxBeat = Math.max(0, loopBars * 4 - 0.25);
      const clampedBeat = Math.min(liveBeat, maxBeat);
      scheduler.updateConfig({ loopBars });
      if (clampedBeat !== liveBeat) {
        liveBeat = clampedBeat;
        for (const listener of playheadListeners) {
          listener(clampedBeat);
        }
      }
      set({
        loopBars,
        currentBeat: Math.floor(clampedBeat),
        isDirty: true,
      });
    },

    setTargetDaw: (targetDaw) => {
      if (get().targetDaw === targetDaw) return;
      recordEdit();
      set({ targetDaw, isDirty: true });
    },

    setMasterVolume: (masterVolume) => {
      scheduler.setMasterVolume(masterVolume);
      set({ masterVolume });
    },

    selectTrack: (selectedTrackId) => set({ selectedTrackId }),

    toggleMute: (trackId) => {
      recordEdit();
      const tracks = get().tracks.map((t) =>
        t.id === trackId ? { ...t, muted: !t.muted } : t,
      );
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },

    toggleSolo: (trackId) => {
      recordEdit();
      const tracks = get().tracks.map((t) =>
        t.id === trackId ? { ...t, solo: !t.solo } : t,
      );
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },

    setTrackVolume: (trackId, volume) => {
      if (get().tracks.find((track) => track.id === trackId)?.volume === volume) return;
      recordEdit();
      const tracks = get().tracks.map((t) =>
        t.id === trackId ? { ...t, volume } : t,
      );
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },

    updateTrackMacros: (trackId, macros) => {
      const activeTrack = get().tracks.find((track) => track.id === trackId);
      if (!activeTrack || (!activeTrack.synthPatch && !activeTrack.drumKit)) return;
      const currentMacros =
        activeTrack.synthPatch?.macros ?? activeTrack.drumKit?.macros;
      if (
        currentMacros &&
        Object.entries(macros).every(
          ([key, value]) => currentMacros[key as keyof SynthMacros] === value,
        )
      ) {
        return;
      }
      recordEdit();
      const tracks = get().tracks.map((t) => {
        if (t.id !== trackId) return t;
        if (t.synthPatch) {
          return {
            ...t,
            synthPatch: {
              ...t.synthPatch,
              macros: { ...t.synthPatch.macros, ...macros },
            },
          };
        }
        if (t.drumKit) {
          return {
            ...t,
            drumKit: {
              ...t.drumKit,
              macros: { ...t.drumKit.macros, ...macros },
            },
          };
        }
        return t;
      });
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },

    patchSynthPreset: (trackId, synthPatch) => {
      recordEdit();
      const tracks = get().tracks.map((t) =>
        t.id === trackId ? { ...t, synthPatch } : t,
      );
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },

    replaceTrackNotes: (trackId, notes) => {
      recordEdit();
      const tracks = get().tracks.map((t) =>
        t.id === trackId ? { ...t, notes } : t,
      );
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },

    patchBarRange: (trackId, barStart, barEnd, newNotes, checkpointLabel) => {
      recordEdit();
      const prevTracks = get().tracks;
      const checkpoint: StudioCheckpoint = {
        id: crypto.randomUUID(),
        label: checkpointLabel ?? `Before Bars ${barStart}–${barEnd} edit`,
        createdAt: Date.now(),
        tracks: structuredClone(prevTracks),
      };
      const startBeat = (barStart - 1) * 4;
      const endBeat = barEnd * 4;

      const tracks = prevTracks.map((t) => {
        if (t.id !== trackId) return t;
        const kept = t.notes.filter(
          (n) => n.startBeat < startBeat || n.startBeat >= endBeat,
        );
        return {
          ...t,
          notes: [...kept, ...newNotes].sort((a, b) => a.startBeat - b.startBeat),
        };
      });

      scheduler.setTracks(tracks);
      set((s) => ({
        tracks,
        checkpoints: [...s.checkpoints, checkpoint],
        isDirty: true,
      }));
    },

    restoreCheckpoint: (checkpointId) => {
      const found = get().checkpoints.find((c) => c.id === checkpointId);
      if (!found) return;
      recordEdit();
      const restored = structuredClone(found.tracks);
      scheduler.setTracks(restored);
      set({ tracks: restored, isDirty: true });
    },

    toggleGuideStep: (stepId) => {
      if (!get().guideSteps.some((step) => step.id === stepId)) return;
      recordEdit();
      set((s) => ({
        guideSteps: s.guideSteps.map((st) =>
          st.id === stepId ? { ...st, completed: !st.completed } : st,
        ),
        isDirty: s.isSandbox ? true : s.isDirty,
      }));
    },

    auditionPad: (trackId, midiNote, velocity = 108) => {
      const track = get().tracks.find((t) => t.id === trackId);
      if (track) {
        scheduler.auditionPad(track, midiNote, velocity);
      }
    },
  };
});
