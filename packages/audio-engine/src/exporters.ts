import { resolveEffectivePatch, triggerSynthNote } from './compiler';
import { triggerDrumHit } from './drums';
import { connectTrackEffects } from './effects';
import { expandArrangementNotes } from './midi-export';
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
  const effectTailSec = (track.effects ?? []).reduce((longest, effect) => {
    if (!effect.enabled) return longest;
    if (effect.type === 'delay' || effect.type === 'tapeEcho') {
      return Math.max(longest, (effect.timeMs / 1000) * 4);
    }
    if (effect.type === 'reverb') return Math.max(longest, effect.decaySec);
    return longest;
  }, 0);
  const synthReleaseSec =
    track.role !== 'drums' && track.synthPatch
      ? resolveEffectivePatch(track.synthPatch).releaseSec
      : 0;
  const tailSec = Math.max(1.0, effectTailSec + synthReleaseSec + 0.25);
  const notes = expandArrangementNotes(track.notes, track.arrangementClips);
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
  connectTrackEffects(ctx, trackGain, ctx.destination, track.effects);

  for (const note of notes) {
    const startTime = note.startBeat * secondsPerBeat;
    if (track.role === 'drums') {
      triggerDrumHit(ctx, trackGain, note.pitch, note.velocity, startTime, track.drumKit);
    } else if (track.synthPatch) {
      triggerSynthNote(
        ctx,
        trackGain,
        track.synthPatch,
        note.pitch,
        note.velocity,
        startTime,
        note.durationBeats * secondsPerBeat,
      );
    }
  }

  return ctx.startRendering();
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
