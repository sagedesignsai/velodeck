import {
  createDefaultSendBuses,
  type ArrangementClip,
  type DrumKitPatch,
  type PreviewNote,
  type SamplerPatch,
  type SendBuses,
  type SynthPatch,
  type TrackEffect,
  type TrackRole,
  type TrackSends,
} from '@velodeck/shared';
import { resolveEffectivePatch, triggerSynthNote } from './compiler';
import {
  createDrumKitBus,
  getDrumKitTailSec,
  triggerDrumHit,
  type DrumKitBusHandle,
} from './drums';
import {
  connectTrackEffects,
  getEffectTailSec,
  getSpaceTailSec,
} from './effects';
import {
  createSendBusGraph,
  getTrackSendTailSec,
  type SendBusGraph,
} from './sends';
import { triggerSamplerNote } from './sampler';
import { expandArrangementNotes } from './midi-export';
import {
  triggerPlayableNote,
  type PlayableNoteOptions,
} from './note-playback';
import {
  prepareSynthNotes,
  resolveSynthNoteExpression,
  type SynthNoteGlideState,
} from './synth-notes';

export interface PlayableTrack {
  id: string;
  name?: string;
  role: TrackRole;
  bars?: number;
  volume: number;
  muted: boolean;
  solo: boolean;
  notes: PreviewNote[];
  arrangementClips?: ArrangementClip[];
  synthPatch?: SynthPatch;
  samplerPatch?: SamplerPatch;
  drumKit?: DrumKitPatch;
  effects?: TrackEffect[];
  sends?: TrackSends;
}

export interface TransportConfig {
  bpm: number;
  loopBars: number;
  metronomeEnabled?: boolean;
  onBeat?: (beat: number) => void;
}

export type SchedulerAudioContextState =
  | 'uninitialized'
  | AudioContextState;

/**
 * Lookahead WebAudio scheduler locked to AudioContext.currentTime for
 * sample-accurate playback. The tick clock prefers a tiny Web Worker so React
 * rendering or UI stalls cannot starve note scheduling.
 */
export class TransportScheduler {
  public readonly engineKind = 'legacy' as const;
  private static readonly LOOKAHEAD_SEC = 0.5;
  private static readonly SCHEDULER_INTERVAL_MS = 25;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterVolume = 0.85;
  private analyserLeft: AnalyserNode | null = null;
  private analyserRight: AnalyserNode | null = null;
  private levelBufferLeft = new Float32Array(256);
  private levelBufferRight = new Float32Array(256);
  private trackAnalysers = new Map<string, AnalyserNode>();
  private trackGainNodes = new Map<string, GainNode>();
  private trackLevelBuffer = new Float32Array(256);
  private timerId: ReturnType<typeof setInterval> | null = null;
  private watchdogTimerId: ReturnType<typeof setInterval> | null = null;
  private lastTickAt = 0;
  private tickWorker: Worker | null = null;
  private tickWorkerUrl: string | null = null;
  private pendingStartCleanup: (() => void) | null = null;
  private rafId: number | null = null;

  private isPlaying = false;
  private nextNoteTime = 0;
  private playbackStartTime = 0;
  private playbackStartBeat = 0;
  private startGeneration = 0;
  private currentStep = 0; // 16th-note index
  private config: TransportConfig = { bpm: 113, loopBars: 4 };
  private arrangementBars = 1;
  private playbackBars = 4;
  private tracks: PlayableTrack[] = [];
  private trackOutputs = new Map<string, AudioNode>();
  private trackEffectMeters = new Map<string, Map<number, () => number>>();
  private trackEffectCleanups: Array<() => void> = [];
  private synthNoteState = new Map<string, SynthNoteGlideState>();
  private sendBuses: SendBuses = createDefaultSendBuses();
  private sendGraph: SendBusGraph | null = null;
  private contextStateListeners = new Set<
    (state: SchedulerAudioContextState) => void
  >();
  private errorListeners = new Set<(message: string) => void>();

  constructor(
    private readonly createContext: () => AudioContext = () => new AudioContext(),
  ) {}

  public onContextStateChange(
    listener: (state: SchedulerAudioContextState) => void,
  ): () => void {
    this.contextStateListeners.add(listener);
    listener(this.ctx?.state ?? 'uninitialized');
    return () => this.contextStateListeners.delete(listener);
  }

  public onError(listener: (message: string) => void): () => void {
    this.errorListeners.add(listener);
    return () => this.errorListeners.delete(listener);
  }

  private reportError(error: unknown, context: string): void {
    const detail =
      error instanceof Error ? error.message : String(error ?? 'unknown error');
    for (const listener of this.errorListeners) {
      listener(`${context}: ${detail}`);
    }
  }

  private emitContextState(): void {
    const state: SchedulerAudioContextState = this.ctx?.state ?? 'uninitialized';
    for (const listener of this.contextStateListeners) listener(state);
  }

  private ensureContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      this.releaseTrackOutputs();
      this.ctx = this.createContext();
      this.ctx.onstatechange = () => this.emitContextState();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVolume;

      // Route stereo audio through two analysers so the transport meter shows
      // the real master output without changing the audible signal path.
      const splitter = this.ctx.createChannelSplitter(2);
      const left = this.ctx.createAnalyser();
      const right = this.ctx.createAnalyser();
      const merger = this.ctx.createChannelMerger(2);
      for (const analyser of [left, right]) {
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.7;
      }
      this.masterGain.connect(splitter);
      splitter.connect(left, 0);
      splitter.connect(right, 1);
      left.connect(merger, 0, 0);
      right.connect(merger, 0, 1);
      merger.connect(this.ctx.destination);
      this.analyserLeft = left;
      this.analyserRight = right;
      this.emitContextState();
    }
    return this.ctx;
  }

  public getMasterLevels(): { left: number; right: number } {
    if (!this.analyserLeft || !this.analyserRight) {
      return { left: 0, right: 0 };
    }
    this.analyserLeft.getFloatTimeDomainData(this.levelBufferLeft);
    this.analyserRight.getFloatTimeDomainData(this.levelBufferRight);
    return {
      left: this.computeMeterLevel(this.levelBufferLeft),
      right: this.computeMeterLevel(this.levelBufferRight),
    };
  }

  public getTrackLevel(trackId: string): number {
    const analyser = this.trackAnalysers.get(trackId);
    if (!analyser) return 0;
    analyser.getFloatTimeDomainData(this.trackLevelBuffer);
    return this.computeMeterLevel(this.trackLevelBuffer);
  }

  /** Real-time gain reduction in dB for an active compressor insert (0 idle). */
  public getTrackEffectReduction(trackId: string, effectIndex: number): number {
    const reader = this.trackEffectMeters.get(trackId)?.get(effectIndex);
    if (!reader) return 0;
    const reduction = reader();
    if (!Number.isFinite(reduction)) return 0;
    return Math.max(-60, Math.min(0, reduction));
  }

  private computeMeterLevel(samples: Float32Array): number {
    let sumSquares = 0;
    let peak = 0;
    for (let index = 0; index < samples.length; index++) {
      const sample = samples[index] ?? 0;
      sumSquares += sample * sample;
      const amplitude = Math.abs(sample);
      if (amplitude > peak) peak = amplitude;
    }
    const rms = Math.sqrt(sumSquares / samples.length);
    return Math.min(1, rms * 2.8 + peak * 0.25);
  }

  private resumeForPreview(ctx: AudioContext): void {
    if (ctx.state !== 'running') {
      void ctx
        .resume()
        .then(() => this.emitContextState())
        .catch(() => this.emitContextState());
    }
  }

  /**
   * Must be called synchronously from a user gesture before any async sample
   * loading. Browsers only allow AudioContext.resume() to unlock audio during
   * that activation window.
   */
  public unlock(): void {
    const ctx = this.ensureContext();
    this.resumeForPreview(ctx);
  }

  private trackGraphSignature(track: PlayableTrack): string {
    return JSON.stringify({
      id: track.id,
      role: track.role,
      drumKit: track.drumKit ?? null,
      effects: track.effects ?? [],
      sends: track.sends ?? null,
      patchFx: track.synthPatch?.fx ?? track.samplerPatch?.fx ?? null,
      patchSpace:
        track.role === 'drums'
          ? null
          : track.synthPatch?.macros.space ??
            track.samplerPatch?.macros.space ??
            null,
    });
  }

  private needsTrackGraphRebuild(previous: PlayableTrack[], next: PlayableTrack[]): boolean {
    if (previous.length !== next.length) return true;
    for (let index = 0; index < previous.length; index++) {
      const left = previous[index]!;
      const right = next[index]!;
      if (left.id !== right.id) return true;
      if (this.trackGraphSignature(left) !== this.trackGraphSignature(right)) {
        return true;
      }
    }
    return false;
  }

  public setTracks(tracks: PlayableTrack[]): void {
    const previousTracks = this.tracks;
    const arrangementEndBeat = tracks.reduce(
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
    this.refreshPlaybackBars();
    const nextTracks = tracks.map((track) => {
      const expanded = expandArrangementNotes(track.notes, track.arrangementClips);
      return {
        ...track,
        notes: track.synthPatch
          ? prepareSynthNotes(expanded, track.synthPatch.voice)
          : expanded,
        arrangementClips: undefined,
      };
    });
    const rebuild = this.needsTrackGraphRebuild(previousTracks, nextTracks);
    this.tracks = nextTracks;
    if (this.isPlaying && this.ctx && this.masterGain) {
      if (rebuild) {
        this.rebuildTrackOutputs();
      } else {
        for (const track of nextTracks) {
          const gainNode = this.trackGainNodes.get(track.id);
          if (!gainNode) continue;
          gainNode.gain.setTargetAtTime(
            Math.max(0, Math.min(1, track.volume)),
            this.ctx.currentTime,
            0.015,
          );
        }
      }
    }
  }

  public updateConfig(partial: Partial<TransportConfig>): void {
    if (this.isPlaying && this.ctx && partial.bpm !== undefined) {
      this.playbackStartBeat = this.getCurrentPlayheadBeat();
      this.playbackStartTime = this.ctx.currentTime;
    }
    this.config = { ...this.config, ...partial };
    this.refreshPlaybackBars();
  }

  public getPlaybackLengthBeats(): number {
    return this.playbackBars * 4;
  }

  private refreshPlaybackBars(): void {
    this.playbackBars = Math.max(this.config.loopBars, this.arrangementBars);
  }

  private getCurrentPlayheadBeat(): number {
    if (!this.ctx) return this.playbackStartBeat;
    const elapsedSec = Math.max(0, this.ctx.currentTime - this.playbackStartTime);
    const elapsedBeats = elapsedSec * (this.config.bpm / 60);
    return (this.playbackStartBeat + elapsedBeats) % (this.playbackBars * 4);
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    if (this.ctx && this.masterGain && this.ctx.state !== 'closed') {
      this.masterGain.gain.setTargetAtTime(
        this.masterVolume,
        this.ctx.currentTime,
        0.015,
      );
    }
  }

  public setSendBuses(buses: SendBuses): void {
    this.sendBuses = buses;
    if (this.isPlaying && this.ctx && this.masterGain) {
      this.rebuildTrackOutputs();
    }
  }

  private ensureSendGraph(): SendBusGraph | null {
    if (!this.ctx || !this.masterGain) return null;
    if (!this.sendGraph) {
      this.sendGraph = createSendBusGraph(
        this.ctx,
        this.masterGain,
        this.sendBuses,
      );
    }
    return this.sendGraph;
  }

  public auditionPad(track: PlayableTrack, midiNote: number, velocity = 108): void {
    const ctx = this.ensureContext();
    this.resumeForPreview(ctx);
    if (!this.masterGain) return;
    const sendGraph = createSendBusGraph(ctx, this.masterGain, this.sendBuses);
    const trackGain = ctx.createGain();
    trackGain.gain.value = track.volume;
    const postFx = ctx.createGain();
    const space =
      track.role === 'drums'
        ? undefined
        : track.synthPatch?.macros.space ??
          track.samplerPatch?.macros.space;
    const cleanup = connectTrackEffects(
      ctx,
      trackGain,
      postFx,
      track.effects,
      { patchFx: track.synthPatch?.fx ?? track.samplerPatch?.fx, space },
    );
    postFx.connect(this.masterGain);
    const extraNodes: AudioNode[] = [];
    for (const busId of ['a', 'b'] as const) {
      const level = Math.max(
        0,
        Math.min(1, track.sends?.[busId] ?? 0),
      );
      if (level <= 0.0005) continue;
      const sendGain = ctx.createGain();
      sendGain.gain.value = level;
      postFx.connect(sendGain);
      sendGain.connect(sendGraph.inputs[busId]);
      extraNodes.push(sendGain);
    }
    let drumBus: DrumKitBusHandle | null = null;
    let hitDestination: AudioNode = trackGain;
    if (track.role === 'drums' && track.drumKit) {
      drumBus = createDrumKitBus(ctx, trackGain, track.drumKit, {
        sendReturns: sendGraph.inputs,
      });
      hitDestination = drumBus.input;
    }
    const resolvedPatch = track.synthPatch || track.samplerPatch
      ? resolveEffectivePatch(track.synthPatch ?? track.samplerPatch!)
      : null;
    const noteDurationSec = resolvedPatch
      ? Math.max(0.35, resolvedPatch.attackSec + resolvedPatch.decaySec + 0.15)
      : 0.35;

    if (track.role === 'drums' && track.drumKit) {
      triggerDrumHit(
        ctx,
        hitDestination,
        midiNote,
        velocity,
        ctx.currentTime,
        track.drumKit,
        0,
        { sendReturns: sendGraph.inputs },
      );
    } else if (track.samplerPatch) {
      triggerSamplerNote(
        ctx,
        trackGain,
        track.samplerPatch,
        midiNote,
        velocity,
        ctx.currentTime,
        noteDurationSec,
      );
    } else if (track.role === 'drums') {
      triggerDrumHit(
        ctx,
        trackGain,
        midiNote,
        velocity,
        ctx.currentTime,
        undefined,
        0,
        { sendReturns: sendGraph.inputs },
      );
    } else if (track.synthPatch) {
      triggerSynthNote(
        ctx,
        trackGain,
        track.synthPatch,
        midiNote,
        velocity,
        ctx.currentTime,
        noteDurationSec,
        0,
        { secondsPerBeat: 60 / Math.max(40, this.config.bpm) },
      );
    }

    const effectTailSec = (track.effects ?? []).reduce(
      (longest, effect) => Math.max(longest, getEffectTailSec(effect)),
      0,
    );
    const sendTailSec = getTrackSendTailSec(track, this.sendBuses);
    const releaseSec = resolvedPatch?.releaseSec ?? 0;
    const drumTailSec = track.drumKit ? getDrumKitTailSec(track.drumKit) : 0;
    const cleanupMs = Math.min(
      20000,
      (
        noteDurationSec +
        releaseSec +
        Math.max(
          0.9,
          effectTailSec + getSpaceTailSec(space) + sendTailSec,
          drumTailSec + 0.25 + sendTailSec,
        ) +
        0.35
      ) * 1000,
    );
    globalThis.setTimeout(() => {
      cleanup();
      drumBus?.cleanup();
      postFx.disconnect();
      for (const node of extraNodes) node.disconnect();
      sendGraph.cleanup();
    }, cleanupMs);
  }

  private clearPendingStart(): void {
    this.pendingStartCleanup?.();
    this.pendingStartCleanup = null;
  }

  private startClock(): void {
    this.stopClock();
    if (
      typeof window !== 'undefined' &&
      typeof Worker !== 'undefined' &&
      typeof Blob !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      try {
        const source = `let timer = null;
self.onmessage = (event) => {
  const data = event.data || {};
  if (data.type === 'start') {
    if (timer) clearInterval(timer);
    timer = setInterval(() => self.postMessage('tick'), data.intervalMs || 25);
  } else if (data.type === 'stop') {
    if (timer) clearInterval(timer);
    timer = null;
  }
};`;
        const url = URL.createObjectURL(
          new Blob([source], { type: 'text/javascript' }),
        );
        const worker = new Worker(url);
        worker.onmessage = () => {
          try {
            this.schedulerTick();
          } catch (error) {
            this.reportError(error, 'Scheduler tick');
          }
        };
        worker.postMessage({
          type: 'start',
          intervalMs: TransportScheduler.SCHEDULER_INTERVAL_MS,
        });
        this.tickWorker = worker;
        this.tickWorkerUrl = url;
        // If a WebView throttles or drops Worker timers, recover on the main
        // thread without double-scheduling during normal operation.
        this.watchdogTimerId = setInterval(() => {
          if (Date.now() - this.lastTickAt <= 120) return;
          try {
            this.schedulerTick();
          } catch (error) {
            this.reportError(error, 'Scheduler watchdog');
          }
        }, 100);
        return;
      } catch {
        this.stopClock();
      }
    }
    this.timerId = setInterval(() => {
      try {
        this.schedulerTick();
      } catch (error) {
        this.reportError(error, 'Scheduler tick');
      }
    }, TransportScheduler.SCHEDULER_INTERVAL_MS);
  }

  private stopClock(): void {
    if (this.tickWorker) {
      try {
        this.tickWorker.postMessage({ type: 'stop' });
        this.tickWorker.terminate();
      } catch {
        // Worker may already be terminated.
      }
      this.tickWorker = null;
    }
    if (this.tickWorkerUrl) {
      try {
        URL.revokeObjectURL(this.tickWorkerUrl);
      } catch {
        // URL may be unavailable in SSR/tests.
      }
      this.tickWorkerUrl = null;
    }
    if (this.watchdogTimerId) {
      clearInterval(this.watchdogTimerId);
      this.watchdogTimerId = null;
    }
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  public start(startBeat = 0): void {
    if (this.isPlaying) return;
    const ctx = this.ensureContext();
    this.isPlaying = true;
    const generation = ++this.startGeneration;
    this.clearPendingStart();
    let begun = false;
    const begin = () => {
      if (begun) return;
      if (
        generation !== this.startGeneration ||
        !this.isPlaying ||
        this.ctx !== ctx
      ) {
        this.clearPendingStart();
        return;
      }
      if (ctx.state !== 'running') return;
      begun = true;
      this.clearPendingStart();
      this.beginPlayback(ctx, startBeat);
    };
    if (ctx.state !== 'running') {
      const onStateChange = () => begin();
      ctx.addEventListener('statechange', onStateChange);
      this.pendingStartCleanup = () =>
        ctx.removeEventListener('statechange', onStateChange);
      // Invoke resume directly in the user's gesture, but don't schedule against
      // a frozen AudioContext clock while the browser is still resuming audio.
      void ctx.resume().then(
        () => {
          this.emitContextState();
          begin();
        },
        () => {
          this.emitContextState();
          this.clearPendingStart();
          if (generation === this.startGeneration) this.isPlaying = false;
        },
      );
      return;
    }
    begin();
  }

  private beginPlayback(ctx: AudioContext, startBeat: number): void {
    this.clearPendingStart();
    this.stopClock();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.rebuildTrackOutputs();
    this.currentStep = Math.floor(startBeat * 4);
    this.playbackStartBeat = startBeat;
    this.playbackStartTime = ctx.currentTime + 0.05;
    this.nextNoteTime = this.playbackStartTime;
    this.lastTickAt = Date.now();

    this.startClock();
    const updatePlayhead = () => {
      if (!this.isPlaying) return;
      this.config.onBeat?.(this.getCurrentPlayheadBeat());
      this.rafId = requestAnimationFrame(updatePlayhead);
    };
    this.rafId = requestAnimationFrame(updatePlayhead);
  }

  public stop(): void {
    this.startGeneration++;
    this.isPlaying = false;
    this.clearPendingStart();
    this.stopClock();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.currentStep = 0;
    this.releaseTrackOutputs();
    this.synthNoteState.clear();
    this.config.onBeat?.(0);
  }

  private schedulerTick(): void {
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    this.lastTickAt = Date.now();
    const secondsPerBeat = 60 / this.config.bpm;
    const secondsPer16th = secondsPerBeat / 4;
    const total16ths = this.playbackBars * 16;
    const currentTime = this.ctx.currentTime;

    // Skip stale steps after a main-thread stall instead of burst-scheduling
    // old notes at once, which sounds like a glitch and can prolong the stall.
    const missedSteps = Math.floor(
      (currentTime - this.nextNoteTime) / secondsPer16th,
    );
    if (missedSteps > 0) {
      this.currentStep = (this.currentStep + missedSteps) % total16ths;
      this.nextNoteTime += missedSteps * secondsPer16th;
    }

    while (
      this.nextNoteTime < currentTime + TransportScheduler.LOOKAHEAD_SEC
    ) {
      const stepBeat = (this.currentStep % total16ths) / 4;
      try {
        this.scheduleStep(stepBeat, this.nextNoteTime, secondsPerBeat);
      } catch (error) {
        this.reportError(error, `Scheduling beat ${stepBeat}`);
      }
      this.nextNoteTime += secondsPer16th;
      this.currentStep = (this.currentStep + 1) % total16ths;
    }
  }

  private scheduleStep(stepBeat: number, time: number, secondsPerBeat: number): void {
    if (!this.ctx || !this.masterGain) return;
    const sendInputs = this.ensureSendGraph()?.inputs;
    const anySolo = this.tracks.some((t) => t.solo);

    for (const track of this.tracks) {
      if (track.muted) continue;
      if (anySolo && !track.solo) continue;

      try {
        const matching = track.notes.filter(
          (n) => n.startBeat >= stepBeat && n.startBeat < stepBeat + 0.25,
        );
        if (matching.length === 0) continue;

        const trackGain =
          this.trackOutputs.get(track.id) ?? this.createTrackOutput(track);

      const orderedNotes = track.synthPatch
        ? [...matching].sort(
            (left, right) =>
              left.startBeat - right.startBeat || left.pitch - right.pitch,
          )
        : matching;
      for (const note of orderedNotes) {
        const offsetSec = (note.startBeat - stepBeat) * secondsPerBeat;
        const noteTime = time + offsetSec;
        const noteEndTime = noteTime + note.durationBeats * secondsPerBeat;
        let options: PlayableNoteOptions | undefined;
        if (track.synthPatch) {
          const voice = track.synthPatch.voice;
          const state = this.synthNoteState.get(track.id);
          const expression = resolveSynthNoteExpression(
            voice,
            noteTime,
            state,
          );
          if (voice.mode !== 'poly') {
            options = { synth: expression };
            this.synthNoteState.set(track.id, {
              lastPitch: note.pitch,
              lastEndTime: noteEndTime,
            });
          }
        }
        if (track.role === 'drums') {
          options = {
            ...(options ?? {}),
            drum: sendInputs ? { sendReturns: sendInputs } : {},
          };
        }
        try {
          triggerPlayableNote(
            this.ctx,
            trackGain,
            track,
            note,
            noteTime,
            note.durationBeats * secondsPerBeat,
            secondsPerBeat,
            options,
          );
        } catch (error) {
          this.reportError(
            error,
            `${track.name} beat ${note.startBeat.toFixed(2)} pitch ${note.pitch}`,
          );
        }
        }
      } catch (error) {
        this.reportError(error, `Track "${track.name}"`);
      }
    }
  }

  private createTrackOutput(track: PlayableTrack): AudioNode {
    if (!this.ctx || !this.masterGain) {
      throw new Error('Audio context must be initialized before creating track outputs');
    }
    const sendGraph = this.ensureSendGraph();
    const gain = this.ctx.createGain();
    gain.gain.value = track.volume;
    const analyser = this.ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.7;
    gain.connect(analyser);
    const postFx = this.ctx.createGain();
    const space =
      track.role === 'drums'
        ? undefined
        : track.synthPatch?.macros.space ??
          track.samplerPatch?.macros.space;
    const effectMeters = new Map<number, () => number>();
    const cleanup = connectTrackEffects(
      this.ctx,
      analyser,
      postFx,
      track.effects,
      {
        patchFx: track.synthPatch?.fx ?? track.samplerPatch?.fx,
        space,
        onEffectStage: (_effect, effectIndex, stage) => {
          if (stage.getReductionDb) {
            effectMeters.set(effectIndex, stage.getReductionDb);
          }
        },
      },
    );
    if (effectMeters.size > 0) {
      this.trackEffectMeters.set(track.id, effectMeters);
    } else {
      this.trackEffectMeters.delete(track.id);
    }
    postFx.connect(this.masterGain);
    const sendNodes: AudioNode[] = [];
    for (const busId of ['a', 'b'] as const) {
      const level = Math.max(
        0,
        Math.min(1, track.sends?.[busId] ?? 0),
      );
      if (level <= 0.0005 || !sendGraph) continue;
      const sendGain = this.ctx.createGain();
      sendGain.gain.value = level;
      postFx.connect(sendGain);
      sendGain.connect(sendGraph.inputs[busId]);
      sendNodes.push(sendGain);
    }
    let drumBus: DrumKitBusHandle | null = null;
    let hitDestination: AudioNode = gain;
    if (track.role === 'drums' && track.drumKit) {
      drumBus = createDrumKitBus(
        this.ctx,
        gain,
        track.drumKit,
        sendGraph ? { sendReturns: sendGraph.inputs } : {},
      );
      hitDestination = drumBus.input;
    }
    this.trackEffectCleanups.push(() => {
      drumBus?.cleanup();
      cleanup();
      for (const node of sendNodes) node.disconnect();
      postFx.disconnect();
      gain.disconnect();
    });
    this.trackOutputs.set(track.id, hitDestination);
    this.trackAnalysers.set(track.id, analyser);
    this.trackGainNodes.set(track.id, gain);
    return hitDestination;
  }

  private releaseTrackOutputs(deferSec = 0): void {
    const cleanups = this.trackEffectCleanups.splice(0).reverse();
    const sendGraph = this.sendGraph;
    this.sendGraph = null;
    if (sendGraph) cleanups.unshift(sendGraph.cleanup);
    this.trackOutputs.clear();
    this.trackAnalysers.clear();
    this.trackGainNodes.clear();
    this.trackEffectMeters.clear();
    const run = () => {
      for (const cleanup of cleanups) cleanup();
    };
    if (deferSec > 0) {
      // Let notes already scheduled on the old graph finish their releases and tails.
      globalThis.setTimeout(run, deferSec * 1000);
      return;
    }
    run();
  }

  private rebuildTrackOutputs(): void {
    if (!this.ctx || !this.masterGain) return;
    this.releaseTrackOutputs(2.5);
    for (const track of this.tracks) this.createTrackOutput(track);
  }
}
