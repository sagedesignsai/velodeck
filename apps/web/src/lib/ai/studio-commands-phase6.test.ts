import { beforeEach, describe, expect, it } from 'vitest';
import type {
  DrumKitPatch,
  SandboxTrackPreset,
  SynthPatch,
  TrackEffect,
} from '@velodeck/shared';
import {
  SOUND_ENGINE_PRESETS,
  createDefaultSendBuses,
  getDrumPackPreset,
  normalizeDrumKitPatch,
  normalizeSamplerPatch,
  normalizeSynthPatch,
  resolveTrackSound,
  SamplerPatchSchema,
} from '@velodeck/shared';
import { useStudioStore } from '@/stores/use-studio-store';
import { createStudioSnapshot, executeStudioCommand } from './studio-commands';

const DRUMS_ID = 'p6-drums';
const BASS_ID = 'p6-bass';
const KEYS_ID = 'p6-keys';

const synthPatch: SynthPatch = normalizeSynthPatch({
  patchName: 'Warm Bass',
  engine: 'fm_subtractive',
  oscillators: [{ type: 'sawtooth', detuneCents: 0, octaveOffset: 0, gain: 0.8 }],
  filter: { type: 'lowpass', cutoffHz: 2400, resonance: 1.2 },
  envelope: { attackMs: 10, decayMs: 250, sustain: 0.6, releaseMs: 220 },
  fx: [],
  macros: { cutoff: 0.65, punch: 0.5, decay: 0.5, drive: 0.2, space: 0.25 },
});

const drumKit: DrumKitPatch = normalizeDrumKitPatch({
  kitName: 'Amapiano Kit',
  pads: [
    { midiNote: 36, label: 'Kick', voice: 'kick', pitchHz: 60, decayMs: 180, tone: 0.4 },
    { midiNote: 38, label: 'Snare', voice: 'snare', decayMs: 200, tone: 0.5 },
  ],
  macros: { cutoff: 0.75, punch: 0.7, decay: 0.45, drive: 0.25, space: 0.15 },
});

const samplerPatch = normalizeSamplerPatch(
  SamplerPatchSchema.parse({
    patchName: 'Stage Keys',
    engine: 'sampler',
    sampleId: 'salamander-c4',
    filter: { type: 'lowpass', cutoffHz: 10000, resonance: 0.5 },
    envelope: { attackMs: 4, decayMs: 600, sustain: 0.7, releaseMs: 250 },
    zones: [
      {
        id: 'zone-main',
        sampleId: 'salamander-c4',
        rootNote: 60,
        keyTrack: true,
        keyRange: { low: 0, high: 127 },
        velocityRange: { low: 1, high: 127 },
        gain: 1,
        pan: 0,
        tuneSemitones: 0,
        startSec: 0,
      },
    ],
  }),
);

function trackById(trackId: string): SandboxTrackPreset {
  const track = useStudioStore
    .getState()
    .tracks.find((item) => item.id === trackId);
  if (!track) throw new Error(`track ${trackId} missing`);
  return track;
}

beforeEach(() => {
  const tracks: SandboxTrackPreset[] = [
    {
      id: DRUMS_ID,
      name: 'Drums',
      role: 'drums',
      fileName: 'drums.mid',
      bars: 4,
      volume: 0.85,
      muted: false,
      solo: false,
      notes: [{ pitch: 36, startBeat: 0, durationBeats: 0.5, velocity: 110 }],
      drumKit,
      effects: [],
    },
    {
      id: BASS_ID,
      name: 'Bass',
      role: 'bass',
      fileName: 'bass.mid',
      bars: 4,
      volume: 0.75,
      muted: false,
      solo: false,
      notes: [{ pitch: 40, startBeat: 0, durationBeats: 0.75, velocity: 112 }],
      synthPatch,
      sends: { a: 0.1, b: 0.05 },
      effects: [],
    },
    {
      id: KEYS_ID,
      name: 'Keys',
      role: 'chords',
      fileName: 'keys.mid',
      bars: 4,
      volume: 0.7,
      muted: false,
      solo: false,
      notes: [],
      samplerPatch,
      effects: [],
    },
  ];
  useStudioStore.getState().hydrateProject({
    projectId: 'proj-phase-6',
    title: 'Phase 6 Session',
    bpm: 120,
    loopBars: 4,
    musicalKey: 'C',
    scale: 'minor',
    tracks,
    sendBuses: createDefaultSendBuses(),
    isSandbox: true,
  });
});

describe('phase 6 routing, sound and custom patch commands', () => {
  it('sets track sends and updates return buses with expected-state guards', () => {
    const send = executeStudioCommand({
      action: 'set_track_send',
      trackId: BASS_ID,
      bus: 'a',
      level: 0.35,
    });
    expect(send.success).toBe(true);
    expect(trackById(BASS_ID).sends).toEqual({ a: 0.35, b: 0.05 });

    const currentBus = useStudioStore.getState().sendBuses.a;
    const stale = executeStudioCommand({
      action: 'update_send_bus',
      busId: 'a',
      expectedBus: { ...currentBus, level: 0.1 },
      sendBus: currentBus,
    });
    expect(stale).toMatchObject({ success: false, code: 'invalid_state' });

    const nextBus = {
      enabled: true,
      level: 0.65,
      pan: -0.15,
      effect: {
        type: 'compressor' as const,
        enabled: true,
        thresholdDb: -20,
        ratio: 3.5,
        attackMs: 15,
        releaseMs: 220,
        makeupDb: 1.5,
        mix: 1,
      },
    };
    const updated = executeStudioCommand({
      action: 'update_send_bus',
      busId: 'a',
      expectedBus: currentBus,
      sendBus: nextBus,
    });
    expect(updated.success).toBe(true);
    expect(useStudioStore.getState().sendBuses.a).toMatchObject({
      level: 0.65,
      pan: -0.15,
      effect: { type: 'compressor', thresholdDb: -20 },
    });
    const snapshot = createStudioSnapshot(useStudioStore.getState());
    expect(snapshot.sendBuses?.a.effect.type).toBe('compressor');
    expect(snapshot.tracks.find((track) => track.id === BASS_ID)?.sends).toEqual({
      a: 0.35,
      b: 0.05,
    });
  });

  it('loads drum packs and edits hybrid pads, mixer sends and kit bus', () => {
    const beforePresetId = resolveTrackSound(trackById(DRUMS_ID)).presetId;
    const stalePack = executeStudioCommand({
      action: 'set_drum_pack',
      trackId: DRUMS_ID,
      packId: 'amapiano',
      expectedPresetId: 'wrong-preset',
    });
    expect(stalePack).toMatchObject({ success: false, code: 'invalid_state' });

    const pack = getDrumPackPreset('amapiano')!;
    const loaded = executeStudioCommand({
      action: 'set_drum_pack',
      trackId: DRUMS_ID,
      packId: 'amapiano',
      expectedPresetId: beforePresetId,
    });
    expect(loaded.success).toBe(true);
    expect(trackById(DRUMS_ID).drumKit?.presetId).toBe(pack.id);

    const currentBus = trackById(DRUMS_ID).drumKit!.bus;
    const nextBus = {
      ...currentBus,
      drive: 0.4,
      room: 0.22,
      sendA: 0.25,
    };
    const busUpdate = executeStudioCommand({
      action: 'update_drum_bus',
      trackId: DRUMS_ID,
      expectedBus: currentBus,
      bus: nextBus,
    });
    expect(busUpdate.success).toBe(true);
    expect(trackById(DRUMS_ID).drumKit?.bus).toMatchObject({
      drive: 0.4,
      room: 0.22,
      sendA: 0.25,
    });

    const pad = trackById(DRUMS_ID).drumKit!.pads[0]!;
    const padUpdate = executeStudioCommand({
      action: 'set_drum_pad',
      trackId: DRUMS_ID,
      padIndex: 0,
      expectedMidiNote: pad.midiNote,
      label: '808 Kick',
      source: {
        kind: 'sample',
        sampleId: 'drum-kick-amapiano',
        tuneSemitones: -2,
        decayMs: 320,
        tone: 0.6,
      },
      level: 1.15,
      pan: -0.1,
      mute: false,
      solo: false,
      sendA: 0.3,
      sendB: 0.12,
    });
    expect(padUpdate.success).toBe(true);
    expect(trackById(DRUMS_ID).drumKit!.pads[0]).toMatchObject({
      label: '808 Kick',
      level: 1.15,
      pan: -0.1,
      sendA: 0.3,
      sendB: 0.12,
      source: {
        kind: 'sample',
        sampleId: 'drum-kick-amapiano',
        tuneSemitones: -2,
      },
    });

    const pitchOnSample = executeStudioCommand({
      action: 'set_drum_pad',
      trackId: DRUMS_ID,
      padIndex: 0,
      expectedMidiNote: pad.midiNote,
      pitchHz: 70,
    });
    expect(pitchOnSample).toMatchObject({ success: false, code: 'invalid_state' });

    const synthPadIndex = trackById(DRUMS_ID).drumKit!.pads.findIndex(
      (item) => item.source.kind === 'synth',
    );
    expect(synthPadIndex).toBeGreaterThanOrEqual(0);
    const synthPad = trackById(DRUMS_ID).drumKit!.pads[synthPadIndex]!;
    const legacyPad = executeStudioCommand({
      action: 'set_drum_pad',
      trackId: DRUMS_ID,
      padIndex: synthPadIndex,
      expectedMidiNote: synthPad.midiNote,
      pitchHz: 66,
      decayMs: 410,
      tone: 0.33,
    });
    expect(legacyPad.success).toBe(true);
    expect(trackById(DRUMS_ID).drumKit!.pads[synthPadIndex]!.source).toMatchObject({
      kind: 'synth',
      pitchHz: 66,
      decayMs: 410,
      tone: 0.33,
    });
  });

  it('replaces sampler patches and updates individual zones with loop crossfade', () => {
    const expectedZone = samplerPatch.zones![0]!;
    const staleZone = executeStudioCommand({
      action: 'update_sampler_zone',
      trackId: KEYS_ID,
      zoneIndex: 0,
      expectedZoneId: 'wrong-zone',
      zone: expectedZone,
    });
    expect(staleZone).toMatchObject({ success: false, code: 'invalid_state' });

    const nextZone = {
      ...expectedZone,
      pan: -0.3,
      keyRange: { low: 24, high: 96 },
      loop: { enabled: true, startSec: 0.2, endSec: 1.2, crossfadeMs: 60 },
    };
    const zoneUpdate = executeStudioCommand({
      action: 'update_sampler_zone',
      trackId: KEYS_ID,
      zoneIndex: 0,
      expectedZoneId: expectedZone.id,
      zone: nextZone,
    });
    expect(zoneUpdate.success).toBe(true);
    expect(trackById(KEYS_ID).samplerPatch?.zones?.[0]).toMatchObject({
      pan: -0.3,
      keyRange: { low: 24, high: 96 },
      loop: { enabled: true, startSec: 0.2, endSec: 1.2, crossfadeMs: 60 },
    });

    const snapshotMid = createStudioSnapshot(useStudioStore.getState());
    const keysTrack = snapshotMid.tracks.find((track) => track.id === KEYS_ID)!;
    const expectedPatch = keysTrack.samplerPatch!;
    const nextPatch = {
      ...expectedPatch,
      patchName: 'Wide Stage Keys',
      envelope: { ...expectedPatch.envelope, releaseMs: 480 },
      zones: [
        ...expectedPatch.zones!,
        {
          id: 'zone-top',
          sampleId: 'salamander-c4',
          rootNote: 72,
          keyTrack: true,
          keyRange: { low: 72, high: 127 },
          velocityRange: { low: 1, high: 127 },
          gain: 0.8,
          pan: 0.25,
          tuneSemitones: 0,
          startSec: 0,
        },
      ],
    };
    const replaced = executeStudioCommand({
      action: 'set_sampler_patch',
      trackId: KEYS_ID,
      expectedPatch,
      samplerPatch: nextPatch,
    });
    expect(replaced.success).toBe(true);
    expect(trackById(KEYS_ID).samplerPatch?.patchName).toBe('Wide Stage Keys');
    expect(trackById(KEYS_ID).samplerPatch?.zones).toHaveLength(2);
    expect(trackById(KEYS_ID).samplerPatch?.envelope.releaseMs).toBe(480);
    expect(trackById(KEYS_ID).samplerPatch?.zones?.[1]?.loop).toBeUndefined();

    const onDrums = executeStudioCommand({
      action: 'set_sampler_patch',
      trackId: DRUMS_ID,
      expectedPatch: samplerPatch,
      samplerPatch,
    });
    expect(onDrums).toMatchObject({ success: false, code: 'invalid_state' });
  });

  it('saves, applies and deletes custom project patches with approval', () => {
    const saved = executeStudioCommand({
      action: 'save_custom_patch',
      trackId: BASS_ID,
    });
    expect(saved.success).toBe(true);
    if (!saved.success) return;
    const patchId = saved.createdPatchId!;
    expect(patchId).toBeTruthy();
    expect(
      useStudioStore.getState().customPatches.some((patch) => patch.id === patchId),
    ).toBe(true);
    expect(createStudioSnapshot(useStudioStore.getState()).customPatches).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: patchId, engineId: 'synth' }),
      ]),
    );

    const builtIn = SOUND_ENGINE_PRESETS.find(
      (preset) => preset.engineId === 'synth' && preset.role === 'bass',
    )!;
    const appliedBuiltIn = executeStudioCommand({
      action: 'set_sound_preset',
      trackId: BASS_ID,
      expectedPresetId: resolveTrackSound(trackById(BASS_ID)).presetId,
      engineId: 'synth',
      presetId: builtIn.id,
    });
    expect(appliedBuiltIn.success).toBe(true);
    const appliedCustom = executeStudioCommand({
      action: 'set_sound_preset',
      trackId: BASS_ID,
      expectedPresetId: resolveTrackSound(trackById(BASS_ID)).presetId,
      engineId: 'synth',
      presetId: patchId,
    });
    expect(appliedCustom.success).toBe(true);
    expect(resolveTrackSound(trackById(BASS_ID))).toMatchObject({
      presetId: patchId,
      engineId: 'synth',
      isCustom: true,
    });

    const name = useStudioStore
      .getState()
      .customPatches.find((patch) => patch.id === patchId)!.name;
    const blocked = executeStudioCommand({
      action: 'delete_custom_patch',
      patchId,
      expectedName: name,
    });
    expect(blocked).toMatchObject({ success: false, code: 'approval_required' });
    const stale = executeStudioCommand(
      {
        action: 'delete_custom_patch',
        patchId,
        expectedName: 'Wrong name',
      },
      { approvalGranted: true },
    );
    expect(stale).toMatchObject({ success: false, code: 'invalid_state' });
    const deleted = executeStudioCommand(
      {
        action: 'delete_custom_patch',
        patchId,
        expectedName: name,
      },
      { approvalGranted: true },
    );
    expect(deleted.success).toBe(true);
    expect(
      useStudioStore.getState().customPatches.some((patch) => patch.id === patchId),
    ).toBe(false);
  });

  it('adds new effect devices and preserves Synth v3 patch fields', () => {
    const added = executeStudioCommand({
      action: 'add_track_effect',
      trackId: BASS_ID,
      effectType: 'compressor',
    });
    expect(added).toMatchObject({ success: true, createdEffectIndex: 0 });
    const current = trackById(BASS_ID).effects![0]!;
    const next = { ...current, thresholdDb: -22, ratio: 5 } as TrackEffect;
    const updated = executeStudioCommand({
      action: 'update_track_effect',
      trackId: BASS_ID,
      effectIndex: 0,
      expectedEffect: current,
      effect: next,
    });
    expect(updated.success).toBe(true);
    expect(trackById(BASS_ID).effects?.[0]).toMatchObject({
      type: 'compressor',
      thresholdDb: -22,
      ratio: 5,
    });

    const snapshot = createStudioSnapshot(useStudioStore.getState());
    const currentPatch = snapshot.tracks.find((track) => track.id === BASS_ID)!
      .synthPatch!;
    const nextPatch = normalizeSynthPatch({
      ...currentPatch,
      oscillators: [
        {
          ...currentPatch.oscillators[0]!,
          mode: 'fm',
          fm: { ratio: 3, index: 4, feedback: 0.2 },
        },
      ],
      voice: { ...currentPatch.voice, mode: 'mono', glideMs: 80 },
      modMatrix: [
        {
          id: 'route-1',
          source: 'lfo1',
          destination: 'filter1Cutoff',
          amount: 0.4,
        },
      ],
    });
    const patched = executeStudioCommand({
      action: 'set_synth_patch',
      trackId: BASS_ID,
      expectedPatch: currentPatch,
      synthPatch: nextPatch,
    });
    expect(patched.success).toBe(true);
    expect(trackById(BASS_ID).synthPatch?.voice.mode).toBe('mono');
    expect(trackById(BASS_ID).synthPatch?.oscillators[0]?.mode).toBe('fm');
    expect(trackById(BASS_ID).synthPatch?.modMatrix).toHaveLength(1);
  });
});
