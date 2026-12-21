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
    const length = 480;
    const left = new Float32Array(length).fill(0.25);
    const right = new Float32Array(length).fill(-0.25);
    const mockBuffer = {
      numberOfChannels: 2,
      sampleRate,
      length,
      getChannelData: (c: number) => (c === 0 ? left : right),
    } as unknown as AudioBuffer;

    const blob = encodeWavFromAudioBuffer(mockBuffer);
    expect(blob.type).toBe('audio/wav');
    expect(blob.size).toBe(44 + length * 2 * 2);

    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...bytes.slice(8, 12))).toBe('WAVE');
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
