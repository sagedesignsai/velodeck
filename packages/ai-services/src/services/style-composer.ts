import {
  buildStyleEvidence,
  getScaleIntervals,
  getStyleProfile,
  pitchClassFromName,
  type PreviewNote,
  type StyleBassTone,
  type StyleChordQuality,
  type StyleEvidence,
  type StyleProfile,
  type StyleProfileId,
  type StyleSection,
  type StyleReferenceTrack,
} from '@velodeck/shared';
import { createStem, type GeneratedMidiStem } from './stem-builder';

export interface StyleBeatPlan {
  title: string;
  bpm: number;
  musicalKey: string;
  scale: string;
  styleProfile: StyleProfileId;
  seed?: number;
  swing?: number;
  structure?: StyleSection[];
}

export interface StyleBeatResult {
  stems: GeneratedMidiStem[];
  evidence: StyleEvidence;
  profile: Pick<StyleProfile, 'id' | 'version' | 'label'>;
  totalBars: number;
}

const CHORD_INTERVALS: Record<StyleChordQuality, readonly number[]> = {
  m: [0, 3, 7],
  maj: [0, 4, 7],
  m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
  '7': [0, 4, 7, 10],
  '6': [0, 4, 7, 9],
  m9: [0, 3, 7, 10, 14],
  maj9: [0, 4, 7, 11, 14],
  '9': [0, 4, 7, 10, 14],
  add9: [0, 4, 7, 14],
  sus4: [0, 5, 7],
  m6: [0, 3, 7, 9],
};

function createRng(seed: number) {
  let state = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function clampVelocity(value: number): number {
  return Math.max(1, Math.min(127, Math.round(value)));
}

function withHumanizedVelocity(
  base: number,
  energy: number,
  rng: () => number,
  spread = 3,
): number {
  const shaped = base * 127 * (0.86 + energy * 0.16);
  return clampVelocity(shaped + (rng() * 2 - 1) * spread);
}

function degreeSemitones(
  intervals: readonly number[],
  degree: number,
): number {
  const length = intervals.length;
  const octave = Math.floor(degree / length);
  const index = ((degree % length) + length) % length;
  return octave * 12 + intervals[index]!;
}

function midiAtOctave(pitchClass: number, octave: number): number {
  return 12 * (octave + 1) + (((pitchClass % 12) + 12) % 12);
}

function stepToBeat(step: number, swing: number): number {
  const base = step * 0.25;
  // Keep the final 16th inside its bar so a delayed note never adds a phantom bar.
  if (step >= 15) return base;
  if (step % 4 === 2) return base + swing * 0.12;
  if (step % 2 === 1) return base + swing * 0.05;
  return base;
}

function barSafeDuration(offsetWithinBar: number, durationBeats: number): number {
  // Keep a note inside its bar even when swing delays an off-grid onset, so a
  // final-bar note can never create a phantom extra bar on the stem.
  const remaining = 4 - offsetWithinBar - 0.0001;
  return Math.max(0.05, Math.min(durationBeats, remaining));
}

function chordPitchesFor(
  rootPitchClass: number,
  quality: StyleChordQuality,
  octave: number,
): number[] {
  const root = midiAtOctave(rootPitchClass, octave);
  return CHORD_INTERVALS[quality].map((interval) => root + interval);
}

function invertVoicing(pitches: number[], inversion: number): number[] {
  if (pitches.length <= 1) return pitches;
  const shiftCount = ((inversion % pitches.length) + pitches.length) % pitches.length;
  return pitches.map((pitch, index) => pitch + (index < shiftCount ? 12 : 0));
}

function bassToneInterval(
  quality: StyleChordQuality,
  tone: StyleBassTone,
): number {
  const intervals = CHORD_INTERVALS[quality];
  if (tone === 'root') return intervals[0]!;
  if (tone === 'third') return intervals[1]!;
  if (tone === 'fifth') return intervals[2] ?? intervals[1]!;
  if (tone === 'seventh') return intervals[3] ?? intervals[2] ?? 10;
  return 12;
}

/**
 * Deterministic profile-driven composition. Every pitch, rhythm, and sound
 * patch comes from the shared StyleProfile plus the supplied key/scale/BPM;
 * the seed only adds bounded velocity humanisation and phrase variation.
 */
export function buildStyleProfileBeat(plan: StyleBeatPlan): StyleBeatResult {
  const profile = getStyleProfile(plan.styleProfile);
  if (!profile) {
    throw new Error(`No VeloDeck style profile is installed for "${plan.styleProfile}".`);
  }
  if (!Number.isInteger(plan.bpm) || plan.bpm < 40 || plan.bpm > 240) {
    throw new RangeError('Beat tempo must be between 40 and 240 BPM.');
  }
  const structure = plan.structure?.length ? plan.structure : profile.sections;
  const totalBars = structure.reduce((sum, section) => sum + section.bars, 0);
  if (totalBars < 8 || totalBars > 32) {
    throw new RangeError('Original beat arrangements must be 8–32 bars long.');
  }

  const keyPitchClass = pitchClassFromName(plan.musicalKey);
  const scaleIntervals = getScaleIntervals(plan.scale);
  const swing = Math.max(0, Math.min(0.35, plan.swing ?? profile.swing));
  const rng = createRng(plan.seed ?? 0);

  const drums: PreviewNote[] = [];
  const bass: PreviewNote[] = [];
  const chords: PreviewNote[] = [];
  const melody: PreviewNote[] = [];

  let absoluteBar = 0;
  for (const section of structure) {
    const sectionName = section.section.toLowerCase();
    for (let localBar = 0; localBar < section.bars; localBar++, absoluteBar++) {
      const energy = Math.max(0, Math.min(1, section.energy));
      const barStart = absoluteBar * 4;
      const isLastBarOfSection = localBar === section.bars - 1;
      const isIntroOrOutro =
        sectionName.includes('intro') || sectionName.includes('outro');
      const isBridge = sectionName.includes('bridge');
      const chord = profile.progression[absoluteBar % profile.progression.length]!;
      const chordRootPitchClass =
        (keyPitchClass + degreeSemitones(scaleIntervals, chord.degree)) % 12;

      // Drums: layers enter by section energy, with a restrained phrase-end fill.
      for (const layer of profile.drums.layers) {
        if (energy + 0.001 < layer.minEnergy) continue;
        for (let step = 0; step < layer.steps.length; step++) {
          const intensity = layer.steps[step]!;
          if (intensity <= 0) continue;
          if (isBridge && layer.minEnergy >= 0.2 && step % 4 === 1 && intensity < 0.4) {
            continue;
          }
          const stepBeat = stepToBeat(step, swing);
          drums.push({
            pitch: layer.pitch,
            startBeat: barStart + stepBeat,
            durationBeats: barSafeDuration(stepBeat, layer.durationBeats),
            velocity: withHumanizedVelocity(
              layer.velocity * intensity,
              energy,
              rng,
              layer.voice === 'kick' ? 1.5 : 3,
            ),
          });
        }
      }
      if (isLastBarOfSection && !isIntroOrOutro) {
        for (const fill of profile.drums.fills) {
          if (energy + 0.001 < fill.minEnergy) continue;
          const fillBeat = stepToBeat(fill.step, swing);
          drums.push({
            pitch: fill.pitch,
            startBeat: barStart + fillBeat,
            durationBeats: barSafeDuration(fillBeat, fill.durationBeats),
            velocity: withHumanizedVelocity(fill.velocity, energy, rng, 4),
          });
        }
      }

      // Bass: profile cells choose chord tone, register, syncopation, and density.
      for (const cell of profile.bass.cells) {
        if (energy + 0.001 < cell.minEnergy) continue;
        const rootMidi = midiAtOctave(chordRootPitchClass, profile.bass.rootOctave);
        const pitch = rootMidi + bassToneInterval(chord.quality, cell.tone);
        const cellBeat = stepToBeat(cell.step, swing);
        bass.push({
          pitch,
          startBeat: barStart + cellBeat,
          durationBeats: barSafeDuration(cellBeat, Math.min(3.9, cell.lengthSteps * 0.25)),
          velocity: withHumanizedVelocity(cell.velocity, energy, rng, 3),
        });
      }

      // Chords: voiced extensions with section-dependent stab layers.
      for (let hitIndex = 0; hitIndex < profile.chords.hits.length; hitIndex++) {
        const hit = profile.chords.hits[hitIndex]!;
        if (energy + 0.001 < hit.minEnergy) continue;
        const tones = chordPitchesFor(
          chordRootPitchClass,
          chord.quality,
          profile.chords.octave,
        );
        const voiced = invertVoicing(
          tones,
          (absoluteBar + hitIndex) % Math.min(3, tones.length),
        );
        const hitBeat = stepToBeat(hit.step, swing);
        for (let voiceIndex = 0; voiceIndex < voiced.length; voiceIndex++) {
          chords.push({
            pitch: voiced[voiceIndex]!,
            startBeat: barStart + hitBeat,
            durationBeats: barSafeDuration(hitBeat, Math.min(3.85, hit.lengthSteps * 0.25)),
            velocity: withHumanizedVelocity(
              hit.velocity - voiceIndex * 0.012,
              energy,
              rng,
              2,
            ),
          });
        }
      }

      // Lead/motif: scale-locked cells with a small phrase-end development.
      const phraseLength = profile.melody.phraseBars;
      const isPhraseEnd = (absoluteBar + 1) % phraseLength === 0 || isLastBarOfSection;
      const melodyBase = midiAtOctave(keyPitchClass, profile.melody.octave);
      for (let cellIndex = 0; cellIndex < profile.melody.cells.length; cellIndex++) {
        const cell = profile.melody.cells[cellIndex]!;
        if (energy + 0.001 < cell.minEnergy) continue;
        let degree = cell.degree;
        if (isPhraseEnd && cellIndex === profile.melody.cells.length - 1) {
          degree = Math.max(0, degree + 1);
        }
        const pitch = melodyBase + degreeSemitones(scaleIntervals, degree);
        const cellBeat = stepToBeat(cell.step, swing);
        melody.push({
          pitch,
          startBeat: barStart + cellBeat,
          durationBeats: barSafeDuration(cellBeat, Math.min(3.8, cell.lengthSteps * 0.25)),
          velocity: withHumanizedVelocity(cell.velocity, energy, rng, 3),
          pan: cellIndex % 2 === 0 ? -0.08 : 0.08,
        });
      }
    }
  }

  const cloneEffects = (effects: StyleProfile['mix']['drums']['effects']) =>
    structuredClone(effects);

  const stems = [
    createStem('drums', profile.mix.drums.fileName, drums, plan.bpm, 'full_arrangement', {
      name: profile.mix.drums.trackName,
      volume: profile.mix.drums.volume,
      drumKit: structuredClone(profile.sounds.drums),
      effects: cloneEffects(profile.mix.drums.effects),
    }),
    createStem('bass', profile.mix.bass.fileName, bass, plan.bpm, 'full_arrangement', {
      name: profile.mix.bass.trackName,
      volume: profile.mix.bass.volume,
      synthPatch: structuredClone(profile.sounds.bass),
      effects: cloneEffects(profile.mix.bass.effects),
    }),
    createStem('chords', profile.mix.chords.fileName, chords, plan.bpm, 'full_arrangement', {
      name: profile.mix.chords.trackName,
      volume: profile.mix.chords.volume,
      synthPatch: structuredClone(profile.sounds.chords),
      effects: cloneEffects(profile.mix.chords.effects),
    }),
    createStem('melody', profile.mix.melody.fileName, melody, plan.bpm, 'full_arrangement', {
      name: profile.mix.melody.trackName,
      volume: profile.mix.melody.volume,
      synthPatch: structuredClone(profile.sounds.melody),
      effects: cloneEffects(profile.mix.melody.effects),
    }),
  ];

  const referenceTracks: StyleReferenceTrack[] = [
    { role: 'drums', notes: drums },
    { role: 'bass', notes: bass },
    { role: 'chords', notes: chords },
    { role: 'melody', notes: melody },
  ];
  const evidence = buildStyleEvidence({
    profileId: profile.id,
    profileVersion: profile.version,
    label: profile.label,
    tracks: referenceTracks,
    musicalKeyPitchClass: keyPitchClass,
    scaleIntervals,
    totalBars,
  });

  return {
    stems,
    evidence,
    profile: {
      id: profile.id,
      version: profile.version,
      label: profile.label,
    },
    totalBars,
  };
}
