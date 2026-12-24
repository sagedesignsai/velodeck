import { describe, expect, it } from 'vitest';
import { DRUM_PACK_PRESETS } from '@velodeck/shared';
import {
  DRUM_PAD_KEYS,
  buildShapePadLayout,
  drumPadKeyAt,
  inferSampleVoice,
  padTint,
  resolveSelectedDrumPadMidi,
} from './drum-pad-layout';

describe('drum pad layout', () => {
  it('assigns computer keyboard bindings in row-major order', () => {
    expect(drumPadKeyAt(0)).toBe('1');
    expect(drumPadKeyAt(4)).toBe('Q');
    expect(drumPadKeyAt(DRUM_PAD_KEYS.length)).toBe('');
  });

  it('infers sample voices from asset ids', () => {
    expect(inferSampleVoice('drum-kick-amapiano')).toBe('kick');
    expect(inferSampleVoice('drum-808-sub')).toBe('kick');
    expect(inferSampleVoice('drum-open-hat')).toBe('openHat');
    expect(inferSampleVoice('perc-log-drum')).toBe('logDrum');
    expect(inferSampleVoice('unknown')).toBe('perc');
    expect(padTint('tom')).toBe('oklch(0.74 0.14 95)');
  });

  it('builds pads directly from the active drum kit', () => {
    const kit = DRUM_PACK_PRESETS[0]!.drumKit;
    const layout = buildShapePadLayout(kit);
    expect(layout).toHaveLength(Math.min(kit.pads.length, DRUM_PAD_KEYS.length));
    expect(layout[0]).toMatchObject({
      key: '1',
      label: kit.pads[0]!.label,
      midi: kit.pads[0]!.midiNote,
      padId: kit.pads[0]!.id,
    });
    expect(buildShapePadLayout(undefined)).toEqual([]);
  });

  it('preserves a selected pad midi note or falls back to the first pad', () => {
    const kit = DRUM_PACK_PRESETS[0]!.drumKit;
    const first = kit.pads[0]!.midiNote;
    const second = kit.pads[1]!.midiNote;
    expect(resolveSelectedDrumPadMidi(kit, second)).toBe(second);
    expect(resolveSelectedDrumPadMidi(kit, 999)).toBe(first);
    expect(resolveSelectedDrumPadMidi(undefined, first)).toBeNull();
  });
});
