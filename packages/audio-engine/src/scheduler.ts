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

/**
 * Lookahead WebAudio scheduler (25ms interval, 100ms schedule-ahead window)
 * locked to AudioContext.currentTime for sample-accurate playback.
 */
export class TransportScheduler {
  private static readonly LOOKAHEAD_SEC = 0.25;
  private static readonly SCHEDULER_INTERVAL_MS = 25;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyserLeft: AnalyserNode | null = null;
  private analyserRight: AnalyserNode | null = null;
  private levelBufferLeft = new Float32Array(256);
  private levelBufferRight = new Float32Array(256);
  private trackAnalysers = new Map<string, AnalyserNode>();
  private trackLevelBuffer = new Float32Array(256);
  private timerId: ReturnType<typeof setInterval> | null = null;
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

  private ensureContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      this.releaseTrackOutputs();
      this.ctx = new AudioContext();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;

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
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
  }

  public setTracks(tracks: PlayableTrack[]): void {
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
    this.tracks = tracks.map((track) => {
      const expanded = expandArrangementNotes(track.notes, track.arrangementClips);
      return {
        ...track,
        notes: track.synthPatch
          ? prepareSynthNotes(expanded, track.synthPatch.voice)
          : expanded,
        arrangementClips: undefined,
      };
    });
    if (this.isPlaying && this.ctx && this.masterGain) {
      this.rebuildTrackOutputs();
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
    const ctx = this.ensureContext();
    this.resumeForPreview(ctx);
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        Math.max(0, Math.min(1, volume)),
        ctx.currentTime,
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

  public start(startBeat = 0): void {
    if (this.isPlaying) return;
    const ctx = this.ensureContext();
    this.isPlaying = true;
    const generation = ++this.startGeneration;
    if (ctx.state !== 'running') {
      // Invoke resume directly in the user's gesture, but don't schedule against
      // a frozen AudioContext clock while the browser is still resuming audio.
      void ctx.resume().then(
        () => {
          if (
            generation === this.startGeneration &&
            this.isPlaying &&
            this.ctx === ctx &&
            ctx.state === 'running'
          ) {
            this.beginPlayback(ctx, startBeat);
          }
        },
        () => {
          if (generation === this.startGeneration) this.isPlaying = false;
        },
      );
      return;
    }
    this.beginPlayback(ctx, startBeat);
  }

  private beginPlayback(ctx: AudioContext, startBeat: number): void {
    this.rebuildTrackOutputs();
    this.currentStep = Math.floor(startBeat * 4);
    this.playbackStartBeat = startBeat;
    this.playbackStartTime = ctx.currentTime + 0.05;
    this.nextNoteTime = this.playbackStartTime;

    this.timerId = setInterval(
      () => this.schedulerTick(),
      TransportScheduler.SCHEDULER_INTERVAL_MS,
    );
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
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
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
      this.scheduleStep(stepBeat, this.nextNoteTime, secondsPerBeat);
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
    return hitDestination;
  }

  private releaseTrackOutputs(deferSec = 0): void {
    const cleanups = this.trackEffectCleanups.splice(0).reverse();
    const sendGraph = this.sendGraph;
    this.sendGraph = null;
    if (sendGraph) cleanups.unshift(sendGraph.cleanup);
    this.trackOutputs.clear();
    this.trackAnalysers.clear();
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
