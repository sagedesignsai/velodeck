import { describe, expect, it } from 'vitest';
import {
  STYLE_PROFILES,
  getScaleIntervals,
  getStyleProfile,
  pitchClassFromName,
} from '@velodeck/shared';
import { buildStyleProfileBeat } from './style-composer';

function assertPitchedNotesInScale(
  stems: ReturnType<typeof buildStyleProfileBeat>['stems'],
  key: string,
  scale: string,
) {
  const root = pitchClassFromName(key);
  const intervals = getScaleIntervals(scale);
  for (const stem of stems.filter((candidate) => candidate.trackRole !== 'drums')) {
    for (const note of stem.previewNotes) {
      const relative = (((note.pitch % 12) - root) % 12 + 12) % 12;
      expect(
        intervals.includes(relative),
        `${stem.trackName} pitch ${note.pitch} is outside ${key} ${scale}`,
      ).toBe(true);
    }
  }
}

describe('buildStyleProfileBeat', () => {
  it('builds deterministic, in-scale arrangements for every installed profile', () => {
    for (const profile of STYLE_PROFILES) {
      const plan = {
        title: `${profile.label} sketch`,
        bpm: profile.bpm.default,
        musicalKey: profile.defaultKey,
        scale: profile.defaultScale,
        styleProfile: profile.id,
        seed: 42,
      } as const;
      const first = buildStyleProfileBeat(plan);
      const second = buildStyleProfileBeat(plan);

      expect(second).toEqual(first);
      expect(first.profile).toEqual({
        id: profile.id,
        version: profile.version,
        label: profile.label,
      });
      expect(first.stems.map((stem) => stem.trackRole)).toEqual([
        'drums',
        'bass',
        'chords',
        'melody',
      ]);
      for (const stem of first.stems) {
        expect(stem.bars).toBe(first.totalBars);
        expect(stem.previewNotes.length).toBeGreaterThan(10);
        expect(stem.synthPatch ?? stem.drumKit).toBeDefined();
        expect(stem.effects.length).toBeGreaterThan(0);
      }
      assertPitchedNotesInScale(first.stems, plan.musicalKey, plan.scale);
      expect(first.evidence).toMatchObject({
        profileId: profile.id,
        label: profile.label,
        totalBars: first.totalBars,
        inScalePercent: 100,
      });
      expect(first.evidence.bassDistinctPitches).toBeGreaterThan(1);
      expect(first.evidence.chordAvgVoicing).toBeGreaterThanOrEqual(3);
      expect(first.evidence.motifRangeSemitones).toBeGreaterThan(0);
      expect(first.evidence.percussionHitsPerBar).toBeGreaterThan(0);
    }
  });

  it('gives Amapiano a four-on-the-floor kick, log bass movement, and section contrast', () => {
    const result = buildStyleProfileBeat({
      title: 'Log Drum Test',
      bpm: 113,
      musicalKey: 'F',
      scale: 'minor',
      styleProfile: 'amapiano',
      seed: 7,
    });
    const drums = result.stems.find((stem) => stem.trackRole === 'drums')!;
    const sectionBars = new Map<string, number>();
    let cursor = 0;
    for (const section of getStyleProfile('amapiano')!.sections) {
      sectionBars.set(section.section, cursor + section.bars);
      cursor += section.bars;
    }
    expect(result.evidence.kickStepsInFirstBar).toEqual([0, 4, 8, 12]);
    expect(result.stems.find((stem) => stem.trackRole === 'bass')!.synthPatch?.patchName)
      .toBe('Sub_Log_Drum_v1');
    expect(drums.drumKit?.kitName).toBe('Amapiano_Shaker_Kit_v1');
    // Chorus adds percussion layers and fills compared with the intro.
    const introEnd = 4 * 4;
    const chorusStart = 12 * 4;
    const chorusEnd = 20 * 4;
    const introHits = drums.previewNotes.filter(
      (note) => note.startBeat >= 0 && note.startBeat < introEnd,
    ).length;
    const chorusHits = drums.previewNotes.filter(
      (note) => note.startBeat >= chorusStart && note.startBeat < chorusEnd,
    ).length;
    expect(chorusHits).toBeGreaterThan(introHits);
    expect(result.evidence.chordAvgVoicing).toBeGreaterThanOrEqual(4);
  });

  it('gives Gqom a broken kick grid with tom and rim voices', () => {
    const result = buildStyleProfileBeat({
      title: 'Broken Grid',
      bpm: 124,
      musicalKey: 'D',
      scale: 'minor',
      styleProfile: 'gqom',
      seed: 11,
    });
    const drums = result.stems.find((stem) => stem.trackRole === 'drums')!;
    expect(result.evidence.kickStepsInFirstBar).not.toEqual([0, 4, 8, 12]);
    expect(drums.previewNotes.some((note) => note.pitch === 45)).toBe(true);
    expect(drums.previewNotes.some((note) => note.pitch === 37)).toBe(true);
    expect(
      drums.drumKit?.pads.some(
        (pad) => pad.source.kind === 'synth' && pad.source.voice === 'tom',
      ),
    ).toBe(true);
    expect(
      drums.drumKit?.pads.some(
        (pad) => pad.source.kind === 'synth' && pad.source.voice === 'rim',
      ),
    ).toBe(true);
  });

  it('gives SA trap a half-time backbeat, rolling hats, and a tuned 808', () => {
    const result = buildStyleProfileBeat({
      title: 'ATM Half-Time',
      bpm: 140,
      musicalKey: 'D',
      scale: 'minor',
      styleProfile: 'sa_hiphop_trap',
      seed: 5,
    });
    const drums = result.stems.find((stem) => stem.trackRole === 'drums')!;
    const chorusStart = 12 * 4;
    const chorusBar = drums.previewNotes.filter(
      (note) => note.startBeat >= chorusStart && note.startBeat < chorusStart + 4,
    );
    expect(result.evidence.kickStepsInFirstBar).toEqual([0, 7, 10]);
    expect(
      chorusBar
        .filter((note) => note.pitch === 38)
        .map((note) => note.startBeat - chorusStart),
    ).toEqual([2]);
    expect(chorusBar.filter((note) => note.pitch === 42).length).toBe(16);
    expect(drums.drumKit?.kitName).toBe('SA_Trap_HalfTime_Kit_v1');
    expect(result.stems.find((stem) => stem.trackRole === 'bass')!.synthPatch?.patchName)
      .toBe('SA_Trap_808_Bass_v1');
    expect(result.evidence.bassRangeSemitones).toBeGreaterThan(0);
  });

  it('gives SA boom bap a swung two-and-four backbeat and warm extensions', () => {
    const result = buildStyleProfileBeat({
      title: 'Dusty Kasi Loop',
      bpm: 90,
      musicalKey: 'A',
      scale: 'minor',
      styleProfile: 'sa_hiphop_boombap',
      seed: 9,
    });
    const drums = result.stems.find((stem) => stem.trackRole === 'drums')!;
    const chorusStart = 12 * 4;
    const chorusBar = drums.previewNotes.filter(
      (note) => note.startBeat >= chorusStart && note.startBeat < chorusStart + 4,
    );
    expect(result.evidence.kickStepsInFirstBar).toEqual([0, 6, 8, 14]);
    expect(
      chorusBar
        .filter((note) => note.pitch === 38)
        .map((note) => note.startBeat - chorusStart),
    ).toEqual([1, 3]);
    expect(drums.drumKit?.kitName).toBe('SA_BoomBap_Dusty_Kit_v1');
    expect(result.stems.find((stem) => stem.trackRole === 'bass')!.synthPatch?.patchName)
      .toBe('SA_BoomBap_Upright_Bass_v1');
    expect(result.evidence.chordAvgVoicing).toBeGreaterThanOrEqual(4);
    expect(result.evidence.chordExtensionEvents).toBeGreaterThan(0);
  });

  it('gives SA local rap a relaxed bounce with offbeat rim answers', () => {
    const result = buildStyleProfileBeat({
      title: 'Local Bounce',
      bpm: 96,
      musicalKey: 'G',
      scale: 'minor',
      styleProfile: 'sa_hiphop_local',
      seed: 13,
    });
    const drums = result.stems.find((stem) => stem.trackRole === 'drums')!;
    const chorusStart = 12 * 4;
    const chorusBar = drums.previewNotes.filter(
      (note) => note.startBeat >= chorusStart && note.startBeat < chorusStart + 4,
    );
    expect(result.evidence.kickStepsInFirstBar).not.toEqual([0, 4, 8, 12]);
    const rimBeats = chorusBar
      .filter((note) => note.pitch === 37)
      .map((note) => note.startBeat - chorusStart);
    expect(rimBeats).toHaveLength(4);
    [0.5, 1.5, 2.5, 3.5].forEach((expected, index) => {
      expect(rimBeats[index]!).toBeCloseTo(expected, 1);
    });
    expect(result.evidence.percussionHitsPerBar).toBeGreaterThan(4);
    expect(result.stems.find((stem) => stem.trackRole === 'chords')!.synthPatch?.patchName)
      .toBe('SA_Local_Warm_Loop_Keys_v1');
  });

  it('gives Pop a bright hook-forward backbeat and extended harmony', () => {
    const result = buildStyleProfileBeat({
      title: 'Radio Lift',
      bpm: 112,
      musicalKey: 'C',
      scale: 'major',
      styleProfile: 'pop',
      seed: 17,
    });
    const drums = result.stems.find((stem) => stem.trackRole === 'drums')!;
    const firstBar = drums.previewNotes.filter((note) => note.startBeat < 4);
    expect(result.evidence.kickStepsInFirstBar).toEqual([0, 8, 14]);
    expect(
      firstBar
        .filter((note) => note.pitch === 38)
        .map((note) => note.startBeat),
    ).toEqual([1, 3]);
    expect(drums.drumKit?.kitName).toBe('Pop_Radio_Kit_v1');
    expect(result.evidence.chordAvgVoicing).toBeGreaterThanOrEqual(4);
    expect(result.stems.find((stem) => stem.trackRole === 'melody')!.synthPatch?.patchName)
      .toBe('Pop_Lead_Pluck_v1');
  });

  it('gives Afrobeats a clave percussion motif and a different pocket from SA Afropop', () => {
    const result = buildStyleProfileBeat({
      title: 'West African Bounce',
      bpm: 106,
      musicalKey: 'G',
      scale: 'major',
      styleProfile: 'afrobeats',
      seed: 21,
    });
    const drums = result.stems.find((stem) => stem.trackRole === 'drums')!;
    const firstBar = drums.previewNotes.filter((note) => note.startBeat < 4);
    expect(result.evidence.kickStepsInFirstBar).toEqual([0, 6, 8]);
    const rimBeats = firstBar
      .filter((note) => note.pitch === 37)
      .map((note) => note.startBeat);
    expect(rimBeats).toHaveLength(5);
    [0, 0.75, 1.5, 2.5, 3].forEach((expected, index) => {
      expect(rimBeats[index]!).toBeCloseTo(expected, 1);
    });
    expect(result.evidence.percussionHitsPerBar).toBeGreaterThan(6);
    expect(drums.drumKit?.kitName).toBe('Afrobeats_Clave_Perc_Kit_v1');
    expect(result.stems.find((stem) => stem.trackRole === 'bass')!.synthPatch?.patchName)
      .toBe('Afrobeats_Bounce_Bass_v1');
    const saAfropop = buildStyleProfileBeat({
      title: 'SA Pop Compare',
      bpm: 104,
      musicalKey: 'C',
      scale: 'major',
      styleProfile: 'sa_afropop',
      seed: 21,
    });
    expect(result.evidence.kickStepsInFirstBar)
      .not.toEqual(saAfropop.evidence.kickStepsInFirstBar);
  });

  it('accepts a custom bounded structure and rejects unsupported lengths', () => {
    const result = buildStyleProfileBeat({
      title: 'Short Form',
      bpm: 104,
      musicalKey: 'C',
      scale: 'major',
      styleProfile: 'sa_afropop',
      structure: [
        { section: 'intro', bars: 4, energy: 0.3 },
        { section: 'chorus', bars: 4, energy: 0.9 },
      ],
    });
    expect(result.totalBars).toBe(8);
    expect(() =>
      buildStyleProfileBeat({
        title: 'Too Short',
        bpm: 104,
        musicalKey: 'C',
        scale: 'major',
        styleProfile: 'sa_afropop',
        structure: [{ section: 'loop', bars: 4, energy: 0.5 }],
      }),
    ).toThrow(/8–32 bars/);
    expect(() =>
      buildStyleProfileBeat({
        title: 'Unknown',
        bpm: 104,
        musicalKey: 'C',
        scale: 'major',
        styleProfile: 'maskandi' as never,
      }),
    ).toThrow(/No VeloDeck style profile/);
  });
});
