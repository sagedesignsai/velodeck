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
  const zonePan = Math.max(-1, Math.min(1, zone.pan ?? 0));
  if (
    Math.abs(zonePan) > 0.001 &&
    typeof ctx.createStereoPanner === 'function'
  ) {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(zonePan, startTime);
    envGain.connect(panner);
    panner.connect(destination);
  } else {
    envGain.connect(destination);
  }

  const loop = zone.loop;
  let loopStart = 0;
  let loopEnd = 0;
  let loopValid = false;
  if (loop?.enabled) {
    loopStart = Math.max(
      0,
      Math.min(loop.startSec, Math.max(0, bufferDuration - 0.005)),
    );
    loopEnd = Math.min(
      loop.endSec ?? zone.endSec ?? bufferDuration,
      bufferDuration,
    );
    loopValid = loopEnd > loopStart + 0.005;
  }

  const looping = loopValid;
  if (!looping && zone.endSec !== undefined) {
    const sampleEnd = Math.min(zone.endSec, bufferDuration);
    if (sampleEnd > offsetSec) {
      stopTime = Math.min(
        stopTime,
        startTime + (sampleEnd - offsetSec) / Math.max(0.01, rate),
      );
    }
  }
  const maxStopTime = Math.max(startTime + 0.01, stopTime);

  if (loopValid && loop && (loop.crossfadeMs ?? 0) > 0) {
    const requestedFadeSec = Math.min(0.25, (loop.crossfadeMs ?? 0) / 1000);
    const safeRate = Math.max(0.01, rate);
    const loopRealSec = (loopEnd - loopStart) / safeRate;
    const availableFadeSec = Math.max(0, bufferDuration - loopEnd) / safeRate;
    const fadeSec = Math.min(
      requestedFadeSec,
      availableFadeSec,
      loopRealSec / 2,
    );
    const effectiveOffset = offsetSec < loopEnd ? offsetSec : loopStart;
    const firstLoopTime =
      startTime + Math.max(0, (loopEnd - effectiveOffset) / safeRate);
    const iterationCount =
      Math.ceil(Math.max(0, maxStopTime - firstLoopTime) / Math.max(0.01, loopRealSec)) +
      1;

    if (fadeSec >= 0.003 && iterationCount <= 256) {
      // Crossfade loop: each iteration's tail overlaps the next iteration's
      // head using the audio tail after loopEnd.
      const initialSource = ctx.createBufferSource();
      initialSource.buffer = buffer;
      initialSource.playbackRate.setValueAtTime(rate, startTime);
      const initialGain = ctx.createGain();
      initialGain.gain.setValueAtTime(1, startTime);
      initialGain.gain.setValueAtTime(1, Math.max(startTime, firstLoopTime));
      initialGain.gain.linearRampToValueAtTime(0.0001, firstLoopTime + fadeSec);
      initialSource.connect(initialGain);
      initialGain.connect(filter);
      initialSource.start(startTime, effectiveOffset);
      initialSource.stop(
        Math.max(
          startTime + 0.01,
          Math.min(maxStopTime, firstLoopTime + fadeSec + 0.02),
        ),
      );

      for (let index = 0; ; index++) {
        const segmentStart = firstLoopTime + index * loopRealSec;
        if (segmentStart >= maxStopTime) break;
        const segment = ctx.createBufferSource();
        segment.buffer = buffer;
        segment.playbackRate.setValueAtTime(rate, segmentStart);
        const segmentGain = ctx.createGain();
        segmentGain.gain.setValueAtTime(0, segmentStart);
        segmentGain.gain.linearRampToValueAtTime(1, segmentStart + fadeSec);
        segmentGain.gain.setValueAtTime(1, segmentStart + loopRealSec);
        segmentGain.gain.linearRampToValueAtTime(
          0.0001,
          segmentStart + loopRealSec + fadeSec,
        );
        segment.connect(segmentGain);
        segmentGain.connect(filter);
        segment.start(segmentStart, loopStart);
        segment.stop(
          Math.max(
            segmentStart + 0.01,
            Math.min(
              maxStopTime,
              segmentStart + loopRealSec + fadeSec + 0.02,
            ),
          ),
        );
      }
      return true;
    }
  }

  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.setValueAtTime(rate, startTime);

  if (loopValid) {
    source.loop = true;
    source.loopStart = loopStart;
    source.loopEnd = loopEnd;
  }

  source.connect(filter);
  source.start(startTime, offsetSec);
  source.stop(maxStopTime);
  return true;
}
