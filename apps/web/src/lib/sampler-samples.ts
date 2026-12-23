import { computeSamplePeaks, getSampleBuffer, loadSampleBuffer } from '@velodeck/audio-engine';
import {
  BUILT_IN_SAMPLES,
  getDrumKitSampleIds,
  getSamplerPatchSampleIds,
  getSynthPatchSampleIds,
  getTrackSampleIds,
  type DrumKitPatch,
  type SamplerPatch,
  type SynthPatch,
} from '@velodeck/shared';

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

const WAVEFORM_BUCKETS = 180;
let decodeContext: OfflineAudioContext | null = null;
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

/** Returns cached waveform data, or computes it if the sample is already decoded. */
export function getSampleWaveform(sampleId: string): SampleWaveformData | null {
  const cached = waveformCache.get(sampleId);
  if (cached) return cached;
  const buffer = getSampleBuffer(sampleId);
  if (!buffer) return null;
  const data = buildWaveform(buffer);
  waveformCache.set(sampleId, data);
  return data;
}

/** Loads the sample if needed, then returns waveform peaks for the rack display. */
export function loadSampleWaveform(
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

function getDecodeContext(): BaseAudioContext {
  if (!decodeContext) {
    decodeContext = new OfflineAudioContext(1, 1, 48000);
  }
  return decodeContext;
}

function getSampleUrl(sampleId: string): string {
  const builtIn = BUILT_IN_SAMPLES.find((item) => item.asset.id === sampleId);
  return builtIn?.url ?? `/api/samples/${encodeURIComponent(sampleId)}/audio`;
}

function getSampleFetchHeaders(url: string): HeadersInit | undefined {
  if (!url.startsWith('/api/') || typeof window === 'undefined') return undefined;
  try {
    const token = window.localStorage.getItem('velodeck_bearer_token');
    return token ? { Authorization: `Bearer ${token}` } : undefined;
  } catch {
    return undefined;
  }
}

export function getSampleLoadError(sampleId: string): string | undefined {
  return loadErrors.get(sampleId);
}

export function clearSampleLoadError(sampleId: string): void {
  loadErrors.delete(sampleId);
}

export function clearAllSampleLoadErrors(): void {
  loadErrors.clear();
}

/**
 * Fetches and decodes a sample once, then stores it in the shared
 * audio-engine registry so live playback and WAV export can use it.
 * Failures are recorded so callers can surface a visible warning.
 */
export function loadSampleBufferById(sampleId: string): Promise<AudioBuffer | null> {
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
    const detail = error instanceof Error && error.message ? error.message : 'audio decoding is unavailable';
    loadErrors.set(sampleId, `Sample "${sampleId}" could not be loaded (${detail}).`);
    return Promise.resolve(null);
  }

  const sampleUrl = getSampleUrl(sampleId);
  const headers = getSampleFetchHeaders(sampleUrl);
  const request = loadSampleBuffer(
    context,
    sampleId,
    sampleUrl,
    headers ? { headers } : undefined,
  )
    .then((buffer) => {
      loadErrors.delete(sampleId);
      return buffer;
    })
    .catch((error: unknown) => {
      const detail = error instanceof Error && error.message ? error.message : 'unknown error';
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

export function ensureSamplerPatchLoaded(
  patch: SamplerPatch | undefined,
  onProgress?: (progress: SampleLoadProgress) => void,
): Promise<SamplePreloadResult> {
  if (!patch) return Promise.resolve({ loadedIds: [], missing: [], ok: true });
  return preloadSampleIds(getSamplerPatchSampleIds(patch), onProgress);
}

export function ensureDrumKitLoaded(
  kit: DrumKitPatch | undefined,
  onProgress?: (progress: SampleLoadProgress) => void,
): Promise<SamplePreloadResult> {
  if (!kit) return Promise.resolve({ loadedIds: [], missing: [], ok: true });
  return preloadSampleIds(getDrumKitSampleIds(kit), onProgress);
}

export function ensureSoundPatchLoaded(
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

export function preloadTrackSamples(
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

export function getMissingTrackSampleIds(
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

export function formatMissingSamplesError(missing: SampleLoadFailure[]): string {
  if (missing.length === 0) return '';
  const names = missing.map((item) => item.sampleId).join(', ');
  return `Missing samples: ${names}. Playback or export would be silent, so the action was stopped. ${missing[0]!.message}`;
}
