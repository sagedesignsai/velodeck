import { describe, expect, it, vi } from 'vitest';
import { createDefaultSendBuses, normalizeDrumKitPatch } from '@velodeck/shared';
import {
  createSendBusGraph,
  getSendBusesTailSec,
  getSendBusTailSec,
  getTrackSendTailSec,
  hasActiveTrackSends,
} from './sends.js';

class FakeParam {
  value = 0;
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

class FakeConvolver extends FakeNode {
  buffer: unknown = null;
}

class FakePanner extends FakeNode {
  pan = new FakeParam();
}

class FakeContext {
  sampleRate = 48000;
  gains: FakeGain[] = [];
  panners: FakePanner[] = [];
  delays: FakeDelay[] = [];
  convolvers: FakeConvolver[] = [];
  createGain = () => {
    const node = new FakeGain();
    this.gains.push(node);
    return node;
  };
  createDelay = () => {
    const node = new FakeDelay();
    this.delays.push(node);
    return node;
  };
  createConvolver = () => {
    const node = new FakeConvolver();
    this.convolvers.push(node);
    return node;
  };
  createStereoPanner = () => {
    const node = new FakePanner();
    this.panners.push(node);
    return node;
  };
  createBiquadFilter = () => {
    const node = new FakeGain() as FakeGain & {
      type: string;
      frequency: FakeParam;
      Q: FakeParam;
      gain: FakeParam;
    };
    node.type = 'lowpass';
    node.frequency = new FakeParam();
    node.Q = new FakeParam();
    node.gain = new FakeParam();
    return node;
  };
  createWaveShaper = () => {
    const node = new FakeGain() as FakeGain & {
      curve: unknown;
      oversample: string;
    };
    node.curve = null;
    node.oversample = 'none';
    return node;
  };
  createBuffer = (channels: number, length: number) => ({
    numberOfChannels: channels,
    length,
    getChannelData: () => new Float32Array(length),
  });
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

describe('global send/return buses', () => {
  it('routes A Reverb and B Delay returns to the destination with pan and level', () => {
    const ctx = new FakeContext();
    const destination = new FakeGain();
    const graph = createSendBusGraph(
      ctx as unknown as BaseAudioContext,
      destination as unknown as AudioNode,
      {
        ...createDefaultSendBuses(),
        b: {
          enabled: true,
          level: 0.5,
          pan: 0.4,
          effect: { type: 'delay', enabled: true, timeMs: 250, feedback: 0.3, mix: 1 },
        },
      },
    );

    expect(hasPath(graph.inputs.a as unknown as FakeNode, destination)).toBe(true);
    expect(hasPath(graph.inputs.b as unknown as FakeNode, destination)).toBe(true);
    expect(ctx.convolvers).toHaveLength(1);
    expect(ctx.delays).toHaveLength(1);
    expect(ctx.panners).toHaveLength(1);
    expect(ctx.panners[0]?.pan.value).toBe(0.4);
    expect(ctx.gains.some((gain) => gain.gain.value === 0.5)).toBe(true);

    graph.cleanup();
    expect(graph.inputs.a.disconnect).toHaveBeenCalled();
    expect(graph.inputs.b.disconnect).toHaveBeenCalled();
    expect(ctx.panners[0]?.disconnect).toHaveBeenCalled();
  });

  it('skips disabled returns and bypassed return effects', () => {
    const ctx = new FakeContext();
    const destination = new FakeGain();
    const graph = createSendBusGraph(
      ctx as unknown as BaseAudioContext,
      destination as unknown as AudioNode,
      {
        ...createDefaultSendBuses(),
        a: { ...createDefaultSendBuses().a, enabled: false },
        b: {
          ...createDefaultSendBuses().b,
          effect: { type: 'delay', enabled: false, timeMs: 320, feedback: 0.35, mix: 1 },
        },
      },
    );

    expect(hasPath(graph.inputs.a as unknown as FakeNode, destination)).toBe(false);
    expect(hasPath(graph.inputs.b as unknown as FakeNode, destination)).toBe(true);
    expect(ctx.convolvers).toHaveLength(0);
    expect(ctx.delays).toHaveLength(0);
    graph.cleanup();
  });

  it('calculates tails only when sends and returns are active', () => {
    const buses = createDefaultSendBuses();
    expect(getSendBusTailSec(buses.a)).toBe(2);
    expect(getSendBusTailSec(buses.b)).toBeCloseTo(1.28);
    expect(getSendBusTailSec({ ...buses.a, enabled: false })).toBe(0);
    expect(getSendBusesTailSec(buses)).toBe(2);
    expect(getSendBusesTailSec(undefined)).toBe(0);

    expect(hasActiveTrackSends({})).toBe(false);
    expect(hasActiveTrackSends({ sends: { a: 0.2, b: 0 } })).toBe(true);
    expect(getTrackSendTailSec({ sends: { a: 0, b: 0 } }, buses)).toBe(0);
    expect(getTrackSendTailSec({ sends: { a: 0.2, b: 0 } }, buses)).toBe(2);

    const kit = normalizeDrumKitPatch({
      kitName: 'Kit',
      pads: [
        {
          midiNote: 36,
          label: 'Kick',
          source: { kind: 'synth', voice: 'kick', decayMs: 180, tone: 0.5 },
          sendB: 0.3,
        },
      ],
    });
    expect(hasActiveTrackSends({ drumKit: kit })).toBe(true);
    expect(getTrackSendTailSec({ drumKit: kit }, buses)).toBe(2);
  });
});
