'use client';

import { create } from 'zustand';
import {
  DEMO_AMAPIANO_113BPM,
  type PreviewNote,
  type SandboxTrackPreset,
  type StudioGuideStep,
  type SynthMacros,
  type SynthPatch,
  type TargetDaw,
} from '@velodeck/shared';
import { TransportScheduler } from '@velodeck/audio-engine';

export interface StudioCheckpoint {
  id: string;
  label: string;
  createdAt: number;
  tracks: SandboxTrackPreset[];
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
  currentBeat: number;
  masterVolume: number;
  selectedTrackId: string;
  tracks: SandboxTrackPreset[];
  guideSteps: StudioGuideStep[];
  checkpoints: StudioCheckpoint[];

  togglePlay: () => void;
  stop: () => void;
  setBpm: (bpm: number) => void;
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

export const useStudioStore = create<StudioState>((set, get) => {
  scheduler.setTracks(DEMO_AMAPIANO_113BPM.tracks);
  scheduler.updateConfig({
    bpm: DEMO_AMAPIANO_113BPM.bpm,
    loopBars: 4,
    onBeat: (beat) => set({ currentBeat: beat }),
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
    currentBeat: 0,
    masterVolume: 0.85,
    selectedTrackId: DEMO_AMAPIANO_113BPM.tracks[0]!.id,
    tracks: DEMO_AMAPIANO_113BPM.tracks,
    guideSteps: DEMO_AMAPIANO_113BPM.guideSteps,
    checkpoints: [],

    togglePlay: () => {
      const { isPlaying, tracks, bpm, loopBars } = get();
      if (isPlaying) {
        scheduler.stop();
        set({ isPlaying: false, currentBeat: 0 });
      } else {
        scheduler.setTracks(tracks);
        scheduler.updateConfig({ bpm, loopBars });
        scheduler.start(0);
        set({ isPlaying: true });
      }
    },

    stop: () => {
      scheduler.stop();
      set({ isPlaying: false, currentBeat: 0 });
    },

    setBpm: (bpm) => {
      const clamped = Math.max(40, Math.min(240, bpm));
      scheduler.updateConfig({ bpm: clamped });
      set({ bpm: clamped });
    },

    setTargetDaw: (targetDaw) => set({ targetDaw }),

    setMasterVolume: (masterVolume) => {
      scheduler.setMasterVolume(masterVolume);
      set({ masterVolume });
    },

    selectTrack: (selectedTrackId) => set({ selectedTrackId }),

    toggleMute: (trackId) => {
      const tracks = get().tracks.map((t) =>
        t.id === trackId ? { ...t, muted: !t.muted } : t,
      );
      scheduler.setTracks(tracks);
      set({ tracks });
    },

    toggleSolo: (trackId) => {
      const tracks = get().tracks.map((t) =>
        t.id === trackId ? { ...t, solo: !t.solo } : t,
      );
      scheduler.setTracks(tracks);
      set({ tracks });
    },

    setTrackVolume: (trackId, volume) => {
      const tracks = get().tracks.map((t) =>
        t.id === trackId ? { ...t, volume } : t,
      );
      scheduler.setTracks(tracks);
      set({ tracks });
    },

    updateTrackMacros: (trackId, macros) => {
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
      set({ tracks });
    },

    patchSynthPreset: (trackId, synthPatch) => {
      const tracks = get().tracks.map((t) =>
        t.id === trackId ? { ...t, synthPatch } : t,
      );
      scheduler.setTracks(tracks);
      set({ tracks });
    },

    replaceTrackNotes: (trackId, notes) => {
      const tracks = get().tracks.map((t) =>
        t.id === trackId ? { ...t, notes } : t,
      );
      scheduler.setTracks(tracks);
      set({ tracks });
    },

    patchBarRange: (trackId, barStart, barEnd, newNotes, checkpointLabel) => {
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
      set((s) => ({ tracks, checkpoints: [...s.checkpoints, checkpoint] }));
    },

    restoreCheckpoint: (checkpointId) => {
      const found = get().checkpoints.find((c) => c.id === checkpointId);
      if (!found) return;
      const restored = structuredClone(found.tracks);
      scheduler.setTracks(restored);
      set({ tracks: restored });
    },

    toggleGuideStep: (stepId) => {
      set((s) => ({
        guideSteps: s.guideSteps.map((st) =>
          st.id === stepId ? { ...st, completed: !st.completed } : st,
        ),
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
