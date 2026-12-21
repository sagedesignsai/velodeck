import { describe, expect, it, vi } from 'vitest';
import {
  getNoteHitOffsets,
  inferRollRate,
  rollHitOffsets,
  type PreviewNote,
} from '@velodeck/shared';
import {
  createPannedDestination,
  getNoteHitCount,
  triggerPlayableNote,
} from './note-playback.js';

class FakeParam {
  value = 0;
  setValueAtTime = vi.fn();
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

class FakePanner extends FakeNode {
  pan = new FakeParam();
}

class FakeContext {
  sampleRate = 48000;
  gains: FakeGain[] = [];
  oscillators: FakeOscillator[] = [];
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
  createStereoPanner() {
    const node = new FakePanner();
    this.panners.push(node);
    return node;
  }
}

function kickNote(overrides: Partial<PreviewNote> = {}): PreviewNote {
  return {
    pitch: 36,
    startBeat: 0,
    durationBeats: 0.5,
    velocity: 100,
    ...overrides,
  };
}

describe('note playback expression', () => {
  it('resolves legacy repeat counts and musical roll rates', () => {
    expect(getNoteHitCount({ durationBeats: 0.25 })).toBe(1);
    expect(getNoteHitCount({ durationBeats: 0.5, repeat: 3 })).toBe(3);
    expect(getNoteHitCount({ durationBeats: 0.5, repeat: 99 })).toBe(8);
    expect(getNoteHitCount({ durationBeats: 0.5, repeat: 0 })).toBe(1);
    expect(getNoteHitCount({ durationBeats: 0.5, roll: '1/32' })).toBe(4);
    expect(getNoteHitCount({ durationBeats: 0.25, roll: '1/32' })).toBe(2);
    expect(getNoteHitCount({ durationBeats: 1, roll: '1/16T' })).toBe(6);
  });

  it('schedules ratcheted, panned, tuned drum hits', () => {
    const ctx = new FakeContext();
    const destination = new FakeGain();
    triggerPlayableNote(
      ctx as unknown as BaseAudioContext,
      destination as unknown as AudioNode,
      { role: 'drums' },
      kickNote({ repeat: 3, pan: 0.5, tune: 12 }),
      1,
      0.25,
      0.5,
    );

    expect(ctx.oscillators).toHaveLength(3);
    expect(ctx.panners).toHaveLength(3);
    expect(ctx.panners.every((panner) => panner.pan.value === 0.5)).toBe(true);
    const starts = ctx.oscillators.map((osc) => osc.start.mock.calls[0]?.[0]);
    expect(starts[0]).toBeCloseTo(1);
    expect(starts[1]).toBeCloseTo(1 + 0.25 / 3);
    expect(starts[2]).toBeCloseTo(1 + (2 * 0.25) / 3);
    // 52 Hz kick tuned up an octave -> 104 Hz body, attack starts 3.2x above it.
    expect(ctx.oscillators[0]!.frequency.setValueAtTime).toHaveBeenCalledWith(
      104 * 3.2,
      1,
    );
  });

  it('schedules straight and triplet hi-hat rolls on the subdivision grid', () => {
    const ctx = new FakeContext();
    const destination = new FakeGain();
    triggerPlayableNote(
      ctx as unknown as BaseAudioContext,
      destination as unknown as AudioNode,
      { role: 'drums' },
      kickNote({ durationBeats: 1, roll: '1/16' }),
      2,
      0.5,
      0.5,
    );
    const starts = ctx.oscillators.map((osc) => osc.start.mock.calls[0]?.[0]);
    expect(starts).toHaveLength(4);
    expect(starts[0]).toBeCloseTo(2);
    expect(starts[1]).toBeCloseTo(2 + 0.25 * 0.5);
    expect(starts[2]).toBeCloseTo(2 + 0.5 * 0.5);
    expect(starts[3]).toBeCloseTo(2 + 0.75 * 0.5);

    const tripletCtx = new FakeContext();
    triggerPlayableNote(
      tripletCtx as unknown as BaseAudioContext,
      destination as unknown as AudioNode,
      { role: 'drums' },
      kickNote({ durationBeats: 1, roll: '1/16T' }),
      2,
      0.5,
      0.5,
    );
    const tripletStarts = tripletCtx.oscillators.map(
      (osc) => osc.start.mock.calls[0]?.[0],
    );
    expect(tripletStarts).toHaveLength(6);
    expect(tripletStarts[1]).toBeCloseTo(2 + 0.5 / 6);
  });

  it('builds roll offsets on the subdivision grid and maps legacy repeats', () => {
    expect(rollHitOffsets(1, '1/8')).toEqual([0, 0.5]);
    expect(rollHitOffsets(1, '1/16T')).toHaveLength(6);
    expect(rollHitOffsets(0.25, '1/64')).toHaveLength(4);
    expect(rollHitOffsets(0.25, '1/8')).toEqual([0]);
    expect(inferRollRate(0.5, 3)).toBe('1/16T');
    expect(getNoteHitOffsets({ durationBeats: 0.5, repeat: 3 })).toEqual([
      0,
      1 / 6,
      1 / 3,
    ]);
  });

  it('skips panner creation for centered notes or missing support', () => {
    const ctx = new FakeContext();
    const destination = new FakeGain();
    const node = createPannedDestination(
      ctx as unknown as BaseAudioContext,
      destination as unknown as AudioNode,
      0,
    );
    expect(node).toBe(destination);
    expect(ctx.panners).toHaveLength(0);

    const noPannerCtx = {} as BaseAudioContext;
    expect(
      createPannedDestination(
        noPannerCtx,
        destination as unknown as AudioNode,
        0.8,
      ),
    ).toBe(destination);
  });
});
