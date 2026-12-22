import type { DrumKitPatch, DrumPadConfig, DrumVoiceType } from '@velodeck/shared';

const NOISE_BUFFER_SECONDS = 4;
const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

function getNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const cached = noiseBuffers.get(ctx);
  if (cached) return cached;

  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * NOISE_BUFFER_SECONDS));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffers.set(ctx, buffer);
  return buffer;
}

function startNoiseSource(
  ctx: BaseAudioContext,
  source: AudioBufferSourceNode,
  startTime: number,
  decaySec: number,
): void {
  const buffer = getNoiseBuffer(ctx);
  source.buffer = buffer;
  const maxOffset = Math.max(0, buffer.duration - decaySec - 0.02);
  source.start(startTime, Math.random() * maxOffset);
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
  const decayScale = kit ? 0.5 + kit.macros.decay : 1;
  const decaySec = (pad.decayMs * decayScale) / 1000;
  const tuneRatio = Math.pow(
    2,
    Math.max(-24, Math.min(24, tuneSemitones)) / 12,
  );
  const tunedHz = (hz: number) => Math.min(18000, hz * tuneRatio);

  if (pad.voice === 'kick' || pad.voice === 'logDrum' || pad.voice === 'tom') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const baseHz = tunedHz(pad.pitchHz ?? 52);
    osc.frequency.setValueAtTime(baseHz * 3.2, startTime);
    osc.frequency.exponentialRampToValueAtTime(baseHz, startTime + 0.055);

    gain.gain.setValueAtTime(0.9 * vel, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

    osc.connect(gain);
    gain.connect(destination);
    osc.start(startTime);
    osc.stop(startTime + decaySec + 0.02);
    return;
  }

  if (pad.voice === 'rim') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    const rimHz = tunedHz(pad.pitchHz ?? 420);
    osc.frequency.setValueAtTime(rimHz, startTime);
    osc.frequency.exponentialRampToValueAtTime(rimHz * 0.72, startTime + decaySec);
    gain.gain.setValueAtTime(0.4 * vel, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);
    osc.connect(gain);
    gain.connect(destination);
    osc.start(startTime);
    osc.stop(startTime + decaySec + 0.02);
    return;
  }

  if (pad.voice === 'snare' || pad.voice === 'clap') {
    const noise = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(
      tunedHz(pad.voice === 'clap' ? 1400 : 1800),
      startTime,
    );
    filter.Q.setValueAtTime(1.1, startTime);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.55 * vel, startTime);
    nGain.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(destination);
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
      bGain.connect(destination);
      body.start(startTime);
      body.stop(startTime + 0.12);
    }
    return;
  }

  // Closed Hat / Open Hat / Perc
  const noise = ctx.createBufferSource();
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(
    tunedHz(pad.voice === 'perc' ? 1200 : 6500),
    startTime,
  );

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.32 * vel, startTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

  noise.connect(hp);
  hp.connect(gain);
  gain.connect(destination);
  startNoiseSource(ctx, noise, startTime, decaySec);
}
