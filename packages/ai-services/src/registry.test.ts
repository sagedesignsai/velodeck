import { afterEach, describe, expect, it } from 'vitest';
import { getAudioReviewModels } from './registry';

const MODEL_ENV_KEYS = [
  'VELODECK_AUDIO_REVIEW_MODEL_ID',
  'VELODECK_AUDIO_REVIEW_FALLBACK_MODEL_ID',
] as const;

function modelIds(): string[] {
  return getAudioReviewModels().map(
    (model) => (model as unknown as { modelId: string }).modelId,
  );
}

describe('getAudioReviewModels', () => {
  const previous = Object.fromEntries(
    MODEL_ENV_KEYS.map((key) => [key, process.env[key]]),
  );

  afterEach(() => {
    for (const key of MODEL_ENV_KEYS) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });

  it('uses the free-tier Gemini primary and lite fallback by default', () => {
    delete process.env.VELODECK_AUDIO_REVIEW_MODEL_ID;
    delete process.env.VELODECK_AUDIO_REVIEW_FALLBACK_MODEL_ID;
    expect(modelIds()).toEqual(['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
  });

  it('honours overrides and removes duplicate models', () => {
    process.env.VELODECK_AUDIO_REVIEW_MODEL_ID = 'gemini-custom';
    process.env.VELODECK_AUDIO_REVIEW_FALLBACK_MODEL_ID = 'gemini-custom';
    expect(modelIds()).toEqual(['gemini-custom']);
  });
});
