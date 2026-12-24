import {
  createSampleLoader,
  formatMissingSamplesError as formatMissingError,
  type SampleLoadFailure,
  type SampleLoadProgress,
  type SamplePreloadResult,
  type SampleWaveformData,
} from '@velodeck/audio-engine';
import { BUILT_IN_SAMPLES } from '@velodeck/shared';

export type {
  SampleLoadFailure,
  SampleLoadProgress,
  SamplePreloadResult,
  SampleWaveformData,
};

function getSampleFetchHeaders(url: string): HeadersInit | undefined {
  if (!url.startsWith('/api/') || typeof window === 'undefined') return undefined;
  try {
    const token = window.localStorage.getItem('velodeck_bearer_token');
    return token ? { Authorization: `Bearer ${token}` } : undefined;
  } catch {
    return undefined;
  }
}

const sampleLoader = createSampleLoader({
  resolveSource(sampleId) {
    const builtIn = BUILT_IN_SAMPLES.find((item) => item.asset.id === sampleId);
    const url =
      builtIn?.url ?? `/api/samples/${encodeURIComponent(sampleId)}/audio`;
    const headers = getSampleFetchHeaders(url);
    return { url, ...(headers ? { init: { headers } } : {}) };
  },
});

export const getSampleWaveform = sampleLoader.getSampleWaveform;
export const loadSampleWaveform = sampleLoader.loadSampleWaveform;
export const getSampleLoadError = sampleLoader.getSampleLoadError;
export const clearSampleLoadError = sampleLoader.clearSampleLoadError;
export const clearAllSampleLoadErrors = sampleLoader.clearAllSampleLoadErrors;
export const loadSampleBufferById = sampleLoader.loadSampleBufferById;
export const ensureSamplerPatchLoaded = sampleLoader.ensureSamplerPatchLoaded;
export const ensureDrumKitLoaded = sampleLoader.ensureDrumKitLoaded;
export const ensureSoundPatchLoaded = sampleLoader.ensureSoundPatchLoaded;
export const preloadTrackSamples = sampleLoader.preloadTrackSamples;
export const getMissingTrackSampleIds = sampleLoader.getMissingTrackSampleIds;

export function formatMissingSamplesError(
  missing: SampleLoadFailure[],
): string {
  return formatMissingError(missing);
}
