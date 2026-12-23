import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalizeDrumKitPatch } from '@velodeck/shared';
import {
  createDrumKitBus,
  getDrumKitTailSec,
  resolveEffectiveDrumBus,
  triggerDrumHit,
} from './drums.js';
import { triggerPlayableNote } from './note-playback.js';
import { clearSampleBuffers, registerSampleBuffer } from './sampler.js';

class FakeParam {
  value = 0;
  setValueAtTime = vi.fn();
  linearRampToValueAtTime = vi.fn();
  exponentialRampToValueAtTime = vi.fn();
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

class FakeOscillator extends FakeNode {
  type = 'sine';
  frequency = new FakeParam();
  start = vi.fn();
  stop = vi.fn();
}

class FakeBufferSource extends FakeNode {
  buffer: unknown = null;
  playbackRate = new FakeParam();
  start = vi.fn();
  stop = vi.fn();
}

class FakeFilter extends FakeNode {
  type = 'lowpass';
  frequency = new FakeParam();
  Q = new FakeParam();
}

class FakeWaveShaper extends FakeNode {
  curve: unknown = null;
  oversample = 'none';
}

class FakeConvolver extends FakeNode {
  buffer: unknown = null;
}

class FakeCompressor extends FakeNode {
  threshold = new FakeParam();
  knee = new FakeParam();
  ratio = new FakeParam();
  attack = new FakeParam();
  release = new FakeParam();
}

class FakePanner extends FakeNode {
  pan = new FakeParam();
}

class FakeBuffer {
  numberOfChannels: number;
  length: number;
  sampleRate: number;
  duration: number;
  private channels: Float32Array[];
  constructor(channels: number, length: number, sampleRate: number) {
    this.numberOfChannels = channels;
    this.length = length;
    this.sampleRate = sampleRate;
    this.duration = length / sampleRate;
    this.channels = Array.from(
      { length: channels },
      () => new Float32Array(length),
    );
  }
  getChannelData(channel: number) {
    return this.channels[channel] ?? this.channels[0]!;
  }
}

class FakeContext {
  sampleRate = 48000;
  gains: FakeGain[] = [];
  oscillators: FakeOscillator[] = [];
  bufferSources: FakeBufferSource[] = [];
  filters: FakeFilter[] = [];
  shapers: FakeWaveShaper[] = [];
  convolvers: FakeConvolver[] = [];
  compressors: FakeCompressor[] = [];
  panners: FakePanner[] = [];

  createGain() {
    const node = new FakeGain();
    this.gains.push(node);
    return node;
  }
  createOscillator() {
    const node = new FakeOscillator();
    this.oscillators.push(node);
    return node;
  }
  createBufferSource() {
    const node = new FakeBufferSource();
    this.bufferSources.push(node);
    return node;
  }
  createBiquadFilter() {
    const node = new FakeFilter();
    this.filters.push(node);
    return node;
  }
  createWaveShaper() {
    const node = new FakeWaveShaper();
    this.shapers.push(node);
    return node;
  }
  createConvolver() {
    const node = new FakeConvolver();
    this.convolvers.push(node);
    return node;
  }
  createDynamicsCompressor() {
    const node = new FakeCompressor();
    this.compressors.push(node);
    return node;
  }
  createStereoPanner() {
    const node = new FakePanner();
    this.panners.push(node);
    return node;
  }
  createBuffer(channels: number, length: number, sampleRate: number) {
    return new FakeBuffer(channels, length, sampleRate);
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

function makeKit(overrides: Record<string, unknown> = {}) {
  return normalizeDrumKitPatch({
    kitName: 'Test Kit',
    packId: 'test',
    packName: 'Test',
    bus: {
      drive: 0.3,
      tone: 0.7,
      glue: 0.4,
      room: 0.2,
      level: 0.8,
      sendA: 0.2,
      sendB: 0.1,
    },
    pads: [
      {
        id: 'pad-36',
        midiNote: 36,
        label: 'Kick',
        source: {
          kind: 'sample',
          sampleId: 'test-kick',
          tuneSemitones: 2,
          decayMs: 400,
          tone: 0.5,
        },
        level: 0.5,
        pan: 0.25,
        sendA: 0.4,
        sendB: 0.15,
      },
      {
        id: 'pad-38',
        midiNote: 38,
        label: 'Snare',
        source: {
          kind: 'synth',
          voice: 'snare',
          pitchHz: 200,
          decayMs: 160,
          tone: 0.6,
        },
        level: 0.8,
        solo: true,
      },
    ],
    macros: { cutoff: 0.8, punch: 0.7, decay: 0.5, drive: 0.25, space: 0.15 },
    ...overrides,
  });
}

afterEach(() => {
  clearSampleBuffers();
});

describe('drum kit bus and hybrid pads', () => {
  it('builds drive, tone, compressor, room and send stages on the kit bus', () => {
    const ctx = new FakeContext();
    const destination = new FakeGain();
    const sendA = new FakeGain();
    const sendB = new FakeGain();
    const kit = makeKit();

    const bus = createDrumKitBus(
      ctx as unknown as BaseAudioContext,
      destination as unknown as AudioNode,
      kit,
      {
        sendReturns: {
          a: sendA as unknown as AudioNode,
          b: sendB as unknown as AudioNode,
        },
      },
    );

    expect(ctx.shapers).toHaveLength(1);
    expect(ctx.filters).toHaveLength(1);
    expect(ctx.compressors).toHaveLength(1);
    expect(ctx.convolvers).toHaveLength(1);
    expect(ctx.convolvers[0]?.buffer).toBeInstanceOf(FakeBuffer);
    expect(hasPath(bus.input as unknown as FakeNode, bus.output as unknown as FakeNode)).toBe(true);
    expect(hasPath(bus.output as unknown as FakeNode, destination)).toBe(true);
    expect(hasPath(bus.output as unknown as FakeNode, sendA)).toBe(true);
    expect(hasPath(bus.output as unknown as FakeNode, sendB)).toBe(true);
    expect(bus.effectiveBus.drive).toBeGreaterThan(0.3);
    expect(bus.effectiveBus.room).toBeGreaterThan(0.2);

    bus.cleanup();
    expect((bus.input as unknown as FakeNode).disconnect).toHaveBeenCalled();
    expect(bus.output.disconnect).toHaveBeenCalled();
  });

  it('plays sample pads with tune, decay, level, pan and sends', () => {
    const buffer = {
      duration: 0.8,
      sampleRate: 48000,
      numberOfChannels: 1,
      length: 38400,
      getChannelData: () => new Float32Array(16),
    } as unknown as AudioBuffer;
    registerSampleBuffer('test-kick', buffer);
    const ctx = new FakeContext();
    const destination = new FakeGain();
    const sendA = new FakeGain();
    const sendB = new FakeGain();
    const kit = normalizeDrumKitPatch({
      ...makeKit(),
      pads: [makeKit().pads[0]!],
    });

    const played = triggerDrumHit(
      ctx as unknown as BaseAudioContext,
      destination as unknown as AudioNode,
      36,
      100,
      1,
      kit,
      1,
      {
        sendReturns: {
          a: sendA as unknown as AudioNode,
          b: sendB as unknown as AudioNode,
        },
      },
    );

    expect(played).toBe(true);
    expect(ctx.bufferSources).toHaveLength(1);
    const source = ctx.bufferSources[0]!;
    expect(source.buffer).toBe(buffer);
    // +2 semitones on the pad and +1 semitone note tune.
    expect(source.playbackRate.setValueAtTime).toHaveBeenCalledWith(
      Math.pow(2, 3 / 12),
      1,
    );
    expect(source.start).toHaveBeenCalledWith(1, 0);
    // 400ms decay * (0.5 + 0.5 macro decay) = 400ms.
    expect(source.stop.mock.calls[0]?.[0]).toBeCloseTo(1.43, 5);
    expect(ctx.panners[0]?.pan.value).toBe(0.25);
    // Pad level gain (0.5), send A (0.4) and send B (0.15) are connected.
    expect(ctx.gains.some((gain) => gain.gain.value === 0.5)).toBe(true);
    expect(ctx.gains.some((gain) => gain.gain.value === 0.4)).toBe(true);
    expect(ctx.gains.some((gain) => gain.gain.value === 0.15)).toBe(true);
    expect(hasPath(ctx.gains.find((gain) => gain.gain.value === 0.5)!, sendA)).toBe(true);
    expect(hasPath(ctx.gains.find((gain) => gain.gain.value === 0.5)!, sendB)).toBe(true);
  });

  it('returns false when a sample pad buffer has not been loaded', () => {
    const ctx = new FakeContext();
    const kit = normalizeDrumKitPatch({
      ...makeKit(),
      pads: [makeKit().pads[0]!],
    });
    expect(
      triggerDrumHit(
        ctx as unknown as BaseAudioContext,
        new FakeGain() as unknown as AudioNode,
        36,
        100,
        0,
        kit,
      ),
    ).toBe(false);
    expect(ctx.bufferSources).toHaveLength(0);
  });

  it('honors pad mute/solo and routes scheduled drum notes through the bus', () => {
    const ctx = new FakeContext();
    const destination = new FakeGain();
    const sendA = new FakeGain();
    const kit = makeKit();
    // Snare is soloed, so the kick is skipped.
    expect(
      triggerDrumHit(
        ctx as unknown as BaseAudioContext,
        destination as unknown as AudioNode,
        36,
        100,
        0,
        kit,
      ),
    ).toBe(false);
    expect(ctx.oscillators).toHaveLength(0);

    triggerPlayableNote(
      ctx as unknown as BaseAudioContext,
      destination as unknown as AudioNode,
      { role: 'drums', drumKit: kit },
      { pitch: 38, startBeat: 0, durationBeats: 0.5, velocity: 120 },
      1,
      0.25,
      0.5,
      { drum: { sendReturns: { a: sendA as unknown as AudioNode } } },
    );
    expect(ctx.oscillators.length).toBeGreaterThanOrEqual(1);
    expect(ctx.bufferSources.length).toBeGreaterThanOrEqual(1);
    // The pad chain reaches the destination.
    expect(hasPath(ctx.gains[0]!, destination)).toBe(true);
  });

  it('resolves macros into the bus and estimates tail including room and sends', () => {
    const kit = makeKit();
    const effective = resolveEffectiveDrumBus(kit.bus, kit.macros);
    expect(effective.drive).toBeGreaterThan(kit.bus.drive);
    expect(effective.room).toBeGreaterThan(kit.bus.room);
    const tail = getDrumKitTailSec(kit);
    expect(tail).toBeGreaterThan(0.4);
    expect(tail).toBeGreaterThan(0.4 + 0.3);
  });
});
