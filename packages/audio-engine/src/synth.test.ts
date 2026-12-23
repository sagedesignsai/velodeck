import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalizeSynthPatch } from '@velodeck/shared';
import { midiToFrequency, triggerSynthNote } from './compiler.js';
import {
  clearSampleBuffers,
  registerSampleBuffer,
} from './sample-buffer-store.js';

class FakeParam {
  value = 0;
  setValueAtTime = vi.fn();
  linearRampToValueAtTime = vi.fn();
  exponentialRampToValueAtTime = vi.fn();
  cancelScheduledValues = vi.fn();
}

class FakeNode {
  connections: Array<FakeNode | FakeParam> = [];
  connect = vi.fn((target: FakeNode | FakeParam) => {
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
  detune = new FakeParam();
  setPeriodicWave = vi.fn();
  start = vi.fn();
  stop = vi.fn();
}

class FakeBufferSource extends FakeNode {
  buffer: unknown = null;
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  playbackRate = new FakeParam();
  start = vi.fn();
  stop = vi.fn();
}

class FakeConstantSource extends FakeNode {
  offset = new FakeParam();
  start = vi.fn();
  stop = vi.fn();
}

class FakeBiquad extends FakeNode {
  type = 'lowpass';
  frequency = new FakeParam();
  Q = new FakeParam();
  detune = new FakeParam();
}

class FakeShaper extends FakeNode {
  curve: unknown = null;
  oversample = 'none';
}

class FakeDelay extends FakeNode {
  delayTime = new FakeParam();
}

class FakePanner extends FakeNode {
  pan = new FakeParam();
}

class FakeBuffer {
  numberOfChannels: number;
  length: number;
  sampleRate: number;
  private channel: Float32Array;
  duration: number;
  constructor(channels: number, length: number, sampleRate: number) {
    this.numberOfChannels = channels;
    this.length = length;
    this.sampleRate = sampleRate;
    this.duration = length / sampleRate;
    this.channel = new Float32Array(length);
  }
  getChannelData(channel: number) {
    if (channel > 0) {
      return new Float32Array(this.length);
    }
    return this.channel;
  }
}

class FakeContext {
  sampleRate = 48000;
  gains: FakeGain[] = [];
  oscillators: FakeOscillator[] = [];
  bufferSources: FakeBufferSource[] = [];
  constants: FakeConstantSource[] = [];
  biquads: FakeBiquad[] = [];
  shapers: FakeShaper[] = [];
  delays: FakeDelay[] = [];
  panners: FakePanner[] = [];
  periodicWaves: unknown[] = [];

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
  createConstantSource() {
    const node = new FakeConstantSource();
    this.constants.push(node);
    return node;
  }
  createBiquadFilter() {
    const node = new FakeBiquad();
    this.biquads.push(node);
    return node;
  }
  createWaveShaper() {
    const node = new FakeShaper();
    this.shapers.push(node);
    return node;
  }
  createDelay() {
    const node = new FakeDelay();
    this.delays.push(node);
    return node;
  }
  createStereoPanner() {
    const node = new FakePanner();
    this.panners.push(node);
    return node;
  }
  createPeriodicWave(real: Float32Array, imag: Float32Array) {
    const wave = { real, imag };
    this.periodicWaves.push(wave);
    return wave;
  }
  createBuffer(channels: number, length: number, sampleRate: number) {
    return new FakeBuffer(channels, length, sampleRate);
  }
}

const richPatch = () =>
  normalizeSynthPatch({
    patchName: 'Rich Synth',
    oscillators: [
      {
        id: 'osc-1',
        enabled: true,
        mode: 'analog',
        waveform: 'sawtooth',
        gain: 0.7,
        unisonVoices: 2,
        unisonSpread: 0.4,
        pan: -0.1,
      },
      {
        id: 'osc-2',
        enabled: true,
        mode: 'fm',
        waveform: 'sine',
        fm: { ratio: 2, index: 2.5, feedback: 0.2 },
        gain: 0.4,
      },
      {
        id: 'osc-3',
        enabled: true,
        mode: 'wavetable',
        wavetableId: 'glass-bell',
        wtPosition: 0.6,
        gain: 0.3,
      },
    ],
    sub: { enabled: true, waveform: 'sine', octave: -1, gain: 0.25 },
    noise: { enabled: true, gain: 0.06, color: 0.5 },
    filters: [
      { enabled: true, type: 'lowpass', cutoffHz: 2200, resonance: 1.3 },
      { enabled: true, type: 'notch', cutoffHz: 900, resonance: 2.1 },
    ],
    filterRouting: 'serial',
    envelope: { attackMs: 10, decayMs: 250, sustain: 0.5, releaseMs: 300 },
    modEnvelope: {
      attackMs: 20,
      decayMs: 300,
      sustain: 0.3,
      releaseMs: 250,
      amount: 0.6,
      destination: 'filter1',
    },
    lfos: [
      { waveform: 'sine', rateHz: 3, sync: false, amount: 0.5, retrigger: true, phase: 0 },
      { waveform: 'sampleHold', rateHz: 2, sync: false, amount: 0.4, retrigger: false, phase: 0 },
    ],
    modMatrix: [
      { source: 'lfo1', destination: 'osc1Pitch', amount: 0.2 },
      { source: 'lfo2', destination: 'filter1Cutoff', amount: 0.3 },
      { source: 'velocity', destination: 'amp', amount: 0.1 },
    ],
    voice: { mode: 'poly', maxVoices: 8, glideMs: 0, pitchBendRange: 2 },
    fx: [{ type: 'saturation', drive: 0.2 }],
    macros: { cutoff: 0.65, punch: 0.5, decay: 0.5, drive: 0.05, space: 0.2 },
  });

describe('triggerSynthNote v3 DSP', () => {
  afterEach(() => {
    clearSampleBuffers();
  });

  it('schedules analog unison, FM, wavetable, sub, noise, dual filters and modulation', () => {
    const ctx = new FakeContext();
    const destination = new FakeGain();
    const patch = richPatch();
    const stopTime = triggerSynthNote(
      ctx as unknown as BaseAudioContext,
      destination as unknown as AudioNode,
      patch,
      60,
      110,
      1,
      0.5,
      0,
      { secondsPerBeat: 0.5 },
    );

    expect(stopTime).toBeGreaterThan(1.5);
    // 2 analog unison + (FM carrier + modulator) + wavetable + sub + 1 LFO oscillator
    expect(ctx.oscillators.length).toBe(7);
    expect(ctx.bufferSources.length).toBe(1);
    // Wavetable tone + noise tone + 2 filters
    expect(ctx.biquads.length).toBe(4);
    expect(ctx.biquads.some((filter) => filter.type === 'notch')).toBe(true);
    expect(ctx.periodicWaves.length).toBeGreaterThanOrEqual(2);
    expect(ctx.constants.length).toBeGreaterThanOrEqual(2); // velocity + S&H LFO
    expect(ctx.panners.length).toBeGreaterThanOrEqual(4);
    expect(ctx.oscillators.every((osc) => osc.start.mock.calls.length === 1)).toBe(true);
    expect(ctx.oscillators.every((osc) => osc.stop.mock.calls.length === 1)).toBe(true);
    expect(ctx.delays).toHaveLength(1); // FM feedback path
    // Filter envelopes and modulation routes schedule detune modulation.
    expect(
      ctx.biquads.some(
        (filter) => filter.frequency.linearRampToValueAtTime.mock.calls.length > 0,
      ),
    ).toBe(true);
    expect(
      ctx.gains.some((gain) =>
        gain.connect.mock.calls.some(([target]) => target === destination),
      ),
    ).toBe(true);
  });

  it('plays a looped sample layer alongside synth oscillators', () => {
    const ctx = new FakeContext();
    const destination = new FakeGain();
    registerSampleBuffer(
      'test-layer',
      new FakeBuffer(1, 48000, 48000) as unknown as AudioBuffer,
    );
    const patch = normalizeSynthPatch({
      patchName: 'Hybrid',
      oscillators: [{ mode: 'analog', waveform: 'sawtooth', gain: 0.6 }],
      sampleLayer: {
        enabled: true,
        sampleId: 'test-layer',
        rootNote: 60,
        gain: 0.4,
        startSec: 0.1,
        loop: true,
        loopStartSec: 0.2,
        loopEndSec: 0.8,
      },
      filters: [{ enabled: true, type: 'lowpass', cutoffHz: 6000, resonance: 0.8 }],
      envelope: { attackMs: 4, decayMs: 200, sustain: 0.5, releaseMs: 120 },
    });
    triggerSynthNote(
      ctx as unknown as BaseAudioContext,
      destination as unknown as AudioNode,
      patch,
      60,
      100,
      0,
      0.5,
    );

    const layer = ctx.bufferSources[0];
    expect(layer).toBeDefined();
    expect(layer?.loop).toBe(true);
    expect(layer?.loopStart).toBe(0.2);
    expect(layer?.loopEnd).toBe(0.8);
    expect(layer?.playbackRate.setValueAtTime).toHaveBeenCalledWith(1, 0);
    expect(layer?.start).toHaveBeenCalledWith(0, 0.1);
    expect(layer?.stop).toHaveBeenCalled();
  });

  it('glides mono notes from the previous pitch over glideMs', () => {
    const ctx = new FakeContext();
    const destination = new FakeGain();
    const patch = normalizeSynthPatch({
      patchName: 'Mono Lead',
      oscillators: [{ mode: 'analog', waveform: 'sawtooth', gain: 0.8 }],
      filters: [{ enabled: true, type: 'lowpass', cutoffHz: 2600, resonance: 1 }],
      envelope: { attackMs: 4, decayMs: 200, sustain: 0.4, releaseMs: 120 },
      voice: { mode: 'mono', maxVoices: 1, glideMs: 120, pitchBendRange: 2 },
    });
    triggerSynthNote(
      ctx as unknown as BaseAudioContext,
      destination as unknown as AudioNode,
      patch,
      72,
      100,
      0.25,
      0.5,
      0,
      { glideFromPitch: 60, secondsPerBeat: 0.5 },
    );
    const mainOsc = ctx.oscillators[0]!;
    expect(mainOsc.frequency.setValueAtTime).toHaveBeenCalledWith(
      midiToFrequency(60),
      0.25,
    );
    expect(mainOsc.frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(
      midiToFrequency(72),
      0.25 + 0.12,
    );
  });
});
