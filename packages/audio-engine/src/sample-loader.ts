import {
  getDrumKitSampleIds,
  getSamplerPatchSampleIds,
  getSynthPatchSampleIds,
  getTrackSampleIds,
  type DrumKitPatch,
  type SamplerPatch,
  type SynthPatch,
} from '@velodeck/shared';
import {
  computeSamplePeaks,
  getSampleBuffer,
  loadSampleBuffer,
} from './sampler';

export interface SampleWaveformData {
  peaks: number[];
  durationSec: number;
}

export interface SampleLoadFailure {
  sampleId: string;
  message: string;
}

export interface SamplePreloadResult {
  loadedIds: string[];
  missing: SampleLoadFailure[];
  ok: boolean;
}

export interface SampleLoadProgress {
  loaded: number;
  total: number;
  currentSampleId?: string;
}

export interface SampleSource {
  url: string;
  init?: RequestInit;
}

export type SampleSourceResolver = (
  sampleId: string,
) => SampleSource | Promise<SampleSource>;

export interface SampleLoaderOptions {
  /** Resolves a sample id to a fetchable URL and optional request options. */
  resolveSource: SampleSourceResolver;
  /** Overrides decode context creation, mainly for tests and custom runtimes. */
  createDecodeContext?: () => BaseAudioContext;
  waveformBuckets?: number;
}

export interface SampleLoader {
  getSampleWaveform(sampleId: string): SampleWaveformData | null;
  loadSampleWaveform(sampleId: string): Promise<SampleWaveformData | null>;
  getSampleLoadError(sampleId: string): string | undefined;
  clearSampleLoadError(sampleId: string): void;
  clearAllSampleLoadErrors(): void;
  loadSampleBufferById(sampleId: string): Promise<AudioBuffer | null>;
  ensureSamplerPatchLoaded(
    patch: SamplerPatch | undefined,
    onProgress?: (progress: SampleLoadProgress) => void,
  ): Promise<SamplePreloadResult>;
  ensureDrumKitLoaded(
    kit: DrumKitPatch | undefined,
    onProgress?: (progress: SampleLoadProgress) => void,
  ): Promise<SamplePreloadResult>;
  ensureSoundPatchLoaded(
    sound: {
      synthPatch?: SynthPatch;
      samplerPatch?: SamplerPatch;
      drumKit?: DrumKitPatch;
    },
    onProgress?: (progress: SampleLoadProgress) => void,
  ): Promise<SamplePreloadResult>;
  preloadTrackSamples(
    tracks: readonly {
      synthPatch?: SynthPatch;
      samplerPatch?: SamplerPatch;
      drumKit?: DrumKitPatch;
    }[],
    onProgress?: (progress: SampleLoadProgress) => void,
  ): Promise<SamplePreloadResult>;
  getMissingTrackSampleIds(
    tracks: readonly {
      synthPatch?: SynthPatch;
      samplerPatch?: SamplerPatch;
      drumKit?: DrumKitPatch;
    }[],
  ): string[];
}

export function formatMissingSamplesError(
  missing: SampleLoadFailure[],
): string {
  if (missing.length === 0) return '';
  const names = missing.map((item) => item.sampleId).join(', ');
  return `Missing samples: ${names}. Playback or export would be silent, so the action was stopped. ${missing[0]!.message}`;
}

function defaultDecodeContext(): BaseAudioContext {
  return new OfflineAudioContext(1, 1, 48000);
}

export function createSampleLoader(options: SampleLoaderOptions): SampleLoader {
  const WAVEFORM_BUCKETS = options.waveformBuckets ?? 180;
  const createDecodeContext = options.createDecodeContext ?? defaultDecodeContext;
  let decodeContext: BaseAudioContext | null = null;
  const pending = new Map<string, Promise<AudioBuffer | null>>();
  const loadErrors = new Map<string, string>();
  const waveformCache = new Map<string, SampleWaveformData>();
  const waveformPending = new Map<string, Promise<SampleWaveformData | null>>();

  function buildWaveform(buffer: AudioBuffer): SampleWaveformData {
    return {
      peaks: computeSamplePeaks(buffer, WAVEFORM_BUCKETS),
      durationSec: buffer.duration,
    };
  }

  function getDecodeContext(): BaseAudioContext {
    if (!decodeContext) {
      decodeContext = createDecodeContext();
    }
    return decodeContext;
  }

  function getSampleWaveform(sampleId: string): SampleWaveformData | null {
    const cached = waveformCache.get(sampleId);
    if (cached) return cached;
    const buffer = getSampleBuffer(sampleId);
    if (!buffer) return null;
    const data = buildWaveform(buffer);
    waveformCache.set(sampleId, data);
    return data;
  }

  function getSampleLoadError(sampleId: string): string | undefined {
    return loadErrors.get(sampleId);
  }

  function clearSampleLoadError(sampleId: string): void {
    loadErrors.delete(sampleId);
  }

  function clearAllSampleLoadErrors(): void {
    loadErrors.clear();
  }

  function loadSampleBufferById(sampleId: string): Promise<AudioBuffer | null> {
    const loaded = getSampleBuffer(sampleId);
    if (loaded) {
      loadErrors.delete(sampleId);
      return Promise.resolve(loaded);
    }

    const existing = pending.get(sampleId);
    if (existing) return existing;

    let context: BaseAudioContext;
    try {
      context = getDecodeContext();
    } catch (error) {
      const detail =
        error instanceof Error && error.message
          ? error.message
          : 'audio decoding is unavailable';
      loadErrors.set(
        sampleId,
        `Sample "${sampleId}" could not be loaded (${detail}).`,
      );
      return Promise.resolve(null);
    }

    const request = Promise.resolve()
      .then(async () => {
        const source = await options.resolveSource(sampleId);
        return loadSampleBuffer(context, sampleId, source.url, source.init);
      })
      .then((buffer) => {
        loadErrors.delete(sampleId);
        return buffer as AudioBuffer | null;
      })
      .catch((error: unknown) => {
        const detail =
          error instanceof Error && error.message
            ? error.message
            : 'unknown error';
        loadErrors.set(
          sampleId,
          `Sample "${sampleId}" could not be loaded (${detail}). Check your connection and try again.`,
        );
        return null;
      })
      .finally(() => {
        pending.delete(sampleId);
      });
    pending.set(sampleId, request);
    return request;
  }

  function loadSampleWaveform(
    sampleId: string,
  ): Promise<SampleWaveformData | null> {
    const cached = getSampleWaveform(sampleId);
    if (cached) return Promise.resolve(cached);
    const existing = waveformPending.get(sampleId);
    if (existing) return existing;
    const request = loadSampleBufferById(sampleId)
      .then((buffer) => {
        if (!buffer) return null;
        const data = buildWaveform(buffer);
        waveformCache.set(sampleId, data);
        return data;
      })
      .finally(() => {
        waveformPending.delete(sampleId);
      });
    waveformPending.set(sampleId, request);
    return request;
  }

  async function preloadSampleIds(
    sampleIds: Iterable<string>,
    onProgress?: (progress: SampleLoadProgress) => void,
  ): Promise<SamplePreloadResult> {
    const ids = [...new Set(sampleIds)];
    const total = ids.length;
    let completed = 0;
    onProgress?.({ loaded: 0, total });
    await Promise.all(
      ids.map(async (id) => {
        await loadSampleBufferById(id);
        completed += 1;
        onProgress?.({ loaded: completed, total, currentSampleId: id });
      }),
    );
    const loadedIds: string[] = [];
    const missing: SampleLoadFailure[] = [];
    for (const id of ids) {
      if (getSampleBuffer(id)) {
        loadedIds.push(id);
      } else {
        missing.push({
          sampleId: id,
          message:
            getSampleLoadError(id) ??
            `Sample "${id}" is missing and would play as silence.`,
        });
      }
    }
    return { loadedIds, missing, ok: missing.length === 0 };
  }

  function ensureSamplerPatchLoaded(
    patch: SamplerPatch | undefined,
    onProgress?: (progress: SampleLoadProgress) => void,
  ): Promise<SamplePreloadResult> {
    if (!patch) return Promise.resolve({ loadedIds: [], missing: [], ok: true });
    return preloadSampleIds(getSamplerPatchSampleIds(patch), onProgress);
  }

  function ensureDrumKitLoaded(
    kit: DrumKitPatch | undefined,
    onProgress?: (progress: SampleLoadProgress) => void,
  ): Promise<SamplePreloadResult> {
    if (!kit) return Promise.resolve({ loadedIds: [], missing: [], ok: true });
    return preloadSampleIds(getDrumKitSampleIds(kit), onProgress);
  }

  function ensureSoundPatchLoaded(
    sound: {
      synthPatch?: SynthPatch;
      samplerPatch?: SamplerPatch;
      drumKit?: DrumKitPatch;
    },
    onProgress?: (progress: SampleLoadProgress) => void,
  ): Promise<SamplePreloadResult> {
    return preloadSampleIds(
      [
        ...getSynthPatchSampleIds(sound.synthPatch),
        ...getSamplerPatchSampleIds(sound.samplerPatch),
        ...getDrumKitSampleIds(sound.drumKit),
      ],
      onProgress,
    );
  }

  function preloadTrackSamples(
    tracks: readonly {
      synthPatch?: SynthPatch;
      samplerPatch?: SamplerPatch;
      drumKit?: DrumKitPatch;
    }[],
    onProgress?: (progress: SampleLoadProgress) => void,
  ): Promise<SamplePreloadResult> {
    const ids: string[] = [];
    for (const track of tracks) {
      ids.push(...getTrackSampleIds(track));
    }
    return preloadSampleIds(ids, onProgress);
  }

  function getMissingTrackSampleIds(
    tracks: readonly {
      synthPatch?: SynthPatch;
      samplerPatch?: SamplerPatch;
      drumKit?: DrumKitPatch;
    }[],
  ): string[] {
    const missing = new Set<string>();
    for (const track of tracks) {
      for (const id of getTrackSampleIds(track)) {
        if (!getSampleBuffer(id)) missing.add(id);
      }
    }
    return [...missing];
  }

  return {
    getSampleWaveform,
    loadSampleWaveform,
    getSampleLoadError,
    clearSampleLoadError,
    clearAllSampleLoadErrors,
    loadSampleBufferById,
    ensureSamplerPatchLoaded,
    ensureDrumKitLoaded,
    ensureSoundPatchLoaded,
    preloadTrackSamples,
    getMissingTrackSampleIds,
  };
}
