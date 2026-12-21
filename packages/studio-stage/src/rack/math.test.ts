import { describe, expect, it } from 'vitest';
import {
  buildEnvelopePoints,
  buildLogFrequencies,
  computeFilterResponse,
  normToValue,
  quantizeToStep,
  sampleWaveform,
  sampleWaveformSeries,
  valueToNorm,
} from './math';

describe('knob value mapping', () => {
  it('round-trips linear values', () => {
    expect(valueToNorm(500, 0, 1000)).toBeCloseTo(0.5);
    expect(normToValue(0.5, 0, 1000)).toBeCloseTo(500);
  });

  it('round-trips logarithmic values', () => {
    const norm = valueToNorm(1000, 40, 18000, 'log');
    expect(norm).toBeGreaterThan(0.4);
    expect(normToValue(norm, 40, 18000, 'log')).toBeCloseTo(1000, 4);
  });

  it('falls back to linear when log bounds are invalid', () => {
    expect(valueToNorm(0, 0, 10, 'log')).toBe(0);
    expect(normToValue(0.5, 0, 10, 'log')).toBeCloseTo(5);
  });

  it('quantizes to the requested step', () => {
    expect(quantizeToStep(123.4, 0, 1000, 5)).toBe(125);
    expect(quantizeToStep(-4, 0, 1, 0.1)).toBe(0);
    expect(quantizeToStep(2, 0, 1, 0.1)).toBe(1);
  });
});

describe('waveform sampling', () => {
  it('returns expected canonical waveform values', () => {
    expect(sampleWaveform('sine', 0.25)).toBeCloseTo(1);
    expect(sampleWaveform('square', 0.1)).toBe(1);
    expect(sampleWaveform('square', 0.6)).toBe(-1);
    expect(sampleWaveform('triangle', 0.5)).toBeCloseTo(1);
    expect(sampleWaveform('sawtooth', 0.5)).toBeCloseTo(-1);
  });

  it('samples the requested series length and cycles', () => {
    const samples = sampleWaveformSeries('sine', 33, 2, 0);
    expect(samples).toHaveLength(33);
    expect(samples[0]).toBeCloseTo(0);
    expect(samples[4]).toBeCloseTo(1);
    expect(samples[8]).toBeCloseTo(0);
    expect(samples[16]).toBeCloseTo(0);
  });
});

describe('filter response', () => {
  it('attenuates high frequencies for a low-pass filter', () => {
    const freqs = [100, 1000, 10000];
    const db = computeFilterResponse('lowpass', 1000, 0.707, freqs);
    expect(db[0]!).toBeGreaterThan(-2);
    expect(db[2]!).toBeLessThan(-20);
  });

  it('attenuates low frequencies for a high-pass filter', () => {
    const freqs = [50, 1000, 10000];
    const db = computeFilterResponse('highpass', 1000, 0.707, freqs);
    expect(db[0]!).toBeLessThan(-20);
    expect(db[2]!).toBeGreaterThan(-2);
  });

  it('peaks around cutoff for a resonant band-pass filter', () => {
    const freqs = [100, 1000, 10000];
    const db = computeFilterResponse('bandpass', 1000, 4, freqs);
    expect(db[1]!).toBeGreaterThan(db[0]!);
    expect(db[1]!).toBeGreaterThan(db[2]!);
  });

  it('builds ascending log-spaced frequencies', () => {
    const freqs = buildLogFrequencies(20, 20000, 5);
    expect(freqs).toHaveLength(5);
    expect(freqs[0]).toBe(20);
    expect(freqs[4]).toBeCloseTo(20000, 3);
    expect(freqs[2]!).toBeGreaterThan(freqs[1]!);
  });
});

describe('envelope points', () => {
  it('builds normalized ADSR breakpoints', () => {
    const points = buildEnvelopePoints(100, 200, 0.5, 300, 100);
    expect(points).toHaveLength(5);
    expect(points[0]).toEqual({ x: 0, y: 0 });
    expect(points[1]!.y).toBe(1);
    expect(points[2]!.y).toBe(0.5);
    expect(points[3]!.y).toBe(0.5);
    expect(points[4]).toEqual({ x: 1, y: 0 });
    for (let index = 1; index < points.length; index++) {
      expect(points[index]!.x).toBeGreaterThanOrEqual(points[index - 1]!.x);
    }
  });
});
