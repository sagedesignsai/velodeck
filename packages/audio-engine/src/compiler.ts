import type { SynthMacros, SynthPatch } from '@velodeck/shared';

export function midiToFrequency(midiNote: number): number {
  return 440 * Math.pow(2, (midiNote - 69) / 12);
}

/**
 * Scales base patch parameters using normalized 0..1 macro knobs
 * so UI macro changes take effect immediately on live or offline renders.
 */
export type SynthTonePatch = Pick<SynthPatch, 'filter' | 'envelope' | 'macros'>;

export function resolveEffectivePatch(
  patch: SynthTonePatch,
  macros?: SynthMacros,
) {
  const m = macros ?? patch.macros;
  const cutoffMultiplier = 0.25 + m.cutoff * 2.5;
  const effectiveCutoff = Math.min(
    18000,
    Math.max(40, patch.filter.cutoffHz * cutoffMultiplier),
  );
  const attackScale = Math.max(0.2, 1.5 - m.punch);
  const decayScale = 0.35 + m.decay * 1.4;
  const drive = Math.min(1, Math.max(0, m.drive));
  const space = Math.min(1, Math.max(0, m.space));

  return {
    effectiveCutoff,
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

/**
 * Schedules a single polyphonic synth note onto any BaseAudioContext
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
): void {
  const resolved = resolveEffectivePatch(patch);
  const velGain = Math.max(0.05, Math.min(1, velocity / 127));

  const filter = ctx.createBiquadFilter();
  filter.type = patch.filter.type;
  filter.frequency.setValueAtTime(resolved.effectiveCutoff, startTime);
  filter.Q.setValueAtTime(patch.filter.resonance, startTime);

  const envGain = ctx.createGain();
  const peak = 0.35 * velGain;
  const noteOffTime = startTime + Math.max(0.04, durationSec);
  const releaseEnd = scheduleAmpEnvelope(
    envGain,
    {
      peak,
      sustain: resolved.sustain,
      attackSec: resolved.attackSec,
      decaySec: resolved.decaySec,
      releaseSec: resolved.releaseSec,
    },
    startTime,
    noteOffTime,
  );
  const stopTime = releaseEnd + 0.02;

  let postFilterNode: AudioNode = filter;
  if (resolved.drive > 0.02) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = createSaturationCurve(resolved.drive);
    shaper.oversample = '2x';
    filter.connect(shaper);
    postFilterNode = shaper;
  }

  postFilterNode.connect(envGain);
  envGain.connect(destination);

  for (const oscCfg of patch.oscillators) {
    const osc = ctx.createOscillator();
    osc.type = oscCfg.type;
    const baseFreq = midiToFrequency(
      midiNote + tuneSemitones + oscCfg.octaveOffset * 12,
    );
    osc.detune.setValueAtTime(oscCfg.detuneCents, startTime);

    if (oscCfg.pitchEnv) {
      const startFreq = baseFreq * Math.pow(2, oscCfg.pitchEnv.startSemitones / 12);
      osc.frequency.setValueAtTime(startFreq, startTime);
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, baseFreq),
        startTime + oscCfg.pitchEnv.decayMs / 1000,
      );
    } else {
      osc.frequency.setValueAtTime(baseFreq, startTime);
    }

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(oscCfg.gain, startTime);
    osc.connect(oscGain);
    oscGain.connect(filter);

    osc.start(startTime);
    osc.stop(stopTime);
  }
}
