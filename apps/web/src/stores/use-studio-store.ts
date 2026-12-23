'use client';

import { create } from 'zustand';
import {
  DEMO_AMAPIANO_113BPM,
  capturedNotesToPreviewNotes,
  getVibeStarterPreset,
  getStyleProfile,
  getArrangementClipPatternNotes,
  pitchClassFromName,
  snapToNearestScaleNote,
  wrapBeat,
  type ActiveStyleProfile,
  type ArrangementClip,
  type PreviewNote,
  type SandboxTrackPreset,
  type TrackRole,
  type TrackScaleOverride,
  type SynthMacros,
  type SynthPatch,
  type SamplerPatch,
  type SamplerZone,
  type DrumKitPatch,
  type DrumPadSource,
  type DrumBusConfig,
  type FilterConfig,
  type EnvelopeConfig,
  type TrackEffect,
  type StudioPatch,
  type SendBuses,
  type SendBusConfig,
  type SendBusId,
  normalizeTrackSound,
  normalizeSynthPatch,
  normalizeSamplerPatch,
  normalizeDrumKitPatch,
  normalizeSendBuses,
  normalizeTrackSends,
  createDefaultSendBuses,
  drumKitFromSamplerPatch,
  getTrackSampleIds,
  resolveTrackSound,
  resolveSamplerZones,
  createInitSoundForEngine,
  SOUND_SYSTEM_VERSION,
} from '@velodeck/shared';
import {
  TransportScheduler,
  WorkletTransportScheduler,
  getSampleBuffer,
  type PlaybackScheduler,
  type SchedulerAudioContextState,
} from '@velodeck/audio-engine';
import {
  ensureSoundPatchLoaded,
  getMissingTrackSampleIds,
  preloadTrackSamples,
  type SampleLoadProgress,
} from '@/lib/sampler-samples';
import {
  STUDIO_MAX_TITLE_LENGTH,
  STUDIO_MUSICAL_KEYS,
  STUDIO_SCALE_OPTIONS,
  clampStudioBpm,
} from '@/lib/session-options';
import {
  getCaptureTargetTrack,
  resolveTrackScale,
} from '@/lib/studio-scale';

export interface CapturedNote {
  id: string;
  midiNote: number;
  startBeat: number;
  durationBeats: number;
  velocity: number;
  committed: boolean;
}

export interface ActiveLiveNote {
  id: string;
  midiNote: number;
  velocity: number;
  startBeat: number;
}

export interface DrumPadUpdate {
  label?: string;
  midiNote?: number;
  enabled?: boolean;
  source?: DrumPadSource;
  level?: number;
  pan?: number;
  mute?: boolean;
  solo?: boolean;
  sendA?: number;
  sendB?: number;
}

export interface StudioCheckpoint {
  id: string;
  label: string;
  createdAt: number;
  tracks: SandboxTrackPreset[];
}

type StudioEditSnapshot = Pick<
  StudioState,
  | 'title'
  | 'bpm'
  | 'musicalKey'
  | 'scale'
  | 'loopBars'
  | 'tracks'
  | 'customPatches'
  | 'sendBuses'
  | 'activeStyleProfile'
>;

function activeStyleProfileFor(id: string | undefined): ActiveStyleProfile | null {
  if (!id) return null;
  const profile = getStyleProfile(id);
  return profile
    ? { id: profile.id, version: profile.version, label: profile.label }
    : null;
}

const MAX_EDIT_HISTORY = 50;
const MAX_ARRANGEMENT_BEATS = 256;
const ARRANGE_SNAP_BEATS = 0.25;

function sameNotes(
  left: readonly PreviewNote[],
  right: readonly PreviewNote[],
): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index++) {
    const a = left[index]!;
    const b = right[index]!;
    if (
      a.pitch !== b.pitch ||
      a.startBeat !== b.startBeat ||
      a.durationBeats !== b.durationBeats ||
      a.velocity !== b.velocity ||
      (a.repeat ?? 1) !== (b.repeat ?? 1) ||
      (a.roll ?? '') !== (b.roll ?? '') ||
      (a.pan ?? 0) !== (b.pan ?? 0) ||
      (a.tune ?? 0) !== (b.tune ?? 0)
    ) {
      return false;
    }
  }
  return true;
}

const EFFECT_DEFAULTS: Record<TrackEffect['type'], TrackEffect> = {
  filter: {
    type: 'filter',
    enabled: true,
    mode: 'lowpass',
    cutoffHz: 12000,
    resonance: 0.8,
    mix: 1,
  },
  delay: {
    type: 'delay',
    enabled: true,
    timeMs: 280,
    feedback: 0.3,
    mix: 0.2,
  },
  reverb: {
    type: 'reverb',
    enabled: true,
    decaySec: 1.4,
    mix: 0.2,
  },
  chorus: {
    type: 'chorus',
    enabled: true,
    rateHz: 0.8,
    depthMs: 9,
    mix: 0.25,
  },
  saturation: {
    type: 'saturation',
    enabled: true,
    mode: 'saturation',
    drive: 0.35,
    tone: 0.65,
    mix: 1,
  },
  eq: {
    type: 'eq',
    enabled: true,
    lowGainDb: 0,
    midGainDb: 0,
    midFreqHz: 1000,
    highGainDb: 0,
    mix: 1,
  },
  compressor: {
    type: 'compressor',
    enabled: true,
    thresholdDb: -18,
    ratio: 4,
    attackMs: 10,
    releaseMs: 180,
    makeupDb: 0,
    mix: 1,
  },
  phaser: {
    type: 'phaser',
    enabled: true,
    mode: 'phaser',
    rateHz: 0.45,
    depth: 0.6,
    feedback: 0.35,
    mix: 0.35,
  },
  tapeEcho: {
    type: 'tapeEcho',
    enabled: true,
    timeMs: 360,
    feedback: 0.42,
    toneHz: 4800,
    mix: 0.24,
  },
};

function getEffectDefaults(type: TrackEffect['type']): TrackEffect {
  return structuredClone(EFFECT_DEFAULTS[type]);
}

function getActiveClipForTrack(
  track: SandboxTrackPreset,
  selectedClipId: string | null,
): ArrangementClip | undefined {
  return (
    track.arrangementClips?.find((clip) => clip.id === selectedClipId) ??
    track.arrangementClips?.[0]
  );
}

function withArrangementClips(tracks: SandboxTrackPreset[]): SandboxTrackPreset[] {
  return tracks.map((rawTrack) => {
    const track = normalizeTrackSound(rawTrack);
    return ({
    ...track,
    sends: normalizeTrackSends(track.sends),
    arrangementClips:
      track.arrangementClips ??
      [
        {
          id: `${track.id}-clip-1`,
          startBeat: 0,
          lengthBeats: Math.min(MAX_ARRANGEMENT_BEATS, Math.max(1, track.bars) * 4),
          sourceStartBeat: 0,
        },
      ],
    });
  });
}

function captureEditSnapshot(state: StudioState): StudioEditSnapshot {
  return structuredClone({
    title: state.title,
    bpm: state.bpm,
    musicalKey: state.musicalKey,
    scale: state.scale,
    loopBars: state.loopBars,
    tracks: state.tracks,
    customPatches: state.customPatches,
    sendBuses: state.sendBuses,
    activeStyleProfile: state.activeStyleProfile,
  });
}

export interface StudioState {
  projectId: string;
  title: string;
  bpm: number;
  musicalKey: string;
  scale: string;
  isScaleLocked: boolean;
  isInKeyMode: boolean;
  loopBars: number;
  isPlaying: boolean;
  isRecording: boolean;
  currentBeat: number;
  masterVolume: number;
  selectedTrackId: string;
  selectedClipId: string | null;
  /** Selected drum pad MIDI note per track, shared by Shape and the rack. */
  selectedDrumPadByTrack: Record<string, number>;
  tracks: SandboxTrackPreset[];
  customPatches: StudioPatch[];
  sendBuses: SendBuses;
  activeStyleProfile: ActiveStyleProfile | null;
  checkpoints: StudioCheckpoint[];
  canUndo: boolean;
  canRedo: boolean;

  isSandbox: boolean;
  isDirty: boolean;
  isSaving: boolean;
  sampleLoadWarning: string | null;
  isPreparingPlayback: boolean;
  sampleLoadProgress: SampleLoadProgress | null;
  previewLoadingId: string | null;
  audioContextState: SchedulerAudioContextState;

  captureQuantize: boolean;
  captureNotes: CapturedNote[];
  activeLiveNotes: ActiveLiveNote[];
  captureOriginTimeMs: number | null;

  hydrateProject: (payload: {
    projectId: string;
    title: string;
    bpm: number;
    loopBars?: number;
    musicalKey: string;
    scale: string;
    tracks: SandboxTrackPreset[];
    customPatches?: StudioPatch[];
    sendBuses?: SendBuses;
    isSandbox?: boolean;
  }) => void;
  applyVibeStarter: (starterId: string) => void;
  undo: () => void;
  redo: () => void;
  beginEditHistory: () => void;
  endEditHistory: () => void;
  setTracks: (tracks: SandboxTrackPreset[]) => void;
  setActiveStyleProfile: (profile: ActiveStyleProfile | null) => void;
  selectClip: (clipId: string | null) => void;
  replaceArrangementClipNotes: (
    trackId: string,
    clipId: string,
    notes: PreviewNote[],
  ) => void;
  addTrack: (role: TrackRole) => void;
  duplicateTrack: (trackId: string) => void;
  deleteTrack: (trackId: string) => void;
  addArrangementClip: (trackId: string) => void;
  moveClip: (trackId: string, clipId: string, startBeat: number) => void;
  trimClip: (
    trackId: string,
    clipId: string,
    startBeat: number,
    lengthBeats: number,
  ) => void;
  duplicateClip: (trackId: string, clipId: string) => void;
  deleteClip: (trackId: string, clipId: string) => void;
  markSaved: () => void;
  setSaving: (saving: boolean) => void;
  unlockAudio: () => void;
  togglePlay: () => void;
  toggleRecord: () => void;
  seekToBeat: (beat: number) => void;
  stop: () => void;
  setTitle: (title: string) => void;
  setBpm: (bpm: number) => void;
  setMusicalKey: (key: string) => void;
  setScale: (scale: string) => void;
  setScaleLocked: (locked: boolean) => void;
  setInKeyMode: (inKeyMode: boolean) => void;
  setTrackScaleOverride: (
    trackId: string,
    override: TrackScaleOverride | null,
  ) => void;
  snapActiveTrackNotesToScale: () => number;
  setCaptureQuantize: (quantize: boolean) => void;
  liveNoteOn: (midiNote: number, velocity?: number) => void;
  liveNoteOff: (midiNote: number) => void;
  clearCaptureNotes: () => void;
  commitCapturedNotes: () => number;
  appendNotesToTrack: (trackId: string, notes: PreviewNote[]) => void;
  setLoopBars: (bars: number) => void;
  setMasterVolume: (vol: number) => void;
  selectTrack: (trackId: string) => void;
  selectDrumPad: (trackId: string, midiNote: number) => void;
  toggleMute: (trackId: string) => void;
  toggleSolo: (trackId: string) => void;
  setTrackVolume: (trackId: string, volume: number) => void;
  setTrackSend: (trackId: string, bus: SendBusId, level: number) => void;
  updateSendBus: (
    busId: SendBusId,
    patch: Partial<Pick<SendBusConfig, 'enabled' | 'level' | 'pan'>>,
  ) => void;
  updateSendBusEffect: (
    busId: SendBusId,
    patch: Partial<Omit<TrackEffect, 'type'>>,
  ) => void;
  replaceSendBus: (busId: SendBusId, config: SendBusConfig) => void;
  updateTrackMacros: (trackId: string, macros: Partial<SynthMacros>) => void;
  updateTrackSynthPatch: (
    trackId: string,
    patch: {
      oscillators?: SynthPatch['oscillators'];
      sub?: Partial<SynthPatch['sub']>;
      noise?: Partial<SynthPatch['noise']>;
      sampleLayer?: Partial<NonNullable<SynthPatch['sampleLayer']>>;
      filters?: SynthPatch['filters'];
      filterRouting?: SynthPatch['filterRouting'];
      envelope?: Partial<EnvelopeConfig>;
      modEnvelope?: Partial<SynthPatch['modEnvelope']>;
      lfos?: SynthPatch['lfos'];
      modMatrix?: SynthPatch['modMatrix'];
      voice?: Partial<SynthPatch['voice']>;
      fx?: SynthPatch['fx'];
    },
  ) => void;
  updateTrackSamplerPatch: (
    trackId: string,
    patch: {
      rootNote?: number;
      keyTrack?: boolean;
      gain?: number;
      pan?: number;
      startSec?: number;
      loop?: Partial<NonNullable<SamplerPatch['loop']>>;
      filter?: Partial<FilterConfig>;
      envelope?: Partial<EnvelopeConfig>;
    },
  ) => void;
  replaceTrackSamplerPatch: (
    trackId: string,
    samplerPatch: SamplerPatch,
  ) => void;
  updateTrackSamplerZone: (
    trackId: string,
    zoneId: string,
    patch: Partial<SamplerZone>,
  ) => void;
  addTrackSamplerZone: (
    trackId: string,
    seed?: Partial<SamplerZone>,
    insertAt?: number,
  ) => string | null;
  duplicateTrackSamplerZone: (
    trackId: string,
    zoneId: string,
  ) => string | null;
  removeTrackSamplerZone: (trackId: string, zoneId: string) => void;
  updateTrackDrumPad: (
    trackId: string,
    padIndex: number,
    patch: DrumPadUpdate,
  ) => void;
  updateTrackDrumBus: (
    trackId: string,
    patch: Partial<DrumBusConfig>,
  ) => void;
  patchSynthPreset: (trackId: string, synthPatch: SynthPatch) => void;
  saveTrackPatch: (trackId: string) => string | null;
  deleteCustomPatch: (patchId: string) => void;
  initTrackSound: (trackId: string) => void;
  applySoundPreset: (
    trackId: string,
    sound: { synthPatch?: SynthPatch; samplerPatch?: SamplerPatch; drumKit?: DrumKitPatch },
  ) => void;
  previewSoundPreset: (
    trackId: string,
    sound: {
      id: string;
      synthPatch?: SynthPatch;
      samplerPatch?: SamplerPatch;
      drumKit?: DrumKitPatch;
    },
    midiNote: number,
  ) => void;
  addTrackEffect: (trackId: string, type: TrackEffect['type']) => void;
  updateTrackEffect: (
    trackId: string,
    index: number,
    patch: Partial<Omit<TrackEffect, 'type'>>,
  ) => void;
  removeTrackEffect: (trackId: string, index: number) => void;
  moveTrackEffect: (trackId: string, fromIndex: number, toIndex: number) => void;
  replaceTrackNotes: (trackId: string, notes: PreviewNote[]) => void;
  patchBarRange: (
    trackId: string,
    barStart: number,
    barEnd: number,
    newNotes: PreviewNote[],
    checkpointLabel?: string,
  ) => void;
  restoreCheckpoint: (checkpointId: string) => void;
  auditionPad: (trackId: string, midiNote: number, velocity?: number) => void;
  recordPadHit: (
    trackId: string,
    midiNote: number,
    velocity?: number,
    durationBeats?: number,
  ) => void;
}

const schedulerGlobal = globalThis as typeof globalThis & {
  __velodeckAudioScheduler?: PlaybackScheduler;
  __velodeckTransportScheduler?: PlaybackScheduler;
};

function createLiveScheduler(): PlaybackScheduler {
  if (typeof window === 'undefined') return new TransportScheduler();
  let preference = 'worklet';
  try {
    preference =
      window.localStorage.getItem('velodeck_audio_engine') ?? 'worklet';
  } catch {
    preference = 'worklet';
  }
  const hasAudioWorklet =
    typeof AudioContext !== 'undefined' &&
    typeof AudioWorkletNode !== 'undefined';
  if (preference === 'legacy' || !hasAudioWorklet) {
    return new TransportScheduler();
  }
  return new WorkletTransportScheduler();
}

if (schedulerGlobal.__velodeckTransportScheduler) {
  try {
    schedulerGlobal.__velodeckTransportScheduler.stop();
  } catch {
    // Old HMR module instance may already be gone.
  }
  delete schedulerGlobal.__velodeckTransportScheduler;
}
const scheduler =
  schedulerGlobal.__velodeckAudioScheduler ?? createLiveScheduler();
schedulerGlobal.__velodeckAudioScheduler = scheduler;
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

export function getMasterLevels(): { left: number; right: number } {
  return scheduler.getMasterLevels();
}

export function getTrackOutputLevel(trackId: string): number {
  return scheduler.getTrackLevel(trackId);
}

export function getTrackEffectReduction(
  trackId: string,
  effectIndex: number,
): number {
  return scheduler.getTrackEffectReduction(trackId, effectIndex);
}

export function getPlaybackLengthBeats(): number {
  return scheduler.getPlaybackLengthBeats();
}

export function getAudioEngineKind(): 'worklet' | 'legacy' {
  return scheduler.engineKind ?? 'legacy';
}

export const useStudioStore = create<StudioState>((set, get) => {
  const undoStack: StudioEditSnapshot[] = [];
  const redoStack: StudioEditSnapshot[] = [];
  let groupedSnapshot: StudioEditSnapshot | null = null;
  const initialTracks = withArrangementClips(DEMO_AMAPIANO_113BPM.tracks);
  let captureOriginMs: number | null = null;
  let captureOriginBeat = 0;
  let liveNoteCounter = 0;
  const activeLiveNoteMap = new Map<
    number,
    {
      id: string;
      midiNote: number;
      velocity: number;
      startedAtMs: number;
      startBeat: number;
      localStartBeat: number;
      targetTrackId: string;
    }
  >();
  let playbackRequestId = 0;
  let previewRequestId = 0;

  function resetLiveCapture() {
    captureOriginMs = null;
    captureOriginBeat = 0;
    activeLiveNoteMap.clear();
  }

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
    const currentSelectedClipId = get().selectedClipId;
    const selectedClipId =
      snapshot.tracks
        .find((track) => track.id === selectedTrackId)
        ?.arrangementClips?.some((clip) => clip.id === currentSelectedClipId)
        ? currentSelectedClipId
        : snapshot.tracks
            .find((track) => track.id === selectedTrackId)
            ?.arrangementClips?.[0]?.id ?? null;
    const clampedBeat = Math.min(liveBeat, Math.max(0, snapshot.loopBars * 4 - 0.25));
    if (clampedBeat !== liveBeat) {
      liveBeat = clampedBeat;
      for (const listener of playheadListeners) listener(clampedBeat);
    }
    scheduler.setTracks(snapshot.tracks);
    scheduler.updateConfig({ bpm: snapshot.bpm, loopBars: snapshot.loopBars });
    scheduler.setSendBuses(snapshot.sendBuses);
    set({
      ...snapshot,
      selectedTrackId,
      selectedClipId,
      currentBeat: Math.floor(clampedBeat),
      isDirty: true,
    });
  }

  const initialSendBuses = createDefaultSendBuses();
  scheduler.setTracks(initialTracks);
  scheduler.setSendBuses(initialSendBuses);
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
    bpm: DEMO_AMAPIANO_113BPM.bpm,
    musicalKey: DEMO_AMAPIANO_113BPM.musicalKey,
    scale: DEMO_AMAPIANO_113BPM.scale,
    isScaleLocked: true,
    isInKeyMode: false,
    loopBars: 4,
    isPlaying: false,
    isRecording: false,
    currentBeat: 0,
    masterVolume: 0.85,
    selectedTrackId: initialTracks[0]!.id,
    selectedClipId: initialTracks[0]!.arrangementClips?.[0]?.id ?? null,
    selectedDrumPadByTrack: {},
    tracks: initialTracks,
    customPatches: [],
    sendBuses: initialSendBuses,
    activeStyleProfile: activeStyleProfileFor('amapiano'),
    checkpoints: [],
    canUndo: false,
    canRedo: false,
    isSandbox: true,
    isDirty: false,
    isSaving: false,
    sampleLoadWarning: null,
    isPreparingPlayback: false,
    sampleLoadProgress: null,
    previewLoadingId: null,
    audioContextState: 'uninitialized',

    captureQuantize: true,
    captureNotes: [],
    activeLiveNotes: [],
    captureOriginTimeMs: null,

    hydrateProject: (payload) => {
      playbackRequestId++;
      scheduler.stop();
      undoStack.length = 0;
      redoStack.length = 0;
      groupedSnapshot = null;
      liveBeat = 0;
      resetLiveCapture();
      for (const listener of playheadListeners) listener(0);
      const loopBars = Math.max(
        1,
        Math.min(
          16,
          payload.loopBars ?? Math.max(4, ...payload.tracks.map((t) => t.bars || 4)),
        ),
      );
      const tracks = withArrangementClips(payload.tracks);
      const sendBuses = normalizeSendBuses(payload.sendBuses);
      void preloadTrackSamples(tracks).then((result) => {
        set({
          sampleLoadWarning: result.ok
            ? null
            : `Some sounds are not ready: ${result.missing.map((item) => item.sampleId).join(', ')}. Playback may be silent.`,
        });
      });
      scheduler.setTracks(tracks);
      scheduler.updateConfig({ bpm: payload.bpm, loopBars });
      scheduler.setSendBuses(sendBuses);
      set({
        projectId: payload.projectId,
        title: payload.title,
        bpm: payload.bpm,
        musicalKey: payload.musicalKey,
        scale: payload.scale,
        isScaleLocked: true,
        isInKeyMode: false,
        loopBars,
        isPlaying: false,
        isRecording: false,
        currentBeat: 0,
        selectedTrackId: tracks[0]?.id ?? 'trk-drums',
        selectedClipId: tracks[0]?.arrangementClips?.[0]?.id ?? null,
        selectedDrumPadByTrack: {},
        tracks,
        customPatches: payload.customPatches ?? [],
        sendBuses,
        activeStyleProfile: null,
        checkpoints: [],
        canUndo: false,
        canRedo: false,
        isSandbox: payload.isSandbox ?? false,
        isDirty: false,
        sampleLoadWarning: null,
        isPreparingPlayback: false,
        sampleLoadProgress: null,
        previewLoadingId: null,
        captureNotes: [],
        activeLiveNotes: [],
        captureOriginTimeMs: null,
      });
    },

    applyVibeStarter: (starterId) => {
      const starter = getVibeStarterPreset(starterId);
      if (!starter) return;
      playbackRequestId++;
      recordEdit();
      const previousTracks = get().tracks;
      const tracks = withArrangementClips(structuredClone(starter.tracks));
      const loopBars = Math.max(4, ...tracks.map((track) => track.bars || 4));
      const checkpoint: StudioCheckpoint = {
        id: crypto.randomUUID(),
        label: `Before ${starter.title}`,
        createdAt: Date.now(),
        tracks: structuredClone(previousTracks),
      };

      scheduler.stop();
      liveBeat = 0;
      resetLiveCapture();
      for (const listener of playheadListeners) listener(0);
      scheduler.setTracks(tracks);
      scheduler.updateConfig({ bpm: starter.bpm, loopBars });

      set((state) => ({
        title: starter.title,
        bpm: starter.bpm,
        musicalKey: starter.musicalKey,
        scale: starter.scale,
        isScaleLocked: true,
        isInKeyMode: false,
        loopBars,
        isPlaying: false,
        isRecording: false,
        currentBeat: 0,
        captureNotes: [],
        activeLiveNotes: [],
        captureOriginTimeMs: null,
        selectedTrackId: tracks[0]?.id ?? 'trk-drums',
        selectedClipId: tracks[0]?.arrangementClips?.[0]?.id ?? null,
        tracks,
        activeStyleProfile: activeStyleProfileFor(starter.styleProfileId),
        checkpoints: [...state.checkpoints, checkpoint],
        isDirty: true,
        isPreparingPlayback: false,
        sampleLoadProgress: null,
        previewLoadingId: null,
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

    setTracks: (tracks) => {
      recordEdit();
      const nextTracks = withArrangementClips(tracks);
      const selectedTrack =
        nextTracks.find((track) => track.id === get().selectedTrackId) ??
        nextTracks[0];
      const selectedTrackId = selectedTrack?.id ?? 'trk-drums';
      const selectedClipId =
        selectedTrack?.arrangementClips?.find(
          (clip) => clip.id === get().selectedClipId,
        )?.id ??
        selectedTrack?.arrangementClips?.[0]?.id ??
        null;
      scheduler.setTracks(nextTracks);
      set({
        tracks: nextTracks,
        selectedTrackId,
        selectedClipId,
        activeStyleProfile: null,
        isDirty: true,
      });
    },
    setActiveStyleProfile: (activeStyleProfile) => set({ activeStyleProfile }),
    selectClip: (selectedClipId) => set({ selectedClipId }),
    addTrack: (role) => {
      const template = DEMO_AMAPIANO_113BPM.tracks.find(
        (track) => track.role === role,
      );
      if (!template) return;

      const currentTracks = get().tracks;
      const trackId = crypto.randomUUID();
      const roleName = role[0]!.toUpperCase() + role.slice(1);
      const roleCount =
        currentTracks.filter((track) => track.role === role).length + 1;
      const track: SandboxTrackPreset = {
        ...structuredClone(template),
        id: trackId,
        name: `${roleName} ${roleCount}`,
        fileName: `${String(currentTracks.length + 1).padStart(2, '0')}_${role}.mid`,
        bars: 4,
        notes: [],
        arrangementClips: [
          {
            id: crypto.randomUUID(),
            startBeat: 0,
            lengthBeats: 16,
            sourceStartBeat: 0,
          },
        ],
        muted: false,
        solo: false,
        effects: [],
        sends: normalizeTrackSends(template.sends),
      };

      recordEdit();
      const tracks = [...currentTracks, track];
      scheduler.setTracks(tracks);
      set({
        tracks,
        selectedTrackId: trackId,
        selectedClipId: track.arrangementClips![0]!.id,
        isDirty: true,
      });
    },
    duplicateTrack: (trackId) => {
      const currentTracks = get().tracks;
      const sourceIndex = currentTracks.findIndex((track) => track.id === trackId);
      const source = currentTracks[sourceIndex];
      if (!source) return;

      const duplicateId = crypto.randomUUID();
      const duplicate: SandboxTrackPreset = {
        ...structuredClone(source),
        id: duplicateId,
        name: `${source.name} Copy`,
        fileName: `${String(currentTracks.length + 1).padStart(2, '0')}_${source.role}.mid`,
        arrangementClips: source.arrangementClips?.map((clip) => ({
          ...structuredClone(clip),
          id: crypto.randomUUID(),
        })),
      };
      recordEdit();
      const tracks = [
        ...currentTracks.slice(0, sourceIndex + 1),
        duplicate,
        ...currentTracks.slice(sourceIndex + 1),
      ];
      scheduler.setTracks(tracks);
      set({
        tracks,
        selectedTrackId: duplicateId,
        selectedClipId: duplicate.arrangementClips?.[0]?.id ?? null,
        isDirty: true,
      });
    },
    deleteTrack: (trackId) => {
      const currentTracks = get().tracks;
      if (currentTracks.length <= 1) return;
      const sourceIndex = currentTracks.findIndex((track) => track.id === trackId);
      if (sourceIndex < 0) return;

      recordEdit();
      const tracks = currentTracks.filter((track) => track.id !== trackId);
      const selectedWasDeleted = get().selectedTrackId === trackId;
      const nextSelectedTrack = selectedWasDeleted
        ? tracks[Math.min(sourceIndex, tracks.length - 1)]!
        : tracks.find((track) => track.id === get().selectedTrackId) ?? tracks[0]!;
      const selectedClipId =
        nextSelectedTrack.arrangementClips?.find(
          (clip) => clip.id === get().selectedClipId,
        )?.id ??
        nextSelectedTrack.arrangementClips?.[0]?.id ??
        null;
      scheduler.setTracks(tracks);
      set({
        tracks,
        selectedTrackId: nextSelectedTrack.id,
        selectedClipId,
        isDirty: true,
      });
    },
    addArrangementClip: (trackId) => {
      const currentTrack = get().tracks.find((track) => track.id === trackId);
      if (!currentTrack) return;

      const clips = currentTrack.arrangementClips ?? [];
      const clipLength = Math.max(4, Math.min(64, currentTrack.bars * 4));
      const selectedSourceClip =
        clips.find((clip) => clip.id === get().selectedClipId) ?? clips[0];
      const clipNotes = selectedSourceClip
        ? getArrangementClipPatternNotes(currentTrack.notes, selectedSourceClip)
        : currentTrack.notes;
      const nextClipLength = selectedSourceClip?.lengthBeats ?? clipLength;
      const arrangementEnd = clips.reduce(
        (end, clip) => Math.max(end, clip.startBeat + clip.lengthBeats),
        0,
      );
      const startBeat = Math.ceil(arrangementEnd / 4) * 4;
      if (startBeat + nextClipLength > MAX_ARRANGEMENT_BEATS) return;

      const clip: ArrangementClip = {
        id: crypto.randomUUID(),
        startBeat,
        lengthBeats: nextClipLength,
        sourceStartBeat: 0,
        notes: structuredClone(clipNotes),
      };
      recordEdit();
      const tracks = get().tracks.map((track) =>
        track.id === trackId
          ? { ...track, arrangementClips: [...clips, clip] }
          : track,
      );
      scheduler.setTracks(tracks);
      set({
        tracks,
        selectedTrackId: trackId,
        selectedClipId: clip.id,
        isDirty: true,
      });
    },
    replaceArrangementClipNotes: (trackId, clipId, notes) => {
      const track = get().tracks.find((item) => item.id === trackId);
      const clip = track?.arrangementClips?.find((item) => item.id === clipId);
      if (!track || !clip) return;
      if (sameNotes(getArrangementClipPatternNotes(track.notes, clip), notes)) {
        return;
      }

      recordEdit();
      const tracks = get().tracks.map((item) =>
        item.id === trackId
          ? {
              ...item,
              arrangementClips: item.arrangementClips?.map((arrangementClip) =>
                arrangementClip.id === clipId
                  ? {
                      ...arrangementClip,
                      sourceStartBeat: 0,
                      notes: structuredClone(notes),
                    }
                  : arrangementClip,
              ),
            }
          : item,
      );
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },
    moveClip: (trackId, clipId, startBeat) => {
      const current = get().tracks.find((track) => track.id === trackId);
      const clip = current?.arrangementClips?.find((item) => item.id === clipId);
      if (!clip) return;
      const nextStartBeat = Math.max(
        0,
        Math.min(
          MAX_ARRANGEMENT_BEATS - clip.lengthBeats,
          Math.round(startBeat / ARRANGE_SNAP_BEATS) * ARRANGE_SNAP_BEATS,
        ),
      );
      if (clip.startBeat === nextStartBeat) return;
      recordEdit();
      const tracks = get().tracks.map((track) =>
        track.id !== trackId
          ? track
          : {
              ...track,
              arrangementClips: track.arrangementClips?.map((item) =>
                item.id === clipId ? { ...item, startBeat: nextStartBeat } : item,
              ),
            },
      );
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },
    trimClip: (trackId, clipId, startBeat, lengthBeats) => {
      const current = get().tracks.find((track) => track.id === trackId);
      const clip = current?.arrangementClips?.find((item) => item.id === clipId);
      if (!clip) return;
      const oldEndBeat = clip.startBeat + clip.lengthBeats;
      const minStartBeat = Math.max(0, clip.startBeat - clip.sourceStartBeat);
      const nextStartBeat = Math.max(
        minStartBeat,
        Math.min(
          oldEndBeat - ARRANGE_SNAP_BEATS,
          Math.round(startBeat / ARRANGE_SNAP_BEATS) * ARRANGE_SNAP_BEATS,
        ),
      );
      const nextLengthBeats = Math.max(
        ARRANGE_SNAP_BEATS,
        Math.min(
          MAX_ARRANGEMENT_BEATS - nextStartBeat,
          Math.round(lengthBeats / ARRANGE_SNAP_BEATS) * ARRANGE_SNAP_BEATS,
        ),
      );
      const nextSourceStartBeat = clip.sourceStartBeat + nextStartBeat - clip.startBeat;
      if (
        clip.startBeat === nextStartBeat &&
        clip.lengthBeats === nextLengthBeats &&
        clip.sourceStartBeat === nextSourceStartBeat
      ) {
        return;
      }
      recordEdit();
      const tracks = get().tracks.map((track) =>
        track.id !== trackId
          ? track
          : {
              ...track,
              arrangementClips: track.arrangementClips?.map((item) =>
                item.id === clipId
                  ? {
                      ...item,
                      startBeat: nextStartBeat,
                      lengthBeats: nextLengthBeats,
                      sourceStartBeat: nextSourceStartBeat,
                    }
                  : item,
              ),
            },
      );
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },
    duplicateClip: (trackId, clipId) => {
      const current = get().tracks.find((track) => track.id === trackId);
      const source = current?.arrangementClips?.find((item) => item.id === clipId);
      if (!source) return;
      recordEdit();
      const startBeat = Math.min(
        MAX_ARRANGEMENT_BEATS - source.lengthBeats,
        Math.ceil((source.startBeat + source.lengthBeats) / 4) * 4,
      );
      const duplicate: ArrangementClip = {
        ...source,
        id: crypto.randomUUID(),
        startBeat,
      };
      const tracks = get().tracks.map((track) =>
        track.id === trackId
          ? { ...track, arrangementClips: [...(track.arrangementClips ?? []), duplicate] }
          : track,
      );
      scheduler.setTracks(tracks);
      set({ tracks, selectedClipId: duplicate.id, isDirty: true });
    },
    deleteClip: (trackId, clipId) => {
      const current = get().tracks.find((track) => track.id === trackId);
      if (!current?.arrangementClips?.some((item) => item.id === clipId)) return;
      recordEdit();
      const tracks = get().tracks.map((track) =>
        track.id === trackId
          ? {
              ...track,
              arrangementClips: track.arrangementClips?.filter(
                (item) => item.id !== clipId,
              ),
            }
          : track,
      );
      scheduler.setTracks(tracks);
      set((state) => ({
        tracks,
        selectedClipId:
          state.selectedClipId === clipId ? null : state.selectedClipId,
        isDirty: true,
      }));
    },
    markSaved: () => set({ isDirty: false, isSaving: false }),
    setSaving: (isSaving) => set({ isSaving }),
    unlockAudio: () => {
      scheduler.unlock();
    },

    togglePlay: () => {
      const { isPlaying, isPreparingPlayback, tracks, bpm, loopBars } = get();
      if (isPreparingPlayback) {
        playbackRequestId++;
        scheduler.stop();
        liveBeat = 0;
        for (const listener of playheadListeners) listener(0);
        set({
          isPlaying: false,
          isRecording: false,
          isPreparingPlayback: false,
          sampleLoadProgress: null,
          currentBeat: 0,
        });
        return;
      }
      if (isPlaying) {
        playbackRequestId++;
        scheduler.stop();
        liveBeat = 0;
        for (const listener of playheadListeners) listener(0);
        set({
          isPlaying: false,
          isRecording: false,
          isPreparingPlayback: false,
          sampleLoadProgress: null,
          currentBeat: 0,
        });
        return;
      }

      // Unlock the audio clock inside the click/keypress gesture, before the
      // async sample preload yields and loses browser audio activation.
      scheduler.unlock();
      scheduler.setTracks(get().tracks);
      scheduler.updateConfig({ bpm, loopBars });
      if (getMissingTrackSampleIds(tracks).length === 0) {
        scheduler.start(liveBeat);
        set({
          isPlaying: true,
          isPreparingPlayback: false,
          sampleLoadProgress: null,
          sampleLoadWarning: null,
        });
        return;
      }

      const requestId = ++playbackRequestId;
      set({
        sampleLoadWarning: null,
        isPreparingPlayback: true,
        sampleLoadProgress: { loaded: 0, total: 0 },
      });
      void preloadTrackSamples(tracks, (progress) => {
        if (requestId === playbackRequestId) {
          set({ sampleLoadProgress: progress });
        }
      }).then((result) => {
        if (requestId !== playbackRequestId) return;
        if (!result.ok) {
          set({
            isPlaying: false,
            isPreparingPlayback: false,
            sampleLoadProgress: null,
            sampleLoadWarning: `Playback stopped. Missing samples: ${result.missing.map((item) => item.sampleId).join(', ')}.`,
          });
          return;
        }
        scheduler.unlock();
        scheduler.setTracks(get().tracks);
        scheduler.updateConfig({ bpm: get().bpm, loopBars: get().loopBars });
        scheduler.start(liveBeat);
        set({
          isPlaying: true,
          isPreparingPlayback: false,
          sampleLoadProgress: null,
          sampleLoadWarning: null,
        });
      });
    },

    toggleRecord: () => {
      const { isRecording, isPlaying, tracks, bpm, loopBars } = get();
      scheduler.unlock();
      if (isRecording) {
        playbackRequestId++;
        set({
          isRecording: false,
          isPreparingPlayback: false,
          sampleLoadProgress: null,
        });
        return;
      }

      scheduler.setTracks(tracks);
      scheduler.updateConfig({ bpm, loopBars });
      if (!isPlaying) {
        if (getMissingTrackSampleIds(tracks).length === 0) {
          scheduler.start(liveBeat);
          set({
            isPlaying: true,
            isRecording: true,
            isPreparingPlayback: false,
            sampleLoadProgress: null,
            sampleLoadWarning: null,
          });
          return;
        }
        const requestId = ++playbackRequestId;
        set({
          sampleLoadWarning: null,
          isRecording: true,
          isPreparingPlayback: true,
          sampleLoadProgress: { loaded: 0, total: 0 },
        });
        void preloadTrackSamples(tracks, (progress) => {
          if (requestId === playbackRequestId) {
            set({ sampleLoadProgress: progress });
          }
        }).then((result) => {
          if (requestId !== playbackRequestId) return;
          if (!result.ok) {
            set({
              isPlaying: false,
              isRecording: false,
              isPreparingPlayback: false,
              sampleLoadProgress: null,
              sampleLoadWarning: `Recording stopped. Missing samples: ${result.missing.map((item) => item.sampleId).join(', ')}.`,
            });
            return;
          }
          scheduler.unlock();
          scheduler.setTracks(get().tracks);
          scheduler.updateConfig({ bpm: get().bpm, loopBars: get().loopBars });
          scheduler.start(liveBeat);
          set({
            isPlaying: true,
            isRecording: true,
            isPreparingPlayback: false,
            sampleLoadProgress: null,
            sampleLoadWarning: null,
          });
        });
        return;
      }
      set({ isPlaying: true, isRecording: true });
    },

    seekToBeat: (beat) => {
      const clamped = Math.max(
        0,
        Math.min(scheduler.getPlaybackLengthBeats() - 0.25, beat),
      );
      liveBeat = clamped;
      for (const listener of playheadListeners) listener(clamped);
      set({ currentBeat: Math.floor(clamped) });
      if (get().isPlaying) {
        scheduler.stop();
        scheduler.start(clamped);
      }
    },

    stop: () => {
      playbackRequestId++;
      scheduler.stop();
      liveBeat = 0;
      for (const listener of playheadListeners) listener(0);
      set({
        isPlaying: false,
        isRecording: false,
        isPreparingPlayback: false,
        sampleLoadProgress: null,
        currentBeat: 0,
      });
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

    setScaleLocked: (isScaleLocked) => set({ isScaleLocked }),

    setInKeyMode: (isInKeyMode) => set({ isInKeyMode }),

    setTrackScaleOverride: (trackId, override) => {
      const track = get().tracks.find((item) => item.id === trackId);
      if (!track) return;
      if (override) {
        if (!(STUDIO_MUSICAL_KEYS as readonly string[]).includes(override.musicalKey)) {
          return;
        }
        if (!STUDIO_SCALE_OPTIONS.some((option) => option.value === override.scale)) {
          return;
        }
      }
      const current = track.scaleOverride;
      if (
        (current?.musicalKey ?? null) === (override?.musicalKey ?? null) &&
        (current?.scale ?? null) === (override?.scale ?? null)
      ) {
        return;
      }
      recordEdit();
      const tracks = get().tracks.map((item) =>
        item.id === trackId
          ? { ...item, scaleOverride: override ?? undefined }
          : item,
      );
      set({ tracks, isDirty: true });
    },

    snapActiveTrackNotesToScale: () => {
      const state = get();
      const selected = state.tracks.find(
        (item) => item.id === state.selectedTrackId,
      );
      const track =
        selected && selected.role !== 'drums'
          ? selected
          : getCaptureTargetTrack(state.tracks, state.selectedTrackId) ??
            state.tracks[0];
      if (!track || track.role === 'drums') return 0;
      const resolved = resolveTrackScale(track, state.musicalKey, state.scale);
      const root = pitchClassFromName(resolved.musicalKey);
      const clip = getActiveClipForTrack(track, state.selectedClipId);
      const notes = clip
        ? getArrangementClipPatternNotes(track.notes, clip)
        : track.notes;
      let changed = 0;
      const snapped = notes.map((note) => {
        const pitch = snapToNearestScaleNote(note.pitch, root, resolved.scale);
        if (pitch === note.pitch) return note;
        changed++;
        return { ...note, pitch };
      });
      if (changed === 0) return 0;
      if (clip) {
        get().replaceArrangementClipNotes(track.id, clip.id, snapped);
      } else {
        get().replaceTrackNotes(track.id, snapped);
      }
      return changed;
    },

    setCaptureQuantize: (captureQuantize) => set({ captureQuantize }),

    appendNotesToTrack: (trackId, incoming) => {
      if (incoming.length === 0) return;
      const state = get();
      const track = state.tracks.find((item) => item.id === trackId);
      if (!track) return;
      const clip = getActiveClipForTrack(track, state.selectedClipId);
      if (clip) {
        const existing = getArrangementClipPatternNotes(track.notes, clip);
        const combined = [...existing];
        for (const note of incoming) {
          if (
            combined.some(
              (candidate) =>
                candidate.pitch === note.pitch &&
                Math.abs(candidate.startBeat - note.startBeat) < 0.05,
            )
          ) {
            continue;
          }
          combined.push(note);
        }
        combined.sort((a, b) => a.startBeat - b.startBeat);
        get().replaceArrangementClipNotes(trackId, clip.id, combined);
        return;
      }
      const combined = [...track.notes];
      for (const note of incoming) {
        if (
          combined.some(
            (candidate) =>
              candidate.pitch === note.pitch &&
              Math.abs(candidate.startBeat - note.startBeat) < 0.05,
          )
        ) {
          continue;
        }
        combined.push(note);
      }
      combined.sort((a, b) => a.startBeat - b.startBeat);
      get().replaceTrackNotes(trackId, combined);
    },

    liveNoteOn: (midiNote, velocity = 112) => {
      const state = get();
      if (activeLiveNoteMap.has(midiNote)) {
        get().liveNoteOff(midiNote);
      }
      const target = getCaptureTargetTrack(state.tracks, state.selectedTrackId);
      if (!target) return;
      const now = performance.now();
      const bpm = state.bpm;
      if (captureOriginMs === null) {
        captureOriginMs = now;
        captureOriginBeat = state.isPlaying ? getLiveBeat() : 0;
      }
      const elapsedBeats = ((now - captureOriginMs) / 1000) * (bpm / 60);
      const startBeat = captureOriginBeat + elapsedBeats;
      const clip = getActiveClipForTrack(target, state.selectedClipId);
      const clipLength = clip?.lengthBeats ?? state.loopBars * 4;
      const liveStart = state.isPlaying ? getLiveBeat() : elapsedBeats;
      const localStartBeat = wrapBeat(liveStart - (clip?.startBeat ?? 0), clipLength);
      const id = `live-${++liveNoteCounter}`;
      activeLiveNoteMap.set(midiNote, {
        id,
        midiNote,
        velocity,
        startedAtMs: now,
        startBeat,
        localStartBeat,
        targetTrackId: target.id,
      });
      set({
        captureOriginTimeMs: captureOriginMs,
        activeLiveNotes: Array.from(activeLiveNoteMap.values()).map((note) => ({
          id: note.id,
          midiNote: note.midiNote,
          velocity: note.velocity,
          startBeat: note.startBeat - captureOriginBeat,
        })),
      });
      get().auditionPad(target.id, midiNote, velocity);
    },

    liveNoteOff: (midiNote) => {
      const active = activeLiveNoteMap.get(midiNote);
      if (!active) return;
      activeLiveNoteMap.delete(midiNote);
      const now = performance.now();
      const state = get();
      const elapsedBeats = ((now - active.startedAtMs) / 1000) * (state.bpm / 60);
      const durationBeats = Math.max(0.0625, elapsedBeats);
      let committed = false;
      if (state.isRecording) {
        const target = state.tracks.find(
          (track) => track.id === active.targetTrackId,
        );
        if (target) {
          const clip = getActiveClipForTrack(target, state.selectedClipId);
          const clipLength = clip?.lengthBeats ?? state.loopBars * 4;
          const [previewNote] = capturedNotesToPreviewNotes(
            [
              {
                midiNote,
                startBeat: active.localStartBeat,
                durationBeats,
                velocity: active.velocity,
              },
            ],
            {
              quantize: state.captureQuantize,
              gridBeats: 0.25,
              clipLengthBeats: clipLength,
            },
          );
          if (previewNote) {
            get().appendNotesToTrack(target.id, [previewNote]);
            committed = true;
          }
        }
      }
      set((current) => ({
        activeLiveNotes: Array.from(activeLiveNoteMap.values()).map((note) => ({
          id: note.id,
          midiNote: note.midiNote,
          velocity: note.velocity,
          startBeat: note.startBeat - captureOriginBeat,
        })),
        captureNotes: [
          ...current.captureNotes,
          {
            id: active.id,
            midiNote,
            startBeat: active.startBeat - captureOriginBeat,
            durationBeats,
            velocity: active.velocity,
            committed,
          },
        ],
      }));
    },

    clearCaptureNotes: () => {
      resetLiveCapture();
      set({
        captureNotes: [],
        activeLiveNotes: [],
        captureOriginTimeMs: null,
      });
    },

    commitCapturedNotes: () => {
      const state = get();
      const pending = state.captureNotes.filter((note) => !note.committed);
      if (pending.length === 0) return 0;
      const target = getCaptureTargetTrack(state.tracks, state.selectedTrackId);
      if (!target) return 0;
      const clip = getActiveClipForTrack(target, state.selectedClipId);
      const clipLength = clip?.lengthBeats ?? state.loopBars * 4;
      const previewNotes = capturedNotesToPreviewNotes(
        pending.map((note) => ({
          midiNote: note.midiNote,
          startBeat: note.startBeat,
          durationBeats: note.durationBeats,
          velocity: note.velocity,
        })),
        {
          quantize: state.captureQuantize,
          gridBeats: 0.25,
          clipLengthBeats: clipLength,
        },
      );
      get().appendNotesToTrack(target.id, previewNotes);
      set((current) => ({
        captureNotes: current.captureNotes.map((note) =>
          note.committed ? note : { ...note, committed: true },
        ),
      }));
      return previewNotes.length;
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

    setMasterVolume: (masterVolume) => {
      scheduler.setMasterVolume(masterVolume);
      set({ masterVolume });
    },

    selectTrack: (selectedTrackId) =>
      set((state) => {
        const selectedTrack = get().tracks.find(
          (track) => track.id === selectedTrackId,
        );
        return {
          selectedTrackId,
          selectedClipId:
            state.selectedTrackId === selectedTrackId
              ? state.selectedClipId
              : selectedTrack?.arrangementClips?.[0]?.id ?? null,
          isInKeyMode:
            state.isInKeyMode && selectedTrack?.role !== 'drums',
        };
      }),

    selectDrumPad: (trackId, midiNote) => {
      if (get().selectedDrumPadByTrack[trackId] === midiNote) return;
      set((state) => ({
        selectedDrumPadByTrack: {
          ...state.selectedDrumPadByTrack,
          [trackId]: midiNote,
        },
      }));
    },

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

    setTrackSend: (trackId, bus, level) => {
      const track = get().tracks.find((item) => item.id === trackId);
      if (!track) return;
      const clamped = Math.max(0, Math.min(1, level));
      const current = normalizeTrackSends(track.sends);
      if (current[bus] === clamped) return;
      recordEdit();
      const tracks = get().tracks.map((item) =>
        item.id === trackId
          ? {
              ...item,
              sends: { ...normalizeTrackSends(item.sends), [bus]: clamped },
            }
          : item,
      );
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },

    updateSendBus: (busId, patch) => {
      const current = get().sendBuses[busId];
      const nextBus = {
        ...current,
        ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
        ...(patch.level !== undefined
          ? { level: Math.max(0, Math.min(1.5, patch.level)) }
          : {}),
        ...(patch.pan !== undefined
          ? { pan: Math.max(-1, Math.min(1, patch.pan)) }
          : {}),
      };
      if (JSON.stringify(nextBus) === JSON.stringify(current)) return;
      recordEdit();
      const sendBuses = normalizeSendBuses({
        ...get().sendBuses,
        [busId]: nextBus,
      });
      scheduler.setSendBuses(sendBuses);
      set({ sendBuses, isDirty: true });
    },

    updateSendBusEffect: (busId, patch) => {
      const current = get().sendBuses[busId];
      const nextBus = {
        ...current,
        effect: { ...current.effect, ...patch },
      };
      if (JSON.stringify(nextBus) === JSON.stringify(current)) return;
      recordEdit();
      const sendBuses = normalizeSendBuses({
        ...get().sendBuses,
        [busId]: nextBus,
      });
      scheduler.setSendBuses(sendBuses);
      set({ sendBuses, isDirty: true });
    },

    replaceSendBus: (busId, config) => {
      const current = get().sendBuses[busId];
      if (JSON.stringify(config) === JSON.stringify(current)) return;
      recordEdit();
      const sendBuses = normalizeSendBuses({
        ...get().sendBuses,
        [busId]: config,
      });
      scheduler.setSendBuses(sendBuses);
      set({ sendBuses, isDirty: true });
    },

    updateTrackMacros: (trackId, macros) => {
      const activeTrack = get().tracks.find((track) => track.id === trackId);
      if (
        !activeTrack ||
        (!activeTrack.synthPatch && !activeTrack.drumKit && !activeTrack.samplerPatch)
      ) {
        return;
      }
      const currentMacros =
        activeTrack.synthPatch?.macros ??
        activeTrack.drumKit?.macros ??
        activeTrack.samplerPatch?.macros;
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
        if (t.samplerPatch) {
          return {
            ...t,
            samplerPatch: {
              ...t.samplerPatch,
              macros: { ...t.samplerPatch.macros, ...macros },
            },
          };
        }
        return t;
      });
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },

    updateTrackSynthPatch: (trackId, patch) => {
      const activeTrack = get().tracks.find((track) => track.id === trackId);
      if (!activeTrack?.synthPatch) return;
      const current = normalizeSynthPatch(activeTrack.synthPatch);
      const next: SynthPatch = normalizeSynthPatch({
        ...current,
        ...(patch.oscillators ? { oscillators: patch.oscillators } : {}),
        ...(patch.sub ? { sub: { ...current.sub, ...patch.sub } } : {}),
        ...(patch.noise ? { noise: { ...current.noise, ...patch.noise } } : {}),
        ...(patch.sampleLayer
          ? {
              sampleLayer: {
                ...(current.sampleLayer ?? {}),
                ...patch.sampleLayer,
              },
            }
          : {}),
        ...(patch.filters ? { filters: patch.filters } : {}),
        ...(patch.filterRouting ? { filterRouting: patch.filterRouting } : {}),
        ...(patch.envelope
          ? { envelope: { ...current.envelope, ...patch.envelope } }
          : {}),
        ...(patch.modEnvelope
          ? { modEnvelope: { ...current.modEnvelope, ...patch.modEnvelope } }
          : {}),
        ...(patch.lfos ? { lfos: patch.lfos } : {}),
        ...(patch.modMatrix ? { modMatrix: patch.modMatrix } : {}),
        ...(patch.voice ? { voice: { ...current.voice, ...patch.voice } } : {}),
        ...(patch.fx ? { fx: patch.fx } : {}),
      });
      if (JSON.stringify(next) === JSON.stringify(current)) return;

      recordEdit();
      const tracks = get().tracks.map((t) =>
        t.id === trackId ? { ...t, synthPatch: next } : t,
      );
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
      if (
        next.sampleLayer?.enabled &&
        next.sampleLayer.sampleId !== current.sampleLayer?.sampleId
      ) {
        void ensureSoundPatchLoaded({ synthPatch: next }).then((result) => {
          if (!result.ok) {
            set({
              sampleLoadWarning: `Could not load samples: ${result.missing
                .map((item) => item.sampleId)
                .join(', ')}. The sample layer may be silent.`,
            });
          }
        });
      }
    },

    updateTrackSamplerPatch: (trackId, patch) => {
      const activeTrack = get().tracks.find((t) => t.id === trackId);
      if (!activeTrack?.samplerPatch) return;
      const current = activeTrack.samplerPatch;
      const next: SamplerPatch = {
        ...current,
        ...(patch.rootNote !== undefined ? { rootNote: patch.rootNote } : {}),
        ...(patch.keyTrack !== undefined ? { keyTrack: patch.keyTrack } : {}),
        ...(patch.gain !== undefined ? { gain: patch.gain } : {}),
        ...(patch.pan !== undefined ? { pan: patch.pan } : {}),
        ...(patch.startSec !== undefined ? { startSec: patch.startSec } : {}),
        ...(patch.loop
          ? {
              loop: {
                enabled: false,
                startSec: 0,
                ...current.loop,
                ...patch.loop,
              },
            }
          : {}),
        ...(patch.filter
          ? { filter: { ...current.filter, ...patch.filter } }
          : {}),
        ...(patch.envelope
          ? { envelope: { ...current.envelope, ...patch.envelope } }
          : {}),
        ...(current.zones && current.zones.length > 0
          ? {
              zones: current.zones.map((zone) => ({
                ...zone,
                ...(patch.rootNote !== undefined ? { rootNote: patch.rootNote } : {}),
                ...(patch.keyTrack !== undefined ? { keyTrack: patch.keyTrack } : {}),
                ...(patch.gain !== undefined ? { gain: patch.gain } : {}),
                ...(patch.pan !== undefined ? { pan: patch.pan } : {}),
                ...(patch.startSec !== undefined ? { startSec: patch.startSec } : {}),
                ...(patch.loop
                  ? {
                      loop: {
                        ...(zone.loop ?? { enabled: false, startSec: 0 }),
                        ...patch.loop,
                      },
                    }
                  : {}),
              })),
            }
          : {}),
      };
      if (JSON.stringify(next) === JSON.stringify(current)) return;

      recordEdit();
      const tracks = get().tracks.map((t) =>
        t.id === trackId ? { ...t, samplerPatch: next } : t,
      );
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },

    replaceTrackSamplerPatch: (trackId, samplerPatch) => {
      const activeTrack = get().tracks.find((track) => track.id === trackId);
      if (!activeTrack) return;
      const normalized = normalizeSamplerPatch(samplerPatch);
      if (JSON.stringify(normalized) === JSON.stringify(activeTrack.samplerPatch)) {
        return;
      }
      recordEdit();
      const tracks = get().tracks.map((track) =>
        track.id === trackId ? { ...track, samplerPatch: normalized } : track,
      );
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
      void ensureSoundPatchLoaded({ samplerPatch: normalized }).then((result) => {
        if (!result.ok) {
          set({
            sampleLoadWarning: `Could not load samples: ${result.missing
              .map((item) => item.sampleId)
              .join(', ')}. Some zones may be silent.`,
          });
        }
      });
    },

    updateTrackSamplerZone: (trackId, zoneId, patch) => {
      const activeTrack = get().tracks.find((track) => track.id === trackId);
      const current = activeTrack?.samplerPatch;
      if (!activeTrack || !current) return;
      const zones = resolveSamplerZones(current);
      const zone = zones.find((item) => item.id === zoneId);
      if (!zone) return;
      const nextZones = zones.map((item) => {
        if (item.id !== zoneId) return item;
        const existingLoop = item.loop ?? { enabled: false, startSec: 0 };
        return {
          ...item,
          ...patch,
          ...(patch.keyRange
            ? { keyRange: { ...item.keyRange, ...patch.keyRange } }
            : {}),
          ...(patch.velocityRange
            ? { velocityRange: { ...item.velocityRange, ...patch.velocityRange } }
            : {}),
          ...(patch.loop
            ? { loop: { ...existingLoop, ...patch.loop } }
            : {}),
        };
      });
      if (JSON.stringify(nextZones) === JSON.stringify(current.zones)) return;
      recordEdit();
      const tracks = get().tracks.map((track) =>
        track.id === trackId
          ? {
              ...track,
              samplerPatch: { ...current, zones: nextZones },
            }
          : track,
      );
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },

    addTrackSamplerZone: (trackId, seed = {}, insertAt) => {
      const activeTrack = get().tracks.find((track) => track.id === trackId);
      const current = activeTrack?.samplerPatch;
      if (!activeTrack || !current) return null;
      const zones = resolveSamplerZones(current);
      if (zones.length >= 128) return null;
      const lastZone = zones[zones.length - 1];
      const id = `zone-${crypto.randomUUID()}`;
      const newZone: SamplerZone = {
        id,
        sampleId: seed.sampleId ?? lastZone?.sampleId ?? current.sampleId,
        rootNote: seed.rootNote ?? lastZone?.rootNote ?? 60,
        keyTrack: seed.keyTrack ?? lastZone?.keyTrack ?? current.keyTrack,
        keyRange: seed.keyRange ?? { low: 60, high: 71 },
        velocityRange: seed.velocityRange ?? { low: 1, high: 127 },
        gain: seed.gain ?? 1,
        pan: seed.pan ?? 0,
        tuneSemitones: seed.tuneSemitones ?? 0,
        startSec: seed.startSec ?? 0,
        ...(seed.endSec !== undefined ? { endSec: seed.endSec } : {}),
        ...(seed.loop ? { loop: { ...seed.loop } } : {}),
      };
      const nextZones: SamplerZone[] = [...zones];
      const index =
        insertAt === undefined
          ? nextZones.length
          : Math.max(0, Math.min(nextZones.length, insertAt));
      nextZones.splice(index, 0, newZone);
      recordEdit();
      const nextPatch: SamplerPatch = { ...current, zones: nextZones };
      const tracks = get().tracks.map((track) =>
        track.id === trackId ? { ...track, samplerPatch: nextPatch } : track,
      );
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
      if (newZone.sampleId && !getSampleBuffer(newZone.sampleId)) {
        void ensureSoundPatchLoaded({ samplerPatch: nextPatch }).then((result) => {
          if (!result.ok) {
            set({
              sampleLoadWarning: `Could not load samples: ${result.missing
                .map((item) => item.sampleId)
                .join(', ')}. This zone may be silent.`,
            });
          }
        });
      }
      return id;
    },

    duplicateTrackSamplerZone: (trackId, zoneId) => {
      const activeTrack = get().tracks.find((track) => track.id === trackId);
      const current = activeTrack?.samplerPatch;
      if (!activeTrack || !current) return null;
      const zones = resolveSamplerZones(current);
      if (zones.length >= 128) return null;
      const zoneIndex = zones.findIndex((zone) => zone.id === zoneId);
      if (zoneIndex < 0) return null;
      const source = zones[zoneIndex]!;
      const id = `zone-${crypto.randomUUID()}`;
      const duplicate: SamplerZone = {
        ...structuredClone(source),
        id,
      };
      const nextZones: SamplerZone[] = [...zones];
      // Insert before the source so the fresh copy takes priority while editing.
      nextZones.splice(zoneIndex, 0, duplicate);
      recordEdit();
      const nextPatch: SamplerPatch = { ...current, zones: nextZones };
      const tracks = get().tracks.map((track) =>
        track.id === trackId ? { ...track, samplerPatch: nextPatch } : track,
      );
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
      return id;
    },

    removeTrackSamplerZone: (trackId, zoneId) => {
      const activeTrack = get().tracks.find((track) => track.id === trackId);
      const current = activeTrack?.samplerPatch;
      if (!activeTrack || !current) return;
      const zones = resolveSamplerZones(current);
      if (zones.length <= 1 || !zones.some((zone) => zone.id === zoneId)) {
        return;
      }
      const nextZones = zones.filter((zone) => zone.id !== zoneId);
      recordEdit();
      const nextPatch: SamplerPatch = { ...current, zones: nextZones };
      const tracks = get().tracks.map((track) =>
        track.id === trackId ? { ...track, samplerPatch: nextPatch } : track,
      );
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },

    updateTrackDrumPad: (trackId, padIndex, patch) => {
      const activeTrack = get().tracks.find((track) => track.id === trackId);
      if (!activeTrack?.drumKit) return;
      const currentPad = activeTrack.drumKit.pads[padIndex];
      if (!currentPad) return;
      const nextKit = normalizeDrumKitPatch({
        ...activeTrack.drumKit,
        pads: activeTrack.drumKit.pads.map((pad, index) =>
          index === padIndex
            ? {
                ...pad,
                ...patch,
                source: patch.source ?? pad.source,
              }
            : pad,
        ),
      });
      const nextPad = nextKit.pads[padIndex];
      if (!nextPad || JSON.stringify(nextPad) === JSON.stringify(currentPad)) {
        return;
      }

      recordEdit();
      const tracks = get().tracks.map((t) => {
        if (t.id !== trackId || !t.drumKit) return t;
        return {
          ...t,
          drumKit: nextKit,
        };
      });
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });

      if (
        nextPad.source.kind === 'sample' &&
        !getSampleBuffer(nextPad.source.sampleId)
      ) {
        void ensureSoundPatchLoaded({
          drumKit: { ...nextKit, pads: [nextPad] },
        }).then((result) => {
          set({
            sampleLoadWarning: result.ok
              ? null
              : `Could not load sample: ${result.missing.map((item) => item.sampleId).join(', ')}. This pad may be silent.`,
          });
        });
      }
    },

    updateTrackDrumBus: (trackId, patch) => {
      const activeTrack = get().tracks.find((track) => track.id === trackId);
      if (!activeTrack?.drumKit) return;
      const nextKit = normalizeDrumKitPatch({
        ...activeTrack.drumKit,
        bus: { ...activeTrack.drumKit.bus, ...patch },
      });
      if (JSON.stringify(nextKit.bus) === JSON.stringify(activeTrack.drumKit.bus)) {
        return;
      }

      recordEdit();
      const tracks = get().tracks.map((t) => {
        if (t.id !== trackId || !t.drumKit) return t;
        return {
          ...t,
          drumKit: nextKit,
        };
      });
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },

    patchSynthPreset: (trackId, synthPatch) => {
      const normalized = normalizeSynthPatch(synthPatch);
      recordEdit();
      const tracks = get().tracks.map((t) =>
        t.id === trackId ? { ...t, synthPatch: normalized } : t,
      );
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },

    saveTrackPatch: (trackId) => {
      const track = get().tracks.find((item) => item.id === trackId);
      if (!track) return null;
      if (!track.synthPatch && !track.samplerPatch && !track.drumKit) return null;
      const identity = resolveTrackSound(track);
      const engineId = identity.engineId;
      const customPatches = get().customPatches;
      const existing = customPatches.find(
        (item) =>
          item.id === identity.presetId && item.engineId === engineId,
      );
      if (!existing && customPatches.length >= 128) return null;
      const id = existing?.id ?? `custom-${crypto.randomUUID()}`;
      const baseName =
        existing?.name ??
        (identity.isCustom
          ? identity.presetName
          : `${identity.presetName} Custom`);
      const takenNames = new Set(
        customPatches
          .filter((item) => item.id !== id)
          .map((item) => item.name.toLowerCase()),
      );
      let name = baseName.slice(0, 64);
      if (takenNames.has(name.toLowerCase())) {
        let suffix = 2;
        while (takenNames.has(`${baseName} ${suffix}`.toLowerCase())) suffix += 1;
        name = `${baseName} ${suffix}`.slice(0, 64);
      }

      const stampedSynth = track.synthPatch
        ? {
            ...structuredClone(track.synthPatch),
            patchName: name,
            soundEngineId: engineId,
            presetId: id,
            soundVersion: SOUND_SYSTEM_VERSION,
          }
        : undefined;
      const stampedSampler = track.samplerPatch
        ? {
            ...structuredClone(track.samplerPatch),
            patchName: name,
            soundEngineId: engineId,
            presetId: id,
            soundVersion: SOUND_SYSTEM_VERSION,
          }
        : undefined;
      const stampedDrumKit = track.drumKit
        ? {
            ...structuredClone(track.drumKit),
            kitName: name,
            soundEngineId: engineId,
            presetId: id,
            soundVersion: SOUND_SYSTEM_VERSION,
          }
        : undefined;

      const customPatch: StudioPatch = {
        id,
        name,
        engineId,
        role: track.role,
        createdAt: existing?.createdAt ?? Date.now(),
        ...(stampedSynth ? { synthPatch: stampedSynth } : {}),
        ...(stampedSampler ? { samplerPatch: stampedSampler } : {}),
        ...(stampedDrumKit ? { drumKit: stampedDrumKit } : {}),
      };

      recordEdit();
      const nextCustomPatches = existing
        ? customPatches.map((item) => (item.id === id ? customPatch : item))
        : [...customPatches, customPatch];
      const tracks = get().tracks.map((item) => {
        if (item.id !== trackId) return item;
        return {
          ...item,
          ...(stampedSynth ? { synthPatch: stampedSynth } : {}),
          ...(stampedSampler ? { samplerPatch: stampedSampler } : {}),
          ...(stampedDrumKit ? { drumKit: stampedDrumKit } : {}),
        };
      });
      scheduler.setTracks(tracks);
      set({ tracks, customPatches: nextCustomPatches, isDirty: true });
      return id;
    },

    deleteCustomPatch: (patchId) => {
      const customPatches = get().customPatches;
      if (!customPatches.some((patch) => patch.id === patchId)) return;
      recordEdit();
      set({
        customPatches: customPatches.filter((patch) => patch.id !== patchId),
        isDirty: true,
      });
    },

    initTrackSound: (trackId) => {
      const track = get().tracks.find((item) => item.id === trackId);
      if (!track) return;
      const engineId = resolveTrackSound(track).engineId;
      const bundle = createInitSoundForEngine(engineId);
      get().applySoundPreset(trackId, bundle);
    },

    applySoundPreset: (trackId, sound) => {
      const target = get().tracks.find((track) => track.id === trackId);
      if (!target) return;
      if (
        target.role === 'drums'
          ? !(sound.drumKit ?? sound.samplerPatch)
          : !(sound.synthPatch ?? sound.samplerPatch)
      ) {
        return;
      }
      const nextDrumKit = sound.drumKit
        ? normalizeDrumKitPatch(sound.drumKit)
        : target.role === 'drums' && sound.samplerPatch
          ? normalizeDrumKitPatch(drumKitFromSamplerPatch(sound.samplerPatch))
          : undefined;
      const nextSynthPatch = sound.synthPatch
        ? normalizeSynthPatch(sound.synthPatch)
        : undefined;
      if (
        nextDrumKit ||
        sound.samplerPatch ||
        nextSynthPatch?.sampleLayer?.enabled
      ) {
        void ensureSoundPatchLoaded({
          synthPatch: nextSynthPatch,
          samplerPatch: sound.samplerPatch,
          drumKit: nextDrumKit,
        }).then((result) => {
          set({
            sampleLoadWarning: result.ok
              ? null
              : `Could not load samples: ${result.missing.map((item) => item.sampleId).join(', ')}. This sound may be silent.`,
          });
        });
      }

      recordEdit();
      const tracks = get().tracks.map((track) => {
        if (track.id !== trackId) return track;
        return target.role === 'drums'
          ? {
              ...track,
              drumKit: nextDrumKit,
              samplerPatch: nextDrumKit ? undefined : sound.samplerPatch,
              synthPatch: undefined,
            }
          : {
              ...track,
              synthPatch: nextSynthPatch,
              samplerPatch: sound.samplerPatch,
              drumKit: undefined,
            };
      });
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },

    previewSoundPreset: (trackId, sound, midiNote) => {
      scheduler.unlock();
      const track = get().tracks.find((item) => item.id === trackId);
      if (!track) return;
      if (
        track.role === 'drums'
          ? !(sound.drumKit ?? sound.samplerPatch)
          : !(sound.synthPatch ?? sound.samplerPatch)
      ) {
        return;
      }
      const nextDrumKit =
        track.role === 'drums'
          ? sound.drumKit
            ? normalizeDrumKitPatch(sound.drumKit)
            : sound.samplerPatch
              ? normalizeDrumKitPatch(drumKitFromSamplerPatch(sound.samplerPatch))
              : undefined
          : undefined;
      const previewTrack =
        track.role === 'drums'
          ? {
              ...track,
              ...sound,
              drumKit: nextDrumKit,
              samplerPatch: nextDrumKit ? undefined : sound.samplerPatch,
              synthPatch: undefined,
            }
          : {
              ...track,
              ...sound,
            };
      const sampleIds = getTrackSampleIds(previewTrack);
      if (sampleIds.some((id) => !getSampleBuffer(id))) {
        const requestId = ++previewRequestId;
        set({
          previewLoadingId: sound.id,
          sampleLoadWarning: null,
          sampleLoadProgress: { loaded: 0, total: 0 },
        });
        void ensureSoundPatchLoaded(previewTrack, (progress) => {
          if (requestId === previewRequestId) {
            set({ sampleLoadProgress: progress });
          }
        }).then((result) => {
          if (requestId !== previewRequestId) return;
          set({
            previewLoadingId: null,
            sampleLoadProgress: null,
            sampleLoadWarning: result.ok
              ? null
              : `Could not load samples: ${result.missing.map((item) => item.sampleId).join(', ')}. Preview was stopped.`,
          });
          if (result.ok) scheduler.auditionPad(previewTrack, midiNote, 108);
        });
        return;
      }
      scheduler.auditionPad(previewTrack, midiNote, 108);
    },

    addTrackEffect: (trackId, type) => {
      const track = get().tracks.find((item) => item.id === trackId);
      if (!track) return;
      recordEdit();
      const defaults = getEffectDefaults(type);
      const tracks = get().tracks.map((item) =>
        item.id === trackId
          ? { ...item, effects: [...(item.effects ?? []), defaults] }
          : item,
      );
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },

    updateTrackEffect: (trackId, index, patch) => {
      const track = get().tracks.find((item) => item.id === trackId);
      const current = track?.effects?.[index];
      if (!track || !current) return;
      const next = { ...current, ...patch };
      if (JSON.stringify(next) === JSON.stringify(current)) return;

      recordEdit();
      const tracks = get().tracks.map((item) => {
        if (item.id !== trackId || !item.effects) return item;
        return {
          ...item,
          effects: item.effects.map((effect, effectIndex) =>
            effectIndex === index ? next : effect,
          ),
        };
      });
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },

    removeTrackEffect: (trackId, index) => {
      const track = get().tracks.find((item) => item.id === trackId);
      if (!track?.effects?.[index]) return;
      recordEdit();
      const tracks = get().tracks.map((item) =>
        item.id === trackId
          ? {
              ...item,
              effects: item.effects?.filter((_, effectIndex) => effectIndex !== index),
            }
          : item,
      );
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },

    moveTrackEffect: (trackId, fromIndex, toIndex) => {
      const track = get().tracks.find((item) => item.id === trackId);
      const effects = track?.effects;
      if (!effects || fromIndex === toIndex) return;
      if (fromIndex < 0 || fromIndex >= effects.length) return;
      if (toIndex < 0 || toIndex >= effects.length) return;

      recordEdit();
      const reordered = [...effects];
      const [moved] = reordered.splice(fromIndex, 1);
      if (!moved) return;
      reordered.splice(toIndex, 0, moved);
      const tracks = get().tracks.map((item) =>
        item.id === trackId ? { ...item, effects: reordered } : item,
      );
      scheduler.setTracks(tracks);
      set({ tracks, isDirty: true });
    },

    replaceTrackNotes: (trackId, notes) => {
      const track = get().tracks.find((item) => item.id === trackId);
      if (!track || sameNotes(track.notes, notes)) return;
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
        const notes = [...kept, ...newNotes].sort((a, b) => a.startBeat - b.startBeat);
        return {
          ...t,
          notes,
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

    auditionPad: (trackId, midiNote, velocity = 108) => {
      scheduler.unlock();
      const track = get().tracks.find((t) => t.id === trackId);
      if (!track) return;
      const sampleIds = getTrackSampleIds(track);
      if (sampleIds.some((id) => !getSampleBuffer(id))) {
        void ensureSoundPatchLoaded(track).then((result) => {
          set({
            sampleLoadWarning: result.ok
              ? null
              : `Could not load samples: ${result.missing.map((item) => item.sampleId).join(', ')}. Playback may be silent.`,
          });
          const latest = get().tracks.find((t) => t.id === trackId);
          if (result.ok && latest) scheduler.auditionPad(latest, midiNote, velocity);
        });
        return;
      }
      scheduler.auditionPad(track, midiNote, velocity);
    },
    recordPadHit: (trackId, midiNote, velocity = 112, durationBeats = 0.25) => {
      const state = get();
      if (!state.isRecording) return;
      const track = state.tracks.find((item) => item.id === trackId);
      if (!track) return;

      const clip = track.arrangementClips?.find(
        (item) => item.id === state.selectedClipId,
      );
      const clipLength = clip?.lengthBeats ?? state.loopBars * 4;
      const timelineBeat = getLiveBeat();
      const localBeat = clip
        ? ((timelineBeat - clip.startBeat) % clipLength + clipLength) % clipLength
        : timelineBeat % clipLength;
      const quantizedBeat = (Math.round(localBeat * 4) / 4) % clipLength;
      const note: PreviewNote = {
        pitch: midiNote,
        startBeat: quantizedBeat,
        durationBeats,
        velocity,
      };

      if (clip) {
        const notes = getArrangementClipPatternNotes(track.notes, clip);
        if (
          notes.some(
            (existing) =>
              existing.pitch === midiNote &&
              Math.abs(existing.startBeat - quantizedBeat) < 0.05,
          )
        ) {
          return;
        }
        get().replaceArrangementClipNotes(
          trackId,
          clip.id,
          [...notes, note].sort((a, b) => a.startBeat - b.startBeat),
        );
        return;
      }

      if (
        track.notes.some(
          (existing) =>
            existing.pitch === midiNote &&
            Math.abs(existing.startBeat - quantizedBeat) < 0.05,
        )
      ) {
        return;
      }
      get().replaceTrackNotes(
        trackId,
        [...track.notes, note].sort((a, b) => a.startBeat - b.startBeat),
      );
    },
  };
});

scheduler.onContextStateChange((audioContextState) => {
  useStudioStore.setState({ audioContextState });
});

scheduler.onError((message) => {
  useStudioStore.setState({
    sampleLoadWarning: `Audio engine error — ${message}`,
  });
});
