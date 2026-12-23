import { describe, expect, it } from 'vitest';
import { buildHandoffGuideSteps } from './handoff-guide';
import { StudioSessionStateSchema } from './schemas/studio-session';

describe('handoff guides', () => {
  it('builds steps only for the requested export profile', () => {
    const steps = buildHandoffGuideSteps('garageband', [
      {
        id: 'track-drums',
        name: 'Drums',
        role: 'drums',
        fileName: '01_Drums.mid',
        bars: 4,
      },
      {
        id: 'track-bass',
        name: 'Bass',
        role: 'bass',
        fileName: '02_Bass.mid',
        bars: 4,
      },
    ]);

    expect(steps).toHaveLength(2);
    expect(steps[0]).toMatchObject({
      id: 'step-track-drums',
      trackRole: 'drums',
      stockPlugin: 'Drum Kit Designer / Electronic Drum Kit',
      completed: false,
    });
    expect(steps[0]?.presetPath).toContain('GarageBand');
    expect(steps[1]?.placementInstruction).toContain('02_Bass.mid');
  });
});

describe('StudioSessionStateSchema', () => {
  it('accepts an empty project-owned session state', () => {
    expect(StudioSessionStateSchema.parse({ version: 1, tracks: [] })).toEqual({
      version: 1,
      tracks: [],
    });
  });
});
