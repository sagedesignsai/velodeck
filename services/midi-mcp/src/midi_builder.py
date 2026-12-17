"""Deterministic mido MIDI binary & in-memory ZIP packager."""

from __future__ import annotations

import base64
import io
import zipfile
from typing import Iterable

import mido


TICKS_PER_BEAT = 480


def notes_to_midi_bytes(
    notes: Iterable[dict],
    bpm: int = 120,
    channel: int = 0,
    track_name: str = "VeloDeck Track",
    midi_format: int = 0,
) -> bytes:
    """Convert [{pitch, startBeat, durationBeats, velocity}] into valid .mid bytes."""
    mid = mido.MidiFile(type=midi_format, ticks_per_beat=TICKS_PER_BEAT)
    track = mido.MidiTrack()
    mid.tracks.append(track)

    track.append(mido.MetaMessage("track_name", name=track_name, time=0))
    track.append(mido.MetaMessage("set_tempo", tempo=mido.bpm2tempo(bpm), time=0))

    events: list[tuple[int, int, mido.Message]] = []
    for n in notes:
        start_tick = max(0, round(float(n["startBeat"]) * TICKS_PER_BEAT))
        dur_ticks = max(1, round(float(n["durationBeats"]) * TICKS_PER_BEAT))
        pitch = max(0, min(127, int(n["pitch"])))
        vel = max(1, min(127, int(n["velocity"])))
        events.append((start_tick, 1, mido.Message("note_on", channel=channel, note=pitch, velocity=vel)))
        events.append((start_tick + dur_ticks, 0, mido.Message("note_off", channel=channel, note=pitch, velocity=0)))

    events.sort(key=lambda item: (item[0], item[1]))
    prev_tick = 0
    for tick, _, msg in events:
        delta = max(0, tick - prev_tick)
        track.append(msg.copy(time=delta))
        prev_tick = tick

    track.append(mido.MetaMessage("end_of_track", time=0))

    buf = io.BytesIO()
    mid.save(file=buf)
    return buf.getvalue()


def encode_b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def build_daw_zip_bytes(files: list[tuple[str, bytes]]) -> bytes:
    """Bundle multiple .mid files into an in-memory DAW_Pack.zip."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        for file_name, payload in files:
            zf.writestr(file_name, payload)
    return buf.getvalue()
