import { describe, expect, it } from 'vitest';
import { TrackEffectSchema, type TrackEffect } from '@velodeck/shared';
import {
  EFFECT_CATEGORIES,
  EFFECT_DEFINITIONS,
  getEffectDefinition,
} from './effect-controls';
import {
  formatCents,
  formatDb,
  formatHz,
  formatMs,
  formatOctave,
  formatPercent,
} from './format';

describe('effect control definitions', () => {
  it('defines metadata and schema-valid defaults for every effect', () => {
    expect(EFFECT_DEFINITIONS.length).toBeGreaterThan(0);
    const types = new Set<string>();
    for (const definition of EFFECT_DEFINITIONS) {
      expect(types.has(definition.type)).toBe(false);
      types.add(definition.type);
      expect(EFFECT_CATEGORIES).toContain(definition.category);
      expect(TrackEffectSchema.parse(definition.defaults).type).toBe(
        definition.type,
      );
      expect(definition.controls.length).toBeGreaterThan(0);
    }
    expect(getEffectDefinition('filter')).toBe(EFFECT_DEFINITIONS[0]);
    expect(getEffectDefinition('missing' as TrackEffect['type'])).toBe(
      EFFECT_DEFINITIONS[0],
    );
  });

  it('formats rack values consistently', () => {
    expect(formatHz(440)).toBe('440 Hz');
    expect(formatHz(2400)).toBe('2.4 kHz');
    expect(formatMs(250)).toBe('250 ms');
    expect(formatMs(1500)).toBe('1.50 s');
    expect(formatPercent(0.456)).toBe('46%');
    expect(formatDb(3.2)).toBe('+3.2 dB');
    expect(formatCents(12)).toBe('+12 ct');
    expect(formatOctave(-1)).toBe('-1 oct');
  });
});
