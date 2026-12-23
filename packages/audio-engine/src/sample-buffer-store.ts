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

const reversedBuffers = new WeakMap<AudioBuffer, AudioBuffer>();

/** Returns a cached reversed copy of a decoded buffer for reverse zones. */
export function getReversedSampleBuffer(
  ctx: BaseAudioContext,
  buffer: AudioBuffer,
): AudioBuffer {
  const cached = reversedBuffers.get(buffer);
  if (cached) return cached;
  const reversed = ctx.createBuffer(
    Math.max(1, buffer.numberOfChannels),
    buffer.length,
    buffer.sampleRate,
  );
  for (let channel = 0; channel < reversed.numberOfChannels; channel++) {
    const source = buffer.getChannelData(channel);
    const target = reversed.getChannelData(channel);
    for (let index = 0; index < source.length; index++) {
      target[index] = source[source.length - 1 - index] ?? 0;
    }
  }
  reversedBuffers.set(buffer, reversed);
  return reversed;
}
