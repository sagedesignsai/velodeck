import { selectSamplerZone, type SamplerPatch } from '@velodeck/shared';
import {
  createSaturationCurve,
  resolveEffectivePatch,
  scheduleAmpEnvelope,
} from './compiler';

/**
 * Decoded sample buffers keyed by sample asset id.
 * Web code registers a buffer once after decode; live playback and offline
 * export then both read from the same registry.
 */
const sampleBuffers = new Map<string, AudioBuffer>();

export function registerSampleBuffer(sampleId: string, buffer: AudioBuffer): void {
  sampleBuffers.set(sampleId, buffer);
}

export function getSampleBuffer(sampleId: string): AudioBuffer | undefined {
  return sampleBuffers.get(sampleId);
}

export function unregisterSampleBuffer(sampleId: string): void {
  sampleBuffers.delete(sampleId);
}

export function clearSampleBuffers(): void {
  sampleBuffers.clear();
}

/**
 * Reduces an audio buffer to normalized peak values for waveform drawing.
 * Each bucket holds the loudest sample found in that slice of the buffer.
 */
export function computeSamplePeaks(buffer: AudioBuffer, buckets = 160): number[] {
  const count = Math.max(1, Math.floor(buckets));
  const frames = buffer.length;
  const peaks = new Array<number>(count).fill(0);
  if (frames <= 0) return peaks;

  const channels = Math.max(1, Math.min(2, buffer.numberOfChannels));
  const data = Array.from({ length: channels }, (_, channel) =>
    buffer.getChannelData(channel),
  );
  const bucketSize = frames / count;
  for (let bucket = 0; bucket < count; bucket++) {
    const start = Math.floor(bucket * bucketSize);
    const end = Math.min(
      frames,
      Math.max(start + 1, Math.floor((bucket + 1) * bucketSize)),
    );
    const step = Math.max(1, Math.floor((end - start) / 256));
    let peak = 0;
    for (let frame = start; frame < end; frame += step) {
      for (const samples of data) {
        const value = Math.abs(samples[frame] ?? 0);
        if (value > peak) peak = value;
      }
    }
    peaks[bucket] = peak;
  }

  const max = Math.max(...peaks, 1e-6);
  return peaks.map((peak) => Math.min(1, peak / max));
}

export async function decodeSampleBuffer(
  ctx: BaseAudioContext,
  sampleId: string,
  data: ArrayBuffer,
): Promise<AudioBuffer> {
  const buffer = await ctx.decodeAudioData(data);
  registerSampleBuffer(sampleId, buffer);
  return buffer;
}

export async function loadSampleBuffer(
  ctx: BaseAudioContext,
  sampleId: string,
  url: string,
): Promise<AudioBuffer> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Could not load sample "${sampleId}" (${response.status}).`);
  }
  const data = await response.arrayBuffer();
  return decodeSampleBuffer(ctx, sampleId, data);
}

/**
 * Plays one sampler note on a live or offline audio context.
 * Returns false when the sample buffer is not loaded yet.
 */
export function triggerSamplerNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  patch: SamplerPatch,
  midiNote: number,
  velocity: number,
  startTime: number,
  durationSec: number,
  tuneSemitones = 0,
): boolean {
  const zone = selectSamplerZone(patch, midiNote, velocity);
  if (!zone) return false;
  const buffer = sampleBuffers.get(zone.sampleId);
  if (!buffer) return false;

  const resolved = resolveEffectivePatch(patch);
  const velGain = Math.max(0.05, Math.min(1, velocity / 127));
  const bufferRate = buffer.sampleRate || ctx.sampleRate;
  const bufferDuration = buffer.duration;
  if (!(bufferDuration > 0)) return false;

  const offsetSec = Math.min(
    zone.startSec,
    Math.max(0, bufferDuration - 1 / bufferRate),
  );
  const rate = Math.pow(
    2,
    (tuneSemitones +
      zone.tuneSemitones +
      (zone.keyTrack ? midiNote - zone.rootNote : 0)) /
      12,
  );

  const filter = ctx.createBiquadFilter();
  filter.type = patch.filter.type;
  filter.frequency.setValueAtTime(resolved.effectiveCutoff, startTime);
  filter.Q.setValueAtTime(patch.filter.resonance, startTime);

  let postFilterNode: AudioNode = filter;
  if (resolved.drive > 0.02) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = createSaturationCurve(resolved.drive);
    shaper.oversample = '2x';
    filter.connect(shaper);
    postFilterNode = shaper;
  }

  const envGain = ctx.createGain();
  const peak = 0.35 * velGain * zone.gain;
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
  let stopTime = releaseEnd + 0.02;

  postFilterNode.connect(envGain);
  envGain.connect(destination);

  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.setValueAtTime(rate, startTime);

  let looping = false;
  if (zone.loop?.enabled) {
    const loopStart = Math.min(zone.loop.startSec, Math.max(0, bufferDuration - 0.005));
    const loopEnd = Math.min(
      zone.loop.endSec ?? zone.endSec ?? bufferDuration,
      bufferDuration,
    );
    if (loopEnd > loopStart + 0.005) {
      source.loop = true;
      source.loopStart = loopStart;
      source.loopEnd = loopEnd;
      looping = true;
    }
  }

  if (!looping && zone.endSec !== undefined) {
    const sampleEnd = Math.min(zone.endSec, bufferDuration);
    if (sampleEnd > offsetSec) {
      stopTime = Math.min(
        stopTime,
        startTime + (sampleEnd - offsetSec) / Math.max(0.01, rate),
      );
    }
  }

  source.connect(filter);
  source.start(startTime, offsetSec);
  source.stop(Math.max(startTime + 0.01, stopTime));
  return true;
}
