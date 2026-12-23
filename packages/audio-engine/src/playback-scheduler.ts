import type { SendBuses } from '@velodeck/shared';
import type {
  PlayableTrack,
  SchedulerAudioContextState,
  TransportConfig,
} from './scheduler';

/**
 * Common live-playback scheduler contract shared by the AudioWorklet engine
 * and the legacy Web Audio scheduler. The Studio store only talks to this
 * surface, so the two engines can be swapped without changing UI state.
 */
export interface PlaybackScheduler {
  readonly engineKind?: 'worklet' | 'legacy';
  onContextStateChange(
    listener: (state: SchedulerAudioContextState) => void,
  ): () => void;
  onError(listener: (message: string) => void): () => void;
  setTracks(tracks: PlayableTrack[]): void;
  updateConfig(partial: Partial<TransportConfig>): void;
  setMasterVolume(volume: number): void;
  setSendBuses(buses: SendBuses): void;
  unlock(): void;
  start(startBeat?: number): void;
  stop(): void;
  auditionPad(track: PlayableTrack, midiNote: number, velocity?: number): void;
  getMasterLevels(): { left: number; right: number };
  getTrackLevel(trackId: string): number;
  getTrackEffectReduction(trackId: string, effectIndex: number): number;
  getPlaybackLengthBeats(): number;
}
