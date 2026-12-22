import {
  getNoteHitOffsets,
  type DrumKitPatch,
  type PreviewNote,
  type SynthPatch,
  type TrackEffect,
  type TrackRole,
} from '@velodeck/shared';

export const noteToMidi = (notes: PreviewNote[], bpm: number, name: string) => {
  const encoder = new TextEncoder();
  const u16 = (value: number) => [(value >> 8) & 255, value & 255];
  const u32 = (value: number) => [
    (value >>> 24) & 255,
    (value >>> 16) & 255,
    (value >>> 8) & 255,
    value & 255,
  ];
  const variableLength = (value: number) => {
    let buffer = value & 0x7f;
    const bytes: number[] = [];
    while ((value >>= 7)) {
      buffer <<= 8;
      buffer |= (value & 0x7f) | 0x80;
    }
    while (true) {
      bytes.push(buffer & 255);
      if (buffer & 0x80) buffer >>= 8;
      else break;
    }
    return bytes;
  };

  const events: Array<{ tick: number; order: number; bytes: number[] }> = [];
  const ticksPerBeat = 480;
  for (const note of notes) {
    const hitOffsets = getNoteHitOffsets(note);
    for (let hit = 0; hit < hitOffsets.length; hit++) {
      const startBeat = note.startBeat + hitOffsets[hit]!;
      const endOffset = hitOffsets[hit + 1] ?? note.durationBeats;
      const start = Math.max(0, Math.round(startBeat * ticksPerBeat));
      const end = Math.max(
        start + 1,
        Math.round((note.startBeat + endOffset) * ticksPerBeat),
      );
      events.push({ tick: start, order: 1, bytes: [0x90, note.pitch, note.velocity] });
      events.push({ tick: end, order: 0, bytes: [0x80, note.pitch, 0] });
    }
  }
  events.sort((a, b) => a.tick - b.tick || a.order - b.order);

  const track: number[] = [];
  const nameBytes = [...encoder.encode(name)];
  track.push(0, 0xff, 0x03, ...variableLength(nameBytes.length), ...nameBytes);
  const microsecondsPerBeat = Math.round(60_000_000 / bpm);
  track.push(0, 0xff, 0x51, 3, ...[
    (microsecondsPerBeat >> 16) & 255,
    (microsecondsPerBeat >> 8) & 255,
    microsecondsPerBeat & 255,
  ]);

  let previousTick = 0;
  for (const event of events) {
    track.push(...variableLength(event.tick - previousTick), ...event.bytes);
    previousTick = event.tick;
  }
  track.push(0, 0xff, 0x2f, 0);
  return Buffer.from([
    ...encoder.encode('MThd'), ...u32(6), ...u16(0), ...u16(1), ...u16(ticksPerBeat),
    ...encoder.encode('MTrk'), ...u32(track.length), ...track,
  ]).toString('base64');
};

export const createStem = (
  role: TrackRole,
  fileName: string,
  notes: PreviewNote[],
  bpm: number,
  section = 'chorus',
  sound: {
    name: string;
    volume: number;
    synthPatch?: SynthPatch;
    drumKit?: DrumKitPatch;
    effects: TrackEffect[];
  } = { name: fileName.replace(/\.mid$/i, ''), volume: 0.8, effects: [] },
) => ({
  trackRole: role,
  section,
  bars: Math.max(
    1,
    Math.ceil(
      Math.max(0, ...notes.map((note) => note.startBeat + note.durationBeats)) / 4,
    ),
  ),
  fileName,
  midiBase64: noteToMidi(notes, bpm, fileName.replace(/\.mid$/i, '')),
  previewNotes: notes,
  trackName: sound.name,
  volume: sound.volume,
  synthPatch: sound.synthPatch,
  drumKit: sound.drumKit,
  effects: sound.effects,
});
export type GeneratedMidiStem = ReturnType<typeof createStem>;
