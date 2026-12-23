import { resolveEffectivePatch } from './compiler';
import { createDrumKitBus, getDrumKitTailSec } from './drums';
import { connectTrackEffects, getSpaceTailSec } from './effects';
import { expandArrangementNotes } from './midi-export';
import {
  triggerPlayableNote,
  type PlayableNoteOptions,
} from './note-playback';
import {
  prepareSynthNotes,
  resolveSynthNoteExpression,
  type SynthNoteGlideState,
} from './synth-notes';
import type { PlayableTrack } from './scheduler';

/**
 * Pure TypeScript 16-bit PCM RIFF WAV encoder.
 * Works universally across all browsers including iOS Safari & GarageBand iOS.
 */
export function encodeWavFromAudioBuffer(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2; // 16-bit PCM
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // bits per sample
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  const channels = Array.from({ length: numChannels }, (_, c) =>
    buffer.getChannelData(c),
  );
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c]![i]!));
      view.setInt16(
        offset,
        sample < 0 ? sample * 0x8000 : sample * 0x7fff,
        true,
      );
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export interface AudioPreviewMetrics {
  peakDb: number;
  rmsDb: number;
  clippedPercent: number;
}

export function measureAudioBuffer(buffer: AudioBuffer): AudioPreviewMetrics {
  let peak = 0;
  let sumSquares = 0;
  let clippedSamples = 0;
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, channel) =>
    buffer.getChannelData(channel),
  );
  const sampleCount = channels.reduce((count, samples) => count + samples.length, 0);

  for (const samples of channels) {
    for (const sample of samples) {
      const magnitude = Math.abs(sample);
      peak = Math.max(peak, magnitude);
      sumSquares += sample * sample;
      if (magnitude >= 0.999) clippedSamples++;
    }
  }

  const rms = sampleCount > 0 ? Math.sqrt(sumSquares / sampleCount) : 0;
  const toDb = (value: number) => (value > 0 ? 20 * Math.log10(value) : -120);
  return {
    peakDb: Number(toDb(peak).toFixed(1)),
    rmsDb: Number(toDb(rms).toFixed(1)),
    clippedPercent:
      sampleCount > 0
        ? Number(((clippedSamples / sampleCount) * 100).toFixed(3))
        : 0,
  };
}

/**
 * Renders a soloed PlayableTrack offline at 48kHz stereo via OfflineAudioContext.
 */
export async function renderTrackOffline(
  track: PlayableTrack,
  bpm: number,
  bars: number,
  sampleRate = 48000,
): Promise<AudioBuffer> {
  const secondsPerBeat = 60 / bpm;
  // Drum space is handled by the kit bus room, not the track FX chain.
  const space =
    track.role === 'drums'
      ? undefined
      : track.synthPatch?.macros.space ??
        track.samplerPatch?.macros.space;
  const effectTailSec = (track.effects ?? []).reduce(
    (longest, effect) => {
      if (!effect.enabled) return longest;
      if (effect.type === 'delay' || effect.type === 'tapeEcho') {
        return Math.max(longest, (effect.timeMs / 1000) * 4);
      }
      if (effect.type === 'reverb') return Math.max(longest, effect.decaySec);
      return longest;
    },
    getSpaceTailSec(space),
  );
  const tonePatch =
    track.role !== 'drums'
      ? track.synthPatch ?? track.samplerPatch
      : undefined;
  const synthReleaseSec = tonePatch
    ? resolveEffectivePatch(tonePatch).releaseSec
    : 0;
  const drumTailSec =
    track.role === 'drums' && track.drumKit
      ? getDrumKitTailSec(track.drumKit)
      : 0;
  const tailSec = Math.max(
    1.0,
    effectTailSec + synthReleaseSec + drumTailSec + 0.25,
  );
  const expandedNotes = expandArrangementNotes(track.notes, track.arrangementClips);
  const notes = track.synthPatch
    ? prepareSynthNotes(expandedNotes, track.synthPatch.voice)
    : expandedNotes;
  const arrangementEndBeat = (track.arrangementClips ?? []).reduce(
    (end, clip) => Math.max(end, clip.startBeat + clip.lengthBeats),
    0,
  );
  const endBeat = notes.reduce(
    (end, note) => Math.max(end, note.startBeat + note.durationBeats),
    Math.max(bars * 4, arrangementEndBeat),
  );
  const durationSec = endBeat * secondsPerBeat + tailSec;
  const ctx = new OfflineAudioContext(2, Math.ceil(durationSec * sampleRate), sampleRate);

  const trackGain = ctx.createGain();
  trackGain.gain.value = track.volume;
  connectTrackEffects(ctx, trackGain, ctx.destination, track.effects, {
    patchFx: track.synthPatch?.fx ?? track.samplerPatch?.fx,
    space,
  });
  const drumBus =
    track.role === 'drums' && track.drumKit
      ? createDrumKitBus(ctx, trackGain, track.drumKit)
      : null;
  const hitDestination = drumBus?.input ?? trackGain;

  const orderedNotes = track.synthPatch
    ? [...notes].sort(
        (left, right) =>
          left.startBeat - right.startBeat || left.pitch - right.pitch,
      )
    : notes;
  let glideState: SynthNoteGlideState | undefined;
  for (const note of orderedNotes) {
    const startTime = note.startBeat * secondsPerBeat;
    const endTime = startTime + note.durationBeats * secondsPerBeat;
    let options: PlayableNoteOptions | undefined;
    if (track.synthPatch) {
      const voice = track.synthPatch.voice;
      const expression = resolveSynthNoteExpression(
        voice,
        startTime,
        glideState,
      );
      if (voice.mode !== 'poly') {
        options = { synth: expression };
        glideState = { lastPitch: note.pitch, lastEndTime: endTime };
      }
    }
    triggerPlayableNote(
      ctx,
      hitDestination,
      track,
      note,
      startTime,
      note.durationBeats * secondsPerBeat,
      secondsPerBeat,
      options,
    );
  }

  return ctx.startRendering();
}

/**
 * Renders a bounded stereo preview of the current project in the browser.
 * Per-track effects, mute/solo, and the master gain are included.
 */
export async function renderProjectOffline(
  tracks: readonly PlayableTrack[],
  bpm: number,
  bars = 8,
  masterVolume = 0.85,
  sampleRate = 24_000,
  startBar = 1,
): Promise<AudioBuffer> {
  if (!Number.isInteger(bars) || bars < 1 || bars > 8) {
    throw new RangeError('Audio review previews must contain 1–8 bars.');
  }
  if (!Number.isInteger(startBar) || startBar < 1 || startBar > 64) {
    throw new RangeError('Audio review start bar must be between 1 and 64.');
  }
  if (!Number.isFinite(bpm) || bpm < 40 || bpm > 240) {
    throw new RangeError('BPM must be between 40 and 240.');
  }

  const startBeat = (startBar - 1) * 4;
  const endBeat = startBeat + bars * 4;
  const hasSolo = tracks.some((track) => track.solo && !track.muted);
  const audibleTracks = tracks.filter(
    (track) => !track.muted && (!hasSolo || track.solo),
  );
  const renderedTracks = await Promise.all(
    audibleTracks.map((track) => {
      const notes = expandArrangementNotes(track.notes, track.arrangementClips)
        .filter(
          (note) =>
            note.startBeat < endBeat &&
            note.startBeat + note.durationBeats > startBeat,
        )
        .map((note) => {
          const clippedStart = Math.max(startBeat, note.startBeat);
          const clippedEnd = Math.min(
            endBeat,
            note.startBeat + note.durationBeats,
          );
          return {
            ...note,
            startBeat: clippedStart - startBeat,
            durationBeats: clippedEnd - clippedStart,
          };
        });
      return renderTrackOffline(
        { ...track, notes, arrangementClips: undefined },
        bpm,
        bars,
        sampleRate,
      );
    }),
  );

  const length = Math.max(
    Math.ceil((bars * 4 * 60) / bpm * sampleRate) + sampleRate,
    ...renderedTracks.map((buffer) => buffer.length),
  );
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const masterGain = Math.max(0, Math.min(1, masterVolume));

  for (const buffer of renderedTracks) {
    const sourceLeft = buffer.getChannelData(0);
    const sourceRight = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : sourceLeft;
    const frameCount = Math.min(length, buffer.length);
    for (let frame = 0; frame < frameCount; frame++) {
      left[frame] += sourceLeft[frame]! * masterGain;
      right[frame] += sourceRight[frame]! * masterGain;
    }
  }

  return {
    numberOfChannels: 2,
    sampleRate,
    length,
    getChannelData: (channel: number) => {
      if (channel === 0) return left;
      if (channel === 1) return right;
      throw new RangeError(`Audio preview channel ${channel} is unavailable.`);
    },
  } as AudioBuffer;
}

/**
 * Progressive WebCodecs Opus encoder for lightweight mobile previews & R2 caching.
 * Returns null gracefully when AudioEncoder is unsupported (e.g. older iOS WebKit).
 */
export async function encodeOpusWithWebCodecs(
  buffer: AudioBuffer,
  bitrate = 96_000,
): Promise<Blob | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return null;
  }

  const support = await AudioEncoder.isConfigSupported({
    codec: 'opus',
    sampleRate: buffer.sampleRate,
    numberOfChannels: buffer.numberOfChannels,
    bitrate,
  });
  if (!support.supported) return null;

  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const encoder = new AudioEncoder({
    output: (chunk) => {
      const out = new Uint8Array(new ArrayBuffer(chunk.byteLength));
      chunk.copyTo(out);
      chunks.push(out);
    },
    error: (err) => {
      throw err;
    },
  });

  encoder.configure({
    codec: 'opus',
    sampleRate: buffer.sampleRate,
    numberOfChannels: buffer.numberOfChannels,
    bitrate,
  });

  const numChannels = buffer.numberOfChannels;
  const numFrames = buffer.length;
  const planar = new Float32Array(numFrames * numChannels);
  for (let c = 0; c < numChannels; c++) {
    planar.set(buffer.getChannelData(c), c * numFrames);
  }

  const audioData = new AudioData({
    format: 'f32-planar',
    sampleRate: buffer.sampleRate,
    numberOfFrames: numFrames,
    numberOfChannels: numChannels,
    timestamp: 0,
    data: planar,
  });

  encoder.encode(audioData);
  audioData.close();
  await encoder.flush();
  encoder.close();

  return new Blob(chunks, { type: 'audio/opus' });
}
