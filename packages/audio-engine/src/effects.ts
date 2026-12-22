import type { FxNode, TrackEffect } from '@velodeck/shared';
import { createSaturationCurve } from './compiler';

interface EffectStage {
  input: GainNode;
  output: GainNode;
  cleanup: () => void;
}

function createParallelStage(
  ctx: BaseAudioContext,
  mix: number,
  buildWetPath: (input: AudioNode, output: AudioNode) => (() => void) | void,
): EffectStage {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  const wetInput = ctx.createGain();
  const wetOutput = ctx.createGain();

  dry.gain.value = 1 - mix;
  wet.gain.value = mix;
  input.connect(dry);
  dry.connect(output);
  input.connect(wetInput);
  const cleanupWet = buildWetPath(wetInput, wetOutput);
  wetOutput.connect(wet);
  wet.connect(output);

  return {
    input,
    output,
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

function createEffectStage(ctx: BaseAudioContext, effect: TrackEffect): EffectStage {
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

export interface TrackEffectOptions {
  /** Synth patch `fx` list (saturation, delay, reverb) applied before track effects. */
  patchFx?: readonly FxNode[];
  /** Normalized 0..1 macro that adds a soft room reverb when above zero. */
  space?: number;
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

  for (const effect of effects) {
    if (!effect.enabled) continue;
    attach(createEffectStage(ctx, effect));
  }

  current.connect(destination);
  return () => {
    source.disconnect();
    current.disconnect();
    for (const cleanup of cleanups.reverse()) cleanup();
  };
}
