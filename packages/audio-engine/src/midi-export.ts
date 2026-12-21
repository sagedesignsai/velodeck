import {
  getArrangementClipPatternNotes,
  getNoteHitOffsets,
  type ArrangementClip,
  type PreviewNote,
} from '@velodeck/shared';

const TICKS_PER_BEAT = 480;

function writeVarLen(value: number): number[] {
  let buffer = value & 0x7f;
  const bytes: number[] = [];
  while ((value >>= 7) > 0) {
    buffer <<= 8;
    buffer |= (value & 0x7f) | 0x80;
  }
  while (true) {
    bytes.push(buffer & 0xff);
    if (buffer & 0x80) buffer >>= 8;
    else break;
  }
  return bytes;
}

/**
 * Pure TypeScript Standard MIDI File (Format 0) encoder.
 * Produces valid .mid binary Blobs in the browser with zero server roundtrips.
 */
export function encodeMidiFromNotes(
  notes: PreviewNote[],
  bpm = 120,
  channel = 0,
): Blob {
  const events: { tick: number; order: number; data: number[] }[] = [];
  const tempo = Math.round(60_000_000 / Math.max(40, Math.min(240, bpm)));

  // Set Tempo Meta Event (0xFF 0x51 0x03 <3-byte tempo>)
  events.push({
    tick: 0,
    order: 0,
    data: [0xff, 0x51, 0x03, (tempo >> 16) & 0xff, (tempo >> 8) & 0xff, tempo & 0xff],
  });

  for (const n of notes) {
    const startTick = Math.max(0, Math.round(n.startBeat * TICKS_PER_BEAT));
    const durTicks = Math.max(1, Math.round(n.durationBeats * TICKS_PER_BEAT));
    const pitch = Math.max(
      0,
      Math.min(127, Math.round(n.pitch + (n.tune ?? 0))),
    );
    const vel = Math.max(1, Math.min(127, Math.round(n.velocity)));
    const offsets = getNoteHitOffsets(n);

    if (n.pan !== undefined) {
      const panValue = Math.max(
        0,
        Math.min(127, Math.round((Math.max(-1, Math.min(1, n.pan)) + 1) * 63.5)),
      );
      events.push({
        tick: startTick,
        order: 1,
        data: [0xb0 | (channel & 0x0f), 10, panValue],
      });
    }

    for (let hit = 0; hit < offsets.length; hit++) {
      const offsetBeat = offsets[hit]!;
      const nextBeat = offsets[hit + 1] ?? n.durationBeats;
      const hitStart = startTick + Math.round(offsetBeat * TICKS_PER_BEAT);
      const hitDur = Math.max(
        1,
        Math.round((nextBeat - offsetBeat) * TICKS_PER_BEAT),
      );
      events.push({
        tick: hitStart,
        order: 2,
        data: [0x90 | (channel & 0x0f), pitch, vel],
      });
      events.push({
        tick: hitStart + hitDur,
        order: 1,
        data: [0x80 | (channel & 0x0f), pitch, 0],
      });
    }
  }

  events.sort((a, b) => a.tick - b.tick || a.order - b.order);

  const trackBytes: number[] = [];
  let prevTick = 0;
  for (const ev of events) {
    const delta = Math.max(0, ev.tick - prevTick);
    trackBytes.push(...writeVarLen(delta), ...ev.data);
    prevTick = ev.tick;
  }
  // End of Track
  trackBytes.push(0x00, 0xff, 0x2f, 0x00);

  const header = [
    0x4d, 0x54, 0x68, 0x64, // MThd
    0x00, 0x00, 0x00, 0x06, // header length 6
    0x00, 0x00, // Format 0
    0x00, 0x01, // 1 track
    (TICKS_PER_BEAT >> 8) & 0xff,
    TICKS_PER_BEAT & 0xff,
  ];

  const trackLen = trackBytes.length;
  const trackHeader = [
    0x4d, 0x54, 0x72, 0x6b, // MTrk
    (trackLen >> 24) & 0xff,
    (trackLen >> 16) & 0xff,
    (trackLen >> 8) & 0xff,
    trackLen & 0xff,
  ];

  const bytes = new Uint8Array([...header, ...trackHeader, ...trackBytes]);
  return new Blob([bytes], { type: 'audio/midi' });
}

export function expandArrangementNotes(
  notes: PreviewNote[],
  clips?: readonly ArrangementClip[],
): PreviewNote[] {
  if (!clips) return notes;
  return clips
    .flatMap((clip) =>
      getArrangementClipPatternNotes(notes, clip).map((note) => ({
        ...note,
        startBeat: clip.startBeat + note.startBeat,
      })),
    )
    .sort((a, b) => a.startBeat - b.startBeat);
}
