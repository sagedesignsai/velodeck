import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSampleLoader, formatMissingSamplesError } from './sample-loader';
import { clearSampleBuffers } from './sample-buffer-store';

function fakeBuffer(): AudioBuffer {
  const samples = new Float32Array([0.5, -0.5]);
  return {
    duration: 2,
    length: samples.length,
    numberOfChannels: 1,
    sampleRate: 48000,
    getChannelData: () => samples,
  } as unknown as AudioBuffer;
}

describe('createSampleLoader', () => {
  beforeEach(() => {
    clearSampleBuffers();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearSampleBuffers();
  });

  it('loads via the injected resolver, caches waveforms, and reports progress', async () => {
    const buffer = fakeBuffer();
    const decodeAudioData = vi.fn(async () => buffer);
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => new ArrayBuffer(8),
    }));
    vi.stubGlobal('fetch', fetchMock);

    const resolver = vi.fn((sampleId: string) => ({
      url: `local://samples/${sampleId}`,
      init: { headers: { Authorization: 'Bearer test' } },
    }));
    const loader = createSampleLoader({
      resolveSource: resolver,
      createDecodeContext: () =>
        ({ decodeAudioData }) as unknown as BaseAudioContext,
    });

    const loaded = await loader.loadSampleBufferById('kick');
    expect(loaded).toBe(buffer);
    expect(resolver).toHaveBeenCalledWith('kick');
    expect(fetchMock).toHaveBeenCalledWith('local://samples/kick', {
      headers: { Authorization: 'Bearer test' },
    });
    expect(decodeAudioData).toHaveBeenCalled();

    const waveform = loader.getSampleWaveform('kick');
    expect(waveform?.durationSec).toBe(2);
    expect(waveform?.peaks).toHaveLength(180);
    expect(await loader.loadSampleWaveform('kick')).toBe(waveform);

    const progress: number[] = [];
    const result = await loader.ensureSoundPatchLoaded(
      {
        // An empty patch has no sample references.
        samplerPatch: undefined,
        synthPatch: undefined,
        drumKit: undefined,
      },
      (update) => progress.push(update.loaded),
    );
    expect(result).toEqual({ loadedIds: [], missing: [], ok: true });
    expect(progress).toEqual([0]);
  });

  it('records load failures and exposes them in preload results', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 404 })),
    );
    const loader = createSampleLoader({
      resolveSource: (sampleId) => ({ url: `/samples/${sampleId}` }),
      createDecodeContext: () =>
        ({ decodeAudioData: vi.fn(async () => fakeBuffer()) }) as unknown as BaseAudioContext,
    });

    const result = await loader.preloadTrackSamples([
      {
        // Minimal sampler patch with a missing sample.
        samplerPatch: {
          patchName: 'Test',
          engine: 'sampler',
          sampleId: 'missing',
        } as never,
      },
    ]);

    expect(result.ok).toBe(false);
    expect(result.missing[0]?.sampleId).toBe('missing');
    expect(loader.getSampleLoadError('missing')).toContain('404');
    expect(formatMissingSamplesError(result.missing)).toContain('missing');
    expect(loader.getMissingTrackSampleIds([{ samplerPatch: { sampleId: 'missing' } as never }])).toContain('missing');

    loader.clearSampleLoadError('missing');
    expect(loader.getSampleLoadError('missing')).toBeUndefined();
    loader.clearAllSampleLoadErrors();
  });
});
