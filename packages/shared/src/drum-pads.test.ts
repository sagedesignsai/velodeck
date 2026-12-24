import { describe, expect, it } from 'vitest';
import { getDefaultDrumPadPitch } from './drum-pads';

describe('getDefaultDrumPadPitch', () => {
  it('returns the engine default pitch for every drum voice', () => {
    expect(getDefaultDrumPadPitch('kick')).toBe(52);
    expect(getDefaultDrumPadPitch('snare')).toBe(190);
    expect(getDefaultDrumPadPitch('clap')).toBe(1400);
    expect(getDefaultDrumPadPitch('closedHat')).toBe(6500);
    expect(getDefaultDrumPadPitch('openHat')).toBe(6500);
    expect(getDefaultDrumPadPitch('perc')).toBe(320);
    expect(getDefaultDrumPadPitch('logDrum')).toBe(82);
    expect(getDefaultDrumPadPitch('tom')).toBe(110);
    expect(getDefaultDrumPadPitch('rim')).toBe(420);
  });
});
