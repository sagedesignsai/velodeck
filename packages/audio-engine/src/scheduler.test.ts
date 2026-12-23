import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TransportScheduler, type PlayableTrack } from './scheduler.js';

class FakeParam {
  value = 0;
  setValueAtTime = vi.fn();
  setTargetAtTime = vi.fn((value: number) => {
    this.value = value;
  });
  linearRampToValueAtTime = vi.fn();
  exponentialRampToValueAtTime = vi.fn();
}

class FakeNode {
  connect = vi.fn();
  disconnect = vi.fn();
}

class FakeGain extends FakeNode {
  gain = new FakeParam();
}

class FakeAnalyser extends FakeNode {
  fftSize = 0;
  smoothingTimeConstant = 0;
  getFloatTimeDomainData = vi.fn();
}

class FakeConvolver extends FakeNode {
  buffer: unknown = null;
}

class FakeDelay extends FakeNode {
  delayTime = new FakeParam();
}

class FakeBiquad extends FakeNode {
  type = 'lowpass';
  frequency = new FakeParam();
  Q = new FakeParam();
}

class FakeContext {
  state: AudioContextState = 'running';
  currentTime = 0;
  destination = new FakeNode();
  gains: FakeGain[] = [];
  resume = vi.fn(async () => {
    this.state = 'running';
  });

  createGain() {
    const gain = new FakeGain();
    this.gains.push(gain);
    return gain;
  }
  createChannelSplitter() {
    return new FakeNode();
  }
  createChannelMerger() {
    return new FakeNode();
  }
  createAnalyser() {
    return new FakeAnalyser();
  }
  createConvolver() {
    return new FakeConvolver();
  }
  createDelay() {
    return new FakeDelay();
  }
  createBiquadFilter() {
    return new FakeBiquad();
  }
  createBuffer(channels: number, _length: number, sampleRate: number) {
    const channel = new Float32Array(1);
    return {
      numberOfChannels: channels,
      sampleRate,
      getChannelData: () => channel,
    };
  }
}

const baseTrack = (overrides: Partial<PlayableTrack> = {}): PlayableTrack => ({
  id: 'track-1',
  role: 'chords',
  bars: 4,
  volume: 0.8,
  muted: false,
  solo: false,
  notes: [],
  ...overrides,
});

describe('TransportScheduler clock and graph stability', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('unlocks a suspended AudioContext from a user gesture', () => {
    const ctx = new FakeContext();
    ctx.state = 'suspended';
    const scheduler = new TransportScheduler(
      () => ctx as unknown as AudioContext,
    );
    scheduler.unlock();
    expect(ctx.resume).toHaveBeenCalledTimes(1);
  });

  it('updates notes and volume without rebuilding the live track graph', () => {
    const ctx = new FakeContext();
    const scheduler = new TransportScheduler(
      () => ctx as unknown as AudioContext,
    );
    const internal = scheduler as unknown as {
      trackGainNodes: Map<string, FakeGain>;
    };
    scheduler.unlock();
    scheduler.setTracks([baseTrack()]);
    scheduler.start(0);
    const initialGain = internal.trackGainNodes.get('track-1');
    expect(initialGain).toBeDefined();
    const initialGainCount = ctx.gains.length;

    scheduler.setTracks([
      baseTrack({
        volume: 0.55,
        notes: [{ pitch: 60, startBeat: 0, durationBeats: 1, velocity: 90 }],
      }),
    ]);

    expect(internal.trackGainNodes.get('track-1')).toBe(initialGain);
    expect(ctx.gains.length).toBe(initialGainCount);
    expect(initialGain?.gain.setTargetAtTime).toHaveBeenCalledWith(
      0.55,
      0,
      0.015,
    );
    scheduler.stop();
  });

  it('rebuilds the live graph when track structure or effects change', () => {
    const ctx = new FakeContext();
    const scheduler = new TransportScheduler(
      () => ctx as unknown as AudioContext,
    );
    const internal = scheduler as unknown as {
      trackGainNodes: Map<string, FakeGain>;
    };
    scheduler.unlock();
    scheduler.setTracks([baseTrack()]);
    scheduler.start(0);
    const initialGain = internal.trackGainNodes.get('track-1');

    scheduler.setTracks([
      baseTrack({
        effects: [
          {
            type: 'filter',
            enabled: true,
            mode: 'lowpass',
            cutoffHz: 1200,
            resonance: 0.7,
            mix: 1,
          },
        ],
      }),
    ]);
    const afterEffect = internal.trackGainNodes.get('track-1');
    expect(afterEffect).toBeDefined();
    expect(afterEffect).not.toBe(initialGain);

    scheduler.setTracks([
      baseTrack({
        effects: [
          {
            type: 'filter',
            enabled: true,
            mode: 'lowpass',
            cutoffHz: 1200,
            resonance: 0.7,
            mix: 1,
          },
        ],
      }),
      baseTrack({ id: 'track-2', volume: 0.4 }),
    ]);
    expect(internal.trackGainNodes.size).toBe(2);
    scheduler.stop();
  });
});
