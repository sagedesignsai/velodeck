import { describe, expect, it, vi } from 'vitest';
import type { TrackEffect } from '@velodeck/shared';
import { connectTrackEffects } from './effects.js';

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

class FakeContext {
  sampleRate = 48000;
  created: FakeNode[] = [];
  createGain = () => this.track(new FakeGain());
  createDelay = () => this.track(new FakeDelay());
  createBiquadFilter = () => this.track(new FakeFilter());
  createOscillator = () => this.track(new FakeOscillator());
  createConvolver = () => this.track(new FakeConvolver());
  createWaveShaper = () => this.track(new FakeWaveShaper());
  createBuffer = (channels: number, length: number) => ({
    numberOfChannels: channels,
    length,
    getChannelData: () => new Float32Array(length),
  });
  private track<T extends FakeNode>(node: T): T {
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
});
