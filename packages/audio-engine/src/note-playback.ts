import type {
  DrumKitPatch,
  PreviewNote,
  SamplerPatch,
  SynthPatch,
  TrackRole,
} from '@velodeck/shared';
import { getNoteHitCount, getNoteHitOffsets } from '@velodeck/shared';

export { getNoteHitCount };
import { triggerSynthNote } from './compiler';
import { triggerDrumHit, type DrumHitOptions } from './drums';
import { triggerSamplerNote } from './sampler';

export interface NotePlaybackTrack {
  role: TrackRole;
  synthPatch?: SynthPatch;
  samplerPatch?: SamplerPatch;
  drumKit?: DrumKitPatch;
}

export interface PlayableNoteOptions {
  synth?: {
    glideFromPitch?: number;
    legato?: boolean;
  };
  drum?: DrumHitOptions;
}

export function createPannedDestination(
  ctx: BaseAudioContext,
  destination: AudioNode,
  pan: number | undefined,
): AudioNode {
  const clamped = Math.max(-1, Math.min(1, pan ?? 0));
  if (
    Math.abs(clamped) < 0.001 ||
    typeof ctx.createStereoPanner !== 'function'
  ) {
    return destination;
  }
  const panner = ctx.createStereoPanner();
  panner.pan.value = clamped;
  panner.connect(destination);
  return panner;
}

/**
 * Schedules a note on either a live AudioContext or an OfflineAudioContext,
 * honoring per-note pan, tune, and roll/ratchet settings.
 */
export function triggerPlayableNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  track: NotePlaybackTrack,
  note: PreviewNote,
  startTime: number,
  durationSec: number,
  secondsPerBeat = 1,
  options: PlayableNoteOptions = {},
): void {
  const offsetsBeats = getNoteHitOffsets(note);
  const spanBeats = Math.max(note.durationBeats, 1e-4);

  for (let hit = 0; hit < offsetsBeats.length; hit++) {
    const offsetBeat = offsetsBeats[hit]!;
    const nextBeat = offsetsBeats[hit + 1] ?? spanBeats;
    const hitTime = startTime + offsetBeat * secondsPerBeat;
    const hitDurationSec = Math.max(
      0.02,
      Math.min(durationSec, (nextBeat - offsetBeat) * secondsPerBeat),
    );
    const hitDestination = createPannedDestination(ctx, destination, note.pan);
    if (track.role === 'drums' && track.drumKit) {
      triggerDrumHit(
        ctx,
        hitDestination,
        note.pitch,
        note.velocity,
        hitTime,
        track.drumKit,
        note.tune ?? 0,
        options.drum,
      );
    } else if (track.samplerPatch) {
      triggerSamplerNote(
        ctx,
        hitDestination,
        track.samplerPatch,
        note.pitch,
        note.velocity,
        hitTime,
        hitDurationSec,
        note.tune ?? 0,
      );
    } else if (track.role === 'drums') {
      triggerDrumHit(
        ctx,
        hitDestination,
        note.pitch,
        note.velocity,
        hitTime,
        undefined,
        note.tune ?? 0,
        options.drum,
      );
    } else if (track.synthPatch) {
      triggerSynthNote(
        ctx,
        hitDestination,
        track.synthPatch,
        note.pitch,
        note.velocity,
        hitTime,
        hitDurationSec,
        note.tune ?? 0,
        {
          secondsPerBeat,
          timelineTime: (note.startBeat + offsetBeat) * secondsPerBeat,
          ...(options.synth ?? {}),
        },
      );
    }
  }
}
