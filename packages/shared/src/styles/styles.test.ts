import { describe, expect, it } from 'vitest';
import {
  STYLE_PROFILES,
  STYLE_PROFILE_IDS,
  buildStyleEvidence,
  formatStyleEvidenceSummary,
  getStyleProfile,
  getVibeStarterPreset,
} from '../index';

describe('South African style profiles', () => {
  it('registers unique, valid profiles with bounded arrangements', () => {
    expect(STYLE_PROFILE_IDS).toEqual([
      'amapiano',
      'sa_afropop',
      'sa_gospel',
      'gqom',
      'kwaito',
      'sa_hiphop_trap',
      'sa_hiphop_boombap',
      'sa_hiphop_local',
      'pop',
      'afrobeats',
    ]);
    expect(new Set(STYLE_PROFILES.map((profile) => profile.id)).size).toBe(
      STYLE_PROFILES.length,
    );

    for (const profile of STYLE_PROFILES) {
      expect(getStyleProfile(profile.id)).toBe(profile);
      expect(profile.bpm.default).toBeGreaterThanOrEqual(profile.bpm.min);
      expect(profile.bpm.default).toBeLessThanOrEqual(profile.bpm.max);
      const totalBars = profile.sections.reduce(
        (sum, section) => sum + section.bars,
        0,
      );
      expect(totalBars).toBeGreaterThanOrEqual(8);
      expect(totalBars).toBeLessThanOrEqual(32);
      expect(profile.reviewFocus.length).toBeGreaterThan(0);
      expect(profile.sounds.drums.pads.length).toBeGreaterThan(0);
      expect(profile.mix.drums.effects).toBeDefined();
      for (const layer of [
        ...profile.drums.layers,
        ...profile.drums.fills,
      ]) {
        const pad = profile.sounds.drums.pads.find(
          (candidate) => candidate.midiNote === layer.pitch,
        );
        expect(
          pad,
          `${profile.id} drum layer uses pitch ${layer.pitch} with no kit pad`,
        ).toBeDefined();
        const padVoice =
          pad?.source.kind === 'synth' ? pad.source.voice : undefined;
        expect(
          padVoice,
          `${profile.id} layer ${layer.voice} at pitch ${layer.pitch} mismatches kit pad`,
        ).toBe(layer.voice);
      }
    }
  });

  it('keeps the Amapiano starter aligned with the installed profile', () => {
    const starter = getVibeStarterPreset('amapiano')!;
    const profile = getStyleProfile('amapiano')!;
    expect(starter.styleProfileId).toBe('amapiano');
    expect(starter.bpm).toBe(profile.bpm.default);
    expect(starter.bpm).toBeGreaterThanOrEqual(profile.bpm.min);
    expect(starter.bpm).toBeLessThanOrEqual(profile.bpm.max);
    expect(starter.musicalKey).toBe(profile.defaultKey);
    expect(starter.scale).toBe(profile.defaultScale);
    expect(starter.tracks.find((track) => track.role === 'drums')?.drumKit?.kitName)
      .toBe(profile.sounds.drums.kitName);
    expect(starter.tracks.find((track) => track.role === 'bass')?.synthPatch?.patchName)
      .toBe(profile.sounds.bass.patchName);
  });

  it('describes exact note evidence without pretending to score authenticity', () => {
    const evidence = buildStyleEvidence({
      profileId: 'amapiano',
      profileVersion: 1,
      label: 'Amapiano',
      musicalKeyPitchClass: 5,
      scaleIntervals: [0, 2, 3, 5, 7, 8, 10],
      totalBars: 4,
      tracks: [
        {
          role: 'drums',
          notes: [
            { pitch: 36, startBeat: 0, durationBeats: 0.25, velocity: 110 },
            { pitch: 36, startBeat: 1, durationBeats: 0.25, velocity: 104 },
            { pitch: 42, startBeat: 0.5, durationBeats: 0.1, velocity: 70 },
            { pitch: 42, startBeat: 1.5, durationBeats: 0.1, velocity: 72 },
          ],
        },
        {
          role: 'bass',
          notes: [
            { pitch: 29, startBeat: 0, durationBeats: 0.5, velocity: 100 },
            { pitch: 41, startBeat: 1.5, durationBeats: 0.5, velocity: 100 },
          ],
        },
        {
          role: 'chords',
          notes: [53, 56, 60, 63, 67].map((pitch) => ({
            pitch,
            startBeat: 0,
            durationBeats: 3.5,
            velocity: 80,
          })),
        },
        {
          role: 'melody',
          notes: [
            { pitch: 65, startBeat: 0.5, durationBeats: 0.5, velocity: 78 },
            { pitch: 72, startBeat: 2.5, durationBeats: 0.75, velocity: 84 },
          ],
        },
      ],
    });

    expect(evidence).toMatchObject({
      profileId: 'amapiano',
      totalBars: 4,
      kickStepsInFirstBar: [0, 4],
      percussionHitsPerBar: 0.5,
      bassDistinctPitches: 2,
      bassRangeSemitones: 12,
      chordExtensionEvents: 1,
      chordAvgVoicing: 5,
      motifRangeSemitones: 7,
      inScalePercent: 100,
    });
    expect(formatStyleEvidenceSummary(evidence)).toContain('kick 0/4');
    expect(formatStyleEvidenceSummary(evidence)).toContain('chords 5 voices');
  });
});
