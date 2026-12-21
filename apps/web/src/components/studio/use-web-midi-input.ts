'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type MidiStatus = 'idle' | 'requesting' | 'enabled' | 'unsupported' | 'denied';

interface UseWebMidiInputOptions {
  onNoteOn: (midiNote: number, velocity: number) => void;
  onNoteOff: (midiNote: number) => void;
}

export function useWebMidiInput({
  onNoteOn,
  onNoteOff,
}: UseWebMidiInputOptions) {
  const [status, setStatus] = useState<MidiStatus>('idle');
  const [inputCount, setInputCount] = useState(0);
  const accessRef = useRef<MIDIAccess | null>(null);
  const onNoteOnRef = useRef(onNoteOn);
  const onNoteOffRef = useRef(onNoteOff);

  onNoteOnRef.current = onNoteOn;
  onNoteOffRef.current = onNoteOff;

  const detachInputs = useCallback((access: MIDIAccess | null) => {
    if (!access) return;
    for (const input of access.inputs.values()) {
      input.onmidimessage = null;
    }
  }, []);

  const attachInputs = useCallback((access: MIDIAccess) => {
    let count = 0;
    for (const input of access.inputs.values()) {
      input.onmidimessage = (event) => {
        const data = event.data;
        if (!data || data.length < 2) return;
        const statusByte = data[0]! & 0xf0;
        const note = data[1]!;
        const velocity = data.length > 2 ? data[2]! : 0;
        if (statusByte === 0x90 && velocity > 0) {
          onNoteOnRef.current(note, velocity);
        } else if (statusByte === 0x80 || (statusByte === 0x90 && velocity === 0)) {
          onNoteOffRef.current(note);
        }
      };
      count++;
    }
    setInputCount(count);
  }, []);

  const enableMidi = useCallback(async () => {
    if (typeof navigator.requestMIDIAccess !== 'function') {
      setStatus('unsupported');
      return;
    }
    setStatus('requesting');
    try {
      const access = await navigator.requestMIDIAccess();
      accessRef.current = access;
      access.onstatechange = () => {
        attachInputs(access);
      };
      attachInputs(access);
      setStatus('enabled');
    } catch {
      setStatus('denied');
    }
  }, [attachInputs]);

  const disableMidi = useCallback(() => {
    const access = accessRef.current;
    detachInputs(access);
    if (access) {
      access.onstatechange = null;
    }
    accessRef.current = null;
    setInputCount(0);
    setStatus('idle');
  }, [detachInputs]);

  useEffect(() => {
    return () => {
      const access = accessRef.current;
      detachInputs(access);
      if (access) {
        access.onstatechange = null;
      }
      accessRef.current = null;
    };
  }, [detachInputs]);

  return {
    status,
    inputCount,
    enableMidi,
    disableMidi,
  };
}
