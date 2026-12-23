import { afterEach, describe, expect, it, vi } from 'vitest';
import { SamplerPatchSchema, type SamplerPatch } from '@velodeck/shared';
import { selectSamplerZone } from '@velodeck/shared';
import { triggerPlayableNote } from './note-playback.js';
import {
  clearSampleBuffers,
  computeSamplePeaks,
  getSampleBuffer,
  loadSampleBuffer,
  registerSampleBuffer,
  triggerSamplerNote,
} from './sampler.js';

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

class FakeFilter extends FakeNode {
  type = 'lowpass';
  frequency = new FakeParam();
  Q = new FakeParam();
}

class FakePanner extends FakeNode {
  pan = new FakeParam();
}

class FakeWaveShaper extends FakeNode {
  curve: unknown = null;
  oversample = 'none';
}

class FakeBufferSource extends FakeNode {
  buffer: unknown = null;
  playbackRate = new FakeParam();
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  start = vi.fn();
  stop = vi.fn();
}

class FakeContext {
  sampleRate = 48000;
  gains: FakeGain[] = [];
  filters: FakeFilter[] = [];
  sources: FakeBufferSource[] = [];
  waveShapers: FakeWaveShaper[] = [];
  panners: FakePanner[] = [];
  decodeAudioData = vi.fn(async () => fakeBuffer());

  createGain() {
    const node = new FakeGain();
    this.gains.push(node);
    return node;
  }
  createBiquadFilter() {
    const node = new FakeFilter();
    this.filters.push(node);
    return node;
  }
  createWaveShaper() {
    const node = new FakeWaveShaper();
    this.waveShapers.push(node);
    return node;
  }
  createStereoPanner() {
    const node = new FakePanner();
    this.panners.push(node);
    return node;
  }
  createBufferSource() {
    const node = new FakeBufferSource();
    this.sources.push(node);
    return node;
  }
  createBuffer(channels: number, length: number, sampleRate: number) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      duration: length / sampleRate,
      getChannelData: (channel: number) => data[channel]!,
    } as unknown as AudioBuffer;
  }
}

function fakeBuffer(duration = 2, sampleRate = 48000): AudioBuffer {
  return {
    duration,
    sampleRate,
    numberOfChannels: 1,
    length: Math.ceil(duration * sampleRate),
    getChannelData: () => new Float32Array(16),
  } as unknown as AudioBuffer;
}

function makePatch(overrides: Record<string, unknown> = {}): SamplerPatch {
  return SamplerPatchSchema.parse({
    patchName: 'Test Keys',
    engine: 'sampler',
    sampleId: 'test-c4',
    rootNote: 60,
    filter: { type: 'lowpass', cutoffHz: 12000, resonance: 0.7 },
    envelope: { attackMs: 5, decayMs: 100, sustain: 1, releaseMs: 80 },
    macros: { cutoff: 0.65, punch: 0.5, decay: 0.5, drive: 0, space: 0 },
    ...overrides,
  });
}

afterEach(() => {
  clearSampleBuffers();
});

describe('sampler playback', () => {
  it('pitch-tracks by note and applies the envelope and start offset', () => {
    registerSampleBuffer('test-c4', fakeBuffer());
    const ctx = new FakeContext();
    const destination = new FakeGain();
    const patch = makePatch({ startSec: 0.25 });

    const played = triggerSamplerNote(
      ctx as unknown as BaseAudioContext,
      destination as unknown as AudioNode,
      patch,
      72,
      127,
      1,
      0.5,
    );

    expect(played).toBe(true);
    const source = ctx.sources[0]!;
    // +12 semitones from root = one octave = 2x playback rate.
    expect(source.playbackRate.setValueAtTime).toHaveBeenCalledWith(2, 1);
    expect(source.start).toHaveBeenCalledWith(1, 0.25);
    expect(source.buffer).toBeDefined();
    // release 80ms * (0.35 + 0.5 * 1.4 = 1.05) = 0.084s; note off at 1.5s.
    expect(source.stop.mock.calls[0]?.[0]).toBeCloseTo(1.5 + 0.084 + 0.02, 5);
    const envGain = ctx.gains.find((gain) =>
      gain.gain.linearRampToValueAtTime.mock.calls.length > 0,
    );
    expect(envGain?.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      0.35,
      expect.closeTo(1.005, 5),
    );
  });

  it('keeps the original pitch when key tracking is off', () => {
    registerSampleBuffer('test-c4', fakeBuffer());
    const ctx = new FakeContext();
    const patch = makePatch({ keyTrack: false, gain: 0.5 });

    triggerSamplerNote(
      ctx as unknown as BaseAudioContext,
      new FakeGain() as unknown as AudioNode,
      patch,
      84,
      127,
      0,
      0.25,
    );

    expect(ctx.sources[0]!.playbackRate.setValueAtTime).toHaveBeenCalledWith(1, 0);
  });

  it('chooses a key zone and velocity layer before playing', () => {
    registerSampleBuffer('soft-c4', fakeBuffer());
    registerSampleBuffer('loud-c4', fakeBuffer());
    const ctx = new FakeContext();
    const patch = makePatch({
      zones: [
        {
          id: 'soft',
          sampleId: 'soft-c4',
          rootNote: 60,
          keyTrack: true,
          keyRange: { low: 48, high: 72 },
          velocityRange: { low: 1, high: 63 },
        },
        {
          id: 'loud',
          sampleId: 'loud-c4',
          rootNote: 60,
          keyTrack: true,
          keyRange: { low: 48, high: 72 },
          velocityRange: { low: 64, high: 127 },
        },
      ],
    });

    expect(selectSamplerZone(patch, 60, 52)?.id).toBe('soft');
    expect(selectSamplerZone(patch, 60, 100)?.id).toBe('loud');
    expect(
      triggerSamplerNote(
        ctx as unknown as BaseAudioContext,
        new FakeGain() as unknown as AudioNode,
        patch,
        60,
        100,
        0,
        0.5,
      ),
    ).toBe(true);
    expect(ctx.sources[0]?.buffer).toBe(getSampleBuffer('loud-c4'));
  });

  it('falls back to the nearest key zone when key ranges have gaps', () => {
    const patch = makePatch({
      zones: [
        {
          id: 'low',
          sampleId: 'test-c4',
          rootNote: 36,
          keyRange: { low: 24, high: 47 },
        },
        {
          id: 'high',
          sampleId: 'test-c4',
          rootNote: 72,
          keyRange: { low: 72, high: 96 },
        },
      ],
    });

    expect(selectSamplerZone(patch, 60, 100)?.id).toBe('high');
  });

  it('plays reverse zones using a reversed cached buffer', () => {
    const samples = new Float32Array([0.1, 0.2, 0.3, 0.4]);
    registerSampleBuffer('test-c4', {
      duration: samples.length / 48000,
      sampleRate: 48000,
      numberOfChannels: 1,
      length: samples.length,
      getChannelData: () => samples,
    } as unknown as AudioBuffer);
    const ctx = new FakeContext();
    const patch = makePatch({
      zones: [
        {
          id: 'reverse-zone',
          sampleId: 'test-c4',
          rootNote: 60,
          reverse: true,
          keyRange: { low: 0, high: 127 },
        },
      ],
    });
    triggerSamplerNote(
      ctx as unknown as BaseAudioContext,
      new FakeGain() as unknown as AudioNode,
      patch,
      60,
      100,
      0,
      0.5,
    );
    const rendered = ctx.sources[0]?.buffer as AudioBuffer;
    expect(rendered).toBeDefined();
    const reversed = Array.from(rendered.getChannelData(0));
    expect(reversed).toHaveLength(4);
    expect(reversed[0]).toBeCloseTo(0.4, 5);
    expect(reversed[1]).toBeCloseTo(0.3, 5);
    expect(reversed[2]).toBeCloseTo(0.2, 5);
    expect(reversed[3]).toBeCloseTo(0.1, 5);
  });

  it('schedules deterministic overlapping grains in granular mode', () => {
    registerSampleBuffer('test-c4', fakeBuffer(4));
    const ctx = new FakeContext();
    const patch = makePatch({
      zones: [
        {
          id: 'grain-zone',
          sampleId: 'test-c4',
          rootNote: 60,
          keyRange: { low: 0, high: 127 },
          granular: {
            enabled: true,
            grainSizeMs: 100,
            densityHz: 10,
            position: 0.5,
            positionJitter: 0,
            pitchSpreadSemitones: 0,
          },
        },
      ],
    });
    const played = triggerSamplerNote(
      ctx as unknown as BaseAudioContext,
      new FakeGain() as unknown as AudioNode,
      patch,
      60,
      100,
      0,
      0.5,
    );
    expect(played).toBe(true);
    expect(ctx.sources.length).toBeGreaterThanOrEqual(5);
    expect(ctx.sources.length).toBeLessThanOrEqual(8);
    for (const source of ctx.sources) {
      expect(source.start).toHaveBeenCalled();
      expect(source.stop).toHaveBeenCalled();
    }
    expect(ctx.sources[0]?.start.mock.calls[0]?.[1]).toBeCloseTo(
      (4 - 0.1 * 0.25) * 0.5,
      3,
    );
  });

  it('applies loop settings to the buffer source', () => {
    registerSampleBuffer('test-c4', fakeBuffer(4));
    const ctx = new FakeContext();
    const patch = makePatch({
      loop: { enabled: true, startSec: 0.5, endSec: 1.5 },
      endSec: 2,
    });

    triggerSamplerNote(
      ctx as unknown as BaseAudioContext,
      new FakeGain() as unknown as AudioNode,
      patch,
      60,
      100,
      0,
      0.5,
    );

    const source = ctx.sources[0]!;
    expect(source.loop).toBe(true);
    expect(source.loopStart).toBe(0.5);
    expect(source.loopEnd).toBe(1.5);
  });

  it('applies per-zone pan to a stereo panner before the destination', () => {
    registerSampleBuffer('test-c4', fakeBuffer());
    const ctx = new FakeContext();
    const patch = makePatch({
      pan: 0.35,
      zones: [
        {
          id: 'panned-zone',
          sampleId: 'test-c4',
          rootNote: 60,
          pan: -0.6,
          keyRange: { low: 0, high: 127 },
        },
      ],
    });

    expect(
      triggerSamplerNote(
        ctx as unknown as BaseAudioContext,
        new FakeGain() as unknown as AudioNode,
        patch,
        60,
        100,
        0.5,
        0.25,
      ),
    ).toBe(true);
    expect(ctx.panners).toHaveLength(1);
    expect(ctx.panners[0]?.pan.setValueAtTime).toHaveBeenCalledWith(-0.6, 0.5);
  });

  it('schedules crossfaded loop segments when tail room is available', () => {
    registerSampleBuffer('test-c4', fakeBuffer(4));
    const ctx = new FakeContext();
    const patch = makePatch({
      zones: [
        {
          id: 'loop-zone',
          sampleId: 'test-c4',
          rootNote: 60,
          keyRange: { low: 0, high: 127 },
          loop: {
            enabled: true,
            startSec: 0.5,
            endSec: 1.5,
            crossfadeMs: 100,
          },
        },
      ],
    });

    expect(
      triggerSamplerNote(
        ctx as unknown as BaseAudioContext,
        new FakeGain() as unknown as AudioNode,
        patch,
        60,
        100,
        0,
        3,
      ),
    ).toBe(true);
    // Initial pass + one source per crossfade iteration.
    expect(ctx.sources.length).toBeGreaterThanOrEqual(3);
    expect(ctx.sources[0]?.loop).toBe(false);
    expect(ctx.sources[0]?.start).toHaveBeenCalledWith(0, 0);
    expect(ctx.sources[1]?.start).toHaveBeenCalledWith(1.5, 0.5);
    expect(ctx.sources[1]?.stop.mock.calls[0]?.[0]).toBeCloseTo(2.62, 5);
    expect(
      ctx.gains.some((gain) =>
        gain.gain.linearRampToValueAtTime.mock.calls.some(
          ([value]) => value === 0.0001,
        ),
      ),
    ).toBe(true);
  });

  it('falls back to native looping when crossfade has no tail room', () => {
    registerSampleBuffer('test-c4', fakeBuffer(2));
    const ctx = new FakeContext();
    const patch = makePatch({
      zones: [
        {
          id: 'loop-zone',
          sampleId: 'test-c4',
          rootNote: 60,
          keyRange: { low: 0, high: 127 },
          loop: {
            enabled: true,
            startSec: 0.5,
            endSec: 2,
            crossfadeMs: 100,
          },
        },
      ],
    });

    expect(
      triggerSamplerNote(
        ctx as unknown as BaseAudioContext,
        new FakeGain() as unknown as AudioNode,
        patch,
        60,
        100,
        0,
        1,
      ),
    ).toBe(true);
    expect(ctx.sources).toHaveLength(1);
    expect(ctx.sources[0]?.loop).toBe(true);
    expect(ctx.sources[0]?.loopStart).toBe(0.5);
    expect(ctx.sources[0]?.loopEnd).toBe(2);
  });

  it('returns false and builds no nodes when the sample is not loaded', () => {
    const ctx = new FakeContext();
    const played = triggerSamplerNote(
      ctx as unknown as BaseAudioContext,
      new FakeGain() as unknown as AudioNode,
      makePatch(),
      60,
      100,
      0,
      0.5,
    );

    expect(played).toBe(false);
    expect(ctx.sources).toHaveLength(0);
    expect(ctx.gains).toHaveLength(0);
  });

  it('dispatches sampler patches through note playback', () => {
    registerSampleBuffer('test-c4', fakeBuffer());
    const ctx = new FakeContext();
    triggerPlayableNote(
      ctx as unknown as BaseAudioContext,
      new FakeGain() as unknown as AudioNode,
      { role: 'melody', samplerPatch: makePatch() },
      { pitch: 60, startBeat: 0, durationBeats: 0.5, velocity: 100 },
      2,
      0.25,
      0.5,
    );

    expect(ctx.sources).toHaveLength(1);
    expect(ctx.sources[0]!.start).toHaveBeenCalledWith(2, 0);
  });

  it('reduces an audio buffer to normalized waveform peaks', () => {
    const samples = new Float32Array([0, 0.25, -0.5, 0.1, 0.8, -0.2, 0.4, 0]);
    const buffer = {
      length: samples.length,
      sampleRate: 48000,
      duration: samples.length / 48000,
      numberOfChannels: 1,
      getChannelData: () => samples,
    } as unknown as AudioBuffer;

    const peaks = computeSamplePeaks(buffer, 4);
    expect(peaks).toHaveLength(4);
    expect(Math.max(...peaks)).toBeCloseTo(1, 5);
    // First bucket holds the loudest of [0, 0.25] = 0.25 -> 0.25 / 0.8.
    expect(peaks[0]).toBeCloseTo(0.25 / 0.8, 5);
    // Third bucket holds the loudest of [0.8, 0.2] = 0.8 -> 1.
    expect(peaks[2]).toBeCloseTo(1, 5);
  });

  it('fetches and decodes a sample into the registry', async () => {
    const ctx = new FakeContext();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => new ArrayBuffer(8),
    }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const buffer = await loadSampleBuffer(
        ctx as unknown as BaseAudioContext,
        'remote-c4',
        '/api/samples/remote-c4.wav',
      );
      expect(buffer.duration).toBe(2);
      expect(fetchMock).toHaveBeenCalledWith('/api/samples/remote-c4.wav');
      expect(ctx.decodeAudioData).toHaveBeenCalledTimes(1);
      const destination = new FakeGain();
      expect(
        triggerSamplerNote(
          ctx as unknown as BaseAudioContext,
          destination as unknown as AudioNode,
          makePatch({ sampleId: 'remote-c4' }),
          60,
          100,
          0,
          0.5,
        ),
      ).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
