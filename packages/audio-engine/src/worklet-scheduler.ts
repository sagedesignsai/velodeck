import {
  createDefaultSendBuses,
  getNoteHitOffsets,
  getTrackSampleIds,
  resolveSamplerZones,
  SYNTH_WAVETABLES,
  type SendBuses,
} from '@velodeck/shared';
import { expandArrangementNotes } from './midi-export';
import type { PlaybackScheduler } from './playback-scheduler';
import { getSampleBuffer } from './sample-buffer-store';
import {
  TransportScheduler,
  type PlayableTrack,
  type SchedulerAudioContextState,
  type TransportConfig,
} from './scheduler';
import { prepareSynthNotes } from './synth-notes';
import type {
  SerializedWorkletHit,
  SerializedWorkletTrack,
  WorkletInboundMessage,
  WorkletOutboundMessage,
} from './worklet-protocol';

const WORKLET_MODULE_URL = '/worklets/velodeck-engine.js';
const PREVIEW_TRACK_ID = '__preview__';

function serializeTrack(track: PlayableTrack): SerializedWorkletTrack {
  const expanded = expandArrangementNotes(track.notes, track.arrangementClips);
  const prepared = track.synthPatch
    ? prepareSynthNotes(expanded, track.synthPatch.voice)
    : expanded;
  const hits: SerializedWorkletHit[] = [];
  for (const note of prepared) {
    const offsets = getNoteHitOffsets(note);
    const span = Math.max(note.durationBeats, 1e-4);
    for (let hit = 0; hit < offsets.length; hit++) {
      const offsetBeat = offsets[hit]!;
      const nextBeat = offsets[hit + 1] ?? span;
      const durationBeats = Math.max(
        0.0001,
        Math.min(note.durationBeats, nextBeat - offsetBeat),
      );
      hits.push({
        pitch: note.pitch,
        velocity: note.velocity,
        startBeat: note.startBeat + offsetBeat,
        durationBeats,
        ...(note.pan !== undefined ? { pan: note.pan } : {}),
        ...(note.tune !== undefined ? { tune: note.tune } : {}),
      });
    }
  }
  hits.sort(
    (left, right) =>
      left.startBeat - right.startBeat || left.pitch - right.pitch,
  );

  const patch = track.synthPatch ?? track.samplerPatch;
  const space =
    track.role === 'drums'
      ? 0
      : Math.max(0, Math.min(1, patch?.macros.space ?? 0));
  const fxSignature = JSON.stringify({
    role: track.role,
    effects: track.effects ?? [],
    patchFx: track.role === 'drums' ? [] : patch?.fx ?? [],
    space,
    drumKit:
      track.role === 'drums' && track.drumKit
        ? { bus: track.drumKit.bus, macros: track.drumKit.macros }
        : null,
  });

  return {
    id: track.id,
    name: track.name ?? track.id,
    role: track.role,
    ...(track.bars !== undefined ? { bars: track.bars } : {}),
    volume: track.volume,
    muted: track.muted,
    solo: track.solo,
    hits,
    ...(track.synthPatch ? { synthPatch: track.synthPatch } : {}),
    ...(track.samplerPatch ? { samplerPatch: track.samplerPatch } : {}),
    ...(track.samplerPatch
      ? { samplerZones: resolveSamplerZones(track.samplerPatch) }
      : {}),
    ...(track.drumKit ? { drumKit: track.drumKit } : {}),
    ...(track.effects ? { effects: track.effects } : {}),
    ...(track.sends ? { sends: track.sends } : {}),
    fxSignature,
  };
}

/**
 * AudioWorklet playback engine adapter. Implements the same surface as the
 * legacy TransportScheduler while keeping transport scheduling, voice
 * allocation and mixing entirely on the audio render thread. If AudioWorklet
 * initialization or execution fails, it transparently falls back to the
 * existing Web Audio scheduler without losing project state.
 */
export class WorkletTransportScheduler implements PlaybackScheduler {
  public readonly engineKind = 'worklet' as const;

  private ctx: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private initPromise: Promise<void> | null = null;
  private workletReady = false;
  private fallback: TransportScheduler | null = null;

  private tracks: PlayableTrack[] = [];
  private config: TransportConfig = { bpm: 113, loopBars: 4 };
  private sendBuses: SendBuses = createDefaultSendBuses();
  private masterVolume = 0.85;
  private arrangementBars = 1;
  private playbackBars = 4;

  private isPlayingRequested = false;
  private lastRequestedStartBeat = 0;
  private startGeneration = 0;
  private pendingStartCleanup: (() => void) | null = null;
  private rafId: number | null = null;
  private currentBeat = 0;

  private masterLevels = { left: 0, right: 0 };
  private trackLevels = new Map<string, number>();
  private trackReductions = new Map<string, Map<number, number>>();
  private sentSamples = new Map<string, AudioBuffer>();
  private wavetablesSent = false;
  private reportedMissingSamples = new Set<string>();
  private reportedNan = false;
  private workletStats: {
    activeVoices: number;
    renderMsAvg: number;
    renderMsMax: number;
    playing?: boolean;
    beat?: number;
  } = {
    activeVoices: 0,
    renderMsAvg: 0,
    renderMsMax: 0,
  };

  private contextStateListeners = new Set<
    (state: SchedulerAudioContextState) => void
  >();
  private errorListeners = new Set<(message: string) => void>();

  constructor(
    private readonly createContext: () => AudioContext = () =>
      new AudioContext({ latencyHint: 'interactive' }),
  ) {}

  public onContextStateChange(
    listener: (state: SchedulerAudioContextState) => void,
  ): () => void {
    this.contextStateListeners.add(listener);
    listener(this.currentContextState());
    return () => this.contextStateListeners.delete(listener);
  }

  public onError(listener: (message: string) => void): () => void {
    this.errorListeners.add(listener);
    return () => this.errorListeners.delete(listener);
  }

  private currentContextState(): SchedulerAudioContextState {
    if (!this.ctx) return 'uninitialized';
    return this.ctx.state;
  }

  private emitContextState(): void {
    const state = this.currentContextState();
    for (const listener of this.contextStateListeners) listener(state);
  }

  private reportError(message: string): void {
    for (const listener of this.errorListeners) listener(message);
  }

  private ensureContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = this.createContext();
      this.ctx.onstatechange = () => this.emitContextState();
      this.postAllState();
      this.emitContextState();
    }
    return this.ctx;
  }

  private getFallbackContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = this.createContext();
      this.ctx.onstatechange = () => this.emitContextState();
      this.emitContextState();
    }
    return this.ctx;
  }

  private post(message: WorkletInboundMessage, transfer?: Transferable[]): void {
    if (!this.node) return;
    try {
      if (transfer && transfer.length > 0) {
        this.node.port.postMessage(message, transfer);
      } else {
        this.node.port.postMessage(message);
      }
    } catch (error) {
      this.handleWorkletFailure(
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  private ensureWorklet(ctx: AudioContext): Promise<void> {
    if (this.fallback) return Promise.resolve();
    if (this.workletReady && this.node) return Promise.resolve();
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        if (
          typeof AudioWorkletNode === 'undefined' ||
          !ctx.audioWorklet ||
          typeof ctx.audioWorklet.addModule !== 'function'
        ) {
          throw new Error('AudioWorklet is not supported in this browser');
        }
        await ctx.audioWorklet.addModule(WORKLET_MODULE_URL);
        if (this.ctx !== ctx || ctx.state === 'closed') return;

        const node = new AudioWorkletNode(ctx, 'velodeck-engine', {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2],
          channelCount: 2,
          channelCountMode: 'explicit',
        });
        node.port.onmessage = (event: MessageEvent<WorkletOutboundMessage>) => {
          this.handleWorkletMessage(event.data);
        };
        node.port.onmessageerror = () => {
          this.handleWorkletFailure('Worklet message channel failed');
        };

        const masterGain = ctx.createGain();
        // Master volume is applied inside the worklet so its reported master
        // meter matches the audible output. Keep the main-thread gain at unity
        // and use the compressor as a persistent safety limiter.
        masterGain.gain.value = 1;
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -2;
        limiter.knee.value = 0;
        limiter.ratio.value = 12;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.12;
        node.connect(masterGain);
        masterGain.connect(limiter);
        limiter.connect(ctx.destination);

        this.node = node;
        this.masterGain = masterGain;
        this.limiter = limiter;
        this.workletReady = true;
        this.wavetablesSent = false;
        this.sentSamples.clear();
        this.postAllState();
      } catch (error) {
        this.handleWorkletFailure(
          error instanceof Error ? error.message : String(error),
        );
      }
    })();
    return this.initPromise;
  }

  private postAllState(): void {
    if (!this.node || !this.workletReady) return;
    if (!this.wavetablesSent) {
      this.post({
        type: 'set-wavetables',
        wavetables: SYNTH_WAVETABLES.map((table) => ({
          id: table.id,
          mellow: [...table.mellow],
          bright: [...table.bright],
        })),
      });
      this.wavetablesSent = true;
    }
    this.post({ type: 'set-master-volume', volume: this.masterVolume });
    this.post({
      type: 'set-transport',
      bpm: this.config.bpm,
      loopBeats: this.getPlaybackLengthBeats(),
    });
    this.post({ type: 'set-send-buses', buses: this.clonedSendBuses() });
    this.syncSamplesForIds(this.collectTrackSampleIds(this.tracks));
    this.post({
      type: 'set-tracks',
      tracks: this.tracks.map((track) => serializeTrack(track)),
    });
  }

  private clonedSendBuses(): SendBuses {
    return structuredClone(this.sendBuses);
  }

  private collectTrackSampleIds(
    tracks: readonly PlayableTrack[],
  ): string[] {
    const ids = new Set<string>();
    for (const track of tracks) {
      for (const id of getTrackSampleIds(track)) ids.add(id);
    }
    ids.delete(PREVIEW_TRACK_ID);
    return [...ids];
  }

  private syncSamplesForIds(ids: readonly string[]): void {
    if (!this.node || !this.workletReady) return;
    for (const id of ids) {
      const buffer = getSampleBuffer(id);
      if (!buffer || buffer.duration <= 0) continue;
      if (this.sentSamples.get(id) === buffer) continue;
      const channels: Float32Array[] = [];
      const channelCount = Math.max(1, Math.min(2, buffer.numberOfChannels));
      const sourceChannels: Float32Array[] = [];
      let peak = 0;
      for (let channel = 0; channel < channelCount; channel++) {
        const data = buffer.getChannelData(channel);
        sourceChannels.push(data);
        for (let index = 0; index < data.length; index += 8) {
          const value = Math.abs(data[index] ?? 0);
          if (value > peak) peak = value;
        }
      }
      // Public domain acoustic samples are recorded at very conservative
      // levels. Apply a capped boost (never attenuation) so quiet sources stay
      // audible in the mix without amplifying near-silent recordings wildly.
      const gain =
        peak > 0.00001 && peak < 0.6
          ? Math.min(16, 0.7 / peak)
          : 1;
      for (let channel = 0; channel < channelCount; channel++) {
        const source = sourceChannels[channel]!;
        const copy = new Float32Array(buffer.length);
        if (gain === 1) {
          copy.set(source);
        } else {
          for (let index = 0; index < source.length; index++) {
            copy[index] = (source[index] ?? 0) * gain;
          }
        }
        channels.push(copy);
      }
      this.post(
        {
          type: 'load-sample',
          id,
          sampleRate: buffer.sampleRate,
          channels,
          length: buffer.length,
        },
        channels.map((channel) => channel.buffer),
      );
      this.sentSamples.set(id, buffer);
    }
  }

  private handleWorkletMessage(message: WorkletOutboundMessage): void {
    if (this.fallback) return;
    if (!message || typeof message !== 'object') return;
    if (message.type === 'error') {
      this.handleWorkletFailure(message.message || 'Worklet processor error');
      return;
    }
    if (message.type !== 'status') return;

    this.workletStats = {
      activeVoices: message.activeVoices ?? 0,
      renderMsAvg: message.renderMsAvg ?? 0,
      renderMsMax: message.renderMsMax ?? 0,
      playing: message.playing,
      beat: message.beat,
    };
    this.currentBeat = message.playing ? message.beat : this.currentBeat;
    if (message.master) {
      this.masterLevels = {
        left: Number.isFinite(message.master.left) ? message.master.left : 0,
        right: Number.isFinite(message.master.right) ? message.master.right : 0,
      };
    }
    if (message.tracks) {
      for (const [trackId, level] of Object.entries(message.tracks)) {
        this.trackLevels.set(
          trackId,
          Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0,
        );
      }
    }
    if (message.reductions) {
      for (const [trackId, reductions] of Object.entries(message.reductions)) {
        const map = new Map<number, number>();
        for (const [index, value] of Object.entries(reductions)) {
          if (Number.isFinite(value)) map.set(Number(index), value);
        }
        this.trackReductions.set(trackId, map);
      }
    }
    if (message.missingSamples && message.missingSamples.length > 0) {
      for (const sampleId of message.missingSamples) {
        if (this.reportedMissingSamples.has(sampleId)) continue;
        this.reportedMissingSamples.add(sampleId);
        this.reportError(`Sample "${sampleId}" is not loaded in the audio engine`);
      }
    }
    if (message.nanDetected && !this.reportedNan) {
      this.reportedNan = true;
      this.reportError('Non-finite audio sample detected and sanitised');
    }
  }

  private handleWorkletFailure(message: string): void {
    if (this.fallback) return;
    this.activateFallback(message);
  }

  private activateFallback(message: string): void {
    this.reportError(
      `AudioWorklet engine failed (${message}). Falling back to the Web Audio engine.`,
    );
    this.workletReady = false;
    this.initPromise = null;
    this.wavetablesSent = false;
    this.sentSamples.clear();
    this.pendingStartCleanup?.();
    this.pendingStartCleanup = null;
    this.cancelRaf();

    if (this.node) {
      try {
        this.node.port.onmessage = null;
        this.node.port.onmessageerror = null;
        this.node.disconnect();
      } catch {
        // Node may already be disconnected.
      }
      this.node = null;
    }
    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // Ignore cleanup failures.
      }
      this.masterGain = null;
    }
    if (this.limiter) {
      try {
        this.limiter.disconnect();
      } catch {
        // Ignore cleanup failures.
      }
      this.limiter = null;
    }

    const legacy = new TransportScheduler(() => this.getFallbackContext());
    this.fallback = legacy;
    legacy.onContextStateChange(() => this.emitContextState());
    legacy.onError((legacyMessage) => this.reportError(legacyMessage));
    legacy.setMasterVolume(this.masterVolume);
    legacy.setTracks(this.tracks);
    legacy.updateConfig({
      ...this.config,
      onBeat: (beat) => {
        this.currentBeat = beat;
        this.config.onBeat?.(beat);
      },
    });
    legacy.setSendBuses(this.sendBuses);
    if (this.isPlayingRequested) {
      legacy.unlock();
      legacy.start(this.currentBeat || this.lastRequestedStartBeat);
    }
  }

  public unlock(): void {
    if (this.fallback) {
      this.fallback.unlock();
      return;
    }
    const ctx = this.ensureContext();
    if (ctx.state !== 'running') {
      void ctx.resume().then(
        () => this.emitContextState(),
        () => this.emitContextState(),
      );
    }
    void this.ensureWorklet(ctx);
  }

  public setTracks(tracks: PlayableTrack[]): void {
    this.tracks = tracks;
    this.refreshPlaybackBars();
    if (this.fallback) {
      this.fallback.setTracks(tracks);
      return;
    }
    if (this.workletReady) {
      this.post({
        type: 'set-tracks',
        tracks: tracks.map((track) => serializeTrack(track)),
      });
      this.syncSamplesForIds(this.collectTrackSampleIds(tracks));
      this.post({
        type: 'set-transport',
        bpm: this.config.bpm,
        loopBeats: this.getPlaybackLengthBeats(),
      });
    }
  }

  public updateConfig(partial: Partial<TransportConfig>): void {
    if (this.fallback) {
      this.config = { ...this.config, ...partial };
      this.refreshPlaybackBars();
      if (partial.bpm !== undefined || partial.loopBars !== undefined) {
        this.fallback.updateConfig({
          ...(partial.bpm !== undefined ? { bpm: this.config.bpm } : {}),
          ...(partial.loopBars !== undefined
            ? { loopBars: this.config.loopBars }
            : {}),
        });
      }
      return;
    }
    this.config = { ...this.config, ...partial };
    this.refreshPlaybackBars();
    if (this.workletReady) {
      this.post({
        type: 'set-transport',
        bpm: this.config.bpm,
        loopBeats: this.getPlaybackLengthBeats(),
      });
    }
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    if (this.fallback) {
      this.fallback.setMasterVolume(this.masterVolume);
      return;
    }
    this.post({ type: 'set-master-volume', volume: this.masterVolume });
  }

  public setSendBuses(buses: SendBuses): void {
    this.sendBuses = buses;
    if (this.fallback) {
      this.fallback.setSendBuses(buses);
      return;
    }
    this.post({ type: 'set-send-buses', buses: this.clonedSendBuses() });
  }

  private startRaf(): void {
    this.cancelRaf();
    const update = () => {
      if (!this.isPlayingRequested || this.fallback) return;
      this.config.onBeat?.(this.currentBeat);
      this.rafId = requestAnimationFrame(update);
    };
    if (typeof requestAnimationFrame === 'function') {
      this.rafId = requestAnimationFrame(update);
    }
  }

  private cancelRaf(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
  }

  public start(startBeat = 0): void {
    if (this.fallback) {
      this.fallback.start(startBeat);
      return;
    }
    const ctx = this.ensureContext();
    this.isPlayingRequested = true;
    this.lastRequestedStartBeat = startBeat;
    this.currentBeat = startBeat;
    const generation = ++this.startGeneration;
    this.pendingStartCleanup?.();
    this.pendingStartCleanup = null;
    let begun = false;

    const begin = () => {
      if (
        begun ||
        this.fallback ||
        generation !== this.startGeneration ||
        !this.isPlayingRequested ||
        this.ctx !== ctx
      ) {
        return;
      }
      if (ctx.state !== 'running') {
        const onStateChange = () => {
          if (ctx.state === 'running') {
            cleanup();
            begin();
          }
        };
        const cleanup = () => {
          ctx.removeEventListener('statechange', onStateChange);
          if (this.pendingStartCleanup === cleanup) {
            this.pendingStartCleanup = null;
          }
        };
        ctx.addEventListener('statechange', onStateChange);
        this.pendingStartCleanup = cleanup;
        void ctx.resume().then(
          () => {
            this.emitContextState();
            if (ctx.state === 'running') {
              cleanup();
              begin();
            }
          },
          () => {
            this.emitContextState();
            cleanup();
          },
        );
        return;
      }
      if (!this.node || !this.workletReady) return;
      begun = true;
      this.startRaf();
      this.syncSamplesForIds(this.collectTrackSampleIds(this.tracks));
      this.post({ type: 'start', startBeat });
    };

    void this.ensureWorklet(ctx).then(() => {
      if (this.fallback) {
        if (this.isPlayingRequested) {
          this.fallback.start(this.lastRequestedStartBeat);
        }
        return;
      }
      begin();
    });
  }

  public stop(): void {
    if (this.fallback) {
      this.fallback.stop();
      this.isPlayingRequested = false;
      return;
    }
    this.startGeneration++;
    this.isPlayingRequested = false;
    this.pendingStartCleanup?.();
    this.pendingStartCleanup = null;
    this.cancelRaf();
    this.currentBeat = 0;
    if (this.workletReady) this.post({ type: 'stop' });
    this.config.onBeat?.(0);
  }

  public auditionPad(
    track: PlayableTrack,
    midiNote: number,
    velocity = 108,
  ): void {
    if (this.fallback) {
      this.fallback.auditionPad(track, midiNote, velocity);
      return;
    }
    const ctx = this.ensureContext();
    if (ctx.state !== 'running') {
      void ctx.resume().then(
        () => this.emitContextState(),
        () => this.emitContextState(),
      );
    }
    void this.ensureWorklet(ctx).then(() => {
      if (this.fallback) {
        this.fallback.auditionPad(track, midiNote, velocity);
        return;
      }
      this.syncSamplesForIds(getTrackSampleIds(track));
      this.post({
        type: 'audition',
        track: serializeTrack(track),
        midiNote,
        velocity,
      });
    });
  }

  public getMasterLevels(): { left: number; right: number } {
    if (this.fallback) return this.fallback.getMasterLevels();
    return this.masterLevels;
  }

  public getTrackLevel(trackId: string): number {
    if (this.fallback) return this.fallback.getTrackLevel(trackId);
    return this.trackLevels.get(trackId) ?? 0;
  }

  public getTrackEffectReduction(trackId: string, effectIndex: number): number {
    if (this.fallback) {
      return this.fallback.getTrackEffectReduction(trackId, effectIndex);
    }
    return this.trackReductions.get(trackId)?.get(effectIndex) ?? 0;
  }

  public getPlaybackLengthBeats(): number {
    return this.playbackBars * 4;
  }

  private refreshPlaybackBars(): void {
    const arrangementEndBeat = this.tracks.reduce(
      (end, track) =>
        Math.max(
          end,
          (track.bars ?? 0) * 4,
          ...(track.arrangementClips ?? []).map(
            (clip) => clip.startBeat + clip.lengthBeats,
          ),
        ),
      this.config.loopBars * 4,
    );
    this.arrangementBars = Math.ceil(arrangementEndBeat / 4);
    this.playbackBars = Math.max(this.config.loopBars, this.arrangementBars);
  }
}
