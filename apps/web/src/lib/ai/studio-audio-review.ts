'use client';

import {
  encodeWavFromAudioBuffer,
  expandArrangementNotes,
  measureAudioBuffer,
  renderProjectOffline,
} from '@velodeck/audio-engine';
import {
  buildStyleEvidence,
  getScaleIntervals,
  getScalePitchClasses,
  pitchClassFromName,
  StudioAudioReviewContextSchema,
  StudioAudioReviewResultSchema,
  type StudioAudioReviewInput,
  type StudioAudioReviewResult,
  type StyleReferenceTrack,
} from '@velodeck/shared';
import { getAuthHeaders } from '@/lib/auth-client';
import {
  formatMissingSamplesError,
  preloadTrackSamples,
} from '@/lib/sampler-samples';
import { useStudioStore } from '@/stores/use-studio-store';

export async function reviewStudioAudio(
  input: StudioAudioReviewInput,
  expectedProjectId: string,
): Promise<StudioAudioReviewResult> {
  const state = useStudioStore.getState();
  if (state.projectId !== expectedProjectId || state.tracks.length === 0) {
    return {
      success: false,
      code: 'invalid_state',
      message: 'The current project has no matching arrangement to review.',
    };
  }

  try {
    const hasSolo = state.tracks.some((track) => track.solo && !track.muted);
    const audibleTracks = state.tracks.filter(
      (track) => !track.muted && (!hasSolo || track.solo),
    );
    const pitchClassCounts = Array.from({ length: 12 }, (_, pitchClass) => ({
      pitchClass,
      count: 0,
    }));
    const reviewStartBeat = (input.startBar - 1) * 4;
    const reviewEndBeat = reviewStartBeat + input.bars * 4;
    for (const track of audibleTracks) {
      if (track.role === 'drums') continue;
      for (const note of expandArrangementNotes(
        track.notes,
        track.arrangementClips,
      )) {
        if (
          note.startBeat >= reviewEndBeat ||
          note.startBeat + note.durationBeats <= reviewStartBeat
        ) {
          continue;
        }
        pitchClassCounts[note.pitch % 12]!.count++;
      }
    }
    const scalePitchClasses = getScalePitchClasses(
      pitchClassFromName(state.musicalKey),
      state.scale,
    );
    const pitchedNoteCount = pitchClassCounts.reduce(
      (total, pitchClass) => total + pitchClass.count,
      0,
    );
    const inScaleNoteCount = pitchClassCounts.reduce(
      (total, pitchClass) =>
        total + (scalePitchClasses.has(pitchClass.pitchClass) ? pitchClass.count : 0),
      0,
    );
    const activeProfile = state.activeStyleProfile;
    const styleEvidence = activeProfile
      ? buildStyleEvidence({
          profileId: activeProfile.id,
          profileVersion: activeProfile.version,
          label: activeProfile.label,
          tracks: audibleTracks.map(
            (track): StyleReferenceTrack => ({
              role: track.role,
              notes: expandArrangementNotes(track.notes, track.arrangementClips),
            }),
          ),
          musicalKeyPitchClass: pitchClassFromName(state.musicalKey),
          scaleIntervals: getScaleIntervals(state.scale),
        })
      : undefined;
    const context = StudioAudioReviewContextSchema.parse({
      bpm: state.bpm,
      musicalKey: state.musicalKey,
      scale: state.scale,
      pitchClassCounts,
      pitchedNoteCount,
      ...(styleEvidence ? { styleEvidence } : {}),
    });
    const preload = await preloadTrackSamples(audibleTracks);
    if (!preload.ok) {
      return {
        success: false,
        code: 'render_failed',
        message: formatMissingSamplesError(preload.missing),
      };
    }
    const preview = await renderProjectOffline(
      state.tracks,
      state.bpm,
      input.bars,
      state.masterVolume,
      24_000,
      input.startBar,
      state.sendBuses,
    );
    const metrics = measureAudioBuffer(preview);
    if (metrics.peakDb < -72) {
      return {
        success: false,
        code: 'silent_preview',
        message: 'The selected bars rendered nearly silent, so they could not be reviewed.',
      };
    }

    const form = new FormData();
    form.set('projectId', expectedProjectId);
    form.set('startBar', String(input.startBar));
    form.set('bars', String(input.bars));
    form.set('metrics', JSON.stringify(metrics));
    form.set('context', JSON.stringify(context));
    form.set('audio', encodeWavFromAudioBuffer(preview), 'studio-preview.wav');
    const response = await fetch('/api/ai/audio-review', {
      method: 'POST',
      headers: { ...getAuthHeaders() },
      body: form,
    });
    const result = StudioAudioReviewResultSchema.safeParse(await response.json());
    if (result.success) return result.data;
    return {
      success: false,
      code: 'review_unavailable',
      message: 'The audio review service returned an invalid response.',
    };
  } catch {
    return {
      success: false,
      code: 'render_failed',
      message: 'The Studio audio preview could not be rendered or reviewed.',
    };
  }
}
