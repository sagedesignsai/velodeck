import type { FxNode, TrackEffect } from '@velodeck/shared';
import { createSaturationCurve } from './compiler';

interface EffectStage {
  input: GainNode;
  output: GainNode;
  cleanup: () => void;
  getReductionDb?: () => number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function createParallelStage(
  ctx: BaseAudioContext,
  mix: number,
  buildWetPath: (
    input: AudioNode,
    output: AudioNode,
    setReductionReader: (reader: () => number) => void,
  ) => (() => void) | void,
): EffectStage {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  const wetInput = ctx.createGain();
  const wetOutput = ctx.createGain();
  let reductionReader: (() => number) | undefined;

  dry.gain.value = 1 - mix;
  wet.gain.value = mix;
  input.connect(dry);
  dry.connect(output);
  input.connect(wetInput);
  const cleanupWet = buildWetPath(wetInput, wetOutput, (reader) => {
    reductionReader = reader;
  });
  wetOutput.connect(wet);
  wet.connect(output);

  return {
    input,
    output,
    ...(reductionReader
      ? {
          getReductionDb: () => {
            const value = reductionReader?.() ?? 0;
            return Number.isFinite(value) ? value : 0;
          },
        }
      : {}),
    cleanup() {
      cleanupWet?.();
      input.disconnect();
      output.disconnect();
      dry.disconnect();
      wet.disconnect();
      wetInput.disconnect();
      wetOutput.disconnect();
    },
  };
}

function createImpulse(ctx: BaseAudioContext, decaySec: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * decaySec));
  const impulse = ctx.createBuffer(2, length, sampleRate);
  let seed = 0x243f6a88;
  for (let channel = 0; channel < impulse.numberOfChannels; channel++) {
    const data = impulse.getChannelData(channel);
    for (let i = 0; i < length; i++) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      const noise = (seed >>> 0) / 0xffffffff * 2 - 1;
      const envelope = Math.pow(1 - i / length, 2.8);
      data[i] = noise * envelope * (channel === 0 ? 1 : 0.93);
    }
  }
  return impulse;
}

function createTapeCurve(): Float32Array<ArrayBuffer> {
  const samples = 256;
  const curve = new Float32Array(new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * 1.8) / Math.tanh(1.8);
  }
  return curve;
}

/** Wave-shaping transfer curve shared by saturation and distortion modes. */
export function createDriveCurve(
  mode: 'saturation' | 'distortion',
  drive: number,
): Float32Array<ArrayBuffer> {
  const samples = 512;
  const curve = new Float32Array(
    new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT),
  );
  const d = clamp(drive, 0, 1);
  const k = 0.001 + d * (mode === 'distortion' ? 42 : 24);
  const norm = Math.max(1e-6, Math.tanh(k));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    const shaped = Math.tanh(x * k) / norm;
    curve[i] =
      mode === 'distortion'
        ? clamp(shaped * 1.15, -1, 1)
        : clamp(shaped, -1, 1);
  }
  return curve;
}

function saturationToneHz(tone: number): number {
  return clamp(400 * Math.pow(45, clamp(tone, 0, 1)), 300, 18000);
}

/** Converts normalized compressor dB values for the transfer-curve graph. */
export function compressorOutputDb(
  inputDb: number,
  thresholdDb: number,
  ratio: number,
  makeupDb: number,
): number {
  const over = inputDb - thresholdDb;
  const compressed =
    over > 0 ? thresholdDb + over / Math.max(1, ratio) : inputDb;
  return compressed + makeupDb;
}

export function createEffectStage(
  ctx: BaseAudioContext,
  effect: TrackEffect,
): EffectStage {
  if (effect.type === 'filter') {
    return createParallelStage(ctx, effect.mix, (input, output) => {
      const filter = ctx.createBiquadFilter();
      filter.type = effect.mode;
      filter.frequency.value = effect.cutoffHz;
      filter.Q.value = effect.resonance;
      input.connect(filter);
      filter.connect(output);
      return () => filter.disconnect();
    });
  }

  if (effect.type === 'delay') {
    return createParallelStage(ctx, effect.mix, (input, output) => {
      const delay = ctx.createDelay(1.25);
      const feedback = ctx.createGain();
      delay.delayTime.value = effect.timeMs / 1000;
      feedback.gain.value = effect.feedback;
      input.connect(delay);
      delay.connect(output);
      delay.connect(feedback);
      feedback.connect(delay);
      return () => {
        delay.disconnect();
        feedback.disconnect();
      };
    });
  }

  if (effect.type === 'reverb') {
    return createParallelStage(ctx, effect.mix, (input, output) => {
      const convolver = ctx.createConvolver();
      convolver.buffer = createImpulse(ctx, effect.decaySec);
      input.connect(convolver);
      convolver.connect(output);
      return () => convolver.disconnect();
    });
  }

  if (effect.type === 'chorus') {
    return createParallelStage(ctx, effect.mix, (input, output) => {
      const delay = ctx.createDelay(0.08);
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      // Keep modulation above zero even at the maximum depth.
      delay.delayTime.value = 0.032;
      lfo.frequency.value = effect.rateHz;
      depth.gain.value = effect.depthMs / 1000;
      lfo.connect(depth);
      depth.connect(delay.delayTime);
      input.connect(delay);
      delay.connect(output);
      lfo.start();
      return () => {
        lfo.stop();
        lfo.disconnect();
        depth.disconnect();
        delay.disconnect();
      };
    });
  }

  if (effect.type === 'saturation') {
    return createParallelStage(ctx, effect.mix, (input, output) => {
      const shaper = ctx.createWaveShaper();
      const tone = ctx.createBiquadFilter();
      shaper.curve = createDriveCurve(effect.mode, effect.drive);
      shaper.oversample = '2x';
      tone.type = 'lowpass';
      tone.frequency.value = saturationToneHz(effect.tone);
      tone.Q.value = 0.7;
      input.connect(shaper);
      shaper.connect(tone);
      tone.connect(output);
      return () => {
        shaper.disconnect();
        tone.disconnect();
      };
    });
  }

  if (effect.type === 'eq') {
    return createParallelStage(ctx, effect.mix, (input, output) => {
      const low = ctx.createBiquadFilter();
      const mid = ctx.createBiquadFilter();
      const high = ctx.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 180;
      low.gain.value = effect.lowGainDb;
      mid.type = 'peaking';
      mid.frequency.value = effect.midFreqHz;
      mid.Q.value = 0.9;
      mid.gain.value = effect.midGainDb;
      high.type = 'highshelf';
      high.frequency.value = 6000;
      high.gain.value = effect.highGainDb;
      input.connect(low);
      low.connect(mid);
      mid.connect(high);
      high.connect(output);
      return () => {
        low.disconnect();
        mid.disconnect();
        high.disconnect();
      };
    });
  }

  if (effect.type === 'compressor') {
    return createParallelStage(ctx, effect.mix, (input, output, setReductionReader) => {
      if (typeof ctx.createDynamicsCompressor !== 'function') {
        input.connect(output);
        return undefined;
      }
      const compressor = ctx.createDynamicsCompressor();
      const makeup = ctx.createGain();
      compressor.threshold.value = effect.thresholdDb;
      compressor.knee.value = 6;
      compressor.ratio.value = effect.ratio;
      compressor.attack.value = effect.attackMs / 1000;
      compressor.release.value = effect.releaseMs / 1000;
      makeup.gain.value = Math.pow(10, effect.makeupDb / 20);
      input.connect(compressor);
      compressor.connect(makeup);
      makeup.connect(output);
      setReductionReader(() => {
        const reduction = (compressor as DynamicsCompressorNode).reduction;
        return typeof reduction === 'number' && Number.isFinite(reduction)
          ? reduction
          : 0;
      });
      return () => {
        compressor.disconnect();
        makeup.disconnect();
      };
    });
  }

  if (effect.type === 'phaser') {
    return createParallelStage(ctx, effect.mix, (input, output) => {
      if (effect.mode === 'flanger') {
        const delay = ctx.createDelay(0.05);
        const feedback = ctx.createGain();
        const lfo = ctx.createOscillator();
        const lfoDepth = ctx.createGain();
        delay.delayTime.value = 0.004 + effect.depth * 0.002;
        lfo.frequency.value = effect.rateHz;
        lfo.type = 'sine';
        lfoDepth.gain.value = effect.depth * 0.003;
        feedback.gain.value = clamp(effect.feedback, 0, 0.85);
        lfo.connect(lfoDepth);
        lfoDepth.connect(delay.delayTime);
        input.connect(delay);
        delay.connect(output);
        delay.connect(feedback);
        feedback.connect(delay);
        lfo.start();
        return () => {
          lfo.stop();
          lfo.disconnect();
          lfoDepth.disconnect();
          feedback.disconnect();
          delay.disconnect();
        };
      }
      const baseFrequencies = [220, 520, 1100, 2400];
      const filters = baseFrequencies.map((frequency) => {
        const filter = ctx.createBiquadFilter();
        filter.type = 'allpass';
        filter.frequency.value = frequency;
        filter.Q.value = 0.9;
        return filter;
      });
      const lfo = ctx.createOscillator();
      const lfoDepth = ctx.createGain();
      const feedback = ctx.createGain();
      const feedbackDelay = ctx.createDelay(0.05);
      feedbackDelay.delayTime.value = 0.001;
      lfo.frequency.value = effect.rateHz;
      lfo.type = 'sine';
      lfoDepth.gain.value = effect.depth * 1400;
      feedback.gain.value = clamp(effect.feedback, 0, 0.85);
      lfo.connect(lfoDepth);
      for (const filter of filters) {
        lfoDepth.connect(filter.frequency);
      }
      let current: AudioNode = input;
      for (const filter of filters) {
        current.connect(filter);
        current = filter;
      }
      current.connect(output);
      current.connect(feedback);
      feedback.connect(feedbackDelay);
      feedbackDelay.connect(filters[0]!);
      lfo.start();
      return () => {
        lfo.stop();
        lfo.disconnect();
        lfoDepth.disconnect();
        feedback.disconnect();
        feedbackDelay.disconnect();
        for (const filter of filters) filter.disconnect();
      };
    });
  }

  return createParallelStage(ctx, effect.mix, (input, output) => {
    const delay = ctx.createDelay(1.25);
    const tone = ctx.createBiquadFilter();
    const feedback = ctx.createGain();
    const saturation = ctx.createWaveShaper();
    delay.delayTime.value = effect.timeMs / 1000;
    tone.type = 'lowpass';
    tone.frequency.value = effect.toneHz;
    feedback.gain.value = effect.feedback;
    saturation.curve = createTapeCurve();
    saturation.oversample = '2x';
    input.connect(delay);
    delay.connect(tone);
    tone.connect(saturation);
    saturation.connect(output);
    saturation.connect(feedback);
    feedback.connect(delay);
    return () => {
      delay.disconnect();
      tone.disconnect();
      feedback.disconnect();
      saturation.disconnect();
    };
  });
}

/** Estimated audible tail for an enabled effect (used for cleanup/offline length). */
export function getEffectTailSec(effect: TrackEffect): number {
  if (!effect.enabled) return 0;
  if (effect.type === 'delay' || effect.type === 'tapeEcho') {
    return (effect.timeMs / 1000) * 4;
  }
  if (effect.type === 'reverb') return effect.decaySec;
  if (effect.type === 'chorus' || effect.type === 'phaser') return 0.25;
  return 0;
}

export interface TrackEffectOptions {
  /** Synth patch `fx` list (saturation, delay, reverb) applied before track effects. */
  patchFx?: readonly FxNode[];
  /** Normalized 0..1 macro that adds a soft room reverb when above zero. */
  space?: number;
  /** Reports each connected insert stage, including compressor meter readers. */
  onEffectStage?: (
    effect: TrackEffect,
    effectIndex: number,
    stage: { getReductionDb?: () => number },
  ) => void;
}

const SPACE_REVERB_DECAY_SEC = 1.8;

export function getSpaceTailSec(space: number | undefined): number {
  const clamped = Math.max(0, Math.min(1, space ?? 0));
  return clamped > 0.02 ? SPACE_REVERB_DECAY_SEC : 0;
}

function createPatchFxStage(ctx: BaseAudioContext, fx: FxNode): EffectStage {
  if (fx.type === 'saturation') {
    const input = ctx.createGain();
    const output = ctx.createGain();
    const shaper = ctx.createWaveShaper();
    shaper.curve = createSaturationCurve(fx.drive);
    shaper.oversample = '2x';
    input.connect(shaper);
    shaper.connect(output);
    return {
      input,
      output,
      cleanup() {
        input.disconnect();
        shaper.disconnect();
        output.disconnect();
      },
    };
  }
  return createEffectStage(ctx, { ...fx, enabled: true } as TrackEffect);
}

/**
 * Connects an ordered track effect chain and returns cleanup for its audio nodes.
 * Shared by real-time playback and OfflineAudioContext rendering.
 */
export function connectTrackEffects(
  ctx: BaseAudioContext,
  source: AudioNode,
  destination: AudioNode,
  effects: readonly TrackEffect[] = [],
  options: TrackEffectOptions = {},
): () => void {
  const cleanups: Array<() => void> = [];
  let current = source;

  const attach = (stage: EffectStage) => {
    current.connect(stage.input);
    current = stage.output;
    cleanups.push(stage.cleanup);
  };

  for (const fx of options.patchFx ?? []) {
    attach(createPatchFxStage(ctx, fx));
  }

  const space = Math.max(0, Math.min(1, options.space ?? 0));
  if (space > 0.02) {
    attach(
      createEffectStage(ctx, {
        type: 'reverb',
        enabled: true,
        decaySec: SPACE_REVERB_DECAY_SEC,
        mix: Math.min(0.55, space * 0.5),
      }),
    );
  }

  effects.forEach((effect, effectIndex) => {
    if (!effect.enabled) return;
    const stage = createEffectStage(ctx, effect);
    attach(stage);
    options.onEffectStage?.(effect, effectIndex, stage);
  });

  current.connect(destination);
  return () => {
    source.disconnect();
    current.disconnect();
    for (const cleanup of cleanups.reverse()) cleanup();
  };
}
