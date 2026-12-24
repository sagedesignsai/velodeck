import { describe, expect, it } from 'vitest';
import { DEMO_AMAPIANO_113BPM } from '@velodeck/shared';
import { resolveEffectivePatch } from './compiler.js';
import {
  encodeWavFromAudioBuffer,
  measureAudioBuffer,
  renderProjectOffline,
} from './exporters.js';

describe('@velodeck/audio-engine', () => {
  it('scales synth patch parameters via macros', () => {
    const bassPatch = DEMO_AMAPIANO_113BPM.tracks[1]!.synthPatch!;
    const bright = resolveEffectivePatch(bassPatch, {
      cutoff: 1,
      punch: 0.9,
      decay: 0.5,
      drive: 0.8,
      space: 0.2,
    });
    const dark = resolveEffectivePatch(bassPatch, {
      cutoff: 0,
      punch: 0.2,
      decay: 0.5,
      drive: 0.1,
      space: 0.2,
    });

    expect(bright.effectiveCutoff).toBeGreaterThan(dark.effectiveCutoff);
    expect(bright.attackSec).toBeLessThan(dark.attackSec);
    expect(bright.drive).toBe(0.8);
  });

  it('encodes a valid RIFF WAVE header from an AudioBuffer-like object', async () => {
    const sampleRate = 48000;
    const length = 3;
    const left = new Float32Array([0, 0.5, -0.5]);
    const right = new Float32Array([1, -1, 0]);
    const mockBuffer = {
      numberOfChannels: 2,
      sampleRate,
      length,
      getChannelData: (c: number) => (c === 0 ? left : right),
    } as unknown as AudioBuffer;

    const blob = encodeWavFromAudioBuffer(mockBuffer);
    expect(blob.type).toBe('audio/wav');
    expect(blob.size).toBe(44 + 3 * 2 * 2);

    const bytes = new DataView(await blob.arrayBuffer());
    const ascii = (offset: number, count: number) =>
      String.fromCharCode(
        ...Array.from({ length: count }, (_, index) =>
          bytes.getUint8(offset + index),
        ),
      );
    expect(ascii(0, 4)).toBe('RIFF');
    expect(ascii(8, 4)).toBe('WAVE');
    expect(bytes.getUint16(22, true)).toBe(2);
    expect(bytes.getUint32(24, true)).toBe(48000);
    expect(bytes.getUint16(34, true)).toBe(16);
  });

  it('clamps encoded channels to a maximum of two', async () => {
    const samples = new Float32Array([0.25, -0.25]);
    const mockBuffer = {
      numberOfChannels: 4,
      sampleRate: 44100,
      length: samples.length,
      getChannelData: () => samples,
    } as unknown as AudioBuffer;

    const blob = encodeWavFromAudioBuffer(mockBuffer);
    expect(blob.size).toBe(44 + samples.length * 2 * 2);
    const bytes = new DataView(await blob.arrayBuffer());
    expect(bytes.getUint16(22, true)).toBe(2);
  });

  it('measures peak, RMS, and clipping in a rendered buffer', () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1]);
    const mockBuffer = {
      numberOfChannels: 1,
      sampleRate: 24_000,
      length: samples.length,
      getChannelData: () => samples,
    } as unknown as AudioBuffer;

    expect(measureAudioBuffer(mockBuffer)).toEqual({
      peakDb: 0,
      rmsDb: -4.3,
      clippedPercent: 25,
    });
  });

  it('bounds preview duration before creating an offline audio context', async () => {
    await expect(
      renderProjectOffline([], 86, 9),
    ).rejects.toThrow(/1–8 bars/);
  });
});
