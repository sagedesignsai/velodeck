import { describe, expect, it } from 'vitest';
import { encodeAudioBufferToWav } from './audio-recording';

function fakeBuffer(channels: Float32Array[], sampleRate = 44100): AudioBuffer {
  return {
    numberOfChannels: channels.length,
    sampleRate,
    length: channels[0]?.length ?? 0,
    duration: (channels[0]?.length ?? 0) / sampleRate,
    getChannelData: (channel: number) => channels[channel]!,
  } as unknown as AudioBuffer;
}

describe('audio recording WAV encoder', () => {
  it('writes a valid 16-bit stereo PCM WAV header and payload', async () => {
    const buffer = fakeBuffer(
      [
        new Float32Array([0, 0.5, -0.5]),
        new Float32Array([1, -1, 0]),
      ],
      48000,
    );
    const blob = encodeAudioBufferToWav(buffer);
    expect(blob.type).toBe('audio/wav');
    const bytes = new DataView(await blob.arrayBuffer());
    const ascii = (offset: number, length: number) =>
      String.fromCharCode(
        ...Array.from({ length }, (_, index) => bytes.getUint8(offset + index)),
      );
    expect(ascii(0, 4)).toBe('RIFF');
    expect(ascii(8, 4)).toBe('WAVE');
    expect(bytes.getUint16(22, true)).toBe(2);
    expect(bytes.getUint32(24, true)).toBe(48000);
    expect(bytes.getUint16(34, true)).toBe(16);
    expect(blob.size).toBe(44 + 3 * 2 * 2);
  });
});
