import {
  DEFAULT_DRUM_BUS,
  type DrumBusConfig,
  type DrumKitPatch,
  type DrumPadConfig,
  type DrumPadSource,
  type DrumSampleSource,
  type DrumSynthSource,
  type DrumVoiceType,
  type SynthMacros,
} from '@velodeck/shared';
import { createSaturationCurve } from './compiler';
import { getSampleBuffer } from './sampler';

const NOISE_BUFFER_SECONDS = 4;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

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

function defaultPadPitch(voice: DrumVoiceType): number {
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

function makeDefaultPad(
  midiNote: number,
  label: string,
  source: DrumPadSource,
): DrumPadConfig {
  return {
    id: `default-${midiNote}`,
    midiNote,
    label,
    enabled: true,
    source,
    level: 1,
    pan: 0,
    mute: false,
    solo: false,
    sendA: 0,
    sendB: 0,
  };
}

export const DEFAULT_PAD_MAP: Record<number, DrumPadConfig> = {
  36: makeDefaultPad(36, 'Kick', { kind: 'synth', voice: 'kick', pitchHz: 52, decayMs: 220, tone: 0.5 }),
  38: makeDefaultPad(38, 'Snare', { kind: 'synth', voice: 'snare', pitchHz: 190, decayMs: 150, tone: 0.6 }),
  39: makeDefaultPad(39, 'Clap', { kind: 'synth', voice: 'clap', decayMs: 160, tone: 0.7 }),
  42: makeDefaultPad(42, 'Closed Hat', { kind: 'synth', voice: 'closedHat', decayMs: 70, tone: 0.8 }),
  45: makeDefaultPad(45, 'Tom', { kind: 'synth', voice: 'tom', pitchHz: 110, decayMs: 240, tone: 0.45 }),
  46: makeDefaultPad(46, 'Open Hat', { kind: 'synth', voice: 'openHat', decayMs: 260, tone: 0.75 }),
  51: makeDefaultPad(51, 'Rim', { kind: 'synth', voice: 'rim', pitchHz: 420, decayMs: 55, tone: 0.7 }),
};

export interface EffectiveDrumBus extends DrumBusConfig {
  rawDrive: number;
  rawTone: number;
  rawRoom: number;
}

/** Resolves kit-bus controls combined with the drum performance macros. */
export function resolveEffectiveDrumBus(
  bus: DrumBusConfig | undefined,
  macros: SynthMacros,
): EffectiveDrumBus {
  const raw = bus ?? DEFAULT_DRUM_BUS;
  const drive = clamp(raw.drive + macros.drive * 0.35, 0, 1);
  const tone = clamp(raw.tone * (0.5 + macros.cutoff * 0.7), 0, 1);
  const room = clamp(raw.room + macros.space * 0.45, 0, 1);
  return {
    ...raw,
    rawDrive: raw.drive,
    rawTone: raw.tone,
    rawRoom: raw.room,
    drive,
    tone,
    glue: clamp(raw.glue, 0, 1),
    room,
    level: clamp(raw.level, 0, 1.5),
    sendA: clamp(raw.sendA, 0, 1),
    sendB: clamp(raw.sendB, 0, 1),
  };
}

/** Maps normalized 0..1 tone to a useful low-pass cutoff range. */
export function drumToneCutoff(tone: number): number {
  return clamp(400 * Math.pow(45, clamp(tone, 0, 1)), 300, 20000);
}

export function getDrumRoomTailSec(room: number): number {
  const clamped = clamp(room, 0, 1);
  return clamped > 0.02 ? 0.35 + clamped * 1.1 : 0;
}

export interface DrumSendReturns {
  a?: AudioNode;
  b?: AudioNode;
}

export interface DrumHitOptions {
  sendReturns?: DrumSendReturns;
}

export interface DrumKitBusHandle {
  input: GainNode;
  output: GainNode;
  effectiveBus: EffectiveDrumBus;
  cleanup: () => void;
}

function createRoomImpulse(ctx: BaseAudioContext, decaySec: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * decaySec));
  const impulse = ctx.createBuffer(2, length, sampleRate);
  let seed = 0x6a09e667;
  for (let channel = 0; channel < impulse.numberOfChannels; channel++) {
    const data = impulse.getChannelData(channel);
    for (let i = 0; i < length; i++) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      const noise = ((seed >>> 0) / 0xffffffff) * 2 - 1;
      const envelope = Math.pow(1 - i / length, 3.1);
      data[i] = noise * envelope * (channel === 0 ? 1 : 0.9);
    }
  }
  return impulse;
}

/**
 * Builds the persistent kit-bus chain shared by scheduled playback, offline
 * export and pad auditioning: drive -> tone -> glue compressor -> room blend ->
 * level -> destination, with optional send taps for the return buses.
 */
export function createDrumKitBus(
  ctx: BaseAudioContext,
  destination: AudioNode,
  kit: DrumKitPatch,
  options: { sendReturns?: DrumSendReturns } = {},
): DrumKitBusHandle {
  const nodes: AudioNode[] = [];
  const track = <T extends AudioNode>(node: T): T => {
    nodes.push(node);
    return node;
  };

  const input = track(ctx.createGain());
  input.gain.value = 1;
  const output = track(ctx.createGain());
  const effectiveBus = resolveEffectiveDrumBus(kit.bus, kit.macros);

  let current: AudioNode = input;

  if (effectiveBus.drive > 0.02) {
    const shaper = track(ctx.createWaveShaper());
    shaper.curve = createSaturationCurve(effectiveBus.drive);
    shaper.oversample = '2x';
    current.connect(shaper);
    current = shaper;
  }

  const tone = track(ctx.createBiquadFilter());
  tone.type = 'lowpass';
  tone.frequency.value = Math.min(
    ctx.sampleRate * 0.45,
    drumToneCutoff(effectiveBus.tone),
  );
  tone.Q.value = 0.7;
  current.connect(tone);
  current = tone;

  if (
    effectiveBus.glue > 0.02 &&
    typeof ctx.createDynamicsCompressor === 'function'
  ) {
    const compressor = track(ctx.createDynamicsCompressor());
    compressor.threshold.value = -8 - effectiveBus.glue * 24;
    compressor.knee.value = 8;
    compressor.ratio.value = 1 + effectiveBus.glue * 7;
    compressor.attack.value = 0.005 + (1 - effectiveBus.glue) * 0.02;
    compressor.release.value = 0.08 + effectiveBus.glue * 0.22;
    current.connect(compressor);
    current = compressor;
  }

  if (
    effectiveBus.room > 0.02 &&
    typeof ctx.createConvolver === 'function'
  ) {
    const roomSec = 0.35 + effectiveBus.room * 1.1;
    const convolver = track(ctx.createConvolver());
    convolver.buffer = createRoomImpulse(ctx, roomSec);
    const dry = track(ctx.createGain());
    const wet = track(ctx.createGain());
    const wetMix = Math.min(0.55, effectiveBus.room * 0.55);
    dry.gain.value = 1 - wetMix;
    wet.gain.value = wetMix;
    current.connect(dry);
    dry.connect(output);
    current.connect(convolver);
    convolver.connect(wet);
    wet.connect(output);
  } else {
    current.connect(output);
  }

  output.gain.value = effectiveBus.level;
  output.connect(destination);

  const sendReturnA = options.sendReturns?.a;
  const sendReturnB = options.sendReturns?.b;
  if (sendReturnA && effectiveBus.sendA > 0.001) {
    const send = track(ctx.createGain());
    send.gain.value = effectiveBus.sendA;
    output.connect(send);
    send.connect(sendReturnA);
  }
  if (sendReturnB && effectiveBus.sendB > 0.001) {
    const send = track(ctx.createGain());
    send.gain.value = effectiveBus.sendB;
    output.connect(send);
    send.connect(sendReturnB);
  }

  return {
    input,
    output,
    effectiveBus,
    cleanup() {
      for (const node of nodes) node.disconnect();
    },
  };
}

/** Estimated tail after the last drum hit, including room and send headroom. */
export function getDrumKitTailSec(kit: DrumKitPatch): number {
  const decayScale = 0.5 + clamp(kit.macros.decay, 0, 1);
  const maxPadDecayMs = kit.pads.reduce(
    (longest, pad) => Math.max(longest, pad.source.decayMs),
    0,
  );
  const effectiveBus = resolveEffectiveDrumBus(kit.bus, kit.macros);
  const sendLevel = Math.max(
    effectiveBus.sendA,
    effectiveBus.sendB,
    ...kit.pads.map((pad) => Math.max(pad.sendA, pad.sendB)),
  );
  return (
    (maxPadDecayMs * decayScale) / 1000 +
    getDrumRoomTailSec(effectiveBus.room) +
    sendLevel * 1.5 +
    0.08
  );
}

function triggerSynthDrumPad(
  ctx: BaseAudioContext,
  padOut: AudioNode,
  source: DrumSynthSource,
  velocity: number,
  startTime: number,
  tuneSemitones: number,
  macros: SynthMacros | undefined,
): void {
  const vel = clamp(velocity / 127, 0.05, 1);
  const decayScale = macros ? 0.5 + macros.decay : 1;
  const cutoffScale = macros ? 0.4 + macros.cutoff * 1.6 : 1;
  const punchScale = macros ? 0.7 + macros.punch * 0.6 : 1;
  const decaySec = Math.max(0.015, (source.decayMs * decayScale) / 1000);
  // Pad tone 0.5 is neutral (1x); higher values open up the sound.
  const toneScale = 0.5 + clamp(source.tone, 0, 1);
  const tuneRatio = Math.pow(
    2,
    Math.max(-48, Math.min(48, tuneSemitones)) / 12,
  );
  const fallbackPitch = defaultPadPitch(source.voice);
  const pitchRatio = source.pitchHz ? source.pitchHz / fallbackPitch : 1;
  const tunedHz = (hz: number) => Math.min(18000, hz * tuneRatio);

  if (
    source.voice === 'kick' ||
    source.voice === 'logDrum' ||
    source.voice === 'tom'
  ) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const baseHz = tunedHz(source.pitchHz ?? fallbackPitch);
    const sweepStart = baseHz * 3.2 * punchScale * toneScale;
    osc.frequency.setValueAtTime(sweepStart, startTime);
    osc.frequency.exponentialRampToValueAtTime(baseHz, startTime + 0.055);

    gain.gain.setValueAtTime(0.9 * vel, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

    osc.connect(gain);
    gain.connect(padOut);
    osc.start(startTime);
    osc.stop(startTime + decaySec + 0.02);
    return;
  }

  if (source.voice === 'rim') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    const rimHz = tunedHz(
      (source.pitchHz ?? fallbackPitch) * cutoffScale * toneScale,
    );
    osc.frequency.setValueAtTime(rimHz, startTime);
    osc.frequency.exponentialRampToValueAtTime(
      rimHz * 0.72,
      startTime + decaySec,
    );
    gain.gain.setValueAtTime(0.4 * vel, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);
    osc.connect(gain);
    gain.connect(padOut);
    osc.start(startTime);
    osc.stop(startTime + decaySec + 0.02);
    return;
  }

  if (source.voice === 'snare' || source.voice === 'clap') {
    const noise = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const centerHz =
      (source.voice === 'clap' ? 1400 : 1800) *
      cutoffScale *
      toneScale *
      pitchRatio;
    filter.frequency.setValueAtTime(tunedHz(centerHz), startTime);
    filter.Q.setValueAtTime(1.1, startTime);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(
      0.55 * vel * (0.8 + 0.4 * punchScale),
      startTime,
    );
    nGain.gain.exponentialRampToValueAtTime(
      0.0001,
      startTime + decaySec,
    );

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(padOut);
    startNoiseSource(ctx, noise, startTime, decaySec);

    if (source.voice === 'snare') {
      const body = ctx.createOscillator();
      const bGain = ctx.createGain();
      body.type = 'triangle';
      const bodyHz = tunedHz(source.pitchHz ?? fallbackPitch);
      body.frequency.setValueAtTime(bodyHz, startTime);
      body.frequency.exponentialRampToValueAtTime(
        bodyHz * 0.6,
        startTime + 0.08,
      );
      bGain.gain.setValueAtTime(0.45 * vel, startTime);
      bGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.11);
      body.connect(bGain);
      bGain.connect(padOut);
      body.start(startTime);
      body.stop(startTime + 0.12);
    }
    return;
  }

  // Closed Hat / Open Hat / Perc
  const noise = ctx.createBufferSource();
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  const hpHz =
    (source.voice === 'perc' ? 1200 : 6500) *
    cutoffScale *
    toneScale *
    pitchRatio;
  hp.frequency.setValueAtTime(tunedHz(hpHz), startTime);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.32 * vel * toneScale, startTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

  noise.connect(hp);
  hp.connect(gain);
  gain.connect(padOut);
  startNoiseSource(ctx, noise, startTime, decaySec);
}

function triggerSampleDrumPad(
  ctx: BaseAudioContext,
  padOut: AudioNode,
  source: DrumSampleSource,
  velocity: number,
  startTime: number,
  tuneSemitones: number,
  macros: SynthMacros | undefined,
): boolean {
  const buffer = getSampleBuffer(source.sampleId);
  if (!buffer || !(buffer.duration > 0)) return false;

  const vel = clamp(velocity / 127, 0.05, 1);
  const decayScale = macros ? 0.5 + macros.decay : 1;
  const decaySec = Math.max(0.015, (source.decayMs * decayScale) / 1000);
  const rate = Math.pow(
    2,
    (clamp(source.tuneSemitones, -48, 48) +
      clamp(tuneSemitones, -48, 48)) /
      12,
  );
  const toneNorm = clamp(
    source.tone * (macros ? 0.5 + macros.cutoff * 0.75 : 1),
    0,
    1,
  );

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = Math.min(
    ctx.sampleRate * 0.45,
    900 * Math.pow(20, toneNorm),
  );
  filter.Q.value = 0.7;

  const gain = ctx.createGain();
  const peak = 0.85 * vel;
  gain.gain.setValueAtTime(peak, startTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

  const bufferSource = ctx.createBufferSource();
  bufferSource.buffer = buffer;
  if (bufferSource.playbackRate) {
    bufferSource.playbackRate.setValueAtTime(rate, startTime);
  }

  bufferSource.connect(filter);
  filter.connect(gain);
  gain.connect(padOut);

  const naturalDurationSec = buffer.duration / Math.max(0.01, rate);
  const stopTime =
    startTime +
    Math.max(0.02, Math.min(naturalDurationSec, decaySec + 0.03));
  bufferSource.start(startTime, 0);
  bufferSource.stop(stopTime);
  return true;
}

/**
 * Triggers one hybrid drum pad hit. Handles source synthesis/sample playback,
 * per-pad level/pan/mute/solo, and optional per-pad send taps. Kit bus
 * processing is created once at the track graph level via createDrumKitBus.
 */
export function triggerDrumHit(
  ctx: BaseAudioContext,
  destination: AudioNode,
  midiNote: number,
  velocity: number,
  startTime: number,
  kit?: DrumKitPatch,
  tuneSemitones = 0,
  options: DrumHitOptions = {},
): boolean {
  const fallbackPad =
    DEFAULT_PAD_MAP[midiNote] ??
    makeDefaultPad(midiNote, 'Perc', {
      kind: 'synth',
      voice: 'perc',
      pitchHz: 320,
      decayMs: 120,
      tone: 0.5,
    });
  const pad = kit
    ? kit.pads.find((candidate) => candidate.midiNote === midiNote) ??
      fallbackPad
    : fallbackPad;

  const source = pad.source;
  if (!pad.enabled || pad.mute) return false;
  if (source.kind === 'sample' && !getSampleBuffer(source.sampleId)) {
    return false;
  }
  if (kit) {
    const anySolo = kit.pads.some(
      (candidate) => candidate.enabled && candidate.solo,
    );
    if (anySolo && !pad.solo) return false;
  }

  // Pad mixer stage: level -> optional pan -> destination and send taps.
  const padOut = ctx.createGain();
  padOut.gain.value = clamp(pad.level, 0, 2);
  let hitOut: AudioNode = padOut;
  if (
    Math.abs(pad.pan) > 0.001 &&
    typeof ctx.createStereoPanner === 'function'
  ) {
    const panner = ctx.createStereoPanner();
    panner.pan.value = clamp(pad.pan, -1, 1);
    padOut.connect(panner);
    hitOut = panner;
  }
  hitOut.connect(destination);

  const padSendA = options.sendReturns?.a;
  const padSendB = options.sendReturns?.b;
  if (padSendA && pad.sendA > 0.001) {
    const send = ctx.createGain();
    send.gain.value = clamp(pad.sendA, 0, 1);
    hitOut.connect(send);
    send.connect(padSendA);
  }
  if (padSendB && pad.sendB > 0.001) {
    const send = ctx.createGain();
    send.gain.value = clamp(pad.sendB, 0, 1);
    hitOut.connect(send);
    send.connect(padSendB);
  }

  if (source.kind === 'sample') {
    return triggerSampleDrumPad(
      ctx,
      padOut,
      source,
      velocity,
      startTime,
      tuneSemitones,
      kit?.macros,
    );
  }

  triggerSynthDrumPad(
    ctx,
    padOut,
    source,
    velocity,
    startTime,
    tuneSemitones,
    kit?.macros,
  );
  return true;
}
