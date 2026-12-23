import type { Waveform } from '@velodeck/shared';

export type FilterResponseMode = 'lowpass' | 'highpass' | 'bandpass' | 'notch';

export type KnobCurve = 'linear' | 'log';

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function valueToNorm(
  value: number,
  min: number,
  max: number,
  curve: KnobCurve = 'linear',
): number {
  if (max <= min) return 0;
  if (curve === 'log' && min > 0 && value > 0) {
    return clamp(Math.log(value / min) / Math.log(max / min), 0, 1);
  }
  return clamp((value - min) / (max - min), 0, 1);
}

export function normToValue(
  norm: number,
  min: number,
  max: number,
  curve: KnobCurve = 'linear',
): number {
  const t = clamp(norm, 0, 1);
  if (curve === 'log' && min > 0 && max > min) {
    return min * Math.pow(max / min, t);
  }
  return min + t * (max - min);
}

export function quantizeToStep(value: number, min: number, max: number, step?: number): number {
  const clamped = clamp(value, min, max);
  if (!step || step <= 0) return clamped;
  const snapped = Math.round((clamped - min) / step) * step + min;
  const decimals = Math.min(6, Math.max(0, Math.ceil(-Math.log10(step)) + 1));
  return Number(clamp(snapped, min, max).toFixed(decimals));
}

/** Deterministic single-cycle waveform sample in [-1, 1]. */
export function sampleWaveform(type: Waveform, phase: number): number {
  const t = phase - Math.floor(phase);
  switch (type) {
    case 'sine':
      return Math.sin(2 * Math.PI * t);
    case 'triangle':
      return 2 * Math.abs(2 * (t - Math.floor(t + 0.5))) - 1;
    case 'sawtooth':
      return 2 * (t - Math.floor(t + 0.5));
    case 'square':
      return t < 0.5 ? 1 : -1;
    default:
      return Math.sin(2 * Math.PI * t);
  }
}

export function sampleWaveformSeries(
  type: Waveform,
  sampleCount: number,
  cycles: number,
  phase = 0,
): number[] {
  const count = Math.max(2, Math.floor(sampleCount));
  return Array.from({ length: count }, (_, index) => {
    const t = index / (count - 1);
    return sampleWaveform(type, t * cycles + phase);
  });
}

/**
 * Computes a biquad magnitude response in dB across the supplied frequencies.
 * Uses the RBJ cookbook coefficients and a 48 kHz reference sample rate so the
 * graph stays stable regardless of the live AudioContext rate.
 */
export function computeFilterResponse(
  mode: FilterResponseMode,
  cutoffHz: number,
  resonance: number,
  frequencies: readonly number[],
  sampleRate = 48000,
): number[] {
  const cutoff = clamp(cutoffHz, 10, sampleRate * 0.49);
  const q = clamp(resonance, 0.1, 20);
  const w0 = (2 * Math.PI * cutoff) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * q);

  let b0: number;
  let b1: number;
  let b2: number;
  if (mode === 'highpass') {
    b0 = (1 + cosW0) / 2;
    b1 = -(1 + cosW0);
    b2 = (1 + cosW0) / 2;
  } else if (mode === 'notch') {
    b0 = 1;
    b1 = -2 * cosW0;
    b2 = 1;
  } else if (mode === 'bandpass') {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
  } else {
    b0 = (1 - cosW0) / 2;
    b1 = 1 - cosW0;
    b2 = (1 - cosW0) / 2;
  }
  const a0 = 1 + alpha;
  const a1 = -2 * cosW0;
  const a2 = 1 - alpha;

  return frequencies.map((frequency) => {
    const f = clamp(frequency, 5, sampleRate * 0.49);
    const w = (2 * Math.PI * f) / sampleRate;
    const cos1 = Math.cos(w);
    const sin1 = Math.sin(w);
    const cos2 = Math.cos(2 * w);
    const sin2 = Math.sin(2 * w);

    const numReal = b0 + b1 * cos1 + b2 * cos2;
    const numImag = -(b1 * sin1 + b2 * sin2);
    const denReal = a0 + a1 * cos1 + a2 * cos2;
    const denImag = -(a1 * sin1 + a2 * sin2);

    const numMag = Math.hypot(numReal, numImag);
    const denMag = Math.max(1e-9, Math.hypot(denReal, denImag));
    const magnitude = Math.max(1e-6, numMag / denMag);
    return 20 * Math.log10(magnitude);
  });
}

export interface EnvelopePoint {
  x: number;
  y: number;
}

/** Normalized ADSR shape in a 0..1 box (y=1 is peak). */
export function buildEnvelopePoints(
  attackMs: number,
  decayMs: number,
  sustain: number,
  releaseMs: number,
  holdMs?: number,
): EnvelopePoint[] {
  const attack = Math.max(0, attackMs);
  const decay = Math.max(0, decayMs);
  const release = Math.max(0, releaseMs);
  const level = clamp(sustain, 0, 1);
  const hold =
    holdMs ??
    clamp((attack + decay + release) * 0.16, 90, 420);
  const total = Math.max(1, attack + decay + hold + release);
  const xAttack = attack / total;
  const xDecay = (attack + decay) / total;
  const xHold = (attack + decay + hold) / total;
  return [
    { x: 0, y: 0 },
    { x: xAttack, y: 1 },
    { x: xDecay, y: level },
    { x: xHold, y: level },
    { x: 1, y: 0 },
  ];
}

export function buildLogFrequencies(minHz = 20, maxHz = 20000, count = 96): number[] {
  const safeMin = Math.max(1, minHz);
  const safeMax = Math.max(safeMin * 1.01, maxHz);
  return Array.from({ length: Math.max(2, Math.floor(count)) }, (_, index) => {
    const t = index / (Math.max(2, Math.floor(count)) - 1);
    return safeMin * Math.pow(safeMax / safeMin, t);
  });
}

/** Approximate three-band EQ magnitude response for the rack graph. */
export function computeEqResponse(
  lowGainDb: number,
  midGainDb: number,
  midFreqHz: number,
  highGainDb: number,
  frequencies: readonly number[],
): number[] {
  const midFreq = clamp(midFreqHz, 50, 18000);
  return frequencies.map((frequency) => {
    const f = Math.max(10, frequency);
    const low = lowGainDb / (1 + Math.pow(f / 180, 2));
    const highRatio = Math.pow(f / 6000, 2);
    const high = (highGainDb * highRatio) / (1 + highRatio);
    const x = Math.log2(f / midFreq) / 0.8;
    const mid = midGainDb * Math.exp(-0.5 * x * x);
    return clamp(low + mid + high, -24, 24);
  });
}
