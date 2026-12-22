import type { DrumKitPatch, DrumPadConfig, DrumVoiceType } from '@velodeck/shared';
import { createSaturationCurve } from './compiler';

const NOISE_BUFFER_SECONDS = 4;

interface NoiseState {
  buffer: AudioBuffer;
  hitIndex: number;
}

const noiseStates = new WeakMap<BaseAudioContext, NoiseState>();

function getNoiseState(ctx: BaseAudioContext): NoiseState {
  const cached = noiseStates.get(ctx);
  if (cached) return cached;

  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * NOISE_BUFFER_SECONDS));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  // Seeded noise keeps offline renders deterministic for the same project.
  let seed = 0x9e3779b9;
  for (let i = 0; i < length; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    data[i] = ((seed >>> 0) / 0xffffffff) * 2 - 1;
  }
  const state: NoiseState = { buffer, hitIndex: 0 };
  noiseStates.set(ctx, state);
  return state;
}

function startNoiseSource(
  ctx: BaseAudioContext,
  source: AudioBufferSourceNode,
  startTime: number,
  decaySec: number,
): void {
  const state = getNoiseState(ctx);
  const buffer = state.buffer;
  source.buffer = buffer;
  const maxOffset = Math.max(0, buffer.duration - decaySec - 0.02);
  // Advance a deterministic offset per hit so repeated hits do not share one slice.
  const offset =
    maxOffset > 0
      ? ((state.hitIndex++ * 0.6180339887498949) % 1) * maxOffset
      : 0;
  source.start(startTime, offset);
  source.stop(startTime + decaySec + 0.01);
}

const DEFAULT_PAD_MAP: Record<number, DrumPadConfig> = {
  36: { midiNote: 36, label: 'Kick', voice: 'kick', pitchHz: 52, decayMs: 220, tone: 0.5 },
  38: { midiNote: 38, label: 'Snare', voice: 'snare', pitchHz: 190, decayMs: 150, tone: 0.6 },
  39: { midiNote: 39, label: 'Clap', voice: 'clap', decayMs: 160, tone: 0.7 },
  42: { midiNote: 42, label: 'Closed Hat', voice: 'closedHat', decayMs: 70, tone: 0.8 },
  45: { midiNote: 45, label: 'Tom', voice: 'tom', pitchHz: 110, decayMs: 240, tone: 0.45 },
  46: { midiNote: 46, label: 'Open Hat', voice: 'openHat', decayMs: 260, tone: 0.75 },
  51: { midiNote: 51, label: 'Rim', voice: 'rim', pitchHz: 420, decayMs: 55, tone: 0.7 },
};

export function triggerDrumHit(
  ctx: BaseAudioContext,
  destination: AudioNode,
  midiNote: number,
  velocity: number,
  startTime: number,
  kit?: DrumKitPatch,
  tuneSemitones = 0,
): void {
  const pad =
    kit?.pads.find((p) => p.midiNote === midiNote) ??
    DEFAULT_PAD_MAP[midiNote] ?? {
      midiNote,
      label: 'Perc',
      voice: 'perc' as DrumVoiceType,
      pitchHz: 320,
      decayMs: 120,
      tone: 0.5,
    };

  const vel = Math.max(0.05, Math.min(1, velocity / 127));
  const macros = kit?.macros;
  const decayScale = kit ? 0.5 + macros!.decay : 1;
  const cutoffScale = macros ? 0.4 + macros.cutoff * 1.6 : 1;
  const punchScale = macros ? 0.7 + macros.punch * 0.6 : 1;
  const drive = macros ? Math.min(1, Math.max(0, macros.drive)) : 0;
  const decaySec = (pad.decayMs * decayScale) / 1000;
  // Pad tone 0.5 is neutral (1x); higher values open up the sound.
  const toneScale = 0.5 + pad.tone;
  const tuneRatio = Math.pow(
    2,
    Math.max(-24, Math.min(24, tuneSemitones)) / 12,
  );
  const tunedHz = (hz: number) => Math.min(18000, hz * tuneRatio);

  // Route every hit through an optional drive stage driven by the kit macro.
  let out: AudioNode = destination;
  if (drive > 0.02) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = createSaturationCurve(drive);
    shaper.oversample = '2x';
    shaper.connect(destination);
    out = shaper;
  }

  if (pad.voice === 'kick' || pad.voice === 'logDrum' || pad.voice === 'tom') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const baseHz = tunedHz(pad.pitchHz ?? 52);
    const sweepStart = baseHz * 3.2 * punchScale * toneScale;
    osc.frequency.setValueAtTime(sweepStart, startTime);
    osc.frequency.exponentialRampToValueAtTime(baseHz, startTime + 0.055);

    gain.gain.setValueAtTime(0.9 * vel, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

    osc.connect(gain);
    gain.connect(out);
    osc.start(startTime);
    osc.stop(startTime + decaySec + 0.02);
    return;
  }

  if (pad.voice === 'rim') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    const rimHz = tunedHz((pad.pitchHz ?? 420) * cutoffScale * toneScale);
    osc.frequency.setValueAtTime(rimHz, startTime);
    osc.frequency.exponentialRampToValueAtTime(rimHz * 0.72, startTime + decaySec);
    gain.gain.setValueAtTime(0.4 * vel, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);
    osc.connect(gain);
    gain.connect(out);
    osc.start(startTime);
    osc.stop(startTime + decaySec + 0.02);
    return;
  }

  if (pad.voice === 'snare' || pad.voice === 'clap') {
    const noise = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const centerHz =
      (pad.voice === 'clap' ? 1400 : 1800) * cutoffScale * toneScale;
    filter.frequency.setValueAtTime(tunedHz(centerHz), startTime);
    filter.Q.setValueAtTime(1.1, startTime);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.55 * vel * (0.8 + 0.4 * punchScale), startTime);
    nGain.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(out);
    startNoiseSource(ctx, noise, startTime, decaySec);

    if (pad.voice === 'snare') {
      const body = ctx.createOscillator();
      const bGain = ctx.createGain();
      body.type = 'triangle';
      const bodyHz = tunedHz(pad.pitchHz ?? 185);
      body.frequency.setValueAtTime(bodyHz, startTime);
      body.frequency.exponentialRampToValueAtTime(bodyHz * 0.6, startTime + 0.08);
      bGain.gain.setValueAtTime(0.45 * vel, startTime);
      bGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.11);
      body.connect(bGain);
      bGain.connect(out);
      body.start(startTime);
      body.stop(startTime + 0.12);
    }
    return;
  }

  // Closed Hat / Open Hat / Perc
  const noise = ctx.createBufferSource();
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  const hpHz = (pad.voice === 'perc' ? 1200 : 6500) * cutoffScale * toneScale;
  hp.frequency.setValueAtTime(tunedHz(hpHz), startTime);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.32 * vel * toneScale, startTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

  noise.connect(hp);
  hp.connect(gain);
  gain.connect(out);
  startNoiseSource(ctx, noise, startTime, decaySec);
}
