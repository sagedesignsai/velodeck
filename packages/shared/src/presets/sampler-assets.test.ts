import { describe, expect, it } from 'vitest';
import { SamplerPatchSchema } from '../schemas/sampler';
import {
  createSamplerPatchFromAsset,
  isSoundCompatibleWithRole,
  samplerPresetFromAsset,
  type SoundCompatibleFields,
} from './sampler-assets';

const asset = {
  id: 'test-sample',
  name: 'Test Sample',
  fileName: 'test.wav',
  mimeType: 'audio/wav' as const,
  durationSec: 1.5,
  attribution: { author: 'Tester', license: 'original' as const },
};

describe('sampler asset helpers', () => {
  it('creates a valid sampler patch and engine preset from a sample asset', () => {
    const patch = createSamplerPatchFromAsset(asset, 'plucks');
    expect(SamplerPatchSchema.parse(patch)).toMatchObject({
      patchName: 'Test Sample',
      sampleId: 'test-sample',
      soundEngineId: 'plucks',
    });
    expect(patch.zones).toHaveLength(1);
    expect(patch.zones?.[0]).toMatchObject({
      sampleId: 'test-sample',
      rootNote: 60,
      keyRange: { low: 0, high: 127 },
    });

    expect(samplerPresetFromAsset(asset, 'plucks')).toMatchObject({
      id: 'sample-test-sample',
      engineId: 'plucks',
      role: 'melody',
      previewNote: 60,
      samplerPatch: patch,
    });
  });

  it('checks sound compatibility by track role', () => {
    const synthOnly: SoundCompatibleFields = {
      synthPatch: {} as NonNullable<SoundCompatibleFields['synthPatch']>,
    };
    const drumsOnly: SoundCompatibleFields = {
      drumKit: {} as NonNullable<SoundCompatibleFields['drumKit']>,
    };
    const samplerOnly: SoundCompatibleFields = {
      samplerPatch: {} as NonNullable<SoundCompatibleFields['samplerPatch']>,
    };

    expect(isSoundCompatibleWithRole('drums', synthOnly)).toBe(false);
    expect(isSoundCompatibleWithRole('drums', drumsOnly)).toBe(true);
    expect(isSoundCompatibleWithRole('drums', samplerOnly)).toBe(true);
    expect(isSoundCompatibleWithRole('melody', synthOnly)).toBe(true);
  });
});
