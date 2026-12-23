/* VeloDeck AudioWorklet playback engine.
 * Runs transport scheduling, voice allocation, synthesis, sampling, drum
 * synthesis, track FX/sends and mixing on the audio render thread.
 * This file is served as a plain module to AudioWorklet.addModule(), so it is
 * dependency-free and intentionally keeps all DSP in one place.
 */

const TAU = Math.PI * 2;
const PREVIEW_ID = '__preview__';
const MAX_ACTIVE_VOICES = 192;
const STATUS_INTERVAL_FRAMES = 1024;
const RENDER_SCRATCH_SIZE = 256;

const SOURCE_CODES = {
  lfo1: 0,
  lfo2: 1,
  ampEnv: 2,
  modEnv: 3,
  velocity: 4,
  modWheel: 5,
  pitchBend: 6,
  keytrack: 7,
  macroCutoff: 8,
  macroPunch: 9,
  macroDecay: 10,
  macroDrive: 11,
  macroSpace: 12,
};

const DEST_CODES = {
  osc1Pitch: 0,
  osc2Pitch: 1,
  osc3Pitch: 2,
  osc1Level: 3,
  osc2Level: 4,
  osc3Level: 5,
  osc1Pan: 6,
  osc2Pan: 7,
  osc3Pan: 8,
  osc1FmIndex: 9,
  osc2FmIndex: 10,
  osc3FmIndex: 11,
  osc1WtPosition: 12,
  osc2WtPosition: 13,
  osc3WtPosition: 14,
  filter1Cutoff: 15,
  filter2Cutoff: 16,
  amp: 17,
  fx: 18,
};

const DEFAULT_DRUM_PADS = {
  36: { id: 'default-36', midiNote: 36, label: 'Kick', enabled: true, source: { kind: 'synth', voice: 'kick', pitchHz: 52, decayMs: 220, tone: 0.5 }, level: 1, pan: 0, mute: false, solo: false, sendA: 0, sendB: 0 },
  38: { id: 'default-38', midiNote: 38, label: 'Snare', enabled: true, source: { kind: 'synth', voice: 'snare', pitchHz: 190, decayMs: 150, tone: 0.6 }, level: 1, pan: 0, mute: false, solo: false, sendA: 0, sendB: 0 },
  39: { id: 'default-39', midiNote: 39, label: 'Clap', enabled: true, source: { kind: 'synth', voice: 'clap', decayMs: 160, tone: 0.7 }, level: 1, pan: 0, mute: false, solo: false, sendA: 0, sendB: 0 },
  42: { id: 'default-42', midiNote: 42, label: 'Closed Hat', enabled: true, source: { kind: 'synth', voice: 'closedHat', decayMs: 70, tone: 0.8 }, level: 1, pan: 0, mute: false, solo: false, sendA: 0, sendB: 0 },
  45: { id: 'default-45', midiNote: 45, label: 'Tom', enabled: true, source: { kind: 'synth', voice: 'tom', pitchHz: 110, decayMs: 240, tone: 0.45 }, level: 1, pan: 0, mute: false, solo: false, sendA: 0, sendB: 0 },
  46: { id: 'default-46', midiNote: 46, label: 'Open Hat', enabled: true, source: { kind: 'synth', voice: 'openHat', decayMs: 260, tone: 0.75 }, level: 1, pan: 0, mute: false, solo: false, sendA: 0, sendB: 0 },
  51: { id: 'default-51', midiNote: 51, label: 'Rim', enabled: true, source: { kind: 'synth', voice: 'rim', pitchHz: 420, decayMs: 55, tone: 0.7 }, level: 1, pan: 0, mute: false, solo: false, sendA: 0, sendB: 0 },
};

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function safeNumber(value, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function midiToFrequency(midiNote) {
  return 440 * Math.pow(2, (midiNote - 69) / 12);
}

function panGains(pan) {
  const p = clamp(safeNumber(pan, 0), -1, 1);
  const angle = ((p + 1) * Math.PI) / 4;
  return [Math.cos(angle), Math.sin(angle)];
}

function strokeBalance(pan) {
  const p = clamp(safeNumber(pan, 0), -1, 1);
  if (p >= 0) return [Math.cos((p * Math.PI) / 2), 1];
  return [1, Math.cos((-p * Math.PI) / 2)];
}

function lfoWaveSample(waveform, phase) {
  const p = phase - Math.floor(phase);
  switch (waveform) {
    case 'triangle':
      return 4 * Math.abs(p - 0.5) - 1;
    case 'sawtooth':
      return 2 * p - 1;
    case 'square':
      return p < 0.5 ? 1 : -1;
    case 'sampleHold':
      return 0;
    default:
      return Math.sin(TAU * p);
  }
}

function lfoWaveCode(waveform) {
  switch (waveform) {
    case 'triangle':
      return 1;
    case 'sawtooth':
      return 2;
    case 'square':
      return 3;
    case 'sampleHold':
      return 4;
    default:
      return 0;
  }
}

function lfoWaveByCode(code, phase) {
  const p = phase - Math.floor(phase);
  switch (code) {
    case 1:
      return 4 * Math.abs(p - 0.5) - 1;
    case 2:
      return 2 * p - 1;
    case 3:
      return p < 0.5 ? 1 : -1;
    case 4:
      return 0;
    default:
      return Math.sin(TAU * p);
  }
}

function hashText(text) {
  let seed = 0x243f6a88;
  for (let i = 0; i < text.length; i++) {
    seed = (Math.imul(seed, 31) + text.charCodeAt(i)) | 0;
  }
  return seed;
}

function sampleHoldValue(seed, step) {
  let value = (seed ^ Math.imul(step + 1, 0x45d9f3b)) | 0;
  value ^= value << 13;
  value ^= value >>> 17;
  value ^= value << 5;
  return ((value >>> 0) / 0xffffffff) * 2 - 1;
}

function polyBlep(phase, dt) {
  if (dt <= 0) return 0;
  if (phase < dt) {
    const t = phase / dt;
    return t + t - t * t - 1;
  }
  if (phase > 1 - dt) {
    const t = (phase - 1) / dt;
    return t * t + t + t + 1;
  }
  return 0;
}

function oscWaveSample(code, phase, dt) {
  switch (code) {
    case 1: // triangle
      return 1 - 4 * Math.abs(phase - 0.5);
    case 2: // sawtooth
      return 2 * phase - 1 - polyBlep(phase, dt);
    case 3: // square
      return (
        (phase < 0.5 ? 1 : -1) +
        polyBlep(phase, dt) -
        polyBlep((phase + 0.5) % 1, dt)
      );
    case 4: // pulse 25%
      return (
        (phase < 0.25 ? 1 : -1) +
        polyBlep(phase, dt) -
        polyBlep((phase + 0.75) % 1, dt)
      );
    default:
      return Math.sin(TAU * phase);
  }
}

function waveformCode(waveform) {
  switch (waveform) {
    case 'triangle':
      return 1;
    case 'sawtooth':
      return 2;
    case 'square':
      return 3;
    case 'pulse':
      return 4;
    default:
      return 0;
  }
}

function waveformCodeSimple(waveform) {
  switch (waveform) {
    case 'triangle':
      return 1;
    case 'sawtooth':
      return 2;
    case 'square':
      return 3;
    default:
      return 0;
  }
}

function syncDivisionBeats(division) {
  switch (division) {
    case '1/1':
      return 4;
    case '1/2':
      return 2;
    case '1/4':
      return 1;
    case '1/8':
      return 0.5;
    default:
      return 0.25;
  }
}

function wavetableLookup(table, position, phase) {
  if (!table || !table.positions) return 0;
  const pos = clamp(safeNumber(position, 0.35), 0, 1) * (table.positions.length - 1);
  const p0 = Math.floor(pos);
  const p1 = Math.min(table.positions.length - 1, p0 + 1);
  const mix = pos - p0;
  const size = table.size;
  const ph = (phase - Math.floor(phase)) * size;
  const i0 = Math.floor(ph);
  const i1 = (i0 + 1) % size;
  const frac = ph - i0;
  const a0 = table.positions[p0];
  const a1 = table.positions[p1];
  const v0 = a0[i0] + (a0[i1] - a0[i0]) * frac;
  const v1 = a1[i0] + (a1[i1] - a1[i0]) * frac;
  return v0 + (v1 - v0) * mix;
}

const ANALOG_TABLE_HARMONIC_CAPS = [2, 8, 32];

function buildAnalogTable(waveCode, maxHarmonics) {
  const size = 1024;
  const table = new Float32Array(size + 1);
  let peak = 0;
  for (let i = 0; i < size; i++) {
    const t = i / size;
    const angle = TAU * t;
    let value = 0;
    if (waveCode === 0) {
      value = Math.sin(angle);
    } else if (waveCode === 1) {
      for (let n = 1; n <= maxHarmonics; n += 2) {
        const sign = ((n - 1) / 2) % 2 === 0 ? 1 : -1;
        value += (sign * Math.sin(n * angle)) / (n * n);
      }
    } else if (waveCode === 2) {
      for (let n = 1; n <= maxHarmonics; n++) {
        const sign = n % 2 === 1 ? 1 : -1;
        value += (sign * Math.sin(n * angle)) / n;
      }
    } else if (waveCode === 3) {
      for (let n = 1; n <= maxHarmonics; n += 2) {
        value += Math.sin(n * angle) / n;
      }
    } else {
      // 25% pulse
      const duty = 0.25;
      for (let n = 1; n <= maxHarmonics; n++) {
        value += ((2 * Math.sin(Math.PI * n * duty)) / (n * Math.PI)) * Math.cos(n * angle);
      }
    }
    table[i] = value;
    if (Math.abs(value) > peak) peak = Math.abs(value);
  }
  if (peak > 0.0001) {
    for (let i = 0; i < size; i++) table[i] /= peak;
  }
  table[size] = table[0];
  return table;
}

function createAnalogTables() {
  const tables = [];
  for (let waveCode = 0; waveCode < 5; waveCode++) {
    const mips = [];
    for (const cap of ANALOG_TABLE_HARMONIC_CAPS) {
      mips.push(buildAnalogTable(waveCode, waveCode === 0 ? 1 : cap));
    }
    tables.push(mips);
  }
  return tables;
}

function selectAnalogTable(analogTables, waveCode, frequency, sr) {
  const code = waveCode >= 0 && waveCode <= 4 ? waveCode : 0;
  const mips = analogTables[code];
  if (code === 0) return mips[0];
  const allowed = Math.max(1, Math.floor((sr * 0.45) / Math.max(20, frequency)));
  if (allowed >= ANALOG_TABLE_HARMONIC_CAPS[2]) return mips[2];
  if (allowed >= ANALOG_TABLE_HARMONIC_CAPS[1]) return mips[1];
  return mips[0];
}

function fillBlendedWavetable(table, position, out) {
  if (!table || !table.positions || table.positions.length === 0) return false;
  const pos = clamp(safeNumber(position, 0.35), 0, 1) * (table.positions.length - 1);
  const p0 = Math.floor(pos);
  const p1 = Math.min(table.positions.length - 1, p0 + 1);
  const mix = pos - p0;
  const a0 = table.positions[p0];
  const a1 = table.positions[p1];
  const size = table.size;
  if (!a0 || !a1 || out.length < size) return false;
  for (let i = 0; i < size; i++) {
    out[i] = a0[i] + (a1[i] - a0[i]) * mix;
  }
  if (out.length > size) out[size] = out[0];
  return true;
}

function buildWavetableTable(def) {
  const positions = 9;
  const size = 1024;
  const result = { positions: [], size };
  const mellow = Array.isArray(def.mellow) ? def.mellow : [];
  const bright = Array.isArray(def.bright) ? def.bright : [];
  const harmonics = Math.max(mellow.length, bright.length, 1);
  for (let p = 0; p < positions; p++) {
    const t = p / (positions - 1);
    const coeffs = new Float64Array(harmonics);
    let peak = 0;
    for (let h = 0; h < harmonics; h++) {
      const m = safeNumber(mellow[h], 0);
      const b = safeNumber(bright[h], 0);
      const c = m * (1 - t) + b * t;
      coeffs[h] = c;
      if (Math.abs(c) > peak) peak = Math.abs(c);
    }
    if (peak > 0) {
      for (let h = 0; h < harmonics; h++) coeffs[h] /= peak;
    }
    const table = new Float32Array(size);
    let maxAbs = 0;
    for (let i = 0; i < size; i++) {
      const angle = (TAU * i) / size;
      let value = 0;
      for (let h = 0; h < harmonics; h++) {
        if (coeffs[h] !== 0) value += coeffs[h] * Math.sin(angle * (h + 1));
      }
      table[i] = value;
      if (Math.abs(value) > maxAbs) maxAbs = Math.abs(value);
    }
    if (maxAbs > 0.0001) {
      for (let i = 0; i < size; i++) table[i] /= maxAbs;
    }
    result.positions.push(table);
  }
  return result;
}

/* ------------------------------- Biquad --------------------------------- */

function createBiquad() {
  return {
    b0: 1,
    b1: 0,
    b2: 0,
    a1: 0,
    a2: 0,
    x1L: 0,
    x2L: 0,
    y1L: 0,
    y2L: 0,
    x1R: 0,
    x2R: 0,
    y1R: 0,
    y2R: 0,
  };
}

function resetBiquad(st) {
  st.x1L = 0;
  st.x2L = 0;
  st.y1L = 0;
  st.y2L = 0;
  st.x1R = 0;
  st.x2R = 0;
  st.y1R = 0;
  st.y2R = 0;
}

function setBiquadCoeffs(st, type, freq, q, sr) {
  const f = clamp(safeNumber(freq, 1000), 20, sr * 0.48);
  const Q = clamp(safeNumber(q, 1), 0.05, 30);
  const w0 = (TAU * f) / sr;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  let b0 = 1;
  let b1 = 0;
  let b2 = 0;
  let a0 = 1;
  let a1 = 0;
  let a2 = 0;
  if (type === 'highpass') {
    const alpha = sin / (2 * Q);
    b0 = (1 + cos) / 2;
    b1 = -(1 + cos);
    b2 = (1 + cos) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else if (type === 'bandpass') {
    const alpha = sin / (2 * Q);
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else if (type === 'notch') {
    const alpha = sin / (2 * Q);
    b0 = 1;
    b1 = -2 * cos;
    b2 = 1;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else {
    const alpha = sin / (2 * Q);
    b0 = (1 - cos) / 2;
    b1 = 1 - cos;
    b2 = (1 - cos) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  }
  st.b0 = b0 / a0;
  st.b1 = b1 / a0;
  st.b2 = b2 / a0;
  st.a1 = a1 / a0;
  st.a2 = a2 / a0;
}

function setEqBiquadCoeffs(st, type, freq, q, gainDb, sr) {
  const f = clamp(safeNumber(freq, 1000), 20, sr * 0.48);
  const Q = clamp(safeNumber(q, 0.9), 0.1, 20);
  const gain = clamp(safeNumber(gainDb, 0), -24, 24);
  if (Math.abs(gain) < 0.01) {
    st.b0 = 1;
    st.b1 = 0;
    st.b2 = 0;
    st.a1 = 0;
    st.a2 = 0;
    return;
  }
  const A = Math.pow(10, gain / 40);
  const w0 = (TAU * f) / sr;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  let b0 = 1;
  let b1 = 0;
  let b2 = 0;
  let a0 = 1;
  let a1 = 0;
  let a2 = 0;
  if (type === 'lowshelf') {
    const alpha = (sin / 2) * Math.SQRT2;
    const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;
    b0 = A * (A + 1 - (A - 1) * cos + twoSqrtAAlpha);
    b1 = 2 * A * (A - 1 - (A + 1) * cos);
    b2 = A * (A + 1 - (A - 1) * cos - twoSqrtAAlpha);
    a0 = A + 1 + (A - 1) * cos + twoSqrtAAlpha;
    a1 = -2 * (A - 1 + (A + 1) * cos);
    a2 = A + 1 + (A - 1) * cos - twoSqrtAAlpha;
  } else if (type === 'highshelf') {
    const alpha = (sin / 2) * Math.SQRT2;
    const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;
    b0 = A * (A + 1 + (A - 1) * cos + twoSqrtAAlpha);
    b1 = -2 * A * (A - 1 + (A + 1) * cos);
    b2 = A * (A + 1 + (A - 1) * cos - twoSqrtAAlpha);
    a0 = A + 1 - (A - 1) * cos + twoSqrtAAlpha;
    a1 = 2 * (A - 1 - (A + 1) * cos);
    a2 = A + 1 - (A - 1) * cos - twoSqrtAAlpha;
  } else {
    const alpha = sin / (2 * Q);
    b0 = 1 + alpha * A;
    b1 = -2 * cos;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a1 = -2 * cos;
    a2 = 1 - alpha / A;
  }
  st.b0 = b0 / a0;
  st.b1 = b1 / a0;
  st.b2 = b2 / a0;
  st.a1 = a1 / a0;
  st.a2 = a2 / a0;
}

function bqProcessLeft(st, x) {
  const y =
    st.b0 * x + st.b1 * st.x1L + st.b2 * st.x2L - st.a1 * st.y1L - st.a2 * st.y2L;
  st.x2L = st.x1L;
  st.x1L = x;
  st.y2L = st.y1L;
  st.y1L = y;
  return y;
}

function bqProcessRight(st, x) {
  const y =
    st.b0 * x + st.b1 * st.x1R + st.b2 * st.x2R - st.a1 * st.y1R - st.a2 * st.y2R;
  st.x2R = st.x1R;
  st.x1R = x;
  st.y2R = st.y1R;
  st.y1R = y;
  return y;
}

/* ------------------------------- FX stages ------------------------------- */

function createFxStage(effect, sr) {
  if (!effect || typeof effect !== 'object') return null;
  const type = effect.type;
  if (type === 'saturation') {
    return {
      type: 'saturation',
      mode: effect.mode === 'distortion' ? 'distortion' : 'saturation',
      drive: clamp(safeNumber(effect.drive, 0), 0, 1),
      tone: clamp(safeNumber(effect.tone, 0.65), 0, 1),
      mix: clamp(safeNumber(effect.mix, 1), 0, 1),
      lpL: 0,
      lpR: 0,
    };
  }
  if (type === 'filter') {
    const stage = {
      type: 'filter',
      mode: effect.mode === 'highpass' || effect.mode === 'bandpass' ? effect.mode : 'lowpass',
      cutoffHz: clamp(safeNumber(effect.cutoffHz, 12000), 40, 18000),
      resonance: clamp(safeNumber(effect.resonance, 0.8), 0.1, 20),
      mix: clamp(safeNumber(effect.mix, 1), 0, 1),
      bq: createBiquad(),
    };
    setBiquadCoeffs(stage.bq, stage.mode, stage.cutoffHz, stage.resonance, sr);
    return stage;
  }
  if (type === 'delay' || type === 'tapeEcho') {
    const maxSamples = Math.max(2, Math.ceil(1.5 * sr) + 4);
    const delaySamples = clamp(
      Math.round((safeNumber(effect.timeMs, 280) / 1000) * sr),
      1,
      maxSamples - 2,
    );
    const stage = {
      type: 'delay',
      tape: type === 'tapeEcho',
      delaySamples,
      feedback: clamp(safeNumber(effect.feedback, 0.3), 0, 0.85),
      mix: clamp(safeNumber(effect.mix, type === 'tapeEcho' ? 0.24 : 0.2), 0, 1),
      toneHz: clamp(safeNumber(effect.toneHz, 4800), 200, 18000),
      bufferL: new Float32Array(maxSamples),
      bufferR: new Float32Array(maxSamples),
      maxSamples,
      writeIndex: 0,
      lpL: 0,
      lpR: 0,
      tailSec: (safeNumber(effect.timeMs, 280) / 1000) * 4,
    };
    return stage;
  }
  if (type === 'reverb') {
    const decaySec = clamp(safeNumber(effect.decaySec, 1.4), 0.15, 10);
    const scale = sr / 44100;
    const combBase = [1116, 1277, 1422];
    const allpassBase = [556];
    const makeCombs = (offsetSeed) =>
      combBase.map((base, index) => {
        const length = Math.max(2, Math.round((base + offsetSeed + (index % 2) * 11) * scale));
        const delaySec = length / sr;
        const feedback = clamp(Math.pow(10, (-3 * delaySec) / decaySec), 0.01, 0.975);
        return { buf: new Float32Array(length), idx: 0, lp: 0, feedback };
      });
    const makeAllpasses = (offsetSeed) =>
      allpassBase.map((base) => ({
        buf: new Float32Array(Math.max(2, Math.round((base + offsetSeed) * scale))),
        idx: 0,
      }));
    return {
      type: 'reverb',
      mix: clamp(safeNumber(effect.mix, 0.2), 0, 1),
      tailSec: decaySec * 1.2,
      combL: makeCombs(0),
      combR: makeCombs(23),
      allpassL: makeAllpasses(0),
      allpassR: makeAllpasses(23),
    };
  }
  if (type === 'chorus') {
    const maxSamples = Math.max(2, Math.ceil(0.09 * sr) + 4);
    return {
      type: 'chorus',
      rateHz: clamp(safeNumber(effect.rateHz, 0.8), 0.02, 12),
      depthSec: clamp(safeNumber(effect.depthMs, 9) / 1000 / 2, 0.0005, 0.02),
      mix: clamp(safeNumber(effect.mix, 0.25), 0, 1),
      bufferL: new Float32Array(maxSamples),
      bufferR: new Float32Array(maxSamples),
      maxSamples,
      writeIndex: 0,
      phase: 0,
      tailSec: 0.35,
    };
  }
  if (type === 'eq') {
    const low = createBiquad();
    const mid = createBiquad();
    const high = createBiquad();
    setEqBiquadCoeffs(low, 'lowshelf', 180, 0.9, safeNumber(effect.lowGainDb, 0), sr);
    setEqBiquadCoeffs(mid, 'peaking', safeNumber(effect.midFreqHz, 1000), 0.9, safeNumber(effect.midGainDb, 0), sr);
    setEqBiquadCoeffs(high, 'highshelf', 6000, 0.9, safeNumber(effect.highGainDb, 0), sr);
    return {
      type: 'eq',
      mix: clamp(safeNumber(effect.mix, 1), 0, 1),
      stages: [low, mid, high],
    };
  }
  if (type === 'compressor') {
    const attackSec = clamp(safeNumber(effect.attackMs, 10) / 1000, 0.0001, 1);
    const releaseSec = clamp(safeNumber(effect.releaseMs, 180) / 1000, 0.005, 5);
    return {
      type: 'compressor',
      thresholdDb: clamp(safeNumber(effect.thresholdDb, -18), -80, 0),
      ratio: clamp(safeNumber(effect.ratio, 4), 1, 30),
      attackCoef: 1 - Math.exp(-1 / (attackSec * sr)),
      releaseCoef: 1 - Math.exp(-1 / (releaseSec * sr)),
      makeup: Math.pow(10, clamp(safeNumber(effect.makeupDb, 0), 0, 24) / 20),
      mix: clamp(safeNumber(effect.mix, 1), 0, 1),
      env: 0,
      reductionDb: 0,
    };
  }
  if (type === 'phaser') {
    const maxSamples = Math.max(2, Math.ceil(0.06 * sr) + 4);
    return {
      type: 'phaser',
      mode: effect.mode === 'flanger' ? 'flanger' : 'phaser',
      rateHz: clamp(safeNumber(effect.rateHz, 0.45), 0.02, 12),
      depth: clamp(safeNumber(effect.depth, 0.6), 0, 1),
      feedback: clamp(safeNumber(effect.feedback, 0.35), 0, 0.85),
      mix: clamp(safeNumber(effect.mix, 0.35), 0, 1),
      bufferL: new Float32Array(maxSamples),
      bufferR: new Float32Array(maxSamples),
      maxSamples,
      writeIndex: 0,
      phase: 0,
      allpassL: [0, 0, 0, 0],
      allpassR: [0, 0, 0, 0],
      allpassInL: [0, 0, 0, 0],
      allpassInR: [0, 0, 0, 0],
      tailSec: 0.35,
    };
  }
  return null;
}

function resetFxStage(stage) {
  if (!stage) return;
  if (stage.type === 'saturation') {
    stage.lpL = 0;
    stage.lpR = 0;
  } else if (stage.type === 'filter') {
    resetBiquad(stage.bq);
  } else if (stage.type === 'delay') {
    stage.bufferL.fill(0);
    stage.bufferR.fill(0);
    stage.writeIndex = 0;
    stage.lpL = 0;
    stage.lpR = 0;
  } else if (stage.type === 'reverb') {
    for (const comb of stage.combL) {
      comb.buf.fill(0);
      comb.idx = 0;
      comb.lp = 0;
    }
    for (const comb of stage.combR) {
      comb.buf.fill(0);
      comb.idx = 0;
      comb.lp = 0;
    }
    for (const ap of stage.allpassL) {
      ap.buf.fill(0);
      ap.idx = 0;
    }
    for (const ap of stage.allpassR) {
      ap.buf.fill(0);
      ap.idx = 0;
    }
  } else if (stage.type === 'chorus') {
    stage.bufferL.fill(0);
    stage.bufferR.fill(0);
    stage.writeIndex = 0;
    stage.phase = 0;
  } else if (stage.type === 'eq') {
    for (const bq of stage.stages) resetBiquad(bq);
  } else if (stage.type === 'compressor') {
    stage.env = 0;
    stage.reductionDb = 0;
  } else if (stage.type === 'phaser') {
    stage.bufferL.fill(0);
    stage.bufferR.fill(0);
    stage.writeIndex = 0;
    stage.phase = 0;
    stage.allpassL.fill(0);
    stage.allpassR.fill(0);
    stage.allpassInL.fill(0);
    stage.allpassInR.fill(0);
  }
}

function saturateCheck(value) {
  return Number.isFinite(value) ? clamp(value, -4, 4) : 0;
}

function processSaturationStage(stage, L, R, frames, sr) {
  const mix = stage.mix;
  const drive = stage.drive;
  const modeK = stage.mode === 'distortion' ? 32 : 11;
  const k = drive <= 0.001 ? 0 : drive * modeK;
  const norm = k > 0 ? Math.tanh(k) : 1;
  const toneHz = clamp(400 * Math.pow(45, stage.tone), 300, 18000);
  const lpCoef = 1 - Math.exp((-TAU * toneHz) / sr);
  let lpL = stage.lpL;
  let lpR = stage.lpR;
  for (let i = 0; i < frames; i++) {
    const dryL = saturateCheck(L[i]);
    const dryR = saturateCheck(R[i]);
    let wetL = k > 0 ? Math.tanh(dryL * k) / norm : dryL;
    let wetR = k > 0 ? Math.tanh(dryR * k) / norm : dryR;
    lpL += lpCoef * (wetL - lpL);
    lpR += lpCoef * (wetR - lpR);
    wetL = lpL;
    wetR = lpR;
    L[i] = dryL * (1 - mix) + wetL * mix;
    R[i] = dryR * (1 - mix) + wetR * mix;
  }
  stage.lpL = lpL;
  stage.lpR = lpR;
}

function processFilterStage(stage, L, R, frames) {
  const mix = stage.mix;
  const bq = stage.bq;
  for (let i = 0; i < frames; i++) {
    const dryL = L[i];
    const dryR = R[i];
    const wetL = bqProcessLeft(bq, dryL);
    const wetR = bqProcessRight(bq, dryR);
    L[i] = dryL * (1 - mix) + wetL * mix;
    R[i] = dryR * (1 - mix) + wetR * mix;
  }
}

function processDelayStage(stage, L, R, frames, sr) {
  const max = stage.maxSamples;
  const delay = stage.delaySamples;
  const feedback = stage.feedback;
  const mix = stage.mix;
  let idx = stage.writeIndex;
  let lpL = stage.lpL;
  let lpR = stage.lpR;
  const lpCoef = stage.tape ? 1 - Math.exp((-TAU * stage.toneHz) / sr) : 1;
  for (let i = 0; i < frames; i++) {
    const readIndex = idx - delay >= 0 ? idx - delay : idx - delay + max;
    const dryL = saturateCheck(L[i]);
    const dryR = saturateCheck(R[i]);
    let wetL = stage.bufferL[readIndex];
    let wetR = stage.bufferR[readIndex];
    if (stage.tape) {
      lpL += lpCoef * (wetL - lpL);
      lpR += lpCoef * (wetR - lpR);
      wetL = lpL;
      wetR = lpR;
    }
    L[i] = dryL * (1 - mix) + wetL * mix;
    R[i] = dryR * (1 - mix) + wetR * mix;
    stage.bufferL[idx] = clamp(dryL + wetL * feedback, -4, 4);
    stage.bufferR[idx] = clamp(dryR + wetR * feedback, -4, 4);
    idx++;
    if (idx >= max) idx = 0;
  }
  stage.writeIndex = idx;
  stage.lpL = lpL;
  stage.lpR = lpR;
}

function processReverbStage(stage, L, R, frames) {
  const lc0 = stage.combL[0];
  const lc1 = stage.combL[1];
  const lc2 = stage.combL[2];
  const rc0 = stage.combR[0];
  const rc1 = stage.combR[1];
  const rc2 = stage.combR[2];
  const lap = stage.allpassL[0];
  const rap = stage.allpassR[0];
  const lb0 = lc0.buf;
  const lb1 = lc1.buf;
  const lb2 = lc2.buf;
  const rb0 = rc0.buf;
  const rb1 = rc1.buf;
  const rb2 = rc2.buf;
  const lab = lap.buf;
  const rab = rap.buf;
  const ln0 = lb0.length;
  const ln1 = lb1.length;
  const ln2 = lb2.length;
  const rn0 = rb0.length;
  const rn1 = rb1.length;
  const rn2 = rb2.length;
  const lan = lab.length;
  const ran = rab.length;
  const lfb0 = lc0.feedback;
  const lfb1 = lc1.feedback;
  const lfb2 = lc2.feedback;
  const rfb0 = rc0.feedback;
  const rfb1 = rc1.feedback;
  const rfb2 = rc2.feedback;
  let li0 = lc0.idx;
  let li1 = lc1.idx;
  let li2 = lc2.idx;
  let ri0 = rc0.idx;
  let ri1 = rc1.idx;
  let ri2 = rc2.idx;
  let lai = lap.idx;
  let rai = rap.idx;
  let llp0 = lc0.lp;
  let llp1 = lc1.lp;
  let llp2 = lc2.lp;
  let rlp0 = rc0.lp;
  let rlp1 = rc1.lp;
  let rlp2 = rc2.lp;
  const mix = stage.mix;
  const dryGain = 1 - mix;
  const wetGain = mix * 0.3;

  for (let i = 0; i < frames; i++) {
    const dryL = saturateCheck(L[i]);
    const dryR = saturateCheck(R[i]);

    let outL = lb0[li0];
    llp0 = outL * 0.7 + llp0 * 0.3;
    lb0[li0] = dryL + llp0 * lfb0;
    if (++li0 >= ln0) li0 = 0;
    let sumL = outL;

    outL = lb1[li1];
    llp1 = outL * 0.7 + llp1 * 0.3;
    lb1[li1] = dryL + llp1 * lfb1;
    if (++li1 >= ln1) li1 = 0;
    sumL += outL;

    outL = lb2[li2];
    llp2 = outL * 0.7 + llp2 * 0.3;
    lb2[li2] = dryL + llp2 * lfb2;
    if (++li2 >= ln2) li2 = 0;
    sumL += outL;

    let yL = sumL / 3;
    const lapOut = lab[lai];
    const apL = -yL + lapOut;
    lab[lai] = yL + lapOut * 0.5;
    if (++lai >= lan) lai = 0;
    yL = apL;

    let outR = rb0[ri0];
    rlp0 = outR * 0.7 + rlp0 * 0.3;
    rb0[ri0] = dryR + rlp0 * rfb0;
    if (++ri0 >= rn0) ri0 = 0;
    let sumR = outR;

    outR = rb1[ri1];
    rlp1 = outR * 0.7 + rlp1 * 0.3;
    rb1[ri1] = dryR + rlp1 * rfb1;
    if (++ri1 >= rn1) ri1 = 0;
    sumR += outR;

    outR = rb2[ri2];
    rlp2 = outR * 0.7 + rlp2 * 0.3;
    rb2[ri2] = dryR + rlp2 * rfb2;
    if (++ri2 >= rn2) ri2 = 0;
    sumR += outR;

    let yR = sumR / 3;
    const rapOut = rab[rai];
    const apR = -yR + rapOut;
    rab[rai] = yR + rapOut * 0.5;
    if (++rai >= ran) rai = 0;
    yR = apR;

    L[i] = dryL * dryGain + yL * wetGain;
    R[i] = dryR * dryGain + yR * wetGain;
  }

  lc0.idx = li0;
  lc1.idx = li1;
  lc2.idx = li2;
  rc0.idx = ri0;
  rc1.idx = ri1;
  rc2.idx = ri2;
  lap.idx = lai;
  rap.idx = rai;
  lc0.lp = llp0;
  lc1.lp = llp1;
  lc2.lp = llp2;
  rc0.lp = rlp0;
  rc1.lp = rlp1;
  rc2.lp = rlp2;
}

function processChorusStage(stage, L, R, frames, sr) {
  const max = stage.maxSamples;
  const baseSamples = 0.014 * sr;
  const depthSamples = stage.depthSec * sr;
  const phaseInc = (TAU * stage.rateHz) / sr;
  let idx = stage.writeIndex;
  let phase = stage.phase;
  const mix = stage.mix;
  for (let i = 0; i < frames; i++) {
    const mod = Math.sin(phase) * depthSamples;
    const delay = clamp(baseSamples + mod, 1, max - 2);
    let readPos = idx - delay;
    while (readPos < 0) readPos += max;
    const i0 = Math.floor(readPos);
    const frac = readPos - i0;
    const i1 = i0 + 1 >= max ? 0 : i0 + 1;
    const wetL = stage.bufferL[i0] * (1 - frac) + stage.bufferL[i1] * frac;
    const wetR = stage.bufferR[i0] * (1 - frac) + stage.bufferR[i1] * frac;
    const dryL = saturateCheck(L[i]);
    const dryR = saturateCheck(R[i]);
    stage.bufferL[idx] = dryL;
    stage.bufferR[idx] = dryR;
    L[i] = dryL * (1 - mix) + wetL * mix;
    R[i] = dryR * (1 - mix) + wetR * mix;
    idx++;
    if (idx >= max) idx = 0;
    phase += phaseInc;
    if (phase >= TAU) phase -= TAU;
  }
  stage.writeIndex = idx;
  stage.phase = phase;
}

function processEqStage(stage, L, R, frames) {
  const mix = stage.mix;
  const stages = stage.stages;
  for (let i = 0; i < frames; i++) {
    const dryL = L[i];
    const dryR = R[i];
    let l = dryL;
    let r = dryR;
    for (let s = 0; s < stages.length; s++) {
      l = bqProcessLeft(stages[s], l);
      r = bqProcessRight(stages[s], r);
    }
    L[i] = dryL * (1 - mix) + l * mix;
    R[i] = dryR * (1 - mix) + r * mix;
  }
}

function processCompressorStage(stage, L, R, frames) {
  const threshold = stage.thresholdDb;
  const ratio = stage.ratio;
  const makeup = stage.makeup;
  const mix = stage.mix;
  const attack = stage.attackCoef;
  const release = stage.releaseCoef;
  let env = stage.env;
  let reduction = 0;
  for (let i = 0; i < frames; i++) {
    const dryL = saturateCheck(L[i]);
    const dryR = saturateCheck(R[i]);
    const peak = Math.max(Math.abs(dryL), Math.abs(dryR), 1e-6);
    env += (peak > env ? attack : release) * (peak - env);
    if (env < 1e-6) env = 1e-6;
    const envDb = 20 * Math.log10(env);
    const over = envDb - threshold;
    let gain = makeup;
    if (over > 0) {
      const compressedDb = threshold + over / ratio;
      gain *= Math.pow(10, (compressedDb - envDb) / 20);
      reduction = -(over * (1 - 1 / ratio));
    } else {
      gain = makeup;
      reduction = 0;
    }
    const wetL = dryL * gain;
    const wetR = dryR * gain;
    L[i] = dryL * (1 - mix) + wetL * mix;
    R[i] = dryR * (1 - mix) + wetR * mix;
  }
  stage.env = env;
  stage.reductionDb = reduction;
}

function processPhaserStage(stage, L, R, frames, sr) {
  const mix = stage.mix;
  if (stage.mode === 'flanger') {
    const max = stage.maxSamples;
    const phaseInc = (TAU * stage.rateHz) / sr;
    let idx = stage.writeIndex;
    let phase = stage.phase;
    const base = 0.004 * sr;
    const depth = (0.002 + stage.depth * 0.003) * sr;
    for (let i = 0; i < frames; i++) {
      const delay = clamp(base + Math.sin(phase) * depth, 1, max - 2);
      let readPos = idx - delay;
      while (readPos < 0) readPos += max;
      const i0 = Math.floor(readPos);
      const frac = readPos - i0;
      const i1 = i0 + 1 >= max ? 0 : i0 + 1;
      const wetL = stage.bufferL[i0] * (1 - frac) + stage.bufferL[i1] * frac;
      const wetR = stage.bufferR[i0] * (1 - frac) + stage.bufferR[i1] * frac;
      const dryL = saturateCheck(L[i]);
      const dryR = saturateCheck(R[i]);
      stage.bufferL[idx] = clamp(dryL + wetL * stage.feedback, -4, 4);
      stage.bufferR[idx] = clamp(dryR + wetR * stage.feedback, -4, 4);
      L[i] = dryL * (1 - mix) + wetL * mix;
      R[i] = dryR * (1 - mix) + wetR * mix;
      idx++;
      if (idx >= max) idx = 0;
      phase += phaseInc;
      if (phase >= TAU) phase -= TAU;
    }
    stage.writeIndex = idx;
    stage.phase = phase;
    return;
  }
  const phaseInc = (TAU * stage.rateHz) / sr;
  let phase = stage.phase;
  for (let i = 0; i < frames; i++) {
    const lfo = Math.sin(phase) * stage.depth;
    const dryL = saturateCheck(L[i]);
    const dryR = saturateCheck(R[i]);
    let l = dryL;
    let r = dryR;
    for (let s = 0; s < 4; s++) {
      const freq = 220 * Math.pow(2, s * 1.2) * (1 + lfo * 0.5);
      const g = clamp((Math.tan(Math.PI * clamp(freq, 40, sr * 0.45) / sr) - 1) / (Math.tan(Math.PI * clamp(freq, 40, sr * 0.45) / sr) + 1), -0.95, 0.95);
      const yL = -g * l + stage.allpassInL[s] + g * stage.allpassL[s];
      const yR = -g * r + stage.allpassInR[s] + g * stage.allpassR[s];
      stage.allpassInL[s] = l;
      stage.allpassInR[s] = r;
      stage.allpassL[s] = yL;
      stage.allpassR[s] = yR;
      l = yL;
      r = yR;
    }
    L[i] = dryL * (1 - mix) + l * mix;
    R[i] = dryR * (1 - mix) + r * mix;
    phase += phaseInc;
    if (phase >= TAU) phase -= TAU;
  }
  stage.phase = phase;
}

function processFxStage(stage, L, R, frames, sr, scratchL, scratchR) {
  if (!stage) return;
  switch (stage.type) {
    case 'saturation':
      processSaturationStage(stage, L, R, frames, sr);
      break;
    case 'filter':
      processFilterStage(stage, L, R, frames);
      break;
    case 'delay':
      processDelayStage(stage, L, R, frames, sr);
      break;
    case 'reverb':
      processReverbStage(stage, L, R, frames);
      break;
    case 'chorus':
      processChorusStage(stage, L, R, frames, sr);
      break;
    case 'eq':
      processEqStage(stage, L, R, frames);
      break;
    case 'compressor':
      processCompressorStage(stage, L, R, frames);
      break;
    case 'phaser':
      processPhaserStage(stage, L, R, frames, sr);
      break;
    default:
      break;
  }
}

function processFxChain(stages, L, R, frames, sr, scratchL, scratchR) {
  for (let i = 0; i < stages.length; i++) {
    processFxStage(stages[i], L, R, frames, sr, scratchL, scratchR);
  }
}

/* ------------------------------ patch helpers ---------------------------- */

function resolveEffectivePatch(patch) {
  const macros = patch && patch.macros ? patch.macros : {};
  const cutoff = clamp(safeNumber(macros.cutoff, 0.65), 0, 1);
  const punch = clamp(safeNumber(macros.punch, 0.5), 0, 1);
  const decay = clamp(safeNumber(macros.decay, 0.5), 0, 1);
  const drive = clamp(safeNumber(macros.drive, 0.2), 0, 1);
  const space = clamp(safeNumber(macros.space, 0.25), 0, 1);
  const envelope = patch && patch.envelope ? patch.envelope : {};
  const attackScale = Math.max(0.2, 1.5 - punch);
  const decayScale = 0.35 + decay * 1.4;
  return {
    cutoffMultiplier: 0.25 + cutoff * 2.5,
    attackSec: (safeNumber(envelope.attackMs, 10) * attackScale) / 1000,
    decaySec: (safeNumber(envelope.decayMs, 250) * decayScale) / 1000,
    sustain: clamp(safeNumber(envelope.sustain, 0.6), 0, 1),
    releaseSec: (safeNumber(envelope.releaseMs, 220) * decayScale) / 1000,
    drive,
    space,
  };
}

function resolveDrumBus(kit) {
  const raw = kit && kit.bus ? kit.bus : { drive: 0.2, tone: 0.75, glue: 0.2, room: 0.12, level: 0.9, sendA: 0.1, sendB: 0.06 };
  const macros = kit && kit.macros ? kit.macros : {};
  const drive = clamp(safeNumber(raw.drive, 0.2) + clamp(safeNumber(macros.drive, 0.25), 0, 1) * 0.35, 0, 1);
  const tone = clamp(safeNumber(raw.tone, 0.75) * (0.5 + clamp(safeNumber(macros.cutoff, 0.75), 0, 1) * 0.7), 0, 1);
  const room = clamp(safeNumber(raw.room, 0.12) + clamp(safeNumber(macros.space, 0.15), 0, 1) * 0.45, 0, 1);
  return {
    drive,
    tone,
    glue: clamp(safeNumber(raw.glue, 0.2), 0, 1),
    room,
    level: clamp(safeNumber(raw.level, 0.9), 0, 1.5),
    sendA: clamp(safeNumber(raw.sendA, 0.1), 0, 1),
    sendB: clamp(safeNumber(raw.sendB, 0.06), 0, 1),
  };
}

function drumToneCutoff(tone) {
  return clamp(400 * Math.pow(45, clamp(tone, 0, 1)), 300, 20000);
}

function defaultPad(midiNote) {
  const found = DEFAULT_DRUM_PADS[midiNote];
  if (found) return found;
  return {
    id: `default-${midiNote}`,
    midiNote,
    label: 'Perc',
    enabled: true,
    source: { kind: 'synth', voice: 'perc', pitchHz: 320, decayMs: 120, tone: 0.5 },
    level: 1,
    pan: 0,
    mute: false,
    solo: false,
    sendA: 0,
    sendB: 0,
  };
}

function defaultDrumPitch(voice) {
  switch (voice) {
    case 'kick':
      return 52;
    case 'logDrum':
      return 82;
    case 'tom':
      return 110;
    case 'snare':
      return 190;
    case 'clap':
      return 1400;
    case 'rim':
      return 420;
    case 'closedHat':
    case 'openHat':
      return 6500;
    default:
      return 320;
  }
}

function findSamplerZone(zones, midiNote, velocity) {
  if (!Array.isArray(zones) || zones.length === 0) return null;
  const keyCandidates = zones.filter(
    (zone) => midiNote >= zone.keyRange.low && midiNote <= zone.keyRange.high,
  );
  let pool = keyCandidates;
  if (pool.length === 0) {
    pool = [...zones].sort((left, right) => {
      const ld = midiNote < left.keyRange.low ? left.keyRange.low - midiNote : midiNote > left.keyRange.high ? midiNote - left.keyRange.high : 0;
      const rd = midiNote < right.keyRange.low ? right.keyRange.low - midiNote : midiNote > right.keyRange.high ? midiNote - right.keyRange.high : 0;
      return ld - rd;
    });
  }
  const safeVel = Math.max(1, Math.min(127, Math.round(velocity)));
  const velocityCandidates = pool.filter(
    (zone) => safeVel >= zone.velocityRange.low && safeVel <= zone.velocityRange.high,
  );
  if (velocityCandidates.length > 0) return velocityCandidates[0];
  const velocityDistance = (zone) =>
    safeVel < zone.velocityRange.low
      ? zone.velocityRange.low - safeVel
      : safeVel > zone.velocityRange.high
        ? safeVel - zone.velocityRange.high
        : 0;
  return [...pool].sort((l, r) => velocityDistance(l) - velocityDistance(r))[0] || pool[0];
}

/* ------------------------------- voice pool ------------------------------ */

function createGrains() {
  const grains = [];
  for (let i = 0; i < 12; i++) {
    grains.push({ active: false, pos: 0, inc: 0, age: 0, dur: 1, vel: 0 });
  }
  return grains;
}

function createOscStatic() {
  return {
    enabled: false,
    mode: 0,
    waveCode: 0,
    wtTable: new Float32Array(1025),
    wtValid: false,
    unison: 1,
    voiceGain: 0,
    baseFreq: 0,
    pitchEnvRatio: 1,
    pitchEnvCoef: 1,
    pitchEnvRemaining: 0,
    fmRatio: 2,
    fmIndex: 2,
    fmFeedback: 0,
    renderGain: 0,
    renderPitchMul: 1,
    renderPanMod: 0,
    renderFmIndex: 2,
    renderTable: null,
    detuneFactors: new Float64Array(5),
    pan: new Float64Array(5),
    panL: new Float64Array(5),
    panR: new Float64Array(5),
  };
}

function createVoiceObject() {
  return {
    active: false,
    dying: false,
    kind: '',
    busId: '',
    trackId: '',
    role: '',
    patch: null,
    zones: null,
    drumKit: null,
    startedFrame: 0,
    age: 0,
    gateSamples: 1,
    peak: 0.2,
    sustainLevel: 0.1,
    attackSamples: 1,
    decaySamples: 1,
    releaseSamples: 1,
    gateSec: 0.2,
    envValue: 0,
    envStage: 0,
    decayPos: 0,
    decayMul: 1,
    releasePos: 0,
    releaseStart: 1,
    releaseMul: 1,
    velGain: 0.8,
    midiNote: 60,
    tuneSemitones: 0,
    pan: 0,
    panL: 1,
    panR: 1,
    oscStatics: [createOscStatic(), createOscStatic(), createOscStatic()],
    glideRatio: 1,
    glideCoef: 1,
    glideRemaining: 0,
    subDt: 0,
    subGain: 0,
    subWaveCode: 0,
    subTable: null,
    layerGain: 0,
    layerPanL: 1,
    layerPanR: 1,
    layerLoop: false,
    layerLoopStart: 0,
    layerLoopEnd: 0,
    layerEndFrame: 0,
    filterCount: 0,
    filterRoutingParallel: false,
    filterTypes: [null, null],
    filterBase: new Float64Array(2),
    filterRes: new Float64Array(2),
    filterDrive: new Float64Array(2),
    filterOriginalIndex: new Int8Array(2),
    phase: new Float64Array(16),
    fmPhase: new Float64Array(16),
    fmPrev: new Float64Array(16),
    oscNoiseStates: new Uint32Array(16),
    subPhase: 0,
    noiseState: 0x9e3779b9,
    noiseLp: 0,
    sampleLayerPos: 0,
    sampleLayerStep: 0,
    sampleLayerSample: null,
    sampleLayerConfig: null,
    sampleLayerReverse: false,
    modScratch: new Float64Array(19),
    samplePos: 0,
    sampleStep: 0,
    sampleReverse: false,
    sampleEndFrame: 0,
    sampleLoopValid: false,
    sampleLoopStart: 0,
    sampleLoopEnd: 0,
    sample: null,
    zone: null,
    grains: createGrains(),
    grainClock: 0,
    grainIndex: 0,
    grainConfig: null,
    grainBaseRate: 0,
    grainJitterSeed: 0,
    filterA: createBiquad(),
    filterB: createBiquad(),
    resolved: null,
    routes: [],
    modEnvParams: null,
    lfoParams: null,
    glideFromPitch: null,
    glideMs: 0,
    legato: false,
    // drum fields
    drumType: '',
    drumPhase: 0,
    drumBaseHz: 0,
    drumStartHz: 0,
    drumSweepSamples: 1,
    drumNoiseFilter: createBiquad(),
    drumBodyPhase: 0,
    drumBodyEnabled: false,
    drumBodyHz: 0,
    drumBodyEnv: 0,
    drumBodyEnvMul: 0.9999,
    drumEnv: 0,
    drumEnvMul: 0.9999,
    drumDecaySamples: 1,
    drumSampleDurSamples: 0,
    drumPadLevel: 1,
    drumPadSendA: 0,
    drumPadSendB: 0,
    drumTone: 0.5,
    toneNorm: 0.5,
    sourceTune: 0,
  };
}

/* --------------------------------- engine -------------------------------- */

class VeloDeckEngineProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.sr = sampleRate;
    this.samples = new Map();
    this.wavetables = new Map();
    this.analogTables = createAnalogTables();
    this.tracks = [];
    this.trackById = new Map();
    this.buses = new Map();
    this.previewBus = null;
    this.events = [];
    this.eventCursor = 0;
    this.quantumEvents = [];
    this.isPlaying = false;
    this.transportBeat = 0;
    this.bpm = 113;
    this.loopBeats = 16;
    this.masterVolume = 0.85;
    this.anySolo = false;
    this.sendBusesConfig = null;
    this.sendStates = {
      a: { stage: null, effectSig: '', level: 0.8, pan: 0, enabled: true },
      b: { stage: null, effectSig: '', level: 0.75, pan: 0, enabled: true },
    };
    this.sendInL = [new Float32Array(RENDER_SCRATCH_SIZE), new Float32Array(RENDER_SCRATCH_SIZE)];
    this.sendInR = [new Float32Array(RENDER_SCRATCH_SIZE), new Float32Array(RENDER_SCRATCH_SIZE)];
    this.sendScratchL = new Float32Array(RENDER_SCRATCH_SIZE);
    this.sendScratchR = new Float32Array(RENDER_SCRATCH_SIZE);
    this.fxScratchL = new Float32Array(RENDER_SCRATCH_SIZE);
    this.fxScratchR = new Float32Array(RENDER_SCRATCH_SIZE);
    this.masterL = new Float32Array(RENDER_SCRATCH_SIZE);
    this.masterR = new Float32Array(RENDER_SCRATCH_SIZE);
    this.voices = [];
    this.voicePool = [];
    this.frameCounter = 0;
    this.statusCounter = 0;
    this.trackLevels = new Map();
    this.trackReductions = new Map();
    this.masterPeakL = 0;
    this.masterPeakR = 0;
    this.masterSumSqL = 0;
    this.masterSumSqR = 0;
    this.lastMasterLevels = { left: 0, right: 0 };
    this.sampleCount = 0;
    this.missingSamples = new Set();
    this.nanDetected = false;
    this.renderTimeAccum = 0;
    this.renderTimeMax = 0;
    this.renderQuanta = 0;
    this.pendingPreviewSamples = new Set();
    this.port.onmessage = (event) => {
      try {
        this.handleMessage(event.data);
      } catch (error) {
        this.port.postMessage({
          type: 'error',
          message: error instanceof Error ? error.message : String(error),
        });
      }
    };
    this.postStatus();
  }

  handleMessage(message) {
    if (!message || typeof message !== 'object') return;
    switch (message.type) {
      case 'set-wavetables':
        this.wavetables.clear();
        for (const def of message.wavetables || []) {
          if (def && def.id) this.wavetables.set(def.id, buildWavetableTable(def));
        }
        break;
      case 'set-master-volume':
        this.masterVolume = clamp(safeNumber(message.volume, 0.85), 0, 1);
        break;
      case 'set-transport':
        this.applyTransport(message.bpm, message.loopBeats);
        break;
      case 'set-send-buses':
        this.applySendBuses(message.buses);
        break;
      case 'set-tracks':
        this.applyTracks(message.tracks || []);
        break;
      case 'load-sample': {
        const channels = (message.channels || []).filter((ch) => ch instanceof Float32Array);
        const length = Math.max(0, Math.floor(safeNumber(message.length, channels[0] ? channels[0].length : 0)));
        if (length > 0 && channels.length > 0) {
          this.samples.set(message.id, {
            channels,
            length,
            sampleRate: Math.max(1000, safeNumber(message.sampleRate, this.sr)),
          });
          this.missingSamples.delete(message.id);
          if (this.previewBus && this.previewBus.track) {
            // A newly arrived sample can now feed preview voices without any
            // additional state changes.
          }
        }
        break;
      }
      case 'start':
        this.startTransport(message.startBeat);
        break;
      case 'stop':
        this.stopTransport();
        break;
      case 'audition':
        this.handleAudition(message);
        break;
      default:
        break;
    }
  }

  applyTransport(bpm, loopBeats) {
    this.bpm = clamp(safeNumber(bpm, 113), 20, 400);
    const nextLoop = Math.max(0.25, safeNumber(loopBeats, 16));
    this.loopBeats = nextLoop;
    if (this.transportBeat >= nextLoop) this.transportBeat = this.transportBeat % nextLoop;
    if (this.isPlaying) this.resetCursorAtTransport();
  }

  applySendBuses(buses) {
    this.sendBusesConfig = buses;
    if (!buses) return;
    for (const id of ['a', 'b']) {
      const cfg = buses[id];
      const state = this.sendStates[id];
      if (!cfg) continue;
      state.enabled = Boolean(cfg.enabled);
      state.level = clamp(safeNumber(cfg.level, 0.8), 0, 1.5);
      state.pan = clamp(safeNumber(cfg.pan, 0), -1, 1);
      const effect = cfg.effect;
      const effectSig =
        effect && effect.enabled
          ? JSON.stringify({ ...effect, mix: 1 })
          : 'dry';
      if (effectSig !== state.effectSig) {
        state.effectSig = effectSig;
        state.stage =
          effect && effect.enabled
            ? createFxStage({ ...effect, mix: 1 }, this.sr)
            : null;
      }
    }
  }

  applyTracks(tracks) {
    this.tracks = tracks;
    this.trackById = new Map();
    for (const track of tracks) this.trackById.set(track.id, track);
    this.anySolo = tracks.some((track) => track.solo);
    const present = new Set();
    for (const track of tracks) {
      present.add(track.id);
      const existing = this.buses.get(track.id);
      if (existing) {
        this.configureBus(existing, track, false);
      } else {
        const bus = this.createBus(track.id, track);
        this.buses.set(track.id, bus);
      }
    }
    for (const id of [...this.buses.keys()]) {
      if (!present.has(id)) {
        this.buses.delete(id);
        for (const voice of this.voices) {
          if (voice.busId === id) voice.dying = true;
        }
      }
    }
    this.rebuildEvents();
    if (this.isPlaying) this.resetCursorAtTransport();
  }

  rebuildEvents() {
    const events = [];
    for (const track of this.tracks) {
      for (const hit of track.hits || []) {
        if (!(hit.startBeat >= 0)) continue;
        events.push({ beat: hit.startBeat, trackId: track.id, hit });
      }
    }
    events.sort(
      (a, b) =>
        a.beat - b.beat ||
        (a.hit.pitch || 0) - (b.hit.pitch || 0) ||
        (a.trackId < b.trackId ? -1 : a.trackId > b.trackId ? 1 : 0),
    );
    this.events = events;
  }

  createBus(id, track) {
    const bus = {
      id,
      track,
      isPreview: id === PREVIEW_ID,
      mixL: new Float32Array(RENDER_SCRATCH_SIZE),
      mixR: new Float32Array(RENDER_SCRATCH_SIZE),
      gate: 1,
      lastLevel: 0,
      fxSignature: '__unset__',
      stages: [],
      compressors: [],
      effectIndices: [],
      drumChain: [],
      drumBus: null,
      isDrums: false,
      voiceActive: false,
      silentFrames: 0,
      tailFrames: 0,
    };
    this.configureBus(bus, track, true);
    return bus;
  }

  configureBus(bus, track, force) {
    const sig = track.fxSignature || '';
    bus.track = track;
    if (force || sig !== bus.fxSignature) {
      bus.fxSignature = sig;
      bus.isDrums = track.role === 'drums' && Boolean(track.drumKit);
      bus.effectIndices = [];
      if (bus.isDrums) {
        const effective = resolveDrumBus(track.drumKit);
        bus.drumBus = effective;
        const chain = [];
        if (effective.drive > 0.02) {
          chain.push(createFxStage({ type: 'saturation', mode: 'saturation', drive: effective.drive, tone: 0.8, mix: 1 }, this.sr));
        }
        chain.push(createFxStage({ type: 'filter', mode: 'lowpass', cutoffHz: drumToneCutoff(effective.tone), resonance: 0.7, mix: 1 }, this.sr));
        if (effective.glue > 0.02) {
          chain.push(
            createFxStage(
              {
                type: 'compressor',
                thresholdDb: -8 - effective.glue * 24,
                ratio: 1 + effective.glue * 7,
                attackMs: 5 + (1 - effective.glue) * 20,
                releaseMs: 80 + effective.glue * 220,
                makeupDb: 0,
                mix: 1,
              },
              this.sr,
            ),
          );
        }
        if (effective.room > 0.02) {
          chain.push(
            createFxStage(
              {
                type: 'reverb',
                decaySec: 0.35 + effective.room * 1.1,
                mix: Math.min(0.55, effective.room * 0.55),
              },
              this.sr,
            ),
          );
        }
        bus.drumChain = chain.filter(Boolean);
      } else {
        bus.drumChain = [];
        bus.drumBus = null;
      }
      bus.stages = this.buildTrackStages(track);
      bus.compressors = bus.stages.filter(
        (stage) => stage && stage.type === 'compressor' && stage.effectIndex !== undefined,
      );
      let maxTail = 0;
      for (const stage of bus.drumChain) {
        if (stage && stage.tailSec > maxTail) maxTail = stage.tailSec;
      }
      for (const stage of bus.stages) {
        if (stage && stage.tailSec > maxTail) maxTail = stage.tailSec;
      }
      bus.tailFrames = Math.max(0.05, maxTail) * this.sr;
      this.trackReductions.delete(bus.id);
    }
  }

  buildTrackStages(track) {
    const configs = [];
    if (track.role !== 'drums') {
      const patch = track.synthPatch || track.samplerPatch;
      for (const fx of (patch && patch.fx) || []) {
        if (!fx) continue;
        if (fx.type === 'saturation') {
          configs.push({
            effect: {
              type: 'saturation',
              mode: 'saturation',
              drive: safeNumber(fx.drive, 0.2),
              tone: 0.65,
              mix: 1,
            },
          });
        } else if (fx.type === 'delay') {
          configs.push({
            effect: {
              type: 'delay',
              timeMs: safeNumber(fx.timeMs, 280),
              feedback: safeNumber(fx.feedback, 0.3),
              mix: safeNumber(fx.mix, 0.2),
            },
          });
        } else if (fx.type === 'reverb') {
          configs.push({
            mergeableReverb: true,
            effect: {
              type: 'reverb',
              decaySec: safeNumber(fx.decaySec, 1.4),
              mix: safeNumber(fx.mix, 0.2),
            },
          });
        }
      }
      const space = clamp(safeNumber(patch && patch.macros && patch.macros.space, 0), 0, 1);
      if (space > 0.02) {
        configs.push({
          mergeableReverb: true,
          effect: {
            type: 'reverb',
            decaySec: 1.8,
            mix: Math.min(0.55, space * 0.5),
          },
        });
      }
    }
    const effects = Array.isArray(track.effects) ? track.effects : [];
    for (let index = 0; index < effects.length; index++) {
      const effect = effects[index];
      if (!effect || !effect.enabled) continue;
      configs.push({ effect, effectIndex: index, mergeableReverb: false });
    }
    // Merge adjacent patch/space reverbs into a single stage. This preserves
    // the combined wet level and longer decay while cutting render-thread load.
    const merged = [];
    for (const entry of configs) {
      const last = merged[merged.length - 1];
      if (
        entry.mergeableReverb &&
        entry.effect.type === 'reverb' &&
        last &&
        last.mergeableReverb &&
        last.effect.type === 'reverb'
      ) {
        const mix1 = clamp(safeNumber(last.effect.mix, 0.2), 0, 1);
        const mix2 = clamp(safeNumber(entry.effect.mix, 0.2), 0, 1);
        last.effect = {
          type: 'reverb',
          decaySec: Math.max(
            safeNumber(last.effect.decaySec, 1.4),
            safeNumber(entry.effect.decaySec, 1.4),
          ),
          mix: 1 - (1 - mix1) * (1 - mix2),
        };
        continue;
      }
      merged.push({ ...entry });
    }
    const stages = [];
    for (const entry of merged) {
      const stage = createFxStage(entry.effect, this.sr);
      if (!stage) continue;
      if (entry.effectIndex !== undefined) stage.effectIndex = entry.effectIndex;
      stages.push(stage);
    }
    return stages;
  }

  startTransport(startBeat) {
    // Clear transport voices; keep audition/preview tails intact.
    for (const voice of this.voices) {
      if (voice.busId !== PREVIEW_ID) voice.dying = true;
    }
    this.lastSynthPitch = new Map();
    this.resetTransportFx();
    const beat = Math.max(0, safeNumber(startBeat, 0));
    this.transportBeat = this.loopBeats > 0 ? beat % this.loopBeats : 0;
    this.isPlaying = true;
    this.resetCursorAtTransport();
    this.masterPeakL = 0;
    this.masterPeakR = 0;
    this.masterSumSqL = 0;
    this.masterSumSqR = 0;
    this.sampleCount = 0;
  }

  stopTransport() {
    this.isPlaying = false;
    this.transportBeat = 0;
    for (const voice of this.voices) {
      if (voice.busId !== PREVIEW_ID) voice.dying = true;
    }
    this.lastSynthPitch = new Map();
    this.resetTransportFx();
    this.postStatus();
  }

  resetTransportFx() {
    for (const bus of this.buses.values()) {
      for (const stage of bus.drumChain) resetFxStage(stage);
      for (const stage of bus.stages) resetFxStage(stage);
    }
    for (const id of ['a', 'b']) {
      resetFxStage(this.sendStates[id].stage);
    }
    for (let i = 0; i < 2; i++) {
      this.sendInL[i].fill(0);
      this.sendInR[i].fill(0);
    }
    for (const bus of this.buses.values()) {
      bus.mixL.fill(0);
      bus.mixR.fill(0);
      bus.gate = 1;
      bus.lastLevel = 0;
    }
    this.trackLevels.clear();
    this.trackReductions.clear();
  }

  resetCursorAtTransport() {
    const beat = this.transportBeat;
    const events = this.events;
    let low = 0;
    let high = events.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (events[mid].beat < beat - 1e-7) low = mid + 1;
      else high = mid;
    }
    this.eventCursor = low;
  }

  handleAudition(message) {
    const track = message.track;
    if (!track) return;
    const id = PREVIEW_ID;
    let bus = this.previewBus;
    if (!bus) {
      bus = this.createBus(id, track);
      this.previewBus = bus;
    } else {
      this.configureBus(bus, track, true);
      resetFxStageBus(bus);
    }
    const patch = track.synthPatch || track.samplerPatch;
    const resolved = patch ? resolveEffectivePatch(patch) : null;
    const durationSec =
      safeNumber(message.durationSec, 0) ||
      (resolved
        ? Math.max(0.35, resolved.attackSec + resolved.decaySec + 0.15)
        : 0.35);
    const hit = {
      pitch: clamp(Math.round(safeNumber(message.midiNote, 60)), 0, 127),
      velocity: clamp(Math.round(safeNumber(message.velocity, 108)), 1, 127),
      startBeat: 0,
      durationBeats: 0,
      pan: 0,
      tune: 0,
    };
    this.triggerNote(bus, track, hit, durationSec);
  }

  postStatus() {
    const tracks = {};
    for (const [id, level] of this.trackLevels.entries()) tracks[id] = level;
    const reductions = {};
    for (const [id, map] of this.trackReductions.entries()) {
      const obj = {};
      for (const [index, value] of map.entries()) obj[index] = value;
      reductions[id] = obj;
    }
    let activeVoices = 0;
    for (const voice of this.voices) if (voice.active) activeVoices++;
    const renderMsAvg = this.renderQuanta > 0 ? this.renderTimeAccum / this.renderQuanta : 0;
    const renderMsMax = this.renderTimeMax;
    this.renderTimeAccum = 0;
    this.renderTimeMax = 0;
    this.renderQuanta = 0;
    this.port.postMessage({
      type: 'status',
      playing: this.isPlaying,
      beat: this.isPlaying ? this.transportBeat : 0,
      master: this.lastMasterLevels || { left: 0, right: 0 },
      tracks,
      reductions,
      activeVoices,
      renderMsAvg,
      renderMsMax,
      missingSamples: [...this.missingSamples],
      nanDetected: this.nanDetected,
    });
  }

  /* ------------------------------ triggering ----------------------------- */

  acquireVoice(busId, trackId, kind, role) {
    let voice = null;
    for (let i = 0; i < this.voicePool.length; i++) {
      const candidate = this.voicePool[i];
      if (!candidate.active) {
        voice = candidate;
        break;
      }
    }
    if (!voice) {
      voice = createVoiceObject();
      this.voicePool.push(voice);
    }
    voice.active = true;
    voice.dying = false;
    voice.kind = kind;
    voice.busId = busId;
    voice.trackId = trackId;
    voice.role = role;
    voice.startedFrame = this.frameCounter;
    voice.age = 0;
    voice.envValue = 0;
    voice.envStage = 0;
    voice.decayPos = 0;
    voice.releasePos = 0;
    voice.releaseStart = 1;
    voice.releaseMul = 1;
    voice.phase.fill(0);
    voice.fmPhase.fill(0);
    voice.fmPrev.fill(0);
    voice.subPhase = 0;
    voice.noiseState = 0x9e3779b9;
    voice.noiseLp = 0;
    voice.sampleLayerPos = 0;
    voice.sampleLayerStep = 0;
    voice.sampleLayerSample = null;
    voice.sampleLayerConfig = null;
    voice.modScratch.fill(0);
    voice.panL = 1;
    voice.panR = 1;
    voice.glideRatio = 1;
    voice.glideCoef = 1;
    voice.glideRemaining = 0;
    voice.subDt = 0;
    voice.subGain = 0;
    voice.subWaveCode = 0;
    voice.subTable = null;
    voice.layerGain = 0;
    voice.layerPanL = 1;
    voice.layerPanR = 1;
    voice.layerLoop = false;
    voice.layerLoopStart = 0;
    voice.layerLoopEnd = 0;
    voice.layerEndFrame = 0;
    voice.filterCount = 0;
    voice.filterRoutingParallel = false;
    voice.samplePos = 0;
    voice.sampleStep = 0;
    voice.sampleLoopValid = false;
    voice.sample = null;
    voice.zone = null;
    voice.glideFromPitch = null;
    voice.glideMs = 0;
    voice.legato = false;
    voice.routes = [];
    voice.resolved = null;
    voice.grainClock = 0;
    voice.grainIndex = 0;
    voice.grainConfig = null;
    resetBiquad(voice.filterA);
    resetBiquad(voice.filterB);
    resetBiquad(voice.drumNoiseFilter);
    for (let i = 0; i < 12; i++) voice.grains[i].active = false;
    for (let i = 0; i < 16; i++) voice.oscNoiseStates[i] = (0x9e3779b9 + i * 0x45d9f3b) | 0;
    this.voices.push(voice);
    if (this.voices.length > MAX_ACTIVE_VOICES) {
      this.stealOldestVoice();
    }
    return voice;
  }

  stealOldestVoice() {
    let oldestIndex = -1;
    let oldestAge = Infinity;
    for (let i = 0; i < this.voices.length; i++) {
      const voice = this.voices[i];
      if (!voice.active || voice.dying || voice.busId === PREVIEW_ID) continue;
      const age = this.frameCounter - voice.startedFrame;
      if (age < oldestAge) {
        oldestAge = age;
        oldestIndex = i;
      }
    }
    if (oldestIndex >= 0) this.voices[oldestIndex].dying = true;
  }

  triggerNote(bus, track, hit, overrideDurationSec) {
    if (!bus || !track) return;
    const role = track.role;
    if (role === 'drums' && track.drumKit) {
      this.triggerDrumVoice(bus, track, hit);
    } else if (track.samplerPatch) {
      this.triggerSamplerVoice(bus, track, hit, overrideDurationSec);
    } else if (role === 'drums') {
      this.triggerDrumVoice(bus, track, hit);
    } else if (track.synthPatch) {
      this.triggerSynthVoice(bus, track, hit, overrideDurationSec);
    }
  }

  initAmpEnvelope(voice, peak, sustain, attackSec, decaySec, releaseSec, gateSec) {
    const p = Math.max(0.0001, peak);
    const sustainLevel = Math.max(0.0001, p * clamp(sustain, 0, 1));
    voice.peak = p;
    voice.sustainLevel = sustainLevel;
    voice.attackSamples = Math.max(1, attackSec * this.sr);
    voice.decaySamples = Math.max(1, decaySec * this.sr);
    voice.releaseSamples = Math.max(1, releaseSec * this.sr);
    voice.gateSec = gateSec;
    voice.gateSamples = Math.max(1, gateSec * this.sr);
    voice.envValue = 0;
    voice.envStage = 0;
    voice.decayPos = 0;
    voice.releasePos = 0;
    voice.releaseStart = 1;
    voice.releaseMul = 1;
    voice.decayMul = Math.pow(sustainLevel / p, 1 / Math.max(1, voice.decaySamples));
  }

  buildRoutes(patch) {
    const routes = [];
    const list = Array.isArray(patch.modMatrix) ? patch.modMatrix : [];
    for (const route of list) {
      if (!route || Math.abs(safeNumber(route.amount, 0)) < 0.0001) continue;
      const source = SOURCE_CODES[route.source];
      const dest = DEST_CODES[route.destination];
      if (source === undefined || dest === undefined) continue;
      routes.push({ source, dest, amount: clamp(safeNumber(route.amount, 0), -1, 1) });
    }
    return routes;
  }

  buildLfoParams(patch, track) {
    const lfos = Array.isArray(patch.lfos) ? patch.lfos : [];
    const result = [];
    const secondsPerBeat = 60 / Math.max(20, this.bpm);
    for (let i = 0; i < 2; i++) {
      const lfo = lfos[i] || { id: `lfo-${i + 1}`, waveform: 'sine', rateHz: 1, sync: false, syncDivision: '1/4', amount: 0.5, retrigger: true, phase: 0 };
      const rate = lfo.sync
        ? 1 / (syncDivisionBeats(lfo.syncDivision) * Math.max(0.05, secondsPerBeat))
        : clamp(safeNumber(lfo.rateHz, 1), 0.01, 40);
      result.push({
        wave: lfoWaveCode(lfo.waveform),
        rate,
        amount: clamp(safeNumber(lfo.amount, 0.5), 0, 1),
        retrigger: Boolean(lfo.retrigger),
        phase: safeNumber(lfo.phase, 0),
        phaseOffset: safeNumber(lfo.phase, 0),
        seed: hashText(String(lfo.id || `lfo-${i + 1}`)),
      });
    }
    return result;
  }

  triggerSynthVoice(bus, track, hit, overrideDurationSec) {
    const patch = track.synthPatch;
    if (!patch) return;
    const voiceMode = patch.voice ? patch.voice.mode : 'poly';
    const voice = this.acquireVoice(bus.id, track.id, 'synth', track.role);
    voice.patch = patch;
    voice.midiNote = hit.pitch;
    voice.tuneSemitones = safeNumber(hit.tune, 0);
    voice.pan = clamp(safeNumber(hit.pan, 0), -1, 1);
    if (Math.abs(voice.pan) > 0.001) {
      const voiceBalance = strokeBalance(voice.pan);
      voice.panL = voiceBalance[0];
      voice.panR = voiceBalance[1];
    } else {
      voice.panL = 1;
      voice.panR = 1;
    }
    voice.velGain = Math.max(0.05, Math.min(1, hit.velocity / 127));
    const resolved = resolveEffectivePatch(patch);
    voice.resolved = resolved;
    const secondsPerBeat = 60 / Math.max(20, this.bpm);
    // Precompute oscillator static parameters so the per-sample renderer does
    // not recompute detune, pan, waveform selection or pitch envelopes.
    const oscillators = Array.isArray(patch.oscillators) ? patch.oscillators : [];
    for (let oi = 0; oi < 3; oi++) {
      const osc = oscillators[oi];
      const oscState = voice.oscStatics[oi];
      if (!osc || !osc.enabled) {
        oscState.enabled = false;
        continue;
      }
      oscState.enabled = true;
      const mode = osc.mode || 'analog';
      oscState.mode = mode === 'wavetable' ? 2 : mode === 'fm' ? 1 : 0;
      oscState.waveCode =
        osc.waveform === 'noise' ? 5 : waveformCode(osc.waveform);
      const baseMidi =
        hit.pitch +
        voice.tuneSemitones +
        safeNumber(osc.octaveOffset, 0) * 12 +
        safeNumber(osc.semitoneOffset, 0);
      oscState.baseFreq = midiToFrequency(baseMidi);
      if (osc.pitchEnv) {
        const startRatio = Math.pow(
          2,
          safeNumber(osc.pitchEnv.startSemitones, 0) / 12,
        );
        const decaySamples = Math.max(
          1,
          Math.round((safeNumber(osc.pitchEnv.decayMs, 120) / 1000) * this.sr),
        );
        oscState.pitchEnvRatio = startRatio;
        oscState.pitchEnvCoef =
          Math.abs(startRatio - 1) < 1e-6
            ? 1
            : Math.pow(1 / startRatio, 1 / decaySamples);
        oscState.pitchEnvRemaining =
          Math.abs(startRatio - 1) < 1e-6 ? 0 : decaySamples;
      } else {
        oscState.pitchEnvRatio = 1;
        oscState.pitchEnvCoef = 1;
        oscState.pitchEnvRemaining = 0;
      }
      const unison =
        mode !== 'wavetable' && osc.waveform === 'noise'
          ? 1
          : clamp(Math.round(safeNumber(osc.unisonVoices, 1)), 1, 5);
      oscState.unison = unison;
      oscState.voiceGain =
        safeNumber(osc.gain, 0.8) / Math.sqrt(unison);
      const spread = clamp(safeNumber(osc.unisonSpread, 0.25), 0, 1);
      const spreadCents = 35 * spread;
      const spreadPanFactor = spread * 0.75;
      const oscPan = safeNumber(osc.pan, 0);
      for (let u = 0; u < unison; u++) {
        const spreadPos = unison === 1 ? 0 : (u / (unison - 1)) * 2 - 1;
        const detune = safeNumber(osc.detuneCents, 0) + spreadPos * spreadCents;
        oscState.detuneFactors[u] = Math.pow(2, detune / 1200);
        const pan = clamp(oscPan + spreadPos * spreadPanFactor, -1, 1);
        const angle = ((pan + 1) * Math.PI) / 4;
        oscState.pan[u] = pan;
        oscState.panL[u] = Math.cos(angle);
        oscState.panR[u] = Math.sin(angle);
      }
      if (mode === 'fm') {
        oscState.fmRatio = Math.max(
          0.25,
          safeNumber(osc.fm && osc.fm.ratio, 2),
        );
        oscState.fmIndex = Math.max(
          0,
          safeNumber(osc.fm && osc.fm.index, 2),
        );
        oscState.fmFeedback = clamp(
          safeNumber(osc.fm && osc.fm.feedback, 0),
          0,
          1,
        );
      }
      if (mode === 'wavetable') {
        const table = this.wavetables.get(osc.wavetableId || 'warm-saw');
        oscState.wtValid = fillBlendedWavetable(
          table,
          safeNumber(osc.wtPosition, 0.35),
          oscState.wtTable,
        );
      } else {
        oscState.wtValid = false;
      }
    }
    const durationSec = overrideDurationSec !== undefined ? overrideDurationSec : Math.max(0.04, safeNumber(hit.durationBeats, 0.5) * secondsPerBeat);
    const peak = 0.35 * voice.velGain;
    const attackSec = voiceMode === 'legato' && overrideDurationSec === undefined ? Math.min(resolved.attackSec, 0.004) : resolved.attackSec;
    this.initAmpEnvelope(voice, peak, resolved.sustain, attackSec, resolved.decaySec, resolved.releaseSec, durationSec);
    voice.routes = this.buildRoutes(patch);
    voice.lfoParams = this.buildLfoParams(patch, track);
    const modEnv = patch.modEnvelope || {};
    const lfos = Array.isArray(patch.lfos) ? patch.lfos : [];
    for (let i = 0; i < 2; i++) {
      const lfo = lfos[i];
      if (lfo && !lfo.retrigger) {
        const rate = voice.lfoParams[i].rate;
        const timelineTime = safeNumber(hit.startBeat, 0) * secondsPerBeat;
        voice.lfoParams[i].phaseOffset = (safeNumber(lfo.phase, 0) + timelineTime * rate) % 1;
      }
    }
    voice.modEnvParams = {
      attackSamples: Math.max(1, safeNumber(modEnv.attackMs, 10) / 1000 * this.sr),
      decaySamples: Math.max(1, safeNumber(modEnv.decayMs, 320) / 1000 * this.sr),
      releaseSamples: Math.max(1, safeNumber(modEnv.releaseMs, 220) / 1000 * this.sr),
      sustain: clamp(safeNumber(modEnv.sustain, 0.25), 0, 1),
      attackSec: safeNumber(modEnv.attackMs, 10) / 1000,
      decaySec: safeNumber(modEnv.decayMs, 320) / 1000,
      releaseSec: safeNumber(modEnv.releaseMs, 220) / 1000,
    };
    if (voiceMode !== 'poly') {
      const previous = this.lastSynthPitch ? this.lastSynthPitch.get(track.id) : undefined;
      const glideMs = clamp(safeNumber(patch.voice && patch.voice.glideMs, 0), 0, 2000);
      voice.glideMs = glideMs;
      if (previous !== undefined && glideMs > 0.5 && previous !== hit.pitch) {
        const ratio = Math.pow(2, (previous - hit.pitch) / 12);
        const glideSamples = Math.max(1, Math.round((glideMs / 1000) * this.sr));
        voice.glideRatio = ratio;
        voice.glideCoef = Math.pow(1 / ratio, 1 / glideSamples);
        voice.glideRemaining = glideSamples;
        voice.glideFromPitch = previous;
      }
      if (!this.lastSynthPitch) this.lastSynthPitch = new Map();
      this.lastSynthPitch.set(track.id, hit.pitch);
    }
    // Sub oscillator setup.
    const sub = patch.sub || { enabled: false };
    if (sub.enabled && safeNumber(sub.gain, 0) > 0.001) {
      const subFreq = midiToFrequency(
        hit.pitch + voice.tuneSemitones + 12 * safeNumber(sub.octave, -1),
      );
      voice.subDt = subFreq / this.sr;
      voice.subWaveCode = waveformCodeSimple(sub.waveform);
      voice.subTable = selectAnalogTable(
        this.analogTables,
        voice.subWaveCode,
        subFreq,
        this.sr,
      );
      voice.subGain = safeNumber(sub.gain, 0.3) * 0.707;
    } else {
      voice.subDt = 0;
      voice.subGain = 0;
    }
    // Hybrid sample layer setup.
    const layer = patch.sampleLayer;
    voice.layerGain = 0;
    voice.layerPanL = 1;
    voice.layerPanR = 1;
    voice.layerLoop = false;
    voice.layerLoopStart = 0;
    voice.layerLoopEnd = 0;
    voice.layerEndFrame = 0;
    if (layer && layer.enabled && safeNumber(layer.gain, 0) > 0.001) {
      const sample = this.samples.get(layer.sampleId);
      if (!sample) {
        this.missingSamples.add(layer.sampleId);
      } else {
        const layerRate = Math.pow(
          2,
          (voice.tuneSemitones +
            safeNumber(layer.tuneSemitones, 0) +
            (layer.keyTrack ? hit.pitch - safeNumber(layer.rootNote, 60) : 0)) /
            12,
        );
        const rate = clamp(layerRate, 0.05, 8) * (sample.sampleRate / this.sr);
        voice.sampleLayerSample = sample;
        voice.sampleLayerStep = rate;
        voice.sampleLayerPos = Math.min(
          safeNumber(layer.startSec, 0) * sample.sampleRate,
          Math.max(0, sample.length - 1),
        );
        voice.layerGain = clamp(safeNumber(layer.gain, 0.35), 0, 1);
        if (Math.abs(safeNumber(layer.pan, 0)) > 0.001) {
          const layerBalance = strokeBalance(layer.pan);
          voice.layerPanL = layerBalance[0];
          voice.layerPanR = layerBalance[1];
        }
        if (layer.loop) {
          const loopStart = clamp(
            safeNumber(layer.loopStartSec, 0) * sample.sampleRate,
            0,
            Math.max(0, sample.length - 2),
          );
          const requestedEnd =
            layer.loopEndSec !== undefined
              ? layer.loopEndSec
              : layer.endSec !== undefined
                ? layer.endSec
                : sample.length / sample.sampleRate;
          const loopEnd = Math.min(
            sample.length,
            safeNumber(requestedEnd, sample.length / sample.sampleRate) *
              sample.sampleRate,
          );
          if (loopEnd > loopStart + 2) {
            voice.layerLoop = true;
            voice.layerLoopStart = loopStart;
            voice.layerLoopEnd = loopEnd;
          }
        }
        voice.layerEndFrame =
          layer.endSec !== undefined
            ? Math.min(sample.length, safeNumber(layer.endSec, 0) * sample.sampleRate)
            : sample.length;
      }
    }
    // Track filter configuration (base cutoffs precomputed).
    const filterConfigs = Array.isArray(patch.filters) ? patch.filters : [];
    let filterCount = 0;
    for (let fi = 0; fi < filterConfigs.length && fi < 2; fi++) {
      const filter = filterConfigs[fi];
      if (!filter || !filter.enabled) continue;
      voice.filterTypes[filterCount] = filter.type || 'lowpass';
      const keyMult = Math.pow(
        2,
        ((hit.pitch - 60) / 12) * safeNumber(filter.keyTrack, 0),
      );
      voice.filterBase[filterCount] =
        safeNumber(filter.cutoffHz, 2400) * resolved.cutoffMultiplier * keyMult;
      voice.filterRes[filterCount] = safeNumber(filter.resonance, 1.2);
      voice.filterDrive[filterCount] = clamp(safeNumber(filter.drive, 0), 0, 1);
      voice.filterOriginalIndex[filterCount] = fi;
      filterCount++;
    }
    voice.filterCount = filterCount;
    voice.filterRoutingParallel =
      filterCount > 1 && patch.filterRouting === 'parallel';
  }

  triggerSamplerVoice(bus, track, hit, overrideDurationSec) {
    const patch = track.samplerPatch;
    if (!patch) return;
    const zones = track.samplerZones;
    const zone = findSamplerZone(zones, hit.pitch, hit.velocity);
    if (!zone) return;
    const sample = this.samples.get(zone.sampleId);
    if (!sample) {
      this.missingSamples.add(zone.sampleId);
      return;
    }
    const voice = this.acquireVoice(bus.id, track.id, 'sampler', track.role);
    voice.patch = patch;
    voice.zone = zone;
    voice.sample = sample;
    voice.midiNote = hit.pitch;
    voice.tuneSemitones = safeNumber(hit.tune, 0);
    voice.pan = clamp(
      safeNumber(zone.pan, 0) + safeNumber(hit.pan, 0),
      -1,
      1,
    );
    if (Math.abs(voice.pan) > 0.001) {
      const samplerPan = panGains(voice.pan);
      voice.panL = samplerPan[0];
      voice.panR = samplerPan[1];
    } else {
      voice.panL = 1;
      voice.panR = 1;
    }
    voice.velGain = Math.max(0.05, Math.min(1, hit.velocity / 127));
    const resolved = resolveEffectivePatch(patch);
    voice.resolved = resolved;
    const secondsPerBeat = 60 / Math.max(20, this.bpm);
    const durationSec =
      overrideDurationSec !== undefined
        ? overrideDurationSec
        : Math.max(0.04, safeNumber(hit.durationBeats, 0.5) * secondsPerBeat);
    const peak = 0.35 * voice.velGain * Math.max(0, safeNumber(zone.gain, 1));
    this.initAmpEnvelope(voice, peak, resolved.sustain, resolved.attackSec, resolved.decaySec, resolved.releaseSec, durationSec);
    const rate =
      Math.pow(
        2,
        (voice.tuneSemitones +
          safeNumber(zone.tuneSemitones, 0) +
          (zone.keyTrack ? hit.pitch - safeNumber(zone.rootNote, 60) : 0)) /
          12,
      ) * (sample.sampleRate / this.sr);
    voice.sampleStep = rate;
    voice.sampleReverse = Boolean(zone.reverse);
    voice.samplePos = clamp(safeNumber(zone.startSec, 0) * sample.sampleRate, 0, Math.max(0, sample.length - 1));
    const loop = zone.loop;
    if (loop && loop.enabled) {
      const loopStart = clamp(safeNumber(loop.startSec, 0) * sample.sampleRate, 0, Math.max(0, sample.length - 2));
      const loopEnd = Math.min(
        sample.length,
        safeNumber(loop.endSec, zone.endSec !== undefined ? zone.endSec : sample.length / sample.sampleRate) * sample.sampleRate,
      );
      if (loopEnd > loopStart + 2) {
        voice.sampleLoopValid = true;
        voice.sampleLoopStart = loopStart;
        voice.sampleLoopEnd = loopEnd;
      }
    }
    voice.sampleEndFrame = zone.endSec !== undefined
      ? Math.min(sample.length, safeNumber(zone.endSec, 0) * sample.sampleRate)
      : sample.length;
    const granular = zone.granular;
    if (granular && granular.enabled) {
      voice.grainConfig = {
        grainFrames: Math.max(0.01, Math.min(0.5, safeNumber(granular.grainSizeMs, 120) / 1000)) * this.sr,
        stepFrames: this.sr / Math.max(1, Math.min(80, safeNumber(granular.densityHz, 18))),
        position: clamp(safeNumber(granular.position, 0.35), 0, 1),
        positionJitter: clamp(safeNumber(granular.positionJitter, 0.15), 0, 1),
        pitchSpread: clamp(safeNumber(granular.pitchSpreadSemitones, 2), 0, 24),
      };
      voice.grainBaseRate = rate;
      voice.grainJitterSeed = hashText(zone.sampleId + ':' + hit.pitch);
      voice.grainClock = 0;
    }
    const filterCfg = patch.filter || { type: 'lowpass', cutoffHz: 2400, resonance: 1.2 };
    const cutoff = clamp(
      safeNumber(filterCfg.cutoffHz, 2400) * resolved.cutoffMultiplier,
      40,
      Math.min(18000, this.sr * 0.45),
    );
    setBiquadCoeffs(voice.filterA, filterCfg.type || 'lowpass', cutoff, safeNumber(filterCfg.resonance, 1.2), this.sr);
    voice.baseFilterCutoff = cutoff;
    voice.filterType = filterCfg.type || 'lowpass';
    voice.filterResonance = safeNumber(filterCfg.resonance, 1.2);
  }

  triggerDrumVoice(bus, track, hit) {
    const kit = track.drumKit;
    let pad;
    if (kit && Array.isArray(kit.pads)) {
      pad = kit.pads.find((candidate) => candidate.midiNote === hit.pitch) || defaultPad(hit.pitch);
      if (!pad.enabled || pad.mute) return;
      const anySolo = kit.pads.some((candidate) => candidate.enabled && candidate.solo);
      if (anySolo && !pad.solo) return;
    } else {
      pad = defaultPad(hit.pitch);
    }
    const source = pad.source;
    if (!source) return;
    if (source.kind === 'sample' && !this.samples.has(source.sampleId)) {
      this.missingSamples.add(source.sampleId);
      return;
    }
    const voice = this.acquireVoice(bus.id, track.id, 'drum', track.role);
    voice.drumKit = kit;
    voice.drumPadLevel = clamp(safeNumber(pad.level, 1), 0, 2);
    voice.drumPadSendA = clamp(safeNumber(pad.sendA, 0), 0, 1);
    voice.drumPadSendB = clamp(safeNumber(pad.sendB, 0), 0, 1);
    voice.pan = clamp(safeNumber(hit.pan, 0) + safeNumber(pad.pan, 0), -1, 1);
    if (Math.abs(voice.pan) > 0.001) {
      const drumPan = panGains(voice.pan);
      voice.panL = drumPan[0];
      voice.panR = drumPan[1];
    } else {
      voice.panL = 1;
      voice.panR = 1;
    }
    const macros = kit && kit.macros ? kit.macros : null;
    const vel = clamp(safeNumber(hit.velocity, 108) / 127, 0.05, 1);
    const decayScale = macros ? 0.5 + clamp(safeNumber(macros.decay, 0.5), 0, 1) : 1;
    const cutoffScale = macros ? 0.4 + clamp(safeNumber(macros.cutoff, 0.75), 0, 1) * 1.6 : 1;
    const punchScale = macros ? 0.7 + clamp(safeNumber(macros.punch, 0.7), 0, 1) * 0.6 : 1;
    const decaySec = Math.max(0.015, safeNumber(source.decayMs, 180) * decayScale / 1000);
    const toneScale = 0.5 + clamp(safeNumber(source.tone, 0.5), 0, 1);
    const tuneRatio = Math.pow(2, clamp(safeNumber(hit.tune, 0), -48, 48) / 12);

    if (source.kind === 'sample') {
      const sample = this.samples.get(source.sampleId);
      if (!sample) {
        voice.dying = true;
        return;
      }
      voice.drumType = 'sample';
      voice.sample = sample;
      voice.sampleReverse = false;
      const rate = Math.pow(
        2,
        (clamp(safeNumber(source.tuneSemitones, 0), -48, 48) + clamp(safeNumber(hit.tune, 0), -48, 48)) / 12,
      ) * (sample.sampleRate / this.sr);
      voice.sampleStep = rate;
      voice.samplePos = 0;
      voice.sampleEndFrame = sample.length;
      voice.sampleLoopValid = false;
      voice.toneNorm = clamp(
        safeNumber(source.tone, 0.5) * (macros ? 0.5 + clamp(safeNumber(macros.cutoff, 0.75), 0, 1) * 0.75 : 1),
        0,
        1,
      );
      const cutoff = Math.min(this.sr * 0.45, 900 * Math.pow(20, voice.toneNorm));
      setBiquadCoeffs(voice.drumNoiseFilter, 'lowpass', cutoff, 0.7, this.sr);
      const peak = 0.85 * vel;
      const decaySamples = Math.max(1, decaySec * this.sr);
      voice.drumEnv = peak;
      voice.drumEnvMul = Math.pow(0.0001 / Math.max(0.0001, peak), 1 / decaySamples);
      voice.drumDecaySamples = decaySamples;
      const naturalSec = sample.length / sample.sampleRate / Math.max(0.01, Math.pow(2, (safeNumber(source.tuneSemitones, 0) + safeNumber(hit.tune, 0)) / 12));
      voice.drumSampleDurSamples = Math.max(0.02, Math.min(naturalSec, decaySec + 0.03)) * this.sr;
      return;
    }

    const fallbackPitch = defaultDrumPitch(source.voice);
    const pitchRatio = source.pitchHz ? safeNumber(source.pitchHz, fallbackPitch) / fallbackPitch : 1;
    const tunedHz = (hz) => Math.min(18000, hz * tuneRatio);
    const baseHz = tunedHz(safeNumber(source.pitchHz, fallbackPitch));
    voice.toneNorm = toneScale;
    voice.drumDecaySamples = Math.max(1, decaySec * this.sr);
    voice.drumBaseHz = baseHz;
    if (source.voice === 'kick' || source.voice === 'logDrum' || source.voice === 'tom') {
      voice.drumType = 'sineSweep';
      voice.drumStartHz = baseHz * 3.2 * punchScale * toneScale;
      voice.drumSweepSamples = Math.max(1, 0.055 * this.sr);
      const peak = 0.9 * vel;
      voice.drumEnv = peak;
      voice.drumEnvMul = Math.pow(0.0001 / Math.max(0.0001, peak), 1 / voice.drumDecaySamples);
    } else if (source.voice === 'rim') {
      voice.drumType = 'rim';
      const rimHz = tunedHz((safeNumber(source.pitchHz, fallbackPitch)) * cutoffScale * toneScale);
      voice.drumStartHz = rimHz;
      voice.drumBaseHz = rimHz * 0.72;
      voice.drumSweepSamples = voice.drumDecaySamples;
      const peak = 0.4 * vel;
      voice.drumEnv = peak;
      voice.drumEnvMul = Math.pow(0.0001 / Math.max(0.0001, peak), 1 / voice.drumDecaySamples);
    } else if (source.voice === 'snare' || source.voice === 'clap') {
      voice.drumType = 'noiseBand';
      const centerHz =
        (source.voice === 'clap' ? 1400 : 1800) *
        cutoffScale *
        toneScale *
        pitchRatio;
      setBiquadCoeffs(voice.drumNoiseFilter, 'bandpass', tunedHz(centerHz), 1.1, this.sr);
      const peak = 0.55 * vel * (0.8 + 0.4 * punchScale);
      voice.drumEnv = peak;
      voice.drumEnvMul = Math.pow(0.0001 / Math.max(0.0001, peak), 1 / voice.drumDecaySamples);
      if (source.voice === 'snare') {
        voice.drumBodyEnabled = true;
        voice.drumBodyHz = tunedHz(safeNumber(source.pitchHz, fallbackPitch));
        voice.drumBodyEnv = 0.45 * vel;
        voice.drumBodyEnvMul = Math.pow(0.0001 / Math.max(0.0001, voice.drumBodyEnv), 1 / Math.max(1, 0.11 * this.sr));
      }
    } else {
      voice.drumType = 'noiseHp';
      const hpHz = (source.voice === 'perc' ? 1200 : 6500) * cutoffScale * toneScale * pitchRatio;
      setBiquadCoeffs(voice.drumNoiseFilter, 'highpass', tunedHz(hpHz), 0.7, this.sr);
      const peak = 0.32 * vel * toneScale;
      voice.drumEnv = peak;
      voice.drumEnvMul = Math.pow(0.0001 / Math.max(0.0001, peak), 1 / voice.drumDecaySamples);
    }
  }

  /* ------------------------------- rendering ------------------------------ */

  renderVoices(from, to) {
    if (to <= from) return;
    const active = this.voices;
    for (let i = 0; i < active.length; i++) {
      const voice = active[i];
      if (!voice.active || voice.dying) continue;
      const bus = voice.busId === PREVIEW_ID ? this.previewBus : this.buses.get(voice.busId);
      if (!bus) {
        voice.dying = true;
        continue;
      }
      if (voice.kind === 'synth') this.renderSynthVoice(voice, from, to);
      else if (voice.kind === 'sampler') this.renderSamplerVoice(voice, from, to);
      else if (voice.kind === 'drum') this.renderDrumVoice(voice, from, to);
    }
  }

  stepEnvelope(voice) {
    voice.age++;
    if (voice.envStage !== 3 && voice.age >= voice.gateSamples) {
      voice.envStage = 3;
      voice.releaseStart = Math.max(0.0001, voice.envValue);
      voice.releasePos = 0;
      voice.releaseMul = Math.pow(0.0001 / voice.releaseStart, 1 / Math.max(1, voice.releaseSamples));
    }
    if (voice.envStage === 0) {
      voice.envValue += voice.peak / voice.attackSamples;
      if (voice.envValue >= voice.peak) {
        voice.envValue = voice.peak;
        voice.envStage = 1;
        voice.decayPos = 0;
      }
    } else if (voice.envStage === 1) {
      voice.decayPos++;
      voice.envValue *= voice.decayMul;
      if (voice.decayPos >= voice.decaySamples) {
        voice.envValue = voice.sustainLevel;
        voice.envStage = 2;
      }
    } else if (voice.envStage === 2) {
      voice.envValue = voice.sustainLevel;
    } else {
      voice.releasePos++;
      voice.envValue *= voice.releaseMul;
      if (voice.releasePos >= voice.releaseSamples || voice.envValue < 0.00018) {
        voice.envValue = 0;
        voice.dying = true;
      }
    }
    return voice.envValue;
  }

  modEnvValue(voice) {
    const p = voice.modEnvParams;
    if (!p) return 0;
    const age = voice.age;
    const gate = voice.gateSamples;
    if (age < gate) {
      if (age < p.attackSamples) return age / p.attackSamples;
      const t = age - p.attackSamples;
      if (t < p.decaySamples) return 1 + (p.sustain - 1) * (t / p.decaySamples);
      return p.sustain;
    }
    const r = age - gate;
    if (r >= p.releaseSamples) return 0;
    let start;
    if (gate < p.attackSamples) start = gate / p.attackSamples;
    else {
      const t = gate - p.attackSamples;
      start = t < p.decaySamples ? 1 + (p.sustain - 1) * (t / p.decaySamples) : p.sustain;
    }
    return start * (1 - r / p.releaseSamples);
  }

  computeModsInto(voice, age, out) {
    for (let i = 0; i < 19; i++) out[i] = 0;
    const routes = voice.routes;
    if (!routes || routes.length === 0) return;
    const patch = voice.patch;
    const macros = patch && patch.macros ? patch.macros : {};
    for (let r = 0; r < routes.length; r++) {
      const route = routes[r];
      let source = 0;
      switch (route.source) {
        case 0:
        case 1: {
          const lfo = voice.lfoParams ? voice.lfoParams[route.source] : null;
          if (lfo) {
            if (lfo.wave === 4) {
              const step = Math.floor((age * lfo.rate) / this.sr);
              source = sampleHoldValue(lfo.seed, step) * lfo.amount;
            } else {
              const phase = lfo.phaseOffset + (age * lfo.rate) / this.sr;
              source = lfoWaveByCode(lfo.wave, phase) * lfo.amount;
            }
          }
          break;
        }
        case 2:
          source = voice.peak > 0 ? voice.envValue / voice.peak : 0;
          break;
        case 3:
          source = this.modEnvValue(voice);
          break;
        case 4:
          source = voice.velGain;
          break;
        case 5:
        case 6:
          source = 0;
          break;
        case 7:
          source = clamp((voice.midiNote - 60) / 48, -1, 1);
          break;
        case 8:
          source = clamp(safeNumber(macros.cutoff, 0.65), 0, 1);
          break;
        case 9:
          source = clamp(safeNumber(macros.punch, 0.5), 0, 1);
          break;
        case 10:
          source = clamp(safeNumber(macros.decay, 0.5), 0, 1);
          break;
        case 11:
          source = clamp(safeNumber(macros.drive, 0.2), 0, 1);
          break;
        case 12:
          source = clamp(safeNumber(macros.space, 0.25), 0, 1);
          break;
        default:
          source = 0;
          break;
      }
      const value = source * route.amount;
      switch (route.dest) {
        case 0:
          out[0] += value * 1200;
          break;
        case 1:
          out[1] += value * 1200;
          break;
        case 2:
          out[2] += value * 1200;
          break;
        case 3:
          out[3] += value * 0.25;
          break;
        case 4:
          out[4] += value * 0.25;
          break;
        case 5:
          out[5] += value * 0.25;
          break;
        case 6:
          out[6] += value;
          break;
        case 7:
          out[7] += value;
          break;
        case 8:
          out[8] += value;
          break;
        case 9:
          out[9] += value * 2;
          break;
        case 10:
          out[10] += value * 2;
          break;
        case 11:
          out[11] += value * 2;
          break;
        case 12:
          out[12] += value * 0.5;
          break;
        case 13:
          out[13] += value * 0.5;
          break;
        case 14:
          out[14] += value * 0.5;
          break;
        case 15:
          out[15] += value * 4;
          break;
        case 16:
          out[16] += value * 4;
          break;
        case 17:
          out[17] += value * 0.5;
          break;
        default:
          break;
      }
    }
  }

  sampleMono(sample, pos, reverse, channel) {
    if (!sample) return 0;
    const len = sample.length;
    if (!(len > 0)) return 0;
    const actual = reverse ? len - 1 - pos : pos;
    if (actual < -1 || actual > len) return 0;
    const i0 = Math.floor(actual);
    const frac = actual - i0;
    const channels = sample.channels;
    const data = channels.length > 1 ? channels[Math.min(channel, channels.length - 1)] : channels[0];
    if (!data) return 0;
    const a = i0 >= 0 && i0 < len ? data[i0] : 0;
    const i1 = i0 + 1;
    const b = i1 >= 0 && i1 < len ? data[i1] : 0;
    return a + (b - a) * frac;
  }

  renderSynthVoice(voice, from, to) {
    const patch = voice.patch;
    const bus = voice.busId === PREVIEW_ID ? this.previewBus : this.buses.get(voice.busId);
    if (!bus) {
      voice.dying = true;
      return;
    }
    const L = bus.mixL;
    const R = bus.mixR;
    const resolved = voice.resolved || resolveEffectivePatch(patch);
    const sr = this.sr;
    const invSr = 1 / sr;
    const noiseCfg = patch.noise || { enabled: false };
    const noiseColor = clamp(safeNumber(noiseCfg.color, 0.5), 0, 1);
    const noiseCoef = 1 - Math.exp((-TAU * (250 + noiseColor * 15500)) / sr);
    const noiseEnabled = Boolean(noiseCfg.enabled && safeNumber(noiseCfg.gain, 0) > 0.001);
    const noiseGain = safeNumber(noiseCfg.gain, 0.1) * 0.707;
    const useLayer = Boolean(voice.layerGain > 0 && voice.sampleLayerSample);
    const layerSample = voice.sampleLayerSample;
    const layerLength = layerSample ? layerSample.length : 0;
    const layerChL = useLayer ? layerSample.channels[0] : null;
    const layerChR = useLayer && layerSample.channels.length > 1 ? layerSample.channels[1] : layerChL;
    const layerStep = voice.sampleLayerStep;
    const layerGain = voice.layerGain;
    const layerPanL = voice.layerPanL;
    const layerPanR = voice.layerPanR;
    const layerLoop = voice.layerLoop;
    const layerLoopStart = voice.layerLoopStart;
    const layerLoopEnd = voice.layerLoopEnd;
    const layerLoopRange = Math.max(1, layerLoopEnd - layerLoopStart);
    const layerEndFrame = voice.layerEndFrame;
    const layerReadLimit = layerLoop ? layerLength : layerEndFrame;

    const mods = voice.modScratch;
    this.computeModsInto(voice, voice.age, mods);
    const oscs = voice.oscStatics;
    for (let oi = 0; oi < 3; oi++) {
      const osc = oscs[oi];
      if (!osc.enabled) continue;
      osc.renderGain = osc.voiceGain + mods[3 + oi];
      osc.renderPitchMul = mods[oi] !== 0 ? Math.pow(2, mods[oi] / 1200) : 1;
      osc.renderPanMod = mods[6 + oi];
      osc.renderFmIndex = Math.max(0, osc.fmIndex + mods[9 + oi]);
      if (osc.mode === 2) {
        osc.renderTable = osc.wtValid ? osc.wtTable : null;
      } else if (osc.mode === 0) {
        osc.renderTable = selectAnalogTable(
          this.analogTables,
          osc.waveCode,
          osc.baseFreq * osc.renderPitchMul,
          sr,
        );
      } else {
        osc.renderTable = null;
      }
    }
    const modAmpVal = clamp(1 + mods[17], 0, 2);
    this.updateSynthFilterCoeffs(voice, patch);

    const filterCount = voice.filterCount;
    const parallel = voice.filterRoutingParallel;
    const filterDrive = voice.filterDrive;
    const bqA = voice.filterA;
    const bqB = voice.filterB;
    const a0 = bqA.b0;
    const a1 = bqA.b1;
    const a2 = bqA.b2;
    const aa1 = bqA.a1;
    const aa2 = bqA.a2;
    let ax1L = bqA.x1L;
    let ax2L = bqA.x2L;
    let ay1L = bqA.y1L;
    let ay2L = bqA.y2L;
    let ax1R = bqA.x1R;
    let ax2R = bqA.x2R;
    let ay1R = bqA.y1R;
    let ay2R = bqA.y2R;
    const b0 = bqB.b0;
    const b1 = bqB.b1;
    const b2 = bqB.b2;
    const ba1 = bqB.a1;
    const ba2 = bqB.a2;
    let bx1L = bqB.x1L;
    let bx2L = bqB.x2L;
    let by1L = bqB.y1L;
    let by2L = bqB.y2L;
    let bx1R = bqB.x1R;
    let bx2R = bqB.x2R;
    let by1R = bqB.y1R;
    let by2R = bqB.y2R;
    const driveK0 = filterCount >= 1 && filterDrive[0] > 0.02 ? filterDrive[0] * 35 : 0;
    const driveCoef0 = (3 + driveK0) * 20 * (Math.PI / 180);
    const driveK1 = filterCount >= 2 && filterDrive[1] > 0.02 ? filterDrive[1] * 35 : 0;
    const driveCoef1 = (3 + driveK1) * 20 * (Math.PI / 180);
    const resolvedK = resolved.drive > 0.02 ? resolved.drive * 35 : 0;
    const resolvedCoef = (3 + resolvedK) * 20 * (Math.PI / 180);

    const phases = voice.phase;
    const fmPhases = voice.fmPhase;
    const fmPrevs = voice.fmPrev;
    const oscStates = voice.oscNoiseStates;
    let subPhase = voice.subPhase;
    const subGain = voice.subGain;
    const subDt = voice.subDt;
    const subTable = voice.subTable;
    let noiseState = voice.noiseState;
    let noiseLp = voice.noiseLp;
    let sampleLayerPos = voice.sampleLayerPos;
    let glideRatio = voice.glideRatio;
    const glideCoef = voice.glideCoef;
    let glideRemaining = voice.glideRemaining;
    const panL = voice.panL;
    const panR = voice.panR;

    let envValue = voice.envValue;
    let envStage = voice.envStage;
    let envAge = voice.age;
    let envDecayPos = voice.decayPos;
    let envReleasePos = voice.releasePos;
    let envReleaseStart = voice.releaseStart;
    let envReleaseMul = voice.releaseMul;
    const envPeak = voice.peak;
    const envSustain = voice.sustainLevel;
    const envAttackSamples = voice.attackSamples;
    const envDecaySamples = voice.decaySamples;
    const envDecayMul = voice.decayMul;
    const envReleaseSamples = voice.releaseSamples;
    const envGateSamples = voice.gateSamples;
    let dying = false;

    for (let i = from; i < to; i++) {
      envAge++;
      if (envStage !== 3 && envAge >= envGateSamples) {
        envStage = 3;
        envReleaseStart = Math.max(0.0001, envValue);
        envReleasePos = 0;
        envReleaseMul = Math.pow(
          0.0001 / envReleaseStart,
          1 / Math.max(1, envReleaseSamples),
        );
      }
      if (envStage === 0) {
        envValue += envPeak / envAttackSamples;
        if (envValue >= envPeak) {
          envValue = envPeak;
          envStage = 1;
          envDecayPos = 0;
        }
      } else if (envStage === 1) {
        envDecayPos++;
        envValue *= envDecayMul;
        if (envDecayPos >= envDecaySamples) {
          envValue = envSustain;
          envStage = 2;
        }
      } else if (envStage === 2) {
        envValue = envSustain;
      } else {
        envReleasePos++;
        envValue *= envReleaseMul;
        if (envReleasePos >= envReleaseSamples || envValue < 0.00018) {
          envValue = 0;
          dying = true;
          break;
        }
      }
      const env = envValue;

      if (glideRemaining > 0) {
        glideRatio *= glideCoef;
        glideRemaining--;
        if (glideRemaining === 0) glideRatio = 1;
      }
      let preL = 0;
      let preR = 0;

      for (let oi = 0; oi < 3; oi++) {
        const osc = oscs[oi];
        if (!osc.enabled) continue;
        if (osc.pitchEnvRemaining > 0) {
          osc.pitchEnvRatio *= osc.pitchEnvCoef;
          osc.pitchEnvRemaining--;
          if (osc.pitchEnvRemaining === 0) osc.pitchEnvRatio = 1;
        }
        const baseFreq =
          osc.baseFreq * osc.renderPitchMul * glideRatio * osc.pitchEnvRatio;
        const oscGain = osc.renderGain;
        if (oscGain <= 0) continue;
        const panMod = osc.renderPanMod;
        const unison = osc.unison;
        const mode = osc.mode;
        const table = osc.renderTable;
        const fmRatio = osc.fmRatio;
        const fmIndex = osc.renderFmIndex;
        const fmFeedback = osc.fmFeedback;
        const detunes = osc.detuneFactors;
        const panValues = osc.pan;
        const panLs = osc.panL;
        const panRs = osc.panR;
        for (let u = 0; u < unison; u++) {
          const flatIndex = oi * 5 + u;
          const dt = Math.max(0.000001, baseFreq * detunes[u] * invSr);
          let phase = phases[flatIndex];
          let sample;
          if (table !== null) {
            const ph = phase * 1024;
            const i0 = ph | 0;
            const frac = ph - i0;
            const a = table[i0];
            sample = a + (table[i0 + 1] - a) * frac;
            phase += dt;
            if (phase >= 1) phase -= Math.floor(phase);
          } else if (mode === 1) {
            let modPhase = fmPhases[flatIndex];
            const prev = fmPrevs[flatIndex];
            const modSignal = Math.sin(TAU * modPhase + prev * fmFeedback * 2);
            fmPrevs[flatIndex] = modSignal;
            modPhase += dt * fmRatio;
            if (modPhase >= 1) modPhase -= Math.floor(modPhase);
            fmPhases[flatIndex] = modPhase;
            sample = Math.sin(TAU * phase + modSignal * fmIndex * 0.9);
            phase += dt;
            if (phase >= 1) phase -= Math.floor(phase);
          } else if (mode === 2) {
            sample = 0;
          } else {
            let state = oscStates[flatIndex] || 0x9e3779b9;
            state ^= state << 13;
            state ^= state >>> 17;
            state ^= state << 5;
            oscStates[flatIndex] = state;
            sample = ((state >>> 0) / 0xffffffff) * 2 - 1;
          }
          phases[flatIndex] = phase;
          if (panMod === 0) {
            preL += sample * oscGain * panLs[u];
            preR += sample * oscGain * panRs[u];
          } else {
            const angle = ((clamp(panValues[u] + panMod, -1, 1) + 1) * Math.PI) / 4;
            preL += sample * oscGain * Math.cos(angle);
            preR += sample * oscGain * Math.sin(angle);
          }
        }
      }

      if (subGain > 0.001) {
        let sample;
        if (subTable !== null) {
          const ph = subPhase * 1024;
          const i0 = ph | 0;
          const frac = ph - i0;
          const a = subTable[i0];
          sample = a + (subTable[i0 + 1] - a) * frac;
        } else {
          sample = Math.sin(TAU * subPhase);
        }
        subPhase += subDt;
        if (subPhase >= 1) subPhase -= Math.floor(subPhase);
        preL += sample * subGain;
        preR += sample * subGain;
      }

      if (noiseEnabled) {
        noiseState ^= noiseState << 13;
        noiseState ^= noiseState >>> 17;
        noiseState ^= noiseState << 5;
        const white = ((noiseState >>> 0) / 0xffffffff) * 2 - 1;
        noiseLp += noiseCoef * (white - noiseLp);
        preL += noiseLp * noiseGain;
        preR += noiseLp * noiseGain;
      }

      if (useLayer) {
        let pos = sampleLayerPos;
        if (pos >= 0 && pos < layerReadLimit) {
          const i0 = pos | 0;
          const frac = pos - i0;
          const i1 = i0 + 1 < layerLength ? i0 + 1 : i0;
          const a = layerChL[i0];
          const l = a + (layerChL[i1] - a) * frac;
          let r;
          if (layerChR === layerChL) {
            r = l;
          } else {
            const ar = layerChR[i0];
            r = ar + (layerChR[i1] - ar) * frac;
          }
          preL += l * layerGain * layerPanL;
          preR += r * layerGain * layerPanR;
        }
        pos += layerStep;
        if (layerLoop) {
          if (pos >= layerLoopEnd) {
            pos = layerLoopStart + ((pos - layerLoopEnd) % layerLoopRange);
          }
        } else if (pos > layerEndFrame) {
          pos = layerEndFrame;
        }
        sampleLayerPos = pos;
      }

      let filteredL = preL;
      let filteredR = preR;
      if (filterCount === 1) {
        const wetL =
          a0 * filteredL + a1 * ax1L + a2 * ax2L - aa1 * ay1L - aa2 * ay2L;
        ax2L = ax1L;
        ax1L = filteredL;
        ay2L = ay1L;
        ay1L = wetL;
        const wetR =
          a0 * filteredR + a1 * ax1R + a2 * ax2R - aa1 * ay1R - aa2 * ay2R;
        ax2R = ax1R;
        ax1R = filteredR;
        ay2R = ay1R;
        ay1R = wetR;
        filteredL = wetL;
        filteredR = wetR;
        if (driveK0 > 0.001) {
          filteredL = (driveCoef0 * filteredL) / (Math.PI + driveK0 * Math.abs(filteredL));
          filteredR = (driveCoef0 * filteredR) / (Math.PI + driveK0 * Math.abs(filteredR));
        }
      } else if (filterCount > 1) {
        if (!parallel) {
          let wetL =
            a0 * filteredL + a1 * ax1L + a2 * ax2L - aa1 * ay1L - aa2 * ay2L;
          ax2L = ax1L;
          ax1L = filteredL;
          ay2L = ay1L;
          ay1L = wetL;
          let wetR =
            a0 * filteredR + a1 * ax1R + a2 * ax2R - aa1 * ay1R - aa2 * ay2R;
          ax2R = ax1R;
          ax1R = filteredR;
          ay2R = ay1R;
          ay1R = wetR;
          filteredL = wetL;
          filteredR = wetR;
          if (driveK0 > 0.001) {
            filteredL = (driveCoef0 * filteredL) / (Math.PI + driveK0 * Math.abs(filteredL));
            filteredR = (driveCoef0 * filteredR) / (Math.PI + driveK0 * Math.abs(filteredR));
          }
          wetL = b0 * filteredL + b1 * bx1L + b2 * bx2L - ba1 * by1L - ba2 * by2L;
          bx2L = bx1L;
          bx1L = filteredL;
          by2L = by1L;
          by1L = wetL;
          wetR = b0 * filteredR + b1 * bx1R + b2 * bx2R - ba1 * by1R - ba2 * by2R;
          bx2R = bx1R;
          bx1R = filteredR;
          by2R = by1R;
          by1R = wetR;
          filteredL = wetL;
          filteredR = wetR;
          if (driveK1 > 0.001) {
            filteredL = (driveCoef1 * filteredL) / (Math.PI + driveK1 * Math.abs(filteredL));
            filteredR = (driveCoef1 * filteredR) / (Math.PI + driveK1 * Math.abs(filteredR));
          }
        } else {
          const la0 = a0 * preL + a1 * ax1L + a2 * ax2L - aa1 * ay1L - aa2 * ay2L;
          ax2L = ax1L;
          ax1L = preL;
          ay2L = ay1L;
          ay1L = la0;
          const ra0 = a0 * preR + a1 * ax1R + a2 * ax2R - aa1 * ay1R - aa2 * ay2R;
          ax2R = ax1R;
          ax1R = preR;
          ay2R = ay1R;
          ay1R = ra0;
          const lb0 = b0 * preL + b1 * bx1L + b2 * bx2L - ba1 * by1L - ba2 * by2L;
          bx2L = bx1L;
          bx1L = preL;
          by2L = by1L;
          by1L = lb0;
          const rb0 = b0 * preR + b1 * bx1R + b2 * bx2R - ba1 * by1R - ba2 * by2R;
          bx2R = bx1R;
          bx1R = preR;
          by2R = by1R;
          by1R = rb0;
          filteredL = (la0 + lb0) * 0.72;
          filteredR = (ra0 + rb0) * 0.72;
        }
      }
      if (resolvedK > 0.001) {
        filteredL = (resolvedCoef * filteredL) / (Math.PI + resolvedK * Math.abs(filteredL));
        filteredR = (resolvedCoef * filteredR) / (Math.PI + resolvedK * Math.abs(filteredR));
      }
      L[i] += filteredL * env * modAmpVal * panL;
      R[i] += filteredR * env * modAmpVal * panR;
    }

    voice.envValue = envValue;
    voice.envStage = envStage;
    voice.age = envAge;
    voice.decayPos = envDecayPos;
    voice.releasePos = envReleasePos;
    voice.releaseStart = envReleaseStart;
    voice.releaseMul = envReleaseMul;
    bqA.x1L = ax1L;
    bqA.x2L = ax2L;
    bqA.y1L = ay1L;
    bqA.y2L = ay2L;
    bqA.x1R = ax1R;
    bqA.x2R = ax2R;
    bqA.y1R = ay1R;
    bqA.y2R = ay2R;
    bqB.x1L = bx1L;
    bqB.x2L = bx2L;
    bqB.y1L = by1L;
    bqB.y2L = by2L;
    bqB.x1R = bx1R;
    bqB.x2R = bx2R;
    bqB.y1R = by1R;
    bqB.y2R = by2R;
    voice.glideRatio = glideRatio;
    voice.glideRemaining = glideRemaining;
    voice.subPhase = subPhase;
    voice.noiseState = noiseState;
    voice.noiseLp = noiseLp;
    voice.sampleLayerPos = sampleLayerPos;
    if (dying || voice.dying) voice.dying = true;
  }

  updateSynthFilterCoeffs(voice, patch) {
    const filterCount = voice.filterCount;
    if (filterCount === 0) return;
    const sr = this.sr;
    const mods = voice.modScratch;
    const modEnvCfg = patch.modEnvelope || { amount: 0, destination: 'filter1' };
    const modEnvAmount = Math.abs(safeNumber(modEnvCfg.amount, 0));
    const modEnvValue = modEnvAmount > 0.001 ? this.modEnvValue(voice) : 0;
    const maxCutoff = Math.min(18000, sr * 0.45);
    for (let slot = 0; slot < filterCount; slot++) {
      const originalIndex = voice.filterOriginalIndex[slot] === 1 ? 1 : 0;
      let base = voice.filterBase[slot];
      if (modEnvAmount > 0.001) {
        const destKey = originalIndex === 1 ? 'filter2' : 'filter1';
        if (modEnvCfg.destination === destKey) {
          base *= Math.pow(2, modEnvValue * modEnvAmount * 4);
        }
      }
      const exp = originalIndex === 1 ? mods[16] : mods[15];
      if (exp !== 0) base *= Math.pow(2, exp);
      setBiquadCoeffs(
        slot === 0 ? voice.filterA : voice.filterB,
        voice.filterTypes[slot] || 'lowpass',
        clamp(base, 40, maxCutoff),
        voice.filterRes[slot],
        sr,
      );
    }
  }

  applySaturationDrive(x, drive) {
    const k = drive * 35;
    if (k <= 0.001) return x;
    const value = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
    return Number.isFinite(value) ? value : 0;
  }

  renderSamplerVoice(voice, from, to) {
    const bus = voice.busId === PREVIEW_ID ? this.previewBus : this.buses.get(voice.busId);
    if (!bus) {
      voice.dying = true;
      return;
    }
    const L = bus.mixL;
    const R = bus.mixR;
    const sample = voice.sample;
    const zone = voice.zone;
    if (!sample || !zone) {
      voice.dying = true;
      return;
    }
    const resolved = voice.resolved || resolveEffectivePatch(voice.patch || {});
    const sampleLen = sample.length;
    const chL = sample.channels[0];
    const chR = sample.channels.length > 1 ? sample.channels[1] : chL;
    const reverse = voice.sampleReverse;
    let pos = voice.samplePos;
    const step = voice.sampleStep;
    const endFrame = voice.sampleEndFrame;
    const loopValid = voice.sampleLoopValid;
    const loopStart = voice.sampleLoopStart;
    const loopEnd = voice.sampleLoopEnd;
    const panL = voice.panL;
    const panR = voice.panR;
    const gran = voice.grainConfig;
    const grainSampleL = chL;
    const grainSampleR = chR;
    let grainClock = voice.grainClock;
    let grainIndex = voice.grainIndex;
    const grains = voice.grains;
    const useGranular = Boolean(gran);
    const bq = voice.filterA;
    const fb0 = bq.b0;
    const fb1 = bq.b1;
    const fb2 = bq.b2;
    const fa1 = bq.a1;
    const fa2 = bq.a2;
    let fx1L = bq.x1L;
    let fx2L = bq.x2L;
    let fy1L = bq.y1L;
    let fy2L = bq.y2L;
    let fx1R = bq.x1R;
    let fx2R = bq.x2R;
    let fy1R = bq.y1R;
    let fy2R = bq.y2R;
    const drive = resolved.drive;
    const driveK = drive > 0.02 ? drive * 35 : 0;
    const driveCoef = (3 + driveK) * 20 * (Math.PI / 180);
    let dying = false;

    for (let i = from; i < to; i++) {
      const env = this.stepEnvelope(voice);
      if (voice.dying) {
        dying = true;
        break;
      }
      let inputL = 0;
      let inputR = 0;
      if (useGranular) {
        if (grainClock <= 0) {
          grainClock += gran.stepFrames;
          const idx = grainIndex++ % grains.length;
          const grain = grains[idx];
          grain.active = true;
          grain.age = 0;
          grain.dur = Math.max(8, Math.round(gran.grainFrames));
          grain.vel = 1;
          const rndOffset =
            sampleHoldValue(voice.grainJitterSeed, grainIndex * 2) *
            gran.positionJitter;
          const posNorm = clamp(gran.position + rndOffset, 0, 1);
          const maxOffset = Math.max(0, sampleLen - gran.grainFrames);
          grain.pos = posNorm * maxOffset;
          const pitchOffset =
            sampleHoldValue(voice.grainJitterSeed, grainIndex * 2 + 1) *
            gran.pitchSpread;
          grain.inc =
            voice.grainBaseRate * Math.pow(2, pitchOffset / 12);
        }
        grainClock -= 1;
        let sumL = 0;
        let sumR = 0;
        for (let g = 0; g < grains.length; g++) {
          const grain = grains[g];
          if (!grain.active) continue;
          const p = grain.age / grain.dur;
          if (p >= 1) {
            grain.active = false;
            continue;
          }
          const win = 4 * p * (1 - p);
          const gp = grain.pos;
          if (gp >= 0 && gp < sampleLen) {
            const i0 = gp | 0;
            const frac = gp - i0;
            const i1 = i0 + 1 < sampleLen ? i0 + 1 : i0;
            const a = grainSampleL[i0];
            const l = a + (grainSampleL[i1] - a) * frac;
            let r;
            if (grainSampleR === grainSampleL) {
              r = l;
            } else {
              const ar = grainSampleR[i0];
              r = ar + (grainSampleR[i1] - ar) * frac;
            }
            sumL += l * win;
            sumR += r * win;
          }
          grain.pos += grain.inc;
          grain.age++;
        }
        inputL = sumL * 0.55;
        inputR = sumR * 0.55;
      } else {
        if (pos >= 0 && pos < sampleLen && (loopValid || pos < endFrame)) {
          const actual = reverse ? sampleLen - 1 - pos : pos;
          const i0 = actual | 0;
          const frac = actual - i0;
          const i1 = i0 + 1 < sampleLen ? i0 + 1 : i0;
          const a = chL[i0];
          const l = a + (chL[i1] - a) * frac;
          let r;
          if (chR === chL) {
            r = l;
          } else {
            const ar = chR[i0];
            r = ar + (chR[i1] - ar) * frac;
          }
          inputL = l;
          inputR = r;
        }
        pos += step;
        if (loopValid) {
          if (pos >= loopEnd) {
            const range = loopEnd - loopStart;
            pos = loopStart + ((pos - loopEnd) % range);
          }
        } else if (zone.endSec !== undefined && pos >= endFrame) {
          pos = endFrame;
        } else if (pos >= sampleLen) {
          pos = sampleLen;
        }
      }
      const wetL = fb0 * inputL + fb1 * fx1L + fb2 * fx2L - fa1 * fy1L - fa2 * fy2L;
      fx2L = fx1L;
      fx1L = inputL;
      fy2L = fy1L;
      fy1L = wetL;
      const wetR = fb0 * inputR + fb1 * fx1R + fb2 * fx2R - fa1 * fy1R - fa2 * fy2R;
      fx2R = fx1R;
      fx1R = inputR;
      fy2R = fy1R;
      fy1R = wetR;
      let outL = wetL;
      let outR = wetR;
      if (driveK > 0.001) {
        outL = (driveCoef * outL) / (Math.PI + driveK * Math.abs(outL));
        outR = (driveCoef * outR) / (Math.PI + driveK * Math.abs(outR));
      }
      outL *= env * panL;
      outR *= env * panR;
      L[i] += outL;
      R[i] += outR;
    }
    voice.samplePos = pos;
    voice.grainClock = grainClock;
    voice.grainIndex = grainIndex;
    bq.x1L = fx1L;
    bq.x2L = fx2L;
    bq.y1L = fy1L;
    bq.y2L = fy2L;
    bq.x1R = fx1R;
    bq.x2R = fx2R;
    bq.y1R = fy1R;
    bq.y2R = fy2R;
    if (dying || voice.dying) voice.dying = true;
  }

  renderDrumVoice(voice, from, to) {
    const bus = voice.busId === PREVIEW_ID ? this.previewBus : this.buses.get(voice.busId);
    if (!bus) {
      voice.dying = true;
      return;
    }
    const L = bus.mixL;
    const R = bus.mixR;
    const sr = this.sr;
    const padGain = voice.drumPadLevel;
    const panL = voice.panL;
    const panR = voice.panR;
    const sendA = voice.drumPadSendA;
    const sendB = voice.drumPadSendB;
    const sendInL0 = this.sendInL[0];
    const sendInR0 = this.sendInR[0];
    const sendInL1 = this.sendInL[1];
    const sendInR1 = this.sendInR[1];
    let dying = false;

    if (voice.drumType === 'sample') {
      const sample = voice.sample;
      const bq = voice.drumNoiseFilter;
      let pos = voice.samplePos;
      const step = voice.sampleStep;
      let env = voice.drumEnv;
      const envMul = voice.drumEnvMul;
      let age = voice.age;
      for (let i = from; i < to; i++) {
        if (age >= voice.drumSampleDurSamples || age >= voice.drumDecaySamples) {
          dying = true;
          break;
        }
        let l = 0;
        let r = 0;
        if (pos >= 0 && pos < sample.length) {
          l = this.sampleMono(sample, pos, false, 0);
          r = this.sampleMono(sample, pos, false, 1);
        }
        pos += step;
        l = bqProcessLeft(bq, l) * env * padGain;
        r = bqProcessRight(bq, r) * env * padGain;
        env *= envMul;
        const pL = l * panL;
        const pR = r * panR;
        L[i] += pL;
        R[i] += pR;
        if (sendA > 0.001) {
          sendInL0[i] += pL * sendA;
          sendInR0[i] += pR * sendA;
        }
        if (sendB > 0.001) {
          sendInL1[i] += pL * sendB;
          sendInR1[i] += pR * sendB;
        }
        age++;
        if (env < 0.0001 && age > 32) {
          dying = true;
          break;
        }
      }
      voice.samplePos = pos;
      voice.drumEnv = env;
      voice.age = age;
      if (dying) voice.dying = true;
      return;
    }

    let phase = voice.drumPhase;
    let env = voice.drumEnv;
    const envMul = voice.drumEnvMul;
    let age = voice.age;
    const type = voice.drumType;
    let bodyPhase = voice.drumBodyPhase;
    let bodyEnv = voice.drumBodyEnv;
    const bodyEnvMul = voice.drumBodyEnvMul;
    const decaySamples = voice.drumDecaySamples;
    const noiseBq = voice.drumNoiseFilter;
    let noiseState = voice.noiseState;
    let bodyEnabled = voice.drumBodyEnabled;
    for (let i = from; i < to; i++) {
      if (age >= decaySamples && !bodyEnabled) {
        dying = true;
        break;
      }
      let sampleL = 0;
      let sampleR = 0;
      if (type === 'sineSweep' || type === 'rim') {
        const t = Math.min(1, age / Math.max(1, voice.drumSweepSamples));
        const freq =
          type === 'sineSweep'
            ? voice.drumStartHz * Math.pow(voice.drumBaseHz / voice.drumStartHz, t)
            : voice.drumStartHz * Math.pow(voice.drumBaseHz / voice.drumStartHz, t);
        const dt = Math.max(0.000001, freq / sr);
        const wave = type === 'rim' ? (phase < 0.5 ? 1 : -1) : Math.sin(TAU * phase);
        phase += dt;
        if (phase >= 1) phase -= Math.floor(phase);
        sampleL = wave * env;
        sampleR = sampleL;
      } else if (type === 'noiseBand' || type === 'noiseHp') {
        noiseState ^= noiseState << 13;
        noiseState ^= noiseState >>> 17;
        noiseState ^= noiseState << 5;
        const white = ((noiseState >>> 0) / 0xffffffff) * 2 - 1;
        let nL = bqProcessLeft(noiseBq, white);
        let nR = bqProcessRight(noiseBq, white);
        sampleL = nL * env;
        sampleR = nR * env;
        if (bodyEnabled) {
          const freq = voice.drumBodyHz * Math.pow(0.6, Math.min(1, age / (0.08 * sr)));
          const dt = Math.max(0.000001, freq / sr);
          const body = (1 - 4 * Math.abs(bodyPhase - 0.5)) * bodyEnv;
          bodyPhase += dt;
          if (bodyPhase >= 1) bodyPhase -= Math.floor(bodyPhase);
          bodyEnv *= bodyEnvMul;
          sampleL += body;
          sampleR += body * 0.98;
          if (bodyEnv < 0.00005) bodyEnabled = false;
        }
      }
      env *= envMul;
      const pL = sampleL * padGain * panL;
      const pR = sampleR * padGain * panR;
      L[i] += pL;
      R[i] += pR;
      if (sendA > 0.001) {
        sendInL0[i] += pL * sendA;
        sendInR0[i] += pR * sendA;
      }
      if (sendB > 0.001) {
        sendInL1[i] += pL * sendB;
        sendInR1[i] += pR * sendB;
      }
      age++;
      if (env < 0.0001 && (!bodyEnabled || bodyEnv < 0.0001)) {
        dying = true;
        break;
      }
    }
    voice.drumPhase = phase;
    voice.drumEnv = env;
    voice.age = age;
    voice.drumBodyPhase = bodyPhase;
    voice.drumBodyEnv = bodyEnv;
    voice.drumBodyEnabled = bodyEnabled;
    voice.noiseState = noiseState;
    if (dying) voice.dying = true;
  }

  processBus(bus, frames, anySolo) {
    const track = bus.track;
    if (!track) return;
    if (bus.voiceActive) {
      bus.silentFrames = 0;
    } else {
      bus.silentFrames += frames;
      if (bus.silentFrames > bus.tailFrames) {
        bus.lastLevel = 0;
        this.trackLevels.set(bus.id, 0);
        return;
      }
    }
    const L = bus.mixL;
    const R = bus.mixR;
    const preview = bus.isPreview;
    let gateTarget = 1;
    if (!preview) {
      if (track.muted) gateTarget = 0;
      else if (anySolo && !track.solo) gateTarget = 0;
    }
    if (bus.isDrums && bus.drumChain.length > 0 && bus.drumBus) {
      processFxChain(bus.drumChain, L, R, frames, this.sr, this.fxScratchL, this.fxScratchR);
      const level = clamp(safeNumber(bus.drumBus.level, 1), 0, 1.5);
      if (level !== 1) {
        for (let i = 0; i < frames; i++) {
          L[i] *= level;
          R[i] *= level;
        }
      }
      if (bus.drumBus.sendA > 0.001) {
        const g = bus.drumBus.sendA;
        const sL = this.sendInL[0];
        const sR = this.sendInR[0];
        for (let i = 0; i < frames; i++) {
          sL[i] += L[i] * g;
          sR[i] += R[i] * g;
        }
      }
      if (bus.drumBus.sendB > 0.001) {
        const g = bus.drumBus.sendB;
        const sL = this.sendInL[1];
        const sR = this.sendInR[1];
        for (let i = 0; i < frames; i++) {
          sL[i] += L[i] * g;
          sR[i] += R[i] * g;
        }
      }
    }
    const volume = clamp(safeNumber(track.volume, 1), 0, 1);
    const gateCoef = 1 - Math.exp(-1 / (0.004 * this.sr));
    let gate = bus.gate;
    let peak = 0;
    let sumSq = 0;
    for (let i = 0; i < frames; i++) {
      gate += (gateTarget - gate) * gateCoef;
      const l = L[i] * gate * volume;
      const r = R[i] * gate * volume;
      L[i] = l;
      R[i] = r;
      const al = Math.abs(l);
      const ar = Math.abs(r);
      if (al > peak) peak = al;
      if (ar > peak) peak = ar;
      sumSq += (l * l + r * r) * 0.5;
    }
    bus.gate = gate;
    const rms = Math.sqrt(sumSq / Math.max(1, frames));
    const levelValue = clamp(rms * 2.8 + peak * 0.25, 0, 1);
    bus.lastLevel = levelValue;
    this.trackLevels.set(bus.id, levelValue);
    if (bus.compressors.length > 0) {
      let reductions = this.trackReductions.get(bus.id);
      if (!reductions) {
        reductions = new Map();
        this.trackReductions.set(bus.id, reductions);
      }
      for (const stage of bus.compressors) {
        reductions.set(stage.effectIndex, stage.reductionDb || 0);
      }
    }
    if (bus.stages.length > 0) {
      processFxChain(bus.stages, L, R, frames, this.sr, this.fxScratchL, this.fxScratchR);
    }
    // Add post-FX signal to master and track sends.
    const masterL = this.masterL;
    const masterR = this.masterR;
    for (let i = 0; i < frames; i++) {
      masterL[i] += L[i];
      masterR[i] += R[i];
    }
    const sends = track.sends;
    if (sends) {
      if (safeNumber(sends.a, 0) > 0.001) {
        const g = clamp(safeNumber(sends.a, 0), 0, 1);
        const sL = this.sendInL[0];
        const sR = this.sendInR[0];
        for (let i = 0; i < frames; i++) {
          sL[i] += L[i] * g;
          sR[i] += R[i] * g;
        }
      }
      if (safeNumber(sends.b, 0) > 0.001) {
        const g = clamp(safeNumber(sends.b, 0), 0, 1);
        const sL = this.sendInL[1];
        const sR = this.sendInR[1];
        for (let i = 0; i < frames; i++) {
          sL[i] += L[i] * g;
          sR[i] += R[i] * g;
        }
      }
    }
  }

  processSendBuses(frames) {
    const ids = ['a', 'b'];
    for (let s = 0; s < ids.length; s++) {
      const id = ids[s];
      const state = this.sendStates[id];
      if (!state.enabled) continue;
      const L = this.sendInL[s];
      const R = this.sendInR[s];
      if (state.stage) {
        processFxStage(state.stage, L, R, frames, this.sr, this.fxScratchL, this.fxScratchR);
      }
      const level = clamp(state.level, 0, 1.5);
      const [leftGain, rightGain] = strokeBalance(state.pan);
      const masterL = this.masterL;
      const masterR = this.masterR;
      for (let i = 0; i < frames; i++) {
        masterL[i] += L[i] * level * leftGain;
        masterR[i] += R[i] * level * rightGain;
      }
    }
  }

  process(inputs, outputs) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;
    const outL = output[0];
    const outR = output.length > 1 ? output[1] : output[0];
    const frames = outL.length;
    const timingAvailable =
      typeof performance !== 'undefined' &&
      performance &&
      typeof performance.now === 'function'
        ? true
        : typeof Date !== 'undefined' && typeof Date.now === 'function';
    const startedAt = timingAvailable
      ? typeof performance !== 'undefined' &&
        performance &&
        typeof performance.now === 'function'
        ? performance.now()
        : Date.now()
      : 0;
    try {
      this.processQuantum(frames, outL, outR);
    } catch (error) {
      this.port.postMessage({
        type: 'error',
        message: error instanceof Error ? error.message : String(error),
      });
      outL.fill(0);
      if (outR !== outL) outR.fill(0);
    }
    if (timingAvailable) {
      const endedAt =
        typeof performance !== 'undefined' &&
        performance &&
        typeof performance.now === 'function'
          ? performance.now()
          : Date.now();
      const elapsed = endedAt - startedAt;
      this.renderTimeAccum += elapsed;
      if (elapsed > this.renderTimeMax) this.renderTimeMax = elapsed;
      this.renderQuanta += 1;
    }
    return true;
  }

  processQuantum(frames, outL, outR) {
    const masterL = this.masterL;
    const masterR = this.masterR;
    masterL.fill(0, 0, frames);
    masterR.fill(0, 0, frames);
    for (const bus of this.buses.values()) {
      bus.mixL.fill(0, 0, frames);
      bus.mixR.fill(0, 0, frames);
    }
    if (this.previewBus) {
      this.previewBus.mixL.fill(0, 0, frames);
      this.previewBus.mixR.fill(0, 0, frames);
    }
    for (let s = 0; s < 2; s++) {
      this.sendInL[s].fill(0, 0, frames);
      this.sendInR[s].fill(0, 0, frames);
    }

    // Gather scheduled note events for this quantum from the audio clock.
    const quantumEvents = this.quantumEvents;
    quantumEvents.length = 0;
    if (this.isPlaying) {
      const secondsPerBeat = 60 / Math.max(20, this.bpm);
      const beatDelta = frames / (secondsPerBeat * this.sr);
      const beatStart = this.transportBeat;
      let beatEnd = beatStart + beatDelta;
      const collect = (fromBeat, toBeat, baseOffsetBeats) => {
        const events = this.events;
        while (this.eventCursor < events.length && events[this.eventCursor].beat < fromBeat - 1e-7) {
          this.eventCursor++;
        }
        while (this.eventCursor < events.length && events[this.eventCursor].beat < toBeat - 1e-9) {
          const ev = events[this.eventCursor++];
          if (ev.beat < fromBeat - 1e-7) continue;
          const offsetBeats = baseOffsetBeats + (ev.beat - fromBeat);
          const frameOffset = clamp(
            Math.floor((offsetBeats / Math.max(1e-9, beatDelta)) * frames),
            0,
            Math.max(0, frames - 1),
          );
          quantumEvents.push({ frameOffset, ev });
        }
      };
      if (beatEnd <= this.loopBeats) {
        collect(beatStart, beatEnd, 0);
        this.transportBeat = beatEnd;
        if (this.transportBeat >= this.loopBeats) {
          this.transportBeat = 0;
          this.eventCursor = 0;
        }
      } else {
        collect(beatStart, this.loopBeats, 0);
        const wrappedEnd = beatEnd - this.loopBeats;
        this.eventCursor = 0;
        collect(0, wrappedEnd, this.loopBeats - beatStart);
        this.transportBeat = wrappedEnd;
        if (this.transportBeat >= this.loopBeats) {
          this.transportBeat = this.transportBeat % this.loopBeats;
          this.resetCursorAtTransport();
        }
      }
      quantumEvents.sort((a, b) => a.frameOffset - b.frameOffset);
    }

    // Render segments between events so note starts are sample-accurate.
    let offset = 0;
    let eventIndex = 0;
    while (eventIndex < quantumEvents.length) {
      const eventFrame = clamp(quantumEvents[eventIndex].frameOffset, 0, Math.max(0, frames - 1));
      if (eventFrame > offset) {
        this.renderVoices(offset, eventFrame);
        offset = eventFrame;
      }
      while (
        eventIndex < quantumEvents.length &&
        clamp(quantumEvents[eventIndex].frameOffset, 0, Math.max(0, frames - 1)) === eventFrame
      ) {
        const event = quantumEvents[eventIndex].ev;
        const track = this.trackById.get(event.trackId);
        if (track) {
          if (!track.muted && (!this.anySolo || track.solo)) {
            const bus = this.buses.get(track.id);
            if (bus) this.triggerNote(bus, track, event.hit);
          }
        }
        eventIndex++;
      }
    }
    if (offset < frames) this.renderVoices(offset, frames);

    // Compact finished voices and return them to the pool (in place to avoid
    // per-quantum allocations on the render thread).
    let voiceWriteIndex = 0;
    for (let i = 0; i < this.voices.length; i++) {
      const voice = this.voices[i];
      if (!voice.active) continue;
      if (voice.dying) {
        voice.active = false;
        voice.dying = false;
        continue;
      }
      this.voices[voiceWriteIndex++] = voice;
    }
    this.voices.length = voiceWriteIndex;

    // Process track buses.
    // Mark buses with active voices so silent tracks can skip FX processing.
    for (const bus of this.buses.values()) bus.voiceActive = false;
    if (this.previewBus) this.previewBus.voiceActive = false;
    for (let vi = 0; vi < this.voices.length; vi++) {
      const voice = this.voices[vi];
      if (!voice.active) continue;
      const bus =
        voice.busId === PREVIEW_ID
          ? this.previewBus
          : this.buses.get(voice.busId);
      if (bus) bus.voiceActive = true;
    }
    for (const bus of this.buses.values()) {
      this.processBus(bus, frames, this.anySolo);
    }
    if (this.previewBus) {
      this.processBus(this.previewBus, frames, false);
    }
    this.processSendBuses(frames);

    // Master output with safety gain and soft clipping.
    const volume = this.masterVolume;
    let peakL = 0;
    let peakR = 0;
    let sumSqL = 0;
    let sumSqR = 0;
    let nonFinite = false;
    for (let i = 0; i < frames; i++) {
      let l = masterL[i] * volume;
      let r = masterR[i] * volume;
      if (!Number.isFinite(l) || !Number.isFinite(r)) {
        nonFinite = true;
        l = 0;
        r = 0;
      }
      // Leave headroom for the persistent main-thread safety limiter instead
      // of hard-clipping inside the render loop.
      if (l > 4) l = 4;
      else if (l < -4) l = -4;
      if (r > 4) r = 4;
      else if (r < -4) r = -4;
      outL[i] = l;
      if (outR !== outL) outR[i] = r;
      const al = Math.abs(l);
      const ar = Math.abs(r);
      if (al > peakL) peakL = al;
      if (ar > peakR) peakR = ar;
      sumSqL += l * l;
      sumSqR += r * r;
    }
    if (nonFinite) this.nanDetected = true;
    this.masterPeakL = Math.max(this.masterPeakL, peakL);
    this.masterPeakR = Math.max(this.masterPeakR, peakR);
    this.masterSumSqL += sumSqL;
    this.masterSumSqR += sumSqR;
    this.sampleCount += frames;
    this.frameCounter += frames;
    this.statusCounter += frames;

    if (this.statusCounter >= STATUS_INTERVAL_FRAMES) {
      const count = Math.max(1, this.sampleCount);
      const rmsL = Math.sqrt(this.masterSumSqL / count);
      const rmsR = Math.sqrt(this.masterSumSqR / count);
      this.lastMasterLevels = {
        left: clamp(rmsL * 2.8 + this.masterPeakL * 0.25, 0, 1),
        right: clamp(rmsR * 2.8 + this.masterPeakR * 0.25, 0, 1),
      };
      this.masterPeakL = 0;
      this.masterPeakR = 0;
      this.masterSumSqL = 0;
      this.masterSumSqR = 0;
      this.sampleCount = 0;
      this.statusCounter = 0;
      this.postStatus();
    }
  }
}

function resetFxStageBus(bus) {
  for (const stage of bus.drumChain) resetFxStage(stage);
  for (const stage of bus.stages) resetFxStage(stage);
  bus.gate = 1;
  bus.mixL.fill(0);
  bus.mixR.fill(0);
}

registerProcessor('velodeck-engine', VeloDeckEngineProcessor);
