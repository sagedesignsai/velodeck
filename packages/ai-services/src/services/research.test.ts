import { describe, expect, it } from 'vitest';
import {
  createResearchTools,
  getCuratedSouthAfricanReferences,
} from './research';

describe('curated South African music references', () => {
  it('matches high-level traits for local genres without artist imitation templates', () => {
    expect(getCuratedSouthAfricanReferences('amapiano log drum beat')[0]?.title)
      .toContain('Amapiano');
    expect(getCuratedSouthAfricanReferences('gqom durban')[0]?.text)
      .toContain('broken or three-step kick');
    expect(getCuratedSouthAfricanReferences('maskandi guitar')[0]?.text)
      .toContain('fingerpicked acoustic guitar');
    expect(getCuratedSouthAfricanReferences('kwaito groove')[0]?.text)
      .toContain('slower-than-house');
    expect(getCuratedSouthAfricanReferences('south african pop like Tyla')[0]?.text)
      .toContain('not a synonym for South African pop');
    expect(getCuratedSouthAfricanReferences('baroque counterpoint')).toEqual([]);
  });

  it('returns curated references when the external provider is unavailable', async () => {
    const previousKey = process.env.EXA_API_KEY;
    delete process.env.EXA_API_KEY;
    try {
      const tools = createResearchTools();
      const discover = tools.discover_music_references as unknown as {
        execute: (
          input: { query: string; numResults: number },
          options: { toolCallId: string; messages: unknown[] },
        ) => Promise<{
          success: boolean;
          curatedOnly?: boolean;
          results?: Array<{ title: string; curated?: boolean }>;
        }>;
      };
      const result = await discover.execute(
        { query: 'amapiano', numResults: 3 },
        { toolCallId: 'research-test', messages: [] },
      );
      expect(result.success).toBe(true);
      expect(result.curatedOnly).toBe(true);
      expect(result.results?.[0]?.curated).toBe(true);
      expect(result.results?.[0]?.title).toContain('Amapiano');
    } finally {
      if (previousKey !== undefined) process.env.EXA_API_KEY = previousKey;
    }
  });
});
