import { describe, expect, it } from 'vitest';
import { STYLE_PROFILE_IDS } from '@velodeck/shared';
import { createMidiTools } from './midi';

describe('compose_original_beat tool contract', () => {
  it('accepts every installed style profile without legacy fields', () => {
    const tools = createMidiTools({
      targetDaw: 'fl_mobile',
      bpm: 113,
      musicalKey: 'F',
      scale: 'minor',
    });
    const compose = tools.compose_original_beat as unknown as {
      inputSchema: { safeParse: (value: unknown) => { success: boolean } };
    };
    for (const styleProfile of STYLE_PROFILE_IDS) {
      expect(
        compose.inputSchema.safeParse({
          title: `${styleProfile} sketch`,
          bpm: 113,
          musicalKey: 'F',
          scale: 'minor',
          styleProfile,
        }).success,
        `${styleProfile} should be accepted by compose_original_beat`,
      ).toBe(true);
    }
  });

  it('accepts a style profile without legacy chord, motif, or structure fields', async () => {
    const tools = createMidiTools({
      targetDaw: 'fl_mobile',
      bpm: 113,
      musicalKey: 'F',
      scale: 'minor',
    });
    const compose = tools.compose_original_beat as unknown as {
      inputSchema: { safeParse: (value: unknown) => { success: boolean } };
      execute: (
        input: unknown,
        options: { toolCallId: string; messages: unknown[] },
      ) => Promise<{
        success?: boolean;
        persisted?: boolean;
        styleProfileId?: string;
        styleEvidence?: { profileId: string; totalBars: number };
        previewStems?: Array<{
          trackRole: string;
          midiBase64?: string;
          previewNotes: unknown[];
        }>;
      }>;
    };

    const parsed = compose.inputSchema.safeParse({
      title: 'Log Session',
      bpm: 113,
      musicalKey: 'F',
      scale: 'minor',
      styleProfile: 'amapiano',
    });
    expect(parsed.success).toBe(true);
    expect(
      compose.inputSchema.safeParse({
        title: 'Missing legacy fields',
        bpm: 86,
        musicalKey: 'F',
        scale: 'minor',
      }).success,
    ).toBe(false);

    const result = await compose.execute(
      {
        title: 'Log Session',
        bpm: 113,
        musicalKey: 'F',
        scale: 'minor',
        styleProfile: 'amapiano',
        seed: 3,
      },
      { toolCallId: 'test', messages: [] },
    );
    expect(result.success).toBe(true);
    expect(result.persisted).toBe(false);
    expect(result.styleProfileId).toBe('amapiano');
    expect(result.styleEvidence).toMatchObject({
      profileId: 'amapiano',
      totalBars: 32,
    });
    expect(result.previewStems).toHaveLength(4);
    expect(result.previewStems?.[0]?.trackRole).toBe('drums');
    expect(result.previewStems?.[0]?.previewNotes.length).toBeGreaterThan(50);
    expect(result.previewStems?.[0]?.midiBase64).toBeUndefined();
  });
});
