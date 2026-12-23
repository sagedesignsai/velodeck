import {
  buildWavetableHarmonics,
  type EnvelopeConfig,
  type FilterConfig,
  type SynthFilterConfig,
  type SynthLfoConfig,
  type SynthMacros,
  type SynthModDestination,
  type SynthModSource,
  type SynthOscillatorConfig,
  type SynthPatch,
  type SynthVoiceConfig,
} from '@velodeck/shared';
import { getSampleBuffer } from './sample-buffer-store';

export function midiToFrequency(midiNote: number): number {
  return 440 * Math.pow(2, (midiNote - 69) / 12);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Scales base patch parameters using normalized 0..1 macro knobs
 * so UI macro changes take effect immediately on live or offline renders.
 */
export type SynthTonePatch = Pick<SynthPatch, 'envelope' | 'macros'> & {
  /** Sampler patches keep a single `filter`; synth v3 uses `filters`. */
  filter?: FilterConfig;
  filters?: readonly SynthFilterConfig[];
};

export function resolveEffectivePatch(
  patch: SynthTonePatch,
  macros?: SynthMacros,
) {
  const m = macros ?? patch.macros;
  const cutoffMultiplier = 0.25 + m.cutoff * 2.5;
  const filterSources = patch.filters?.length
    ? patch.filters
    : patch.filter
      ? [patch.filter]
      : [];
  const effectiveFilterCutoffs = filterSources.map((filter) =>
    clamp(filter.cutoffHz * cutoffMultiplier, 40, 18000),
  );
  const effectiveCutoff =
    effectiveFilterCutoffs[0] ??
    clamp(2400 * cutoffMultiplier, 40, 18000);
  const attackScale = Math.max(0.2, 1.5 - m.punch);
  const decayScale = 0.35 + m.decay * 1.4;
  const drive = Math.min(1, Math.max(0, m.drive));
  const space = Math.min(1, Math.max(0, m.space));

  return {
    effectiveCutoff,
    effectiveFilterCutoffs,
    attackSec: (patch.envelope.attackMs * attackScale) / 1000,
    decaySec: (patch.envelope.decayMs * decayScale) / 1000,
    sustain: patch.envelope.sustain,
    releaseSec: (patch.envelope.releaseMs * decayScale) / 1000,
    drive,
    space,
  };
}

export interface AmpEnvelopeShape {
  peak: number;
  sustain: number;
  attackSec: number;
  decaySec: number;
  releaseSec: number;
}

/**
 * Schedules the amp envelope and returns the release end time.
 * Shared by synth voices and sampler voices so both behave the same.
 */
export function scheduleAmpEnvelope(
  envGain: GainNode,
  shape: AmpEnvelopeShape,
  startTime: number,
  noteOffTime: number,
): number {
  const { peak, sustain, attackSec, decaySec, releaseSec } = shape;
  const sustainLevel = Math.max(0.0001, peak * sustain);
  const attackEnd = startTime + attackSec;
  const decayEnd = attackEnd + decaySec;
  const releaseEnd = noteOffTime + releaseSec;

  envGain.gain.setValueAtTime(0.0001, startTime);
  if (noteOffTime <= attackEnd) {
    // Note ends during attack: ramp up to the reached level, then release.
    const attackProgress = Math.max(
      0,
      Math.min(1, (noteOffTime - startTime) / Math.max(1e-6, attackSec)),
    );
    const offLevel = Math.max(0.0001, peak * attackProgress);
    envGain.gain.linearRampToValueAtTime(offLevel, noteOffTime);
    envGain.gain.exponentialRampToValueAtTime(0.0001, releaseEnd);
  } else {
    envGain.gain.linearRampToValueAtTime(peak, attackEnd);
    if (noteOffTime < decayEnd) {
      // Note ends during decay: continue the exponential curve to note-off.
      const decayProgress = Math.max(
        0,
        Math.min(1, (noteOffTime - attackEnd) / Math.max(1e-6, decaySec)),
      );
      const offLevel = Math.max(
        0.0001,
        peak * Math.pow(sustainLevel / peak, decayProgress),
      );
      envGain.gain.exponentialRampToValueAtTime(offLevel, noteOffTime);
    } else {
      envGain.gain.exponentialRampToValueAtTime(sustainLevel, decayEnd);
      envGain.gain.setValueAtTime(sustainLevel, noteOffTime);
    }
    envGain.gain.exponentialRampToValueAtTime(0.0001, releaseEnd);
  }
  return releaseEnd;
}

export function createSaturationCurve(drive: number): Float32Array<ArrayBuffer> {
  const samples = 256;
  const buffer = new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT);
  const curve = new Float32Array(buffer);
  const k = drive * 35;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = k === 0 ? x : ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

function toFloat32(values: readonly number[]): Float32Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(values.length * Float32Array.BYTES_PER_ELEMENT);
  const array = new Float32Array(buffer);
  for (let index = 0; index < values.length; index++) {
    array[index] = values[index] ?? 0;
  }
  return array;
}

function createPulsePeriodicWave(ctx: BaseAudioContext, duty = 0.25): PeriodicWave {
  const harmonics = 64;
  const real = new Array<number>(harmonics + 1).fill(0);
  const imag = new Array<number>(harmonics + 1).fill(0);
  for (let n = 1; n <= harmonics; n++) {
    const angle = 2 * Math.PI * n * duty;
    real[n] = (2 * Math.sin(angle)) / (n * Math.PI);
    imag[n] = (2 * (1 - Math.cos(angle))) / (n * Math.PI);
  }
  return ctx.createPeriodicWave(toFloat32(real), toFloat32(imag));
}

function createLfoPeriodicWave(
  ctx: BaseAudioContext,
  waveform: 'sine' | 'triangle' | 'sawtooth' | 'square',
  phase: number,
): PeriodicWave {
  const harmonics = 32;
  const real = new Array<number>(harmonics + 1).fill(0);
  const imag = new Array<number>(harmonics + 1).fill(0);
  const phaseFraction = ((phase % 1) + 1) % 1;
  for (let n = 1; n <= harmonics; n++) {
    let amplitude = 0;
    if (waveform === 'sine') {
      amplitude = n === 1 ? 1 : 0;
    } else if (waveform === 'sawtooth') {
      amplitude = ((2 / Math.PI) * (n % 2 === 1 ? 1 : -1)) / n;
    } else if (waveform === 'square') {
      amplitude = n % 2 === 1 ? 4 / (Math.PI * n) : 0;
    } else {
      amplitude =
        n % 2 === 1
          ? ((8 / (Math.PI * Math.PI)) *
              (Math.floor((n - 1) / 2) % 2 === 0 ? 1 : -1)) /
            (n * n)
          : 0;
    }
    if (amplitude === 0) continue;
    const angle = 2 * Math.PI * n * phaseFraction;
    real[n] = amplitude * Math.sin(angle);
    imag[n] = amplitude * Math.cos(angle);
  }
  return ctx.createPeriodicWave(toFloat32(real), toFloat32(imag));
}

function createWavetablePeriodicWave(
  ctx: BaseAudioContext,
  wavetableId: string,
  position: number,
): PeriodicWave {
  const { real, imag } = buildWavetableHarmonics(wavetableId, position);
  return ctx.createPeriodicWave(toFloat32(real), toFloat32(imag));
}

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

function getDeterministicNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const cached = noiseBuffers.get(ctx);
  if (cached) return cached;
  const length = Math.max(1, Math.floor(ctx.sampleRate * 1.5));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 0x9e3779b9;
  for (let index = 0; index < length; index++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    data[index] = ((seed >>> 0) / 0xffffffff) * 2 - 1;
  }
  noiseBuffers.set(ctx, buffer);
  return buffer;
}

function getDeterministicSampleHold(seedText: string, step: number): number {
  let seed = 0x243f6a88;
  for (let index = 0; index < seedText.length; index++) {
    seed = (Math.imul(seed, 31) + seedText.charCodeAt(index)) | 0;
  }
  seed = (seed ^ Math.imul(step + 1, 0x45d9f3b)) | 0;
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return ((seed >>> 0) / 0xffffffff) * 2 - 1;
}

function syncDivisionToHz(
  division: SynthLfoConfig['syncDivision'],
  secondsPerBeat: number,
): number {
  const beats =
    division === '1/1'
      ? 4
      : division === '1/2'
        ? 2
        : division === '1/4'
          ? 1
          : division === '1/8'
            ? 0.5
            : 0.25;
  const seconds = beats * Math.max(0.05, secondsPerBeat);
  return 1 / seconds;
}

function resolveLfoRateHz(lfo: SynthLfoConfig, secondsPerBeat: number): number {
  return lfo.sync ? syncDivisionToHz(lfo.syncDivision, secondsPerBeat) : lfo.rateHz;
}

function createConstantSource(
  ctx: BaseAudioContext,
  value: number,
  startTime: number,
  stopTime: number,
  scheduledSources: AudioScheduledSourceNode[],
): ConstantSourceNode {
  const source = ctx.createConstantSource();
  source.offset.setValueAtTime(value, startTime);
  source.start(startTime);
  source.stop(stopTime);
  scheduledSources.push(source);
  return source;
}

function scheduleConstantEnvelope(
  source: ConstantSourceNode,
  envelope: EnvelopeConfig,
  startTime: number,
  noteOffTime: number,
): void {
  const peak = 1;
  const sustain = clamp(envelope.sustain, 0, 1);
  const attackEnd = startTime + envelope.attackMs / 1000;
  const decayEnd = attackEnd + envelope.decayMs / 1000;
  const offTime = Math.max(startTime + 0.001, noteOffTime);
  const releaseEnd = offTime + envelope.releaseMs / 1000;
  const param = source.offset;
  param.setValueAtTime(0, startTime);
  if (offTime <= attackEnd) {
    const progress = clamp(
      (offTime - startTime) / Math.max(1e-6, envelope.attackMs / 1000),
      0,
      1,
    );
    param.linearRampToValueAtTime(peak * progress, offTime);
    param.linearRampToValueAtTime(0, releaseEnd);
    return;
  }
  param.linearRampToValueAtTime(peak, attackEnd);
  if (offTime < decayEnd) {
    const progress = clamp(
      (offTime - attackEnd) / Math.max(1e-6, envelope.decayMs / 1000),
      0,
      1,
    );
    param.linearRampToValueAtTime(peak + (sustain - peak) * progress, offTime);
  } else {
    param.exponentialRampToValueAtTime(Math.max(0.001, sustain), decayEnd);
    param.setValueAtTime(sustain, offTime);
  }
  param.linearRampToValueAtTime(0, releaseEnd);
}

function scheduleFilterEnvelope(
  filter: BiquadFilterNode,
  baseCutoffHz: number,
  envelope: EnvelopeConfig,
  amount: number,
  startTime: number,
  noteOffTime: number,
): void {
  const base = clamp(baseCutoffHz, 40, 18000);
  const param = filter.frequency;
  param.setValueAtTime(base, startTime);
  if (amount <= 0.001) return;
  const peak = clamp(base * Math.pow(2, amount * 4), 40, 18000);
  const sustainCutoff = clamp(
    base * Math.pow(2, amount * 4 * clamp(envelope.sustain, 0, 1)),
    40,
    18000,
  );
  const attackEnd = startTime + envelope.attackMs / 1000;
  const decayEnd = attackEnd + envelope.decayMs / 1000;
  const offTime = Math.max(startTime + 0.001, noteOffTime);
  const releaseEnd = offTime + envelope.releaseMs / 1000;
  if (offTime <= attackEnd) {
    const progress = clamp(
      (offTime - startTime) / Math.max(1e-6, envelope.attackMs / 1000),
      0,
      1,
    );
    const current = clamp(base * Math.pow(2, amount * 4 * progress), 40, 18000);
    param.linearRampToValueAtTime(current, offTime);
    param.exponentialRampToValueAtTime(base, releaseEnd);
    return;
  }
  param.linearRampToValueAtTime(peak, attackEnd);
  if (offTime < decayEnd) {
    const progress = clamp(
      (offTime - attackEnd) / Math.max(1e-6, envelope.decayMs / 1000),
      0,
      1,
    );
    const current = clamp(
      peak + (sustainCutoff - peak) * progress,
      40,
      18000,
    );
    param.exponentialRampToValueAtTime(current, offTime);
  } else {
    param.exponentialRampToValueAtTime(sustainCutoff, decayEnd);
    param.setValueAtTime(sustainCutoff, offTime);
  }
  param.exponentialRampToValueAtTime(base, releaseEnd);
}

interface OscRuntime {
  index: number;
  detuneParams: AudioParam[];
  gainParams: AudioParam[];
  panParams: AudioParam[];
  fmGainParams: AudioParam[];
  wtPositionParams: AudioParam[];
  baseFreq: number;
}

export interface SynthTriggerOptions {
  secondsPerBeat?: number;
  /** Timeline position used for tempo/free-running phase parity with offline renders. */
  timelineTime?: number;
  glideFromPitch?: number;
  legato?: boolean;
}

function scheduleBaseFrequency(
  param: AudioParam,
  baseFreq: number,
  pitchEnv: SynthOscillatorConfig['pitchEnv'],
  options: SynthTriggerOptions,
  voice: SynthVoiceConfig,
  startTime: number,
  ratio = 1,
  glideBaseFreq?: number,
): void {
  const target = Math.max(8, baseFreq * ratio);
  const gliding =
    glideBaseFreq !== undefined &&
    options.glideFromPitch !== undefined &&
    voice.mode !== 'poly' &&
    voice.glideMs > 0.5;
  if (pitchEnv) {
    const startPitch = (gliding && glideBaseFreq !== undefined
      ? glideBaseFreq
      : baseFreq) * Math.pow(2, pitchEnv.startSemitones / 12);
    const duration =
      Math.max(pitchEnv.decayMs, gliding ? voice.glideMs : 0) / 1000;
    param.setValueAtTime(Math.max(8, startPitch * ratio), startTime);
    param.exponentialRampToValueAtTime(target, startTime + duration);
    return;
  }
  if (gliding && glideBaseFreq !== undefined) {
    param.setValueAtTime(Math.max(8, glideBaseFreq * ratio), startTime);
    param.exponentialRampToValueAtTime(target, startTime + voice.glideMs / 1000);
    return;
  }
  param.setValueAtTime(target, startTime);
}

/**
 * Schedules a single synth note onto any BaseAudioContext
 * (real-time AudioContext or OfflineAudioContext).
 */
export function triggerSynthNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  patch: SynthPatch,
  midiNote: number,
  velocity: number,
  startTime: number,
  durationSec: number,
  tuneSemitones = 0,
  options: SynthTriggerOptions = {},
): number {
  const resolved = resolveEffectivePatch(patch);
  const velGain = Math.max(0.05, Math.min(1, velocity / 127));
  const secondsPerBeat = options.secondsPerBeat ?? 0.5;
  const voice = patch.voice;
  const scheduledSources: AudioScheduledSourceNode[] = [];

  const envGain = ctx.createGain();
  const peak = 0.35 * velGain;
  const noteOffTime = startTime + Math.max(0.04, durationSec);
  const ampAttackSec = options.legato
    ? Math.min(resolved.attackSec, 0.004)
    : resolved.attackSec;
  const releaseEnd = scheduleAmpEnvelope(
    envGain,
    {
      peak,
      sustain: resolved.sustain,
      attackSec: ampAttackSec,
      decaySec: resolved.decaySec,
      releaseSec: resolved.releaseSec,
    },
    startTime,
    noteOffTime,
  );
  const stopTime = releaseEnd + 0.05;

  const usedSources = new Set<SynthModSource>(
    patch.modMatrix.map((route) => route.source),
  );
  const sourceNodes = new Map<SynthModSource, AudioNode>();

  // Static and envelope modulation sources.
  if (usedSources.has('velocity')) {
    sourceNodes.set(
      'velocity',
      createConstantSource(ctx, velGain, startTime, stopTime, scheduledSources),
    );
  }
  if (usedSources.has('modWheel')) {
    sourceNodes.set(
      'modWheel',
      createConstantSource(ctx, 0, startTime, stopTime, scheduledSources),
    );
  }
  if (usedSources.has('pitchBend')) {
    sourceNodes.set(
      'pitchBend',
      createConstantSource(ctx, 0, startTime, stopTime, scheduledSources),
    );
  }
  if (usedSources.has('keytrack')) {
    sourceNodes.set(
      'keytrack',
      createConstantSource(
        ctx,
        clamp((midiNote - 60) / 48, -1, 1),
        startTime,
        stopTime,
        scheduledSources,
      ),
    );
  }
  const macroValues: Array<[SynthModSource, number]> = [
    ['macroCutoff', patch.macros.cutoff],
    ['macroPunch', patch.macros.punch],
    ['macroDecay', patch.macros.decay],
    ['macroDrive', patch.macros.drive],
    ['macroSpace', patch.macros.space],
  ];
  for (const [source, value] of macroValues) {
    if (!usedSources.has(source)) continue;
    sourceNodes.set(
      source,
      createConstantSource(ctx, value, startTime, stopTime, scheduledSources),
    );
  }
  if (usedSources.has('modEnv')) {
    const source = ctx.createConstantSource();
    scheduleConstantEnvelope(source, patch.modEnvelope, startTime, noteOffTime);
    source.start(startTime);
    source.stop(stopTime);
    scheduledSources.push(source);
    const gain = ctx.createGain();
    gain.gain.value = 1;
    source.connect(gain);
    sourceNodes.set('modEnv', gain);
  }
  if (usedSources.has('ampEnv')) {
    const source = ctx.createConstantSource();
    scheduleConstantEnvelope(source, patch.envelope, startTime, noteOffTime);
    source.start(startTime);
    source.stop(stopTime);
    scheduledSources.push(source);
    const gain = ctx.createGain();
    gain.gain.value = 1;
    source.connect(gain);
    sourceNodes.set('ampEnv', gain);
  }

  // LFO sources are only instantiated when the mod matrix uses them.
  const lfos: Array<[SynthModSource, SynthLfoConfig]> = [
    ['lfo1', patch.lfos[0]!],
    ['lfo2', patch.lfos[1]!],
  ];
  for (const [sourceKey, lfo] of lfos) {
    if (!usedSources.has(sourceKey)) continue;
    const rateHz = Math.max(0.01, resolveLfoRateHz(lfo, secondsPerBeat));
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = clamp(lfo.amount, 0, 1);
    if (lfo.waveform === 'sampleHold') {
      const constant = ctx.createConstantSource();
      const interval = 1 / rateHz;
      const maxSteps = Math.max(
        1,
        Math.min(4096, Math.ceil((stopTime - startTime) / interval)),
      );
      let value = getDeterministicSampleHold(lfo.id, 0);
      constant.offset.setValueAtTime(value, startTime);
      for (let step = 1; step <= maxSteps; step++) {
        const time = startTime + step * interval;
        if (time > stopTime) break;
        value = getDeterministicSampleHold(lfo.id, step);
        constant.offset.setValueAtTime(value, time);
      }
      constant.start(startTime);
      constant.stop(stopTime);
      scheduledSources.push(constant);
      constant.connect(lfoGain);
    } else {
      const phase = lfo.retrigger
        ? lfo.phase
        : (lfo.phase + (options.timelineTime ?? startTime) * rateHz) % 1;
      const oscillator = ctx.createOscillator();
      oscillator.setPeriodicWave(
        createLfoPeriodicWave(ctx, lfo.waveform, phase),
      );
      oscillator.frequency.setValueAtTime(rateHz, startTime);
      oscillator.connect(lfoGain);
      oscillator.start(startTime);
      oscillator.stop(stopTime);
      scheduledSources.push(oscillator);
    }
    sourceNodes.set(sourceKey, lfoGain);
  }

  const preFilterBus = ctx.createGain();
  preFilterBus.gain.value = 1;

  const oscRuntimes: OscRuntime[] = [];

  patch.oscillators.forEach((oscCfg: SynthOscillatorConfig, index) => {
    const runtime: OscRuntime = {
      index,
      detuneParams: [],
      gainParams: [],
      panParams: [],
      fmGainParams: [],
      wtPositionParams: [],
      baseFreq: 0,
    };
    oscRuntimes.push(runtime);
    if (!oscCfg.enabled) return;

    const baseMidi =
      midiNote +
      tuneSemitones +
      oscCfg.octaveOffset * 12 +
      oscCfg.semitoneOffset;
    const baseFreq = midiToFrequency(baseMidi);
    const glideBaseFreq =
      options.glideFromPitch !== undefined
        ? midiToFrequency(
            options.glideFromPitch +
              tuneSemitones +
              oscCfg.octaveOffset * 12 +
              oscCfg.semitoneOffset,
          )
        : undefined;
    runtime.baseFreq = baseFreq;

    const unisonCount =
      oscCfg.mode !== 'wavetable' && oscCfg.waveform === 'noise'
        ? 1
        : Math.max(1, Math.min(5, oscCfg.unisonVoices));
    const spreadCents = 35 * clamp(oscCfg.unisonSpread, 0, 1);
    const voiceGain = oscCfg.gain / Math.sqrt(unisonCount);

    const createAnalogOrWavetableSource = (
      detuneCents: number,
    ): { node: AudioNode; detuneParam?: AudioParam; fmGainParams?: AudioParam[]; wtParam?: AudioParam } => {
      if (oscCfg.mode === 'wavetable') {
        const oscillator = ctx.createOscillator();
        oscillator.setPeriodicWave(
          createWavetablePeriodicWave(
            ctx,
            oscCfg.wavetableId,
            oscCfg.wtPosition,
          ),
        );
        oscillator.detune.setValueAtTime(detuneCents, startTime);
        scheduleBaseFrequency(
          oscillator.frequency,
          baseFreq,
          oscCfg.pitchEnv,
          options,
          voice,
          startTime,
          1,
          glideBaseFreq,
        );
        const tone = ctx.createBiquadFilter();
        tone.type = 'lowpass';
        tone.frequency.setValueAtTime(
          Math.min(
            1200 + oscCfg.wtPosition * 16000,
            ctx.sampleRate * 0.45,
          ),
          startTime,
        );
        tone.Q.setValueAtTime(0.7, startTime);
        oscillator.connect(tone);
        oscillator.start(startTime);
        oscillator.stop(stopTime);
        scheduledSources.push(oscillator);
        return {
          node: tone,
          detuneParam: oscillator.detune,
          wtParam: tone.frequency,
        };
      }

      if (oscCfg.mode === 'fm') {
        const carrier = ctx.createOscillator();
        if (oscCfg.waveform === 'pulse') {
          carrier.setPeriodicWave(createPulsePeriodicWave(ctx));
        } else if (oscCfg.waveform === 'noise') {
          carrier.type = 'sine';
        } else {
          carrier.type = oscCfg.waveform;
        }
        carrier.detune.setValueAtTime(detuneCents, startTime);
        scheduleBaseFrequency(
          carrier.frequency,
          baseFreq,
          oscCfg.pitchEnv,
          options,
          voice,
          startTime,
          1,
          glideBaseFreq,
        );
        const modulator = ctx.createOscillator();
        modulator.type = 'sine';
        modulator.detune.setValueAtTime(detuneCents, startTime);
        scheduleBaseFrequency(
          modulator.frequency,
          baseFreq,
          oscCfg.pitchEnv,
          options,
          voice,
          startTime,
          oscCfg.fm.ratio,
          glideBaseFreq,
        );
        const modFrequency = Math.max(8, baseFreq * oscCfg.fm.ratio);
        const modGain = ctx.createGain();
        modGain.gain.setValueAtTime(
          Math.max(0, oscCfg.fm.index) * modFrequency,
          startTime,
        );
        modulator.connect(modGain);
        modGain.connect(carrier.frequency);
        if (oscCfg.fm.feedback > 0.01) {
          const feedbackGain = ctx.createGain();
          feedbackGain.gain.value =
            clamp(oscCfg.fm.feedback, 0, 1) * modFrequency * 0.35;
          const feedbackDelay = ctx.createDelay(0.05);
          feedbackDelay.delayTime.value = 0.0015;
          modulator.connect(feedbackGain);
          feedbackGain.connect(feedbackDelay);
          feedbackDelay.connect(modulator.frequency);
        }
        modulator.start(startTime);
        modulator.stop(stopTime);
        carrier.start(startTime);
        carrier.stop(stopTime);
        scheduledSources.push(modulator, carrier);
        return {
          node: carrier,
          detuneParam: carrier.detune,
          fmGainParams: [modGain.gain],
        };
      }

      if (oscCfg.waveform === 'noise') {
        const source = ctx.createBufferSource();
        source.buffer = getDeterministicNoiseBuffer(ctx);
        source.loop = true;
        source.start(startTime);
        source.stop(stopTime);
        scheduledSources.push(source);
        return { node: source };
      }

      const oscillator = ctx.createOscillator();
      if (oscCfg.waveform === 'pulse') {
        oscillator.setPeriodicWave(createPulsePeriodicWave(ctx));
      } else {
        oscillator.type = oscCfg.waveform;
      }
      oscillator.detune.setValueAtTime(detuneCents, startTime);
      scheduleBaseFrequency(
        oscillator.frequency,
        baseFreq,
        oscCfg.pitchEnv,
        options,
        voice,
        startTime,
        1,
        glideBaseFreq,
      );
      oscillator.start(startTime);
      oscillator.stop(stopTime);
      scheduledSources.push(oscillator);
      return { node: oscillator, detuneParam: oscillator.detune };
    };

    for (let voiceIndex = 0; voiceIndex < unisonCount; voiceIndex++) {
      const spreadPosition =
        unisonCount === 1 ? 0 : (voiceIndex / (unisonCount - 1)) * 2 - 1;
      const detuneCents =
        oscCfg.detuneCents + spreadPosition * spreadCents;
      const panOffset =
        unisonCount === 1
          ? 0
          : spreadPosition * clamp(oscCfg.unisonSpread, 0, 1) * 0.75;
      const pan = clamp(oscCfg.pan + panOffset, -1, 1);
      const built = createAnalogOrWavetableSource(detuneCents);
      if (built.detuneParam) runtime.detuneParams.push(built.detuneParam);
      if (built.fmGainParams) {
        for (const param of built.fmGainParams) runtime.fmGainParams.push(param);
      }
      if (built.wtParam) runtime.wtPositionParams.push(built.wtParam);
      const gainNode = ctx.createGain();
      gainNode.gain.setValueAtTime(
        oscCfg.waveform === 'noise' ? oscCfg.gain : voiceGain,
        startTime,
      );
      runtime.gainParams.push(gainNode.gain);
      built.node.connect(gainNode);
      if (typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(pan, startTime);
        gainNode.connect(panner);
        panner.connect(preFilterBus);
        runtime.panParams.push(panner.pan);
      } else {
        gainNode.connect(preFilterBus);
      }
    }
  });

  // Dedicated sub oscillator.
  if (patch.sub.enabled && patch.sub.gain > 0.001) {
    const subOsc = ctx.createOscillator();
    subOsc.type = patch.sub.waveform;
    const subBase = midiToFrequency(
      midiNote + tuneSemitones + 12 * patch.sub.octave,
    );
    const subGlideBase =
      options.glideFromPitch !== undefined
        ? midiToFrequency(
            options.glideFromPitch + tuneSemitones + 12 * patch.sub.octave,
          )
        : undefined;
    scheduleBaseFrequency(
      subOsc.frequency,
      subBase,
      undefined,
      options,
      voice,
      startTime,
      1,
      subGlideBase,
    );
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(clamp(patch.sub.gain, 0, 1), startTime);
    subOsc.connect(subGain);
    subGain.connect(preFilterBus);
    subOsc.start(startTime);
    subOsc.stop(stopTime);
    scheduledSources.push(subOsc);
  }

  // Noise generator with colour filter.
  if (patch.noise.enabled && patch.noise.gain > 0.001) {
    const noise = ctx.createBufferSource();
    noise.buffer = getDeterministicNoiseBuffer(ctx);
    noise.loop = true;
    const noiseTone = ctx.createBiquadFilter();
    noiseTone.type = 'lowpass';
    noiseTone.frequency.setValueAtTime(
      Math.min(
        250 + clamp(patch.noise.color, 0, 1) * 15500,
        ctx.sampleRate * 0.45,
      ),
      startTime,
    );
    noiseTone.Q.setValueAtTime(0.5, startTime);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(clamp(patch.noise.gain, 0, 1), startTime);
    noise.connect(noiseTone);
    noiseTone.connect(noiseGain);
    noiseGain.connect(preFilterBus);
    noise.start(startTime);
    noise.stop(stopTime);
    scheduledSources.push(noise);
  }

  // Optional recorded-sample layer for hybrid synth presets.
  const sampleLayer = patch.sampleLayer;
  if (sampleLayer?.enabled && sampleLayer.gain > 0.001) {
    const sampleBuffer = getSampleBuffer(sampleLayer.sampleId);
    if (sampleBuffer && sampleBuffer.duration > 0) {
      const layerSource = ctx.createBufferSource();
      layerSource.buffer = sampleBuffer;
      const layerRate = Math.pow(
        2,
        (tuneSemitones +
          sampleLayer.tuneSemitones +
          (sampleLayer.keyTrack ? midiNote - sampleLayer.rootNote : 0)) /
          12,
      );
      layerSource.playbackRate.setValueAtTime(
        Math.max(0.05, Math.min(8, layerRate)),
        startTime,
      );
      const offsetSec = Math.min(
        sampleLayer.startSec,
        Math.max(0, sampleBuffer.duration - 0.005),
      );
      if (sampleLayer.loop) {
        const loopStart = Math.max(
          0,
          Math.min(sampleLayer.loopStartSec, sampleBuffer.duration - 0.005),
        );
        const requestedEnd =
          sampleLayer.loopEndSec ?? sampleLayer.endSec ?? sampleBuffer.duration;
        const loopEnd = Math.min(sampleBuffer.duration, requestedEnd);
        if (loopEnd > loopStart + 0.005) {
          layerSource.loop = true;
          layerSource.loopStart = loopStart;
          layerSource.loopEnd = loopEnd;
        }
      }
      const layerGain = ctx.createGain();
      layerGain.gain.setValueAtTime(
        Math.max(0.0001, Math.min(1, sampleLayer.gain)),
        startTime,
      );
      layerSource.connect(layerGain);
      let layerTail: AudioNode = layerGain;
      if (
        Math.abs(sampleLayer.pan) > 0.001 &&
        typeof ctx.createStereoPanner === 'function'
      ) {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(
          Math.max(-1, Math.min(1, sampleLayer.pan)),
          startTime,
        );
        layerGain.connect(panner);
        layerTail = panner;
      }
      layerTail.connect(preFilterBus);
      const effectiveStop =
        sampleLayer.endSec !== undefined && !layerSource.loop
          ? Math.min(
              stopTime,
              startTime + (sampleLayer.endSec - offsetSec) / Math.max(0.05, layerRate),
            )
          : stopTime;
      layerSource.start(startTime, offsetSec);
      layerSource.stop(Math.max(startTime + 0.01, effectiveStop));
      scheduledSources.push(layerSource);
    }
  }

  const cutoffMultiplier = 0.25 + patch.macros.cutoff * 2.5;
  const activeFilters = patch.filters.filter((filter) => filter.enabled);
  const filterNodes: Array<{
    node: BiquadFilterNode;
    output: AudioNode;
    detuneParam: AudioParam;
  }> = [];
  const filterNodeByIndex = new Map<number, { detuneParam: AudioParam }>();

  activeFilters.forEach((filterCfg) => {
    const filterIndex = patch.filters.findIndex((item) => item === filterCfg);
    const node = ctx.createBiquadFilter();
    node.type = filterCfg.type;
    const keyMultiplier = Math.pow(
      2,
      ((midiNote - 60) / 12) * filterCfg.keyTrack,
    );
    const baseCutoff = clamp(
      filterCfg.cutoffHz * cutoffMultiplier * keyMultiplier,
      40,
      18000,
    );
    node.Q.setValueAtTime(clamp(filterCfg.resonance, 0.1, 20), startTime);
    const destinationKey = filterIndex === 1 ? 'filter2' : 'filter1';
    if (patch.modEnvelope.destination === destinationKey) {
      scheduleFilterEnvelope(
        node,
        baseCutoff,
        patch.modEnvelope,
        patch.modEnvelope.amount,
        startTime,
        noteOffTime,
      );
    } else {
      node.frequency.setValueAtTime(baseCutoff, startTime);
    }
    let output: AudioNode = node;
    if (filterCfg.drive > 0.02) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = createSaturationCurve(filterCfg.drive);
      shaper.oversample = '2x';
      node.connect(shaper);
      output = shaper;
    }
    filterNodes.push({ node, output, detuneParam: node.detune });
    filterNodeByIndex.set(filterIndex, { detuneParam: node.detune });
  });

  let current: AudioNode;
  if (filterNodes.length === 0) {
    current = preFilterBus;
  } else if (filterNodes.length === 1 || patch.filterRouting === 'serial') {
    preFilterBus.connect(filterNodes[0]!.node);
    for (let index = 0; index < filterNodes.length - 1; index++) {
      filterNodes[index]!.output.connect(filterNodes[index + 1]!.node);
    }
    current = filterNodes[filterNodes.length - 1]!.output;
  } else {
    const sum = ctx.createGain();
    sum.gain.value = 0.72;
    preFilterBus.connect(filterNodes[0]!.node);
    preFilterBus.connect(filterNodes[1]!.node);
    filterNodes[0]!.output.connect(sum);
    filterNodes[1]!.output.connect(sum);
    current = sum;
  }

  if (resolved.drive > 0.02) {
    const driveShaper = ctx.createWaveShaper();
    driveShaper.curve = createSaturationCurve(resolved.drive);
    driveShaper.oversample = '2x';
    current.connect(driveShaper);
    current = driveShaper;
  }

  // Dedicated modulation destination for FX-style brightness movement.
  const usesFxModulation = patch.modMatrix.some(
    (route) =>
      route.destination === 'fx' && Math.abs(route.amount) >= 0.0001,
  );
  let fxTone: BiquadFilterNode | null = null;
  if (usesFxModulation) {
    fxTone = ctx.createBiquadFilter();
    fxTone.type = 'lowpass';
    fxTone.frequency.setValueAtTime(
      Math.min(18000, Math.max(2000, ctx.sampleRate * 0.45)),
      startTime,
    );
    fxTone.Q.setValueAtTime(0.7, startTime);
    current.connect(fxTone);
    current = fxTone;
  }

  const ampMod = ctx.createGain();
  ampMod.gain.setValueAtTime(1, startTime);
  current.connect(ampMod);
  ampMod.connect(envGain);
  envGain.connect(destination);

  const destinationMap: Record<
    SynthModDestination,
    { params: AudioParam[]; scale: number }
  > = {
    osc1Pitch: { params: oscRuntimes[0]?.detuneParams ?? [], scale: 1200 },
    osc2Pitch: { params: oscRuntimes[1]?.detuneParams ?? [], scale: 1200 },
    osc3Pitch: { params: oscRuntimes[2]?.detuneParams ?? [], scale: 1200 },
    osc1Level: { params: oscRuntimes[0]?.gainParams ?? [], scale: 0.25 },
    osc2Level: { params: oscRuntimes[1]?.gainParams ?? [], scale: 0.25 },
    osc3Level: { params: oscRuntimes[2]?.gainParams ?? [], scale: 0.25 },
    osc1Pan: { params: oscRuntimes[0]?.panParams ?? [], scale: 1 },
    osc2Pan: { params: oscRuntimes[1]?.panParams ?? [], scale: 1 },
    osc3Pan: { params: oscRuntimes[2]?.panParams ?? [], scale: 1 },
    osc1FmIndex: {
      params: oscRuntimes[0]?.fmGainParams ?? [],
      scale: (oscRuntimes[0]?.baseFreq ?? 220) * 2,
    },
    osc2FmIndex: {
      params: oscRuntimes[1]?.fmGainParams ?? [],
      scale: (oscRuntimes[1]?.baseFreq ?? 220) * 2,
    },
    osc3FmIndex: {
      params: oscRuntimes[2]?.fmGainParams ?? [],
      scale: (oscRuntimes[2]?.baseFreq ?? 220) * 2,
    },
    osc1WtPosition: {
      params: oscRuntimes[0]?.wtPositionParams ?? [],
      scale: 8000,
    },
    osc2WtPosition: {
      params: oscRuntimes[1]?.wtPositionParams ?? [],
      scale: 8000,
    },
    osc3WtPosition: {
      params: oscRuntimes[2]?.wtPositionParams ?? [],
      scale: 8000,
    },
    filter1Cutoff: {
      params: filterNodeByIndex.get(0)
        ? [filterNodeByIndex.get(0)!.detuneParam]
        : [],
      scale: 4800,
    },
    filter2Cutoff: {
      params: filterNodeByIndex.get(1)
        ? [filterNodeByIndex.get(1)!.detuneParam]
        : [],
      scale: 4800,
    },
    amp: { params: [ampMod.gain], scale: 0.5 },
    fx: {
      params: fxTone ? [fxTone.detune] : [],
      scale: 4800,
    },
  };

  for (const route of patch.modMatrix) {
    if (Math.abs(route.amount) < 0.0001) continue;
    const sourceNode = sourceNodes.get(route.source);
    if (!sourceNode) continue;
    const target = destinationMap[route.destination];
    if (!target || target.params.length === 0) continue;
    const routeGain = ctx.createGain();
    routeGain.gain.value = route.amount * target.scale;
    sourceNode.connect(routeGain);
    for (const param of target.params) {
      routeGain.connect(param);
    }
  }

  return stopTime;
}
