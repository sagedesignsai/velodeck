import { describe, expect, it } from 'vitest';
import {
  StudioCommandResultSchema,
  StudioCommandSchema,
  StudioCommandToolInputSchema,
  StudioAudioReviewInputSchema,
  StudioAudioReviewResultSchema,
  StudioNotesInspectionResultSchema,
  StudioNotesInspectionSchema,
  StudioSnapshotSchema,
  describeStudioCommand,
  isStudioDeliveryAction,
  studioCommandRequiresApproval,
} from './studio-agent';
import { createDefaultSendBuses } from './studio-session';

const samplerPatch = {
  patchName: 'Layered Keys',
  engine: 'sampler' as const,
  sampleId: 'salamander-c4',
  filter: { type: 'lowpass' as const, cutoffHz: 12000, resonance: 0.5 },
  envelope: { attackMs: 5, decayMs: 500, sustain: 0.7, releaseMs: 200 },
  zones: [
    {
      id: 'zone-1',
      sampleId: 'salamander-c4',
      rootNote: 60,
      keyTrack: true,
      keyRange: { low: 36, high: 84 },
      velocityRange: { low: 1, high: 127 },
      gain: 0.9,
      pan: 0.15,
      tuneSemitones: 0,
      startSec: 0.05,
      loop: { enabled: true, startSec: 0.2, endSec: 0.8, crossfadeMs: 40 },
    },
  ],
};

const sendBus = {
  enabled: true,
  level: 0.9,
  pan: 0.1,
  effect: {
    type: 'compressor' as const,
    enabled: true,
    thresholdDb: -20,
    ratio: 4,
    attackMs: 10,
    releaseMs: 180,
    makeupDb: 2,
    mix: 1,
  },
};

const synthPatch = {
  patchName: 'Warm Bass',
  oscillators: [{ type: 'sawtooth' }],
  filter: { type: 'lowpass', cutoffHz: 2400, resonance: 1.2 },
  envelope: { attackMs: 10, decayMs: 250, sustain: 0.6, releaseMs: 220 },
  fx: [],
  macros: { cutoff: 0.65, punch: 0.5, decay: 0.5, drive: 0.2, space: 0.25 },
};

const drumPad = {
  midiNote: 36,
  label: 'Kick',
  voice: 'kick',
  decayMs: 180,
  tone: 0.5,
};

const snapshot = {
  project: {
    id: 'proj-1',
    title: 'Sandbox',
    bpm: 113,
    musicalKey: 'A',
    scale: 'minor',
    loopBars: 4,
    isPlaying: false,
    currentBeat: 0,
    isDirty: false,
    isSandbox: true,
    canUndo: true,
    canRedo: false,
    checkpoints: [{ id: 'cp-1', label: 'Before Agent edit · Bars 1–2' }],
    selectedTrackId: 'trk-1',
    selectedClipId: 'clip-1',
  },
  tracks: [
    {
      id: 'trk-1',
      name: 'Drums',
      role: 'drums',
      volume: 0.8,
      muted: false,
      solo: false,
      noteCount: 12,
      noteStats: {
        noteCount: 12,
        pitchMin: 36,
        pitchMax: 42,
        meanVelocity: 101,
      },
      bars: 4,
      effects: [
        { type: 'filter', enabled: true, mode: 'lowpass', cutoffHz: 12000, resonance: 0.8, mix: 1 },
      ],
      drumKit: { kitName: 'Amapiano Kit', pads: [drumPad], macros: { cutoff: 0.75, punch: 0.7, decay: 0.45, drive: 0.25, space: 0.15 } },
      macros: { cutoff: 0.75 },
      clips: [{ id: 'clip-1', startBeat: 0, lengthBeats: 16, noteCount: 12 }],
    },
  ],
  selectionDetail: {
    trackId: 'trk-1',
    clipId: 'clip-1',
    notes: [{ pitch: 36, startBeat: 0, durationBeats: 0.5, velocity: 110 }],
    clipLocalBeats: true,
    drumPads: [drumPad],
  },
};

describe('StudioSnapshotSchema', () => {
  it('accepts a bounded snapshot with selection detail', () => {
    const parsed = StudioSnapshotSchema.safeParse(snapshot);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.selectionDetail?.notes).toHaveLength(1);
      expect(parsed.data.tracks[0]!.clips[0]!.noteCount).toBe(12);
    }
  });

  it('rejects out-of-range project settings', () => {
    const parsed = StudioSnapshotSchema.safeParse({
      ...snapshot,
      project: { ...snapshot.project, bpm: 999 },
    });
    expect(parsed.success).toBe(false);
  });

  it('accepts v3 routing, drum packs, custom patches and sends in snapshots', () => {
    const parsed = StudioSnapshotSchema.safeParse({
      ...snapshot,
      tracks: [
        {
          ...snapshot.tracks[0],
          sends: { a: 0.25, b: 0.1 },
          effects: [
            ...snapshot.tracks[0]!.effects,
            {
              type: 'compressor',
              enabled: true,
              thresholdDb: -18,
              ratio: 4,
              attackMs: 10,
              releaseMs: 180,
              makeupDb: 0,
              mix: 1,
            },
          ],
        },
      ],
      sendBuses: { ...createDefaultSendBuses(), a: sendBus },
      customPatches: [
        { id: 'custom-1', name: 'My Kit', engineId: 'drums_percussion', role: 'drums' },
      ],
      drumPacks: [
        {
          id: 'drums-trap-kit',
          packId: 'trap',
          packName: 'Trap',
          name: 'Trap 808 Kit',
          description: '808 kit',
        },
      ],
    });
    expect(parsed.success).toBe(true);
  });
});

describe('StudioCommandSchema', () => {
  it('wraps command unions in an object for model tool parameters', () => {
    expect(
      StudioCommandToolInputSchema.parse({
        command: { action: 'add_track', role: 'drums' },
      }),
    ).toEqual({ command: { action: 'add_track', role: 'drums' } });
  });

  it('accepts representative commands from every capability group', () => {
    const commands = [
      { action: 'add_track', role: 'bass' },
      { action: 'set_track_volume', trackId: 'trk-1', volume: 0.5 },
      { action: 'set_track_macro', trackId: 'trk-1', macro: 'cutoff', value: 0.4 },
      { action: 'set_synth_patch', trackId: 'trk-2', expectedPatch: synthPatch, synthPatch },
      {
        action: 'move_track_effect',
        trackId: 'trk-1',
        fromIndex: 0,
        toIndex: 1,
        expectedEffect: snapshot.tracks[0]!.effects[0],
      },
      {
        action: 'set_drum_pad',
        trackId: 'trk-1',
        padIndex: 0,
        expectedMidiNote: 36,
        decayMs: 220,
      },
      {
        action: 'set_drum_pad',
        trackId: 'trk-1',
        padIndex: 0,
        expectedMidiNote: 36,
        label: '808 Kick',
        source: {
          kind: 'sample',
          sampleId: 'drum-kick-amapiano',
          tuneSemitones: -2,
          decayMs: 320,
          tone: 0.5,
        },
        level: 1.1,
        pan: 0.1,
        mute: false,
        solo: false,
        sendA: 0.2,
        sendB: 0.1,
      },
      {
        action: 'set_sampler_patch',
        trackId: 'trk-2',
        expectedPatch: samplerPatch,
        samplerPatch,
      },
      {
        action: 'update_sampler_zone',
        trackId: 'trk-2',
        zoneIndex: 0,
        expectedZoneId: 'zone-1',
        zone: samplerPatch.zones[0],
      },
      {
        action: 'set_drum_pack',
        trackId: 'trk-1',
        packId: 'drums-trap-kit',
        expectedPresetId: 'drums-trap-kit',
      },
      {
        action: 'update_drum_bus',
        trackId: 'trk-1',
        expectedBus: {
          drive: 0.2,
          tone: 0.75,
          glue: 0.2,
          room: 0.12,
          level: 0.9,
          sendA: 0.1,
          sendB: 0.06,
        },
        bus: {
          drive: 0.4,
          tone: 0.65,
          glue: 0.35,
          room: 0.18,
          level: 0.95,
          sendA: 0.2,
          sendB: 0.15,
        },
      },
      {
        action: 'set_track_send',
        trackId: 'trk-1',
        bus: 'a',
        level: 0.3,
      },
      {
        action: 'update_send_bus',
        busId: 'a',
        expectedBus: createDefaultSendBuses().a,
        sendBus,
      },
      { action: 'save_custom_patch', trackId: 'trk-1' },
      {
        action: 'delete_custom_patch',
        patchId: 'custom-1',
        expectedName: 'My Kit',
      },
      {
        action: 'add_track_effect',
        trackId: 'trk-1',
        effectType: 'compressor',
      },
      {
        action: 'add_track_effect',
        trackId: 'trk-1',
        effectType: 'saturation',
      },
      {
        action: 'add_track_effect',
        trackId: 'trk-1',
        effectType: 'eq',
      },
      {
        action: 'add_track_effect',
        trackId: 'trk-1',
        effectType: 'phaser',
      },
      { action: 'select_target', trackId: 'trk-1', clipId: 'clip-1' },
      {
        action: 'edit_clip_notes',
        trackId: 'trk-1',
        clipId: 'clip-1',
        notes: [{ pitch: 38, startBeat: 1, durationBeats: 0.25, velocity: 100 }],
        expectedNoteCount: 12,
      },
      {
        action: 'edit_bar_range',
        trackId: 'trk-1',
        barStart: 1,
        barEnd: 2,
        notes: [{ pitch: 36, startBeat: 0, durationBeats: 1, velocity: 110 }],
      },
      { action: 'set_project_settings', bpm: 120, musicalKey: 'D', scale: 'dorian', loopBars: 8, title: 'New title' },
      { action: 'control_transport', transport: 'seek', seekBeat: 4 },
      { action: 'save_project' },
      { action: 'export_stem', trackId: 'trk-1', format: 'wav' },
      { action: 'export_stem', trackId: 'trk-1', format: 'midi', exportProfile: 'garageband' },
      { action: 'delete_track', trackId: 'trk-1', expectedName: 'Drums' },
      { action: 'delete_clip', trackId: 'trk-1', clipId: 'clip-1', expectedStartBeat: 0, expectedLengthBeats: 16 },
      { action: 'restore_checkpoint', checkpointId: 'cp-1', expectedLabel: 'Before Agent edit · Bars 1–2' },
      { action: 'undo_last_edit' },
      { action: 'redo_last_edit' },
    ];
    for (const command of commands) {
      expect(StudioCommandSchema.safeParse(command).success).toBe(true);
    }
  });

  it('rejects invalid values and missing expected targets', () => {
    expect(
      StudioCommandSchema.safeParse({ action: 'set_track_volume', trackId: 'trk-1', volume: 1.5 })
        .success,
    ).toBe(false);
    expect(
      StudioCommandSchema.safeParse({ action: 'delete_track', trackId: 'trk-1' }).success,
    ).toBe(false);
    expect(
      StudioCommandSchema.safeParse({ action: 'export_stem', trackId: 'trk-1', format: 'aiff' })
        .success,
    ).toBe(false);
    expect(
      StudioCommandSchema.safeParse({ action: 'control_transport', transport: 'seek' }).success,
    ).toBe(false);
    expect(
      StudioCommandSchema.safeParse({ action: 'control_transport', transport: 'play', seekBeat: 2 })
        .success,
    ).toBe(false);
    expect(StudioCommandSchema.safeParse({ action: 'set_project_settings' }).success).toBe(
      false,
    );
    expect(
      StudioCommandSchema.safeParse({ action: 'set_drum_pad', trackId: 'trk-1', padIndex: 0 })
        .success,
    ).toBe(false);
    expect(
      StudioCommandSchema.safeParse({
        action: 'add_track_effect',
        trackId: 'trk-1',
        effectType: 'bitcrusher',
      }).success,
    ).toBe(false);
    expect(
      StudioCommandSchema.safeParse({
        action: 'set_sampler_patch',
        trackId: 'trk-2',
        expectedPatch: samplerPatch,
      }).success,
    ).toBe(false);
  });

  it('keeps bar-range edits inside the requested bars', () => {
    const valid = StudioCommandSchema.safeParse({
      action: 'edit_bar_range',
      trackId: 'trk-1',
      barStart: 1,
      barEnd: 1,
      notes: [{ pitch: 36, startBeat: 3.5, durationBeats: 0.5, velocity: 110 }],
    });
    expect(valid.success).toBe(true);

    const invalid = StudioCommandSchema.safeParse({
      action: 'edit_bar_range',
      trackId: 'trk-1',
      barStart: 1,
      barEnd: 1,
      notes: [{ pitch: 36, startBeat: 4, durationBeats: 0.5, velocity: 110 }],
    });
    expect(invalid.success).toBe(false);
  });
});

describe('StudioAudioReview schemas', () => {
  const pitchClassCounts = Array.from({ length: 12 }, (_, pitchClass) => ({
    pitchClass,
    count: pitchClass === 5 ? 4 : 0,
  }));
  const reviewSettings = {
    bpm: 86,
    musicalKey: 'F',
    scale: 'minor',
  };

  it('accepts bounded review windows and verified review results', () => {
    expect(StudioAudioReviewInputSchema.parse({ startBar: 9, bars: 8 })).toEqual({
      startBar: 9,
      bars: 8,
    });
    expect(
      StudioAudioReviewResultSchema.parse({
        success: true,
        startBar: 9,
        bars: 8,
        review: 'The kick is clear, while the bass masks the downbeat slightly.',
        settings: reviewSettings,
        pitchProfile: {
          pitchClassCounts,
          pitchedNoteCount: 4,
          inScaleNoteCount: 4,
          inScalePercent: 100,
        },
        metrics: { peakDb: -1.5, rmsDb: -14.2, clippedPercent: 0 },
      }).success,
    ).toBe(true);
  });

  it('rejects unbounded or invalid review data', () => {
    expect(StudioAudioReviewInputSchema.safeParse({ startBar: 1, bars: 9 }).success).toBe(false);
    expect(
      StudioAudioReviewResultSchema.safeParse({
        success: true,
        startBar: 1,
        bars: 4,
        review: 'x'.repeat(2_501),
        settings: reviewSettings,
        pitchProfile: {
          pitchClassCounts,
          pitchedNoteCount: 4,
          inScaleNoteCount: 4,
          inScalePercent: 100,
        },
        metrics: { peakDb: -1, rmsDb: -8, clippedPercent: 0 },
      }).success,
    ).toBe(false);
  });
});

describe('StudioCommandResultSchema', () => {
  it('accepts applied, blocked, and failed results', () => {
    expect(
      StudioCommandResultSchema.safeParse({
        success: true,
        action: 'edit_clip_notes',
        summary: 'Replaced notes.',
        projectDirty: true,
        noteCount: 8,
      }).success,
    ).toBe(true);
    expect(
      StudioCommandResultSchema.safeParse({
        success: false,
        action: 'delete_track',
        code: 'approval_required',
        message: 'Needs approval.',
      }).success,
    ).toBe(true);
    expect(
      StudioCommandResultSchema.safeParse({
        success: false,
        action: 'unknown',
        code: 'approval_denied',
        message: 'Declined.',
      }).success,
    ).toBe(true);
    expect(
      StudioCommandResultSchema.safeParse({
        success: false,
        action: 'delete_track',
        code: 'not_a_code',
        message: 'Nope.',
      }).success,
    ).toBe(false);
  });

  it('classifies approval and delivery actions', () => {
    expect(studioCommandRequiresApproval({ action: 'delete_track' })).toBe(true);
    expect(studioCommandRequiresApproval({ action: 'delete_clip' })).toBe(true);
    expect(studioCommandRequiresApproval({ action: 'restore_checkpoint' })).toBe(true);
    expect(studioCommandRequiresApproval({ action: 'delete_custom_patch' })).toBe(true);
    expect(studioCommandRequiresApproval({ action: 'set_track_volume' })).toBe(false);
    expect(studioCommandRequiresApproval({ action: 'set_track_send' })).toBe(false);
    expect(studioCommandRequiresApproval({ action: 'save_custom_patch' })).toBe(false);
    expect(
      studioCommandRequiresApproval({
        action: 'set_project_settings',
        bpm: 120,
      }),
    ).toBe(false);
    expect(
      studioCommandRequiresApproval({
        action: 'set_project_settings',
        bpm: 120,
        musicalKey: 'D',
      }),
    ).toBe(true);
    expect(
      studioCommandRequiresApproval({
        action: 'edit_bar_range',
        barStart: 1,
        barEnd: 8,
        notes: [],
      }),
    ).toBe(true);
    expect(isStudioDeliveryAction({ action: 'save_project' })).toBe(true);
    expect(isStudioDeliveryAction({ action: 'export_stem' })).toBe(true);
    expect(isStudioDeliveryAction({ action: 'add_track' })).toBe(false);
  });

  it('describes commands for the approval card', () => {
    expect(
      describeStudioCommand({ action: 'delete_track', trackId: 't', expectedName: 'Drums' }),
    ).toBe('Delete track "Drums"');
    expect(
      describeStudioCommand({ action: 'control_transport', transport: 'play' }),
    ).toBe('Start playback');
    expect(
      describeStudioCommand({ action: 'export_stem', trackId: 't', format: 'wav' }),
    ).toBe('Export a WAV stem');
    expect(
      describeStudioCommand({
        action: 'restore_checkpoint',
        checkpointId: 'cp',
        expectedLabel: 'Before edit',
      }),
    ).toBe('Restore the "Before edit" checkpoint');
    expect(describeStudioCommand({ action: 'undo_last_edit' })).toBe(
      'Undo the last Studio edit',
    );
    expect(
      describeStudioCommand({
        action: 'set_track_send',
        trackId: 't',
        bus: 'b',
        level: 0.4,
      }),
    ).toBe('Set send B to 40%');
    expect(
      describeStudioCommand({
        action: 'update_send_bus',
        busId: 'a',
        expectedBus: sendBus,
        sendBus,
      }),
    ).toBe('Update return bus A');
    expect(
      describeStudioCommand({
        action: 'delete_custom_patch',
        patchId: 'custom-1',
        expectedName: 'My Kit',
      }),
    ).toBe('Delete custom patch "My Kit"');
    expect(
      describeStudioCommand({
        action: 'add_track_effect',
        trackId: 't',
        effectType: 'compressor',
      }),
    ).toBe('Add a compressor effect');
  });
});

describe('StudioNotesInspectionSchema', () => {
  it('accepts clip-targeted and bar-window requests', () => {
    expect(
      StudioNotesInspectionSchema.safeParse({ trackId: 'trk-1', clipId: 'clip-1' })
        .success,
    ).toBe(true);
    expect(
      StudioNotesInspectionSchema.safeParse({
        trackId: 'trk-1',
        barStart: 1,
        barEnd: 4,
      }).success,
    ).toBe(true);
  });

  it('rejects half-open bar windows and reversed ranges', () => {
    expect(
      StudioNotesInspectionSchema.safeParse({ trackId: 'trk-1', barStart: 1 }).success,
    ).toBe(false);
    expect(
      StudioNotesInspectionSchema.safeParse({
        trackId: 'trk-1',
        barStart: 4,
        barEnd: 2,
      }).success,
    ).toBe(false);
  });
});

describe('StudioNotesInspectionResultSchema', () => {
  it('accepts a bounded successful inspection and contract failures', () => {
    expect(
      StudioNotesInspectionResultSchema.safeParse({
        success: true,
        trackId: 'trk-1',
        trackName: 'Drums',
        clipId: 'clip-1',
        clipLocalBeats: true,
        notes: [{ pitch: 36, startBeat: 0, durationBeats: 0.5, velocity: 110 }],
        noteCount: 1,
        truncated: false,
        noteStats: {
          noteCount: 1,
          pitchMin: 36,
          pitchMax: 36,
          meanVelocity: 110,
        },
        summary: 'Drums clip pattern: 1 notes.',
      }).success,
    ).toBe(true);
    expect(
      StudioNotesInspectionResultSchema.safeParse({
        success: false,
        code: 'target_not_found',
        message: 'That track is no longer in the Studio.',
      }).success,
    ).toBe(true);
  });

  it('rejects inspection results outside the contract', () => {
    expect(
      StudioNotesInspectionResultSchema.safeParse({
        success: false,
        code: 'execution_failed',
        message: 'Not an inspection failure code.',
      }).success,
    ).toBe(false);
    expect(
      StudioNotesInspectionResultSchema.safeParse({
        success: true,
        trackId: 'trk-1',
        trackName: 'Drums',
        clipId: null,
        clipLocalBeats: false,
        notes: [],
        noteCount: 0,
        truncated: false,
        summary: 'x'.repeat(301),
      }).success,
    ).toBe(false);
  });
});
