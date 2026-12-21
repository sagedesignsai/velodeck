'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Circle } from 'lucide-react';
import {
  getScaleIntervals,
  getScaleMidiNotes,
  isRootMidiNote,
  midiNoteName,
  pitchClassFromName,
  prefersFlatsForRoot,
  snapToNearestScaleNote,
  getArrangementClipPatternNotes,
  type PreviewNote,
} from '@velodeck/shared';
import { Button } from '@velodeck/ui/components/button';
import { cn } from '@velodeck/ui/lib/utils';
import { resolveTrackScale, getCaptureTargetTrack } from '@/lib/studio-scale';
import { useStudioStore } from '@/stores/use-studio-store';
import { DrumArrangementStrip } from './DrumArrangementStrip';
import { DrumNoteInspector } from './DrumNoteInspector';
import { LiveMidiStrip } from './LiveMidiStrip';
import { TRACK_COLOR_MAP } from './track-colors';
import { useWebMidiInput } from './use-web-midi-input';

const PAD_BASE_MIDI = 48; // C3
const CHROMATIC_PAD_COUNT = 36; // C3 through B5
const QWERTY_KEYS = [
  { code: 'KeyA', label: 'A' },
  { code: 'KeyS', label: 'S' },
  { code: 'KeyD', label: 'D' },
  { code: 'KeyF', label: 'F' },
  { code: 'KeyG', label: 'G' },
  { code: 'KeyH', label: 'H' },
  { code: 'KeyJ', label: 'J' },
  { code: 'KeyK', label: 'K' },
  { code: 'KeyL', label: 'L' },
  { code: 'Semicolon', label: ';' },
  { code: 'Quote', label: "'" },
] as const;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.closest('[contenteditable="true"]') !== null
  );
}

export function InKeyPadWorkspace() {
  const tracks = useStudioStore((s) => s.tracks);
  const selectedTrackId = useStudioStore((s) => s.selectedTrackId);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const loopBars = useStudioStore((s) => s.loopBars);
  const musicalKey = useStudioStore((s) => s.musicalKey);
  const scale = useStudioStore((s) => s.scale);
  const isScaleLocked = useStudioStore((s) => s.isScaleLocked);
  const activeLiveNotes = useStudioStore((s) => s.activeLiveNotes);
  const liveNoteOn = useStudioStore((s) => s.liveNoteOn);
  const liveNoteOff = useStudioStore((s) => s.liveNoteOff);
  const replaceTrackNotes = useStudioStore((s) => s.replaceTrackNotes);
  const replaceArrangementClipNotes = useStudioStore(
    (s) => s.replaceArrangementClipNotes,
  );
  const auditionPad = useStudioStore((s) => s.auditionPad);

  const activeTrack =
    tracks.find((track) => track.id === selectedTrackId) ?? tracks[0];
  const targetTrack =
    getCaptureTargetTrack(tracks, selectedTrackId) ?? activeTrack;
  const activeClip = targetTrack?.arrangementClips?.find(
    (clip) => clip.id === selectedClipId,
  ) ?? targetTrack?.arrangementClips?.[0];
  const arrangementNotes = useMemo<PreviewNote[]>(() => {
    if (!targetTrack) return [];
    return activeClip
      ? getArrangementClipPatternNotes(targetTrack.notes, activeClip)
      : targetTrack.notes;
  }, [activeClip, targetTrack]);
  const totalBeats = Math.max(
    1,
    activeClip ? Math.ceil(activeClip.lengthBeats / 4) : loopBars,
  ) * 4;
  const [selectedNoteIndex, setSelectedNoteIndex] = useState<number | null>(null);
  const resolved = resolveTrackScale(targetTrack, musicalKey, scale);
  const rootPc = pitchClassFromName(resolved.musicalKey);
  const preferFlats = prefersFlatsForRoot(rootPc);
  const degrees = isScaleLocked ? getScaleIntervals(resolved.scale).length : 12;
  const columns = degrees;

  const visibleNotes = useMemo(() => {
    if (isScaleLocked) {
      const rootMidi = PAD_BASE_MIDI + rootPc;
      return getScaleMidiNotes(
        rootMidi,
        rootMidi + 35,
        rootPc,
        resolved.scale,
      );
    }
    return Array.from(
      { length: CHROMATIC_PAD_COUNT },
      (_, index) => PAD_BASE_MIDI + index,
    );
  }, [isScaleLocked, resolved.scale, rootPc]);

  const rows = useMemo(() => {
    const grouped: number[][] = [];
    for (let index = 0; index < visibleNotes.length; index += columns) {
      grouped.push(visibleNotes.slice(index, index + columns));
    }
    return grouped.reverse();
  }, [columns, visibleNotes]);

  const keyMap = useMemo(() => {
    const mapped: Array<{ code: string; label: string; midi: number }> = [];
    QWERTY_KEYS.forEach((key, index) => {
      const midi = visibleNotes[index];
      if (midi != null) mapped.push({ ...key, midi });
    });
    return mapped;
  }, [visibleNotes]);

  const midiToKey = useMemo(() => {
    const map = new Map<number, string>();
    for (const entry of keyMap) map.set(entry.midi, entry.label);
    return map;
  }, [keyMap]);

  const activeMidiSet = useMemo(
    () => new Set(activeLiveNotes.map((note) => note.midiNote)),
    [activeLiveNotes],
  );

  const liveNoteOnRef = useRef(liveNoteOn);
  const liveNoteOffRef = useRef(liveNoteOff);
  const keyMapRef = useRef(keyMap);
  liveNoteOnRef.current = liveNoteOn;
  liveNoteOffRef.current = liveNoteOff;
  keyMapRef.current = keyMap;

  const heldKeysRef = useRef(new Map<string, number>());
  const pointerNotesRef = useRef(new Map<number, number>());
  const externalNotesRef = useRef(new Map<number, number>());

  useEffect(() => {
    setSelectedNoteIndex(null);
  }, [targetTrack?.id, activeClip?.id]);

  useEffect(() => {
    if (selectedNoteIndex != null && selectedNoteIndex >= arrangementNotes.length) {
      setSelectedNoteIndex(null);
    }
  }, [arrangementNotes.length, selectedNoteIndex]);

  // QWERTY home-row mapping
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;
      const mapping = keyMapRef.current.find((key) => key.code === event.code);
      if (!mapping) return;
      event.preventDefault();
      if (heldKeysRef.current.has(event.code)) return;
      heldKeysRef.current.set(event.code, mapping.midi);
      liveNoteOnRef.current(mapping.midi, 112);
    }

    function handleKeyUp(event: KeyboardEvent) {
      const midi = heldKeysRef.current.get(event.code);
      if (midi == null) return;
      heldKeysRef.current.delete(event.code);
      liveNoteOffRef.current(midi);
    }

    function releaseHeldKeys() {
      for (const midi of heldKeysRef.current.values()) {
        liveNoteOffRef.current(midi);
      }
      heldKeysRef.current.clear();
    }

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', releaseHeldKeys);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', releaseHeldKeys);
      releaseHeldKeys();
    };
  }, []);

  // Pointer release & glissando safety
  useEffect(() => {
    function releasePointer(pointerId: number) {
      const midi = pointerNotesRef.current.get(pointerId);
      if (midi == null) return;
      pointerNotesRef.current.delete(pointerId);
      liveNoteOffRef.current(midi);
    }

    function handlePointerUp(event: PointerEvent) {
      releasePointer(event.pointerId);
    }

    function releaseAllPointers() {
      for (const midi of pointerNotesRef.current.values()) {
        liveNoteOffRef.current(midi);
      }
      pointerNotesRef.current.clear();
    }

    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    window.addEventListener('blur', releaseAllPointers);
    return () => {
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      window.removeEventListener('blur', releaseAllPointers);
      releaseAllPointers();
    };
  }, []);

  // Release external MIDI notes on unmount
  useEffect(() => {
    return () => {
      for (const midi of externalNotesRef.current.values()) {
        liveNoteOffRef.current(midi);
      }
      externalNotesRef.current.clear();
    };
  }, []);

  function startPointerNote(pointerId: number, midi: number, velocity = 112) {
    const current = pointerNotesRef.current.get(pointerId);
    if (current === midi) return;
    if (current != null) liveNoteOff(current);
    pointerNotesRef.current.set(pointerId, midi);
    liveNoteOn(midi, velocity);
  }

  function endPointerNote(pointerId: number, midi?: number) {
    const current = pointerNotesRef.current.get(pointerId);
    if (current == null) return;
    if (midi != null && current !== midi) return;
    pointerNotesRef.current.delete(pointerId);
    liveNoteOff(current);
  }

  function handleMidiNoteOn(rawNote: number, velocity: number) {
    const midi = isScaleLocked
      ? snapToNearestScaleNote(rawNote, rootPc, resolved.scale)
      : rawNote;
    const previous = externalNotesRef.current.get(rawNote);
    if (previous != null && previous !== midi) liveNoteOff(previous);
    externalNotesRef.current.set(rawNote, midi);
    liveNoteOn(midi, velocity);
  }

  function handleMidiNoteOff(rawNote: number) {
    const mapped = externalNotesRef.current.get(rawNote);
    externalNotesRef.current.delete(rawNote);
    const midi =
      mapped ??
      (isScaleLocked
        ? snapToNearestScaleNote(rawNote, rootPc, resolved.scale)
        : rawNote);
    liveNoteOff(midi);
  }

  const { status: midiStatus, inputCount, enableMidi, disableMidi } =
    useWebMidiInput({
      onNoteOn: handleMidiNoteOn,
      onNoteOff: handleMidiNoteOff,
    });

  function replaceArrangementNotes(notes: PreviewNote[]): void {
    if (!targetTrack) return;
    if (activeClip) {
      replaceArrangementClipNotes(targetTrack.id, activeClip.id, notes);
    } else {
      replaceTrackNotes(targetTrack.id, notes);
    }
  }

  function updateSelectedNote(patch: Partial<PreviewNote>): void {
    if (selectedNoteIndex == null) return;
    replaceArrangementNotes(
      arrangementNotes.map((note, index) =>
        index === selectedNoteIndex ? { ...note, ...patch } : note,
      ),
    );
  }

  function deleteSelectedNote(): void {
    if (selectedNoteIndex == null) return;
    replaceArrangementNotes(
      arrangementNotes.filter((_, index) => index !== selectedNoteIndex),
    );
    setSelectedNoteIndex(null);
  }

  if (!activeTrack) {
    return (
      <div className="flex h-full items-center justify-center bg-studio-bg text-xs text-studio-muted">
        Select a melodic track to play in-key pads.
      </div>
    );
  }

  const gridMinWidth = columns * 52 + (columns - 1) * 8;

  return (
    <div className="flex h-full min-h-0 flex-col bg-studio-bg">
      <div className="shrink-0 border-b border-studio-border bg-studio-bg">
        <DrumArrangementStrip
          notes={arrangementNotes}
          totalBeats={totalBeats}
          selectedIndex={selectedNoteIndex}
          accentVar={
            targetTrack
              ? TRACK_COLOR_MAP[targetTrack.role].cssVar
              : '--primary'
          }
          padLabels={Object.fromEntries(
            arrangementNotes.map((note) => [
              note.pitch,
              midiNoteName(note.pitch, preferFlats),
            ]),
          )}
          onSelectIndex={setSelectedNoteIndex}
        />
      </div>

      <LiveMidiStrip preferFlats={preferFlats} />

      <div className="min-h-0 flex-1 overflow-auto p-2 sm:p-3">
        <div className="h-full w-full" style={{ minWidth: gridMinWidth }}>
          <div
            className="grid h-full gap-2"
            style={{
              gridTemplateColumns: `repeat(${columns}, minmax(52px, 1fr))`,
              gridTemplateRows: `repeat(${rows.length}, minmax(64px, 1fr))`,
            }}
          >
            {rows.flatMap((row) =>
              row.map((midi) => {
                const isRoot = isRootMidiNote(midi, rootPc);
                const isActive = activeMidiSet.has(midi);
                const keyHint = midiToKey.get(midi);
                const label = midiNoteName(midi, preferFlats);
                return (
                  <button
                    key={midi}
                    type="button"
                    aria-label={`${label}${keyHint ? `, key ${keyHint}` : ''}${isRoot ? ', root note' : ''}`}
                    aria-pressed={isActive}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      try {
                        if (
                          event.currentTarget.hasPointerCapture?.(event.pointerId)
                        ) {
                          event.currentTarget.releasePointerCapture(
                            event.pointerId,
                          );
                        }
                      } catch {
                        // Ignore browsers that reject releasing implicit touch capture.
                      }
                      startPointerNote(event.pointerId, midi, 112);
                    }}
                    onPointerEnter={(event) => {
                      if (
                        pointerNotesRef.current.has(event.pointerId) ||
                        event.buttons > 0
                      ) {
                        startPointerNote(event.pointerId, midi, 112);
                      }
                    }}
                    onPointerLeave={(event) => {
                      if (pointerNotesRef.current.get(event.pointerId) === midi) {
                        endPointerNote(event.pointerId, midi);
                      }
                    }}
                    onPointerUp={(event) => endPointerNote(event.pointerId, midi)}
                    onPointerCancel={(event) =>
                      endPointerNote(event.pointerId, midi)
                    }
                    onKeyDown={(event) => {
                      if (event.repeat) return;
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        liveNoteOn(midi, 112);
                      }
                    }}
                    onKeyUp={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        liveNoteOff(midi);
                      }
                    }}
                    className={cn(
                      'group relative flex min-h-[64px] touch-none select-none flex-col items-start justify-between rounded-md border p-2 text-left transition-[background-color,border-color,transform,box-shadow] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 sm:p-2.5',
                      isActive
                        ? 'scale-[0.98] border-primary bg-primary/35 text-studio-fg shadow-inner ring-2 ring-primary/50'
                        : isRoot
                          ? 'border-primary/60 bg-primary/10 text-primary hover:border-primary hover:bg-primary/20'
                          : 'border-studio-border bg-studio-elevated text-studio-fg hover:border-primary/50 hover:bg-studio-elevated/80',
                    )}
                  >
                    <span
                      className={cn(
                        'flex w-full items-center justify-between font-mono text-[9px] uppercase',
                        isRoot ? 'text-primary/80' : 'text-studio-muted',
                      )}
                    >
                      <span>{keyHint ?? ''}</span>
                      {isRoot && (
                        <span className="text-[8px] font-semibold tracking-[0.1em]">
                          ROOT
                        </span>
                      )}
                    </span>
                    <span className="font-mono text-base font-bold leading-none sm:text-lg">
                      {label}
                    </span>
                  </button>
                );
              }),
            )}
          </div>
        </div>
      </div>

      {selectedNoteIndex != null && arrangementNotes[selectedNoteIndex] && (
        <DrumNoteInspector
          note={arrangementNotes[selectedNoteIndex]!}
          index={selectedNoteIndex}
          totalBeats={totalBeats}
          padLabel={midiNoteName(
            arrangementNotes[selectedNoteIndex]!.pitch,
            preferFlats,
          )}
          onChange={updateSelectedNote}
          onDelete={deleteSelectedNote}
          onAudition={(pitch, velocity) =>
            targetTrack && auditionPad(targetTrack.id, pitch, velocity)
          }
        />
      )}

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-studio-border bg-studio-card px-3 py-1.5 text-[10px] text-studio-muted">
        <span>
          QWERTY:{' '}
          <span className="font-mono text-studio-fg">A S D F G H J K L ; '</span>{' '}
          · Drag across pads for glissando
        </span>
        <div className="flex items-center gap-2">
          <span className="hidden sm:inline">
            {activeLiveNotes.length > 0
              ? `${activeLiveNotes.length} held`
              : 'Ready'}
          </span>
          {midiStatus === 'enabled' ? (
            <Button
              size="xs"
              variant="secondary"
              className="h-6 gap-1 px-2 text-[10px] text-primary"
              onClick={() => {
                for (const midi of externalNotesRef.current.values()) {
                  liveNoteOff(midi);
                }
                externalNotesRef.current.clear();
                disableMidi();
              }}
              title="Disconnect WebMIDI inputs"
            >
              <Circle className="size-2 fill-current" />
              MIDI On{inputCount > 0 ? ` (${inputCount})` : ''}
            </Button>
          ) : (
            <Button
              size="xs"
              variant="ghost"
              className="h-6 gap-1 px-2 text-[10px]"
              onClick={() => void enableMidi()}
              disabled={
                midiStatus === 'requesting' || midiStatus === 'unsupported'
              }
              title={
                midiStatus === 'unsupported'
                  ? 'WebMIDI is not supported in this browser'
                  : midiStatus === 'denied'
                    ? 'MIDI permission was blocked — click to try again'
                    : 'Request WebMIDI access for hardware keyboards'
              }
            >
              <Circle className="size-2.5" />
              {midiStatus === 'requesting'
                ? 'Requesting MIDI…'
                : midiStatus === 'unsupported'
                  ? 'MIDI unsupported'
                  : midiStatus === 'denied'
                    ? 'Retry MIDI'
                    : 'Enable MIDI'}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
