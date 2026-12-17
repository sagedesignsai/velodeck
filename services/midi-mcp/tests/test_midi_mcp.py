"""Unit tests for stateless VeloDeck MIDI generation & packaging."""

from __future__ import annotations

import base64
import io
import sys
import zipfile
from pathlib import Path

import mido

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from midi_builder import build_daw_zip_bytes, notes_to_midi_bytes
from theory import get_scale_pitches, parse_chord_symbol


def test_notes_to_midi_bytes_parses_in_mido() -> None:
    notes = [
        {"pitch": 60, "startBeat": 0.0, "durationBeats": 1.0, "velocity": 100},
        {"pitch": 64, "startBeat": 1.0, "durationBeats": 0.5, "velocity": 90},
    ]
    raw = notes_to_midi_bytes(notes, bpm=113, channel=0, track_name="Test")
    mid = mido.MidiFile(file=io.BytesIO(raw))
    assert mid.type == 0
    note_ons = [m for m in mid.tracks[0] if m.type == "note_on" and m.velocity > 0]
    assert len(note_ons) == 2
    assert [m.note for m in note_ons] == [60, 64]


def test_theory_helpers() -> None:
    fm7 = parse_chord_symbol("Fm7", octave=3)
    assert fm7 == [53, 56, 60, 63]
    f_min = get_scale_pitches("F", "minor", octave=4)
    assert f_min[0] == 65


def test_zip_pack_contains_stems() -> None:
    raw = notes_to_midi_bytes(
        [{"pitch": 36, "startBeat": 0, "durationBeats": 0.5, "velocity": 110}],
        bpm=120,
    )
    zbytes = build_daw_zip_bytes([("01_Drums.mid", raw)])
    with zipfile.ZipFile(io.BytesIO(zbytes), "r") as zf:
        assert zf.namelist() == ["01_Drums.mid"]
        assert len(base64.b64encode(zf.read("01_Drums.mid"))) > 0
