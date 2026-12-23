'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  getArrangementClipPatternNotes,
  getNoteHitOffsets,
  type PreviewNote,
} from '@velodeck/shared';
import type { PadPatternHit } from '@velodeck/studio-stage';
import { useStudioStore } from '@/stores/use-studio-store';
import { DrumArrangementStrip } from './DrumArrangementStrip';
import { DrumNoteInspector } from './DrumNoteInspector';
import { DrumPadRack } from './DrumPadRack';
import {
  buildShapePadLayout,
  resolveSelectedDrumPadMidi,
} from './drum-pad-layout';
import type { PadPattern } from './drum-pattern';
import { TRACK_COLOR_MAP } from './track-colors';
import { useDrumPlaybackFlash } from './use-drum-playback-flash';

export function DrumPadWorkspace() {
  const tracks = useStudioStore((s) => s.tracks);
  const selectedTrackId = useStudioStore((s) => s.selectedTrackId);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const loopBars = useStudioStore((s) => s.loopBars);
  const replaceTrackNotes = useStudioStore((s) => s.replaceTrackNotes);
  const replaceArrangementClipNotes = useStudioStore(
    (s) => s.replaceArrangementClipNotes,
  );
  const auditionPad = useStudioStore((s) => s.auditionPad);
  const selectedDrumPadByTrack = useStudioStore(
    (s) => s.selectedDrumPadByTrack,
  );

  const activeTrack =
    tracks.find((track) => track.id === selectedTrackId) ?? tracks[0];
  const activeClip = activeTrack?.arrangementClips?.find(
    (clip) => clip.id === selectedClipId,
  );
  const padLayout = useMemo(
    () => buildShapePadLayout(activeTrack?.drumKit),
    [activeTrack?.drumKit],
  );
  const padMidis = useMemo(
    () => padLayout.map((pad) => pad.midi),
    [padLayout],
  );
  const selectedMidi = resolveSelectedDrumPadMidi(
    activeTrack?.drumKit,
    activeTrack ? selectedDrumPadByTrack[activeTrack.id] : undefined,
  );
  const flashPulses = useDrumPlaybackFlash(activeTrack);

  const activeNotes = useMemo<PreviewNote[]>(() => {
    if (!activeTrack) return [];
    return activeClip
      ? getArrangementClipPatternNotes(activeTrack.notes, activeClip)
      : activeTrack.notes;
  }, [activeTrack, activeClip]);

  const totalBeats = Math.max(
    1,
    activeClip ? Math.ceil(activeClip.lengthBeats / 4) : loopBars,
  ) * 4;

  const [selectedNoteIndex, setSelectedNoteIndex] = useState<number | null>(null);

  useEffect(() => {
    setSelectedNoteIndex(null);
  }, [selectedTrackId, selectedClipId]);

  useEffect(() => {
    if (
      selectedNoteIndex != null &&
      selectedNoteIndex >= activeNotes.length
    ) {
      setSelectedNoteIndex(null);
    }
  }, [activeNotes.length, selectedNoteIndex]);

  const padLabels = useMemo(() => {
    const labels: Record<number, string> = {};
    for (const pad of padLayout) {
      labels[pad.midi] = pad.label;
    }
    return labels;
  }, [padLayout]);

  const pattern = useMemo<PadPattern>(() => {
    const hitsByMidi: Record<number, PadPatternHit[]> = {};
    activeNotes.forEach((note, index) => {
      const list = (hitsByMidi[note.pitch] ??= []);
      list.push({
        beat: note.startBeat,
        durationBeats: note.durationBeats,
        velocity: note.velocity,
        repeat: note.repeat ?? 1,
        hitOffsets: getNoteHitOffsets(note),
        selected: index === selectedNoteIndex,
      });
    });
    return { totalBeats, hitsByMidi };
  }, [activeNotes, selectedNoteIndex, totalBeats]);

  if (!activeTrack) {
    return (
      <div className="flex h-full items-center justify-center bg-studio-bg text-xs text-studio-muted">
        Select a drum track to edit its pattern.
      </div>
    );
  }

  const selectedNote =
    selectedNoteIndex != null ? activeNotes[selectedNoteIndex] : undefined;

  function updateSelectedNote(patch: Partial<PreviewNote>): void {
    if (selectedNoteIndex == null || !activeTrack) return;
    const next = activeNotes.map((note, index) =>
      index === selectedNoteIndex ? { ...note, ...patch } : note,
    );
    if (activeClip) {
      replaceArrangementClipNotes(activeTrack.id, activeClip.id, next);
    } else {
      replaceTrackNotes(activeTrack.id, next);
    }
  }

  function deleteSelectedNote(): void {
    if (selectedNoteIndex == null || !activeTrack) return;
    const next = activeNotes.filter((_, index) => index !== selectedNoteIndex);
    setSelectedNoteIndex(null);
    if (activeClip) {
      replaceArrangementClipNotes(activeTrack.id, activeClip.id, next);
    } else {
      replaceTrackNotes(activeTrack.id, next);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-studio-bg">
      <DrumArrangementStrip
        notes={activeNotes}
        totalBeats={totalBeats}
        selectedIndex={selectedNoteIndex}
        accentVar={TRACK_COLOR_MAP[activeTrack.role].cssVar}
        padLabels={padLabels}
        padMidis={padMidis}
        onSelectIndex={setSelectedNoteIndex}
      />
      <div className="min-h-0 flex-1">
        {padLayout.length > 0 ? (
          <DrumPadRack
            pattern={pattern}
            pads={padLayout}
            trackId={activeTrack.id}
            selectedMidi={selectedMidi}
            flashPulses={flashPulses}
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-studio-bg px-6 text-center text-xs text-studio-muted">
            Load a drum pack in the right rack to play this track on the pad
            grid.
          </div>
        )}
      </div>
      {selectedNote && selectedNoteIndex != null && (
        <DrumNoteInspector
          note={selectedNote}
          index={selectedNoteIndex}
          totalBeats={totalBeats}
          padLabel={
            padLabels[selectedNote.pitch] ?? `MIDI ${selectedNote.pitch}`
          }
          onChange={updateSelectedNote}
          onDelete={deleteSelectedNote}
          onAudition={(pitch, velocity) =>
            auditionPad(activeTrack.id, pitch, velocity)
          }
        />
      )}
    </div>
  );
}
