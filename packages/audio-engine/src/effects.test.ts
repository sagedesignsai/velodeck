import { describe, expect, it, vi } from 'vitest';
import type { TrackEffect } from '@velodeck/shared';
import {
  compressorOutputDb,
  connectTrackEffects,
  createDriveCurve,
  getEffectTailSec,
} from './effects.js';

class FakeParam {
  value = 0;
  setValueAtTime = vi.fn();
}

class FakeNode {
  connections: FakeNode[] = [];
  connect = vi.fn((target: FakeNode) => {
    this.connections.push(target);
  });
  disconnect = vi.fn();
}

class FakeGain extends FakeNode {
  gain = new FakeParam();
}

class FakeDelay extends FakeNode {
  delayTime = new FakeParam();
}

class FakeFilter extends FakeNode {
  type = 'lowpass';
  frequency = new FakeParam();
  Q = new FakeParam();
  gain = new FakeParam();
}

class FakeOscillator extends FakeNode {
  type = 'sine';
  frequency = new FakeParam();
  start = vi.fn();
  stop = vi.fn();
}

class FakeConvolver extends FakeNode {
  buffer: unknown = null;
}

class FakeWaveShaper extends FakeNode {
  curve: unknown = null;
  oversample = 'none';
}

class FakeCompressor extends FakeNode {
  threshold = new FakeParam();
  knee = new FakeParam();
  ratio = new FakeParam();
  attack = new FakeParam();
  release = new FakeParam();
  reduction = -6;
}

class FakeContext {
  sampleRate = 48000;
  created: FakeNode[] = [];
  compressors: FakeCompressor[] = [];
  createGain = () => this.track(new FakeGain());
  createDelay = () => this.track(new FakeDelay());
  createBiquadFilter = () => this.track(new FakeFilter());
  createOscillator = () => this.track(new FakeOscillator());
  createConvolver = () => this.track(new FakeConvolver());
  createWaveShaper = () => this.track(new FakeWaveShaper());
  createDynamicsCompressor = () => this.track(new FakeCompressor());
  createBuffer = (channels: number, length: number) => ({
    numberOfChannels: channels,
    length,
    getChannelData: () => new Float32Array(length),
  });
  private track<T extends FakeNode>(node: T): T {
    if (node instanceof FakeCompressor) this.compressors.push(node);
    this.created.push(node);
    return node;
  }
}

function hasPath(start: FakeNode, target: FakeNode): boolean {
  const stack = [start];
  const visited = new Set<FakeNode>();
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node === target) return true;
    if (visited.has(node)) continue;
    visited.add(node);
    stack.push(...node.connections);
  }
  return false;
}

describe('connectTrackEffects', () => {
  it('skips disabled effects and links enabled ones in order', () => {
    const ctx = new FakeContext();
    const source = new FakeGain();
    const destination = new FakeGain();
    const effects: TrackEffect[] = [
      { type: 'filter', enabled: true, mode: 'lowpass', cutoffHz: 8000, resonance: 1, mix: 1 },
      { type: 'delay', enabled: false, timeMs: 280, feedback: 0.3, mix: 0.2 },
      { type: 'reverb', enabled: true, decaySec: 1.2, mix: 0.25 },
    ];

    const cleanup = connectTrackEffects(
      ctx as unknown as BaseAudioContext,
      source as unknown as AudioNode,
      destination as unknown as AudioNode,
      effects,
    );

    const filter = ctx.created.find((node) => node instanceof FakeFilter) as
      | FakeFilter
      | undefined;
    const convolver = ctx.created.find((node) => node instanceof FakeConvolver) as
      | FakeConvolver
      | undefined;
    const delay = ctx.created.find((node) => node instanceof FakeDelay);

    expect(filter).toBeDefined();
    expect(convolver).toBeDefined();
    expect(delay).toBeUndefined();
    expect(source.connections).not.toContain(destination);
    expect(hasPath(source, filter!)).toBe(true);
    expect(hasPath(filter!, convolver!)).toBe(true);
    expect(hasPath(convolver!, destination)).toBe(true);
    expect(hasPath(convolver!, filter!)).toBe(false);
    cleanup();
    expect(source.disconnect).toHaveBeenCalled();
    expect(filter?.disconnect).toHaveBeenCalled();
    expect(convolver?.disconnect).toHaveBeenCalled();
  });

  it('connects the source directly to the destination with no effects', () => {
    const ctx = new FakeContext();
    const source = new FakeGain();
    const destination = new FakeGain();

    const cleanup = connectTrackEffects(
      ctx as unknown as BaseAudioContext,
      source as unknown as AudioNode,
      destination as unknown as AudioNode,
      [],
    );

    expect(source.connections).toEqual([destination]);
    expect(ctx.created).toHaveLength(0);
    cleanup();
    expect(source.disconnect).toHaveBeenCalled();
  });

  it('connects saturation, EQ, compressor and phaser and reports real reduction', () => {
    const ctx = new FakeContext();
    const source = new FakeGain();
    const destination = new FakeGain();
    const effects: TrackEffect[] = [
      {
        type: 'saturation',
        enabled: true,
        mode: 'distortion',
        drive: 0.7,
        tone: 0.5,
        mix: 1,
      },
      {
        type: 'eq',
        enabled: true,
        lowGainDb: 2,
        midGainDb: -1,
        midFreqHz: 900,
        highGainDb: 1.5,
        mix: 1,
      },
      {
        type: 'compressor',
        enabled: true,
        thresholdDb: -18,
        ratio: 4,
        attackMs: 12,
        releaseMs: 180,
        makeupDb: 1.5,
        mix: 1,
      },
      {
        type: 'phaser',
        enabled: true,
        mode: 'phaser',
        rateHz: 0.4,
        depth: 0.6,
        feedback: 0.3,
        mix: 0.5,
      },
    ];
    let reductionReader: (() => number) | undefined;
    let reducedStageIndex = -1;

    const cleanup = connectTrackEffects(
      ctx as unknown as BaseAudioContext,
      source as unknown as AudioNode,
      destination as unknown as AudioNode,
      effects,
      {
        onEffectStage: (_effect, effectIndex, stage) => {
          if (stage.getReductionDb) {
            reducedStageIndex = effectIndex;
            reductionReader = stage.getReductionDb;
          }
        },
      },
    );

    expect(ctx.created.filter((node) => node instanceof FakeWaveShaper)).toHaveLength(1);
    expect(ctx.created.filter((node) => node instanceof FakeFilter)).toHaveLength(8);
    expect(ctx.compressors).toHaveLength(1);
    expect(ctx.compressors[0]?.threshold.value).toBe(-18);
    expect(ctx.compressors[0]?.ratio.value).toBe(4);
    expect(reducedStageIndex).toBe(2);
    expect(reductionReader?.()).toBe(-6);
    ctx.compressors[0]!.reduction = -11.5;
    expect(reductionReader?.()).toBe(-11.5);
    expect(source.connections).not.toContain(destination);
    expect(hasPath(source, destination)).toBe(true);

    cleanup();
    expect(source.disconnect).toHaveBeenCalled();
    expect(destination.disconnect).not.toHaveBeenCalled();
    expect(ctx.compressors[0]!.disconnect).toHaveBeenCalled();
  });

  it('supports flanger mode and distortion drive curves', () => {
    const soft = createDriveCurve('saturation', 0.1);
    const hard = createDriveCurve('distortion', 0.1);
    const mid = Math.floor(soft.length * 0.65);
    expect(hard[mid]).toBeGreaterThan(soft[mid]!);
    expect(compressorOutputDb(-20, -18, 4, 0)).toBe(-20);
    expect(compressorOutputDb(-10, -18, 4, 0)).toBeCloseTo(-16, 5);
    expect(compressorOutputDb(-10, -18, 4, 1)).toBeCloseTo(-15, 5);
    expect(compressorOutputDb(-2, -18, 4, 1)).toBeCloseTo(-13, 5);
    expect(
      getEffectTailSec({
        type: 'reverb',
        enabled: true,
        decaySec: 2,
        mix: 1,
      }),
    ).toBe(2);
    expect(
      getEffectTailSec({
        type: 'delay',
        enabled: true,
        timeMs: 300,
        feedback: 0.3,
        mix: 0.2,
      }),
    ).toBeCloseTo(1.2);
    expect(
      getEffectTailSec({
        type: 'compressor',
        enabled: true,
        thresholdDb: -18,
        ratio: 4,
        attackMs: 10,
        releaseMs: 180,
        makeupDb: 0,
        mix: 1,
      }),
    ).toBe(0);
    expect(
      getEffectTailSec({
        type: 'compressor',
        enabled: false,
        thresholdDb: -18,
        ratio: 4,
        attackMs: 10,
        releaseMs: 180,
        makeupDb: 0,
        mix: 1,
      }),
    ).toBe(0);

    const ctx = new FakeContext();
    const source = new FakeGain();
    const destination = new FakeGain();
    const cleanup = connectTrackEffects(
      ctx as unknown as BaseAudioContext,
      source as unknown as AudioNode,
      destination as unknown as AudioNode,
      [
        {
          type: 'phaser',
          enabled: true,
          mode: 'flanger',
          rateHz: 0.5,
          depth: 0.7,
          feedback: 0.4,
          mix: 0.4,
        },
      ],
    );
    expect(hasPath(source, destination)).toBe(true);
    expect(ctx.created.some((node) => node instanceof FakeDelay)).toBe(true);
    expect(ctx.created.filter((node) => node instanceof FakeFilter)).toHaveLength(0);
    cleanup();
  });
});
