import type {
  DrumKitPatch,
  ResolvedSamplerZone,
  SamplerPatch,
  SendBuses,
  SynthPatch,
  TrackEffect,
  TrackRole,
  TrackSends,
} from '@velodeck/shared';

/** One pre-expanded note hit (rolls/ratchets already resolved). */
export interface SerializedWorkletHit {
  pitch: number;
  velocity: number;
  startBeat: number;
  durationBeats: number;
  pan?: number;
  tune?: number;
}

/**
 * Track payload sent to the AudioWorklet. It contains only plain data so it
 * can be structured-cloned across the audio thread boundary.
 */
export interface SerializedWorkletTrack {
  id: string;
  name: string;
  role: TrackRole;
  bars?: number;
  volume: number;
  muted: boolean;
  solo: boolean;
  hits: SerializedWorkletHit[];
  synthPatch?: SynthPatch;
  samplerPatch?: SamplerPatch;
  samplerZones?: ResolvedSamplerZone[];
  drumKit?: DrumKitPatch;
  effects?: TrackEffect[];
  sends?: TrackSends;
  /**
   * Signature of everything that changes the persistent track-bus FX chain.
   * Notes, volume and send levels can change without rebuilding FX state.
   */
  fxSignature: string;
}

export interface SerializedWavetable {
  id: string;
  mellow: number[];
  bright: number[];
}

export type WorkletInboundMessage =
  | {
      type: 'set-wavetables';
      wavetables: SerializedWavetable[];
    }
  | {
      type: 'set-master-volume';
      volume: number;
    }
  | {
      type: 'set-transport';
      bpm: number;
      loopBeats: number;
    }
  | {
      type: 'set-send-buses';
      buses: SendBuses;
    }
  | {
      type: 'set-tracks';
      tracks: SerializedWorkletTrack[];
    }
  | {
      type: 'load-sample';
      id: string;
      sampleRate: number;
      channels: Float32Array[];
      length: number;
    }
  | {
      type: 'start';
      startBeat: number;
    }
  | {
      type: 'stop';
    }
  | {
      type: 'audition';
      track: SerializedWorkletTrack;
      midiNote: number;
      velocity: number;
      durationSec?: number;
    };

export interface WorkletStatusTrackLevels {
  [trackId: string]: number;
}

export type WorkletOutboundMessage =
  | {
      type: 'status';
      playing: boolean;
      beat: number;
      master: { left: number; right: number };
      tracks: WorkletStatusTrackLevels;
      reductions: Record<string, Record<number, number>>;
      activeVoices: number;
      renderMsAvg?: number;
      renderMsMax?: number;
      missingSamples: string[];
      nanDetected: boolean;
    }
  | {
      type: 'error';
      message: string;
    };
