import { describe, expect, it } from 'vitest';
import type { PreviewNote, SynthVoiceConfig } from '@velodeck/shared';
import {
  prepareSynthNotes,
  resolveSynthNoteExpression,
} from './synth-notes.js';

const note = (pitch: number, startBeat: number, durationBeats: number): PreviewNote => ({
  pitch,
  startBeat,
  durationBeats,
  velocity: 100,
});

const voice = (overrides: Partial<SynthVoiceConfig> = {}): SynthVoiceConfig => ({
  mode: 'poly',
  maxVoices: 8,
  glideMs: 0,
  pitchBendRange: 2,
  ...overrides,
});

describe('synth voice planning', () => {
  it('truncates overlapping notes for mono and legato modes', () => {
    const notes = [
      note(40, 0, 2),
      note(43, 1, 3),
      note(45, 2.5, 1),
    ];
    const prepared = prepareSynthNotes(notes, voice({ mode: 'mono' }));
    expect(prepared.map((item) => item.durationBeats)).toEqual([1, 1.5, 1]);
    expect(notes[0]?.durationBeats).toBe(2);
  });

  it('steals the oldest voice when polyphony exceeds maxVoices', () => {
    const notes = [
      note(60, 0, 4),
      note(64, 0.5, 4),
      note(67, 1.5, 2),
    ];
    const prepared = prepareSynthNotes(notes, voice({ maxVoices: 2 }));
    // First note is stolen when the third voice starts at beat 1.5.
    expect(prepared[0]?.durationBeats).toBe(1.5);
    expect(prepared[1]?.durationBeats).toBe(4);
    expect(prepared[2]?.durationBeats).toBe(2);
  });

  it('derives glide and legato continuation state for non-poly voices', () => {
    const legatoVoice = voice({ mode: 'legato', glideMs: 90 });
    const first = resolveSynthNoteExpression(legatoVoice, 0, undefined);
    expect(first).toEqual({ legato: false });

    const state = { lastPitch: 40, lastEndTime: 1.5 };
    const overlapping = resolveSynthNoteExpression(legatoVoice, 1, state);
    expect(overlapping).toEqual({ glideFromPitch: 40, legato: true });

    const afterGap = resolveSynthNoteExpression(legatoVoice, 2, state);
    expect(afterGap).toEqual({ glideFromPitch: 40, legato: false });

    const poly = resolveSynthNoteExpression(voice(), 1, state);
    expect(poly).toEqual({ legato: false });
  });
});
