'use client';

import { useEffect, useRef, useState } from 'react';
import { getLiveBeat, useStudioStore } from '@/stores/use-studio-store';
import { PAD_LAYOUT } from './drum-pad-layout';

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

export function useDrumPadTrigger() {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const tracks = useStudioStore((s) => s.tracks);
  const selectedTrackId = useStudioStore((s) => s.selectedTrackId);
  const isRecording = useStudioStore((s) => s.isRecording);
  const loopBars = useStudioStore((s) => s.loopBars);
  const auditionPad = useStudioStore((s) => s.auditionPad);
  const replaceTrackNotes = useStudioStore((s) => s.replaceTrackNotes);

  const drumTrack =
    tracks.find((t) => t.id === selectedTrackId && t.role === 'drums') ??
    tracks.find((t) => t.role === 'drums') ??
    tracks[0];

  function triggerPad(key: string, midi: number) {
    if (!drumTrack) return;
    setActiveKey(key);
    auditionPad(drumTrack.id, midi, 114);
    if (isRecording) {
      const totalBeats = loopBars * 4;
      const quantizedBeat = (Math.round(getLiveBeat() * 4) / 4) % totalBeats;
      const exists = drumTrack.notes.some(
        (n) => n.pitch === midi && Math.abs(n.startBeat - quantizedBeat) < 0.05,
      );
      if (!exists) {
        replaceTrackNotes(drumTrack.id, [
          ...drumTrack.notes,
          { pitch: midi, startBeat: quantizedBeat, durationBeats: 0.25, velocity: 112 },
        ]);
      }
    }
    window.setTimeout(
      () => setActiveKey((curr) => (curr === key ? null : curr)),
      120,
    );
  }

  const triggerRef = useRef(triggerPad);
  triggerRef.current = triggerPad;

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;
      const pad = PAD_LAYOUT.find((p) => p.key === e.key.toUpperCase());
      if (pad) {
        triggerRef.current(pad.key, pad.midi);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return { activeKey, triggerPad };
}
