'use client';

import { useEffect, useMemo, useState } from 'react';
import { expandArrangementNotes } from '@velodeck/audio-engine';
import { getNoteHitOffsets, type SandboxTrackPreset } from '@velodeck/shared';
import {
  getPlaybackLengthBeats,
  subscribePlayhead,
  useStudioStore,
} from '@/stores/use-studio-store';

export type DrumPadFlashPulses = Record<number, number>;

interface PlaybackHit {
  beat: number;
  midi: number;
}

/**
 * Watches the transport playhead and emits a pulse counter per MIDI note
 * whenever a pattern/arrangement hit fires. Used to flash pads in both the
 * Shape grid and the rack pad grid during playback.
 */
export function useDrumPlaybackFlash(
  track: SandboxTrackPreset | undefined,
): DrumPadFlashPulses {
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const [pulses, setPulses] = useState<DrumPadFlashPulses>({});

  const trackId = track?.id;
  const trackNotes = track?.notes;
  const arrangementClips = track?.arrangementClips;
  const hits = useMemo<PlaybackHit[]>(() => {
    if (!trackNotes) return [];
    const expanded = expandArrangementNotes(trackNotes, arrangementClips);
    const list: PlaybackHit[] = [];
    for (const note of expanded) {
      for (const offset of getNoteHitOffsets(note)) {
        list.push({ beat: note.startBeat + offset, midi: note.pitch });
      }
    }
    return list.sort((a, b) => a.beat - b.beat);
  }, [trackNotes, arrangementClips]);

  useEffect(() => {
    setPulses({});
  }, [track?.id]);

  useEffect(() => {
    if (!isPlaying || hits.length === 0) return;
    let disposed = false;
    let lastBeat: number | null = null;

    const flashNotes = (midiNotes: Set<number>) => {
      if (midiNotes.size === 0) return;
      setPulses((current) => {
        const next = { ...current };
        for (const midi of midiNotes) {
          next[midi] = (next[midi] ?? 0) + 1;
        }
        return next;
      });
    };

    const unsubscribe = subscribePlayhead((beat) => {
      if (disposed) return;
      const state = useStudioStore.getState();
      if (!state.isPlaying) {
        lastBeat = null;
        return;
      }
      const liveTrack = trackId
        ? state.tracks.find((item) => item.id === trackId)
        : undefined;
      const anySolo = state.tracks.some((item) => item.solo);
      if (!liveTrack || liveTrack.muted || (anySolo && !liveTrack.solo)) {
        lastBeat = null;
        return;
      }
      const loopBeats = Math.max(1e-3, getPlaybackLengthBeats());
      const wrap = (value: number) =>
        ((value % loopBeats) + loopBeats) % loopBeats;
      const current = wrap(beat);
      const flashed = new Set<number>();

      if (lastBeat == null) {
        // Starting or resuming playback: catch notes sitting on the current beat.
        for (const hit of hits) {
          if (hit.beat >= loopBeats - 1e-6) continue;
          const dist = wrap(current - wrap(hit.beat));
          if (dist <= 0.1) flashed.add(hit.midi);
        }
      } else {
        const previous = wrap(lastBeat);
        let delta = current - previous;
        if (delta < 0) delta += loopBeats;
        if (delta > 0 && delta <= 0.5) {
          for (const hit of hits) {
            if (hit.beat >= loopBeats - 1e-6) continue;
            const dist = wrap(current - wrap(hit.beat));
            if (dist < delta) flashed.add(hit.midi);
          }
        } else if (delta > 0.5) {
          // Seek or large jump: only flash hits at the landing point.
          for (const hit of hits) {
            if (hit.beat >= loopBeats - 1e-6) continue;
            const dist = wrap(current - wrap(hit.beat));
            if (dist <= 0.05) flashed.add(hit.midi);
          }
        }
      }
      lastBeat = current;
      flashNotes(flashed);
    });

    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [hits, isPlaying, trackId]);

  return pulses;
}
