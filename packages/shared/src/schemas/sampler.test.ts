import { describe, expect, it } from 'vitest';
import {
  SamplerPatchSchema,
  normalizeSamplerPatch,
  resolveSamplerZones,
} from './sampler';

function basePatch(overrides: Record<string, unknown> = {}) {
  return {
    patchName: 'Test Sampler',
    engine: 'sampler',
    sampleId: 'test-sample',
    rootNote: 60,
    keyTrack: true,
    gain: 1,
    startSec: 0,
    filter: { type: 'lowpass', cutoffHz: 12000, resonance: 0.5 },
    envelope: { attackMs: 4, decayMs: 400, sustain: 0.7, releaseMs: 180 },
    fx: [],
    macros: { cutoff: 0.7, punch: 0.5, decay: 0.5, drive: 0.1, space: 0.2 },
    ...overrides,
  };
}

describe('SamplerPatch v3 extensions', () => {
  it('resolves a legacy single-sample patch with centered pan', () => {
    const parsed = SamplerPatchSchema.parse(basePatch());
    const zones = resolveSamplerZones(parsed);
    expect(zones).toHaveLength(1);
    expect(zones[0]?.pan).toBe(0);
    expect(zones[0]?.keyRange).toEqual({ low: 0, high: 127 });
  });

  it('preserves per-zone pan and loop crossfade while falling back to patch pan', () => {
    const parsed = SamplerPatchSchema.parse(
      basePatch({
        pan: -0.25,
        zones: [
          {
            id: 'panned-zone',
            sampleId: 'lead-sample',
            rootNote: 60,
            pan: 0.4,
            keyRange: { low: 48, high: 72 },
            velocityRange: { low: 1, high: 127 },
            loop: {
              enabled: true,
              startSec: 0.2,
              endSec: 0.8,
              crossfadeMs: 70,
            },
          },
          {
            id: 'inherited-pan-zone',
            sampleId: 'soft-sample',
            rootNote: 48,
            keyRange: { low: 36, high: 59 },
          },
        ],
      }),
    );
    const zones = resolveSamplerZones(parsed);
    expect(zones[0]).toMatchObject({
      id: 'panned-zone',
      pan: 0.4,
      loop: { enabled: true, startSec: 0.2, endSec: 0.8, crossfadeMs: 70 },
    });
    expect(zones[1]?.pan).toBe(-0.25);
  });

  it('normalizes pan into the resolved patch and zones', () => {
    const normalized = normalizeSamplerPatch(
      SamplerPatchSchema.parse(
        basePatch({
          pan: -0.3,
          zones: [
            {
              id: 'zone-a',
              sampleId: 'sample-a',
              pan: 0.2,
              keyRange: { low: 0, high: 127 },
            },
          ],
        }),
      ),
    );
    expect(normalized.pan).toBe(-0.3);
    expect(normalized.zones?.[0]?.pan).toBe(0.2);
  });

  it('keeps normalization idempotent without leaking first-zone loop to other zones', () => {
    const parsed = SamplerPatchSchema.parse(
      basePatch({
        zones: [
          {
            id: 'loop-zone',
            sampleId: 'sample-a',
            loop: { enabled: true, startSec: 0.1, endSec: 0.5, crossfadeMs: 20 },
          },
          {
            id: 'one-shot-zone',
            sampleId: 'sample-b',
          },
        ],
      }),
    );
    const once = normalizeSamplerPatch(parsed);
    const twice = normalizeSamplerPatch(once);
    expect(once.zones?.[1]?.loop).toBeUndefined();
    expect(twice).toEqual(once);
    expect(twice.zones?.[1]?.loop).toBeUndefined();
  });
});
