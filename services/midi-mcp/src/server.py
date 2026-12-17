"""Stateless FastMCP server for VeloDeck symbolic MIDI generation."""

from __future__ import annotations

import json
import random
from pathlib import Path
from typing import Literal

from fastmcp import FastMCP

from auth_middleware import TokenAuthMiddleware
from midi_builder import build_daw_zip_bytes, encode_b64, notes_to_midi_bytes
from theory import get_scale_pitches, parse_chord_symbol

mcp = FastMCP("velodeck-midi-mcp")
mcp.add_middleware(TokenAuthMiddleware())

DAW_MAPPINGS_PATH = (
    Path(__file__).resolve().parents[3] / "packages" / "shared" / "src" / "daw-mappings.json"
)


def load_daw_mappings() -> dict:
    with DAW_MAPPINGS_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


@mcp.tool()
def lock_project_parameters(
    project_id: str,
    target_daw: Literal["fl_desktop", "fl_mobile", "garageband", "general_midi"],
    bpm: int,
    key: str,
    scale: str,
    structure: list[dict],
) -> dict:
    """Validate musical constraints and return canonical session blueprint."""
    mappings = load_daw_mappings()
    if target_daw not in mappings:
        raise ValueError(f"Unsupported target_daw: {target_daw}")
    if not (40 <= bpm <= 240):
        raise ValueError(f"BPM out of range (40-240): {bpm}")
    return {
        "projectId": project_id,
        "targetDaw": target_daw,
        "bpm": bpm,
        "key": key,
        "scale": scale,
        "structure": structure,
        "dawConfig": mappings[target_daw],
    }


@mcp.tool()
def generate_drum_midi(
    project_id: str,
    target_daw: Literal["fl_desktop", "fl_mobile", "garageband", "general_midi"],
    genre: str,
    section: str = "chorus",
    bars: int = 4,
    bpm: int = 120,
    swing: float = 0.08,
) -> dict:
    """Generate multi-layer drum previewNotes and DAW-mapped .mid payload(s)."""
    rng = random.Random(f"{project_id}:{genre}:{section}:{bars}")
    notes: list[dict] = []
    genre_l = genre.lower()

    for bar in range(bars):
        b = bar * 4.0
        # Kick
        kick_steps = [0.0, 1.0, 2.0, 3.0] if "amapiano" in genre_l or "house" in genre_l else [0.0, 1.5, 2.5]
        for step in kick_steps:
            notes.append({"pitch": 36, "startBeat": b + step, "durationBeats": 0.5, "velocity": rng.randint(102, 118)})
        # Snare / Clap
        for step in [1.0, 3.0]:
            notes.append({"pitch": 38, "startBeat": b + step, "durationBeats": 0.25, "velocity": rng.randint(90, 108)})
        # Hats with swing on off-16ths
        for eighth in range(8):
            pos = b + eighth * 0.5
            if eighth % 2 == 1:
                pos += swing * 0.25
            notes.append({"pitch": 42, "startBeat": round(pos, 3), "durationBeats": 0.25, "velocity": rng.randint(68, 94)})

    if target_daw == "fl_desktop":
        # Export split single-note C5 (MIDI 60) stems ready for FL Channel Rack
        stems = []
        for label, src_pitch in [("Kick", 36), ("Snare", 38), ("Hat", 42)]:
            c5_notes = [{**n, "pitch": 60} for n in notes if n["pitch"] == src_pitch]
            midi_bytes = notes_to_midi_bytes(c5_notes, bpm=bpm, channel=0, track_name=f"{label}_{section}", midi_format=0)
            stems.append({
                "fileName": f"01_{label}_{section}_C5.mid",
                "midiBase64": encode_b64(midi_bytes),
                "previewNotes": c5_notes,
            })
        return {"projectId": project_id, "trackRole": "drums", "mode": "fl_c5_stems", "previewNotes": notes, "stems": stems}

    midi_bytes = notes_to_midi_bytes(notes, bpm=bpm, channel=9, track_name=f"Drums_{section}", midi_format=0)
    return {
        "projectId": project_id,
        "trackRole": "drums",
        "mode": "general_midi",
        "fileName": f"01_Drums_{section}.mid",
        "midiBase64": encode_b64(midi_bytes),
        "previewNotes": notes,
    }


@mcp.tool()
def generate_harmonic_midi(
    project_id: str,
    chord_progression: list[str],
    rhythm_style: str = "sustained",
    bars: int = 4,
    bpm: int = 120,
) -> dict:
    """Generate voice-led chord progression MIDI and previewNotes."""
    notes: list[dict] = []
    chords = chord_progression or ["Fm7", "Dbmaj7", "Eb6", "Cm7"]

    for bar in range(bars):
        symbol = chords[bar % len(chords)]
        pitches = parse_chord_symbol(symbol, octave=3)
        b = bar * 4.0
        if rhythm_style == "chopped":
            for hit in [0.0, 1.5, 3.0]:
                for p in pitches:
                    notes.append({"pitch": p, "startBeat": b + hit, "durationBeats": 0.75, "velocity": 84})
        else:
            for p in pitches:
                notes.append({"pitch": p, "startBeat": b, "durationBeats": 3.5, "velocity": 82})

    midi_bytes = notes_to_midi_bytes(notes, bpm=bpm, channel=0, track_name="Chords", midi_format=0)
    return {
        "projectId": project_id,
        "trackRole": "chords",
        "fileName": "03_Chords.mid",
        "midiBase64": encode_b64(midi_bytes),
        "previewNotes": notes,
    }


@mcp.tool()
def generate_bass_and_melody_midi(
    project_id: str,
    chord_progression: list[str],
    key: str = "F",
    scale: str = "minor",
    style: str = "amapiano",
    bars: int = 4,
    bpm: int = 120,
) -> dict:
    """Generate bassline and scale-locked counter-melody free of harmonic clashes."""
    chords = chord_progression or ["Fm7", "Dbmaj7", "Eb6", "Cm7"]
    scale_pitches = get_scale_pitches(key, scale, octave=4)
    bass_notes: list[dict] = []
    melody_notes: list[dict] = []

    for bar in range(bars):
        b = bar * 4.0
        chord_pitches = parse_chord_symbol(chords[bar % len(chords)], octave=2)
        root = chord_pitches[0] - 12  # octave 1 sub-bass
        bass_notes.extend([
            {"pitch": root, "startBeat": b + 0.0, "durationBeats": 0.75, "velocity": 112},
            {"pitch": root, "startBeat": b + 1.5, "durationBeats": 0.5, "velocity": 102},
            {"pitch": root + 12, "startBeat": b + 2.75, "durationBeats": 0.5, "velocity": 108},
        ])
        for step_idx, beat_offset in enumerate([0.5, 1.5, 2.5]):
            mel_pitch = scale_pitches[(bar + step_idx) % len(scale_pitches)]
            melody_notes.append({
                "pitch": mel_pitch,
                "startBeat": b + beat_offset,
                "durationBeats": 0.5,
                "velocity": 88,
            })

    bass_bytes = notes_to_midi_bytes(bass_notes, bpm=bpm, channel=0, track_name="Bass", midi_format=0)
    mel_bytes = notes_to_midi_bytes(melody_notes, bpm=bpm, channel=0, track_name="Melody", midi_format=0)
    return {
        "projectId": project_id,
        "style": style,
        "bass": {
            "trackRole": "bass",
            "fileName": "02_Bass.mid",
            "midiBase64": encode_b64(bass_bytes),
            "previewNotes": bass_notes,
        },
        "melody": {
            "trackRole": "melody",
            "fileName": "04_Melody.mid",
            "midiBase64": encode_b64(mel_bytes),
            "previewNotes": melody_notes,
        },
    }


@mcp.tool()
def package_midi_stems(
    project_id: str,
    target_daw: Literal["fl_desktop", "fl_mobile", "garageband", "general_midi"],
    stems: list[dict],
    bpm: int = 120,
) -> dict:
    """Statelessly build .mid files and DAW_Pack.zip in memory for Next.js R2 upload."""
    zip_entries: list[tuple[str, bytes]] = []
    packaged: list[dict] = []

    for stem in stems:
        file_name = stem["fileName"]
        notes = stem["previewNotes"]
        channel = 9 if stem.get("trackRole") == "drums" and target_daw != "fl_desktop" else 0
        midi_bytes = notes_to_midi_bytes(notes, bpm=bpm, channel=channel, track_name=file_name, midi_format=0)
        zip_entries.append((file_name, midi_bytes))
        packaged.append({
            "fileName": file_name,
            "trackRole": stem.get("trackRole", "melody"),
            "midiBase64": encode_b64(midi_bytes),
            "previewNotes": notes,
        })

    zip_bytes = build_daw_zip_bytes(zip_entries)
    return {
        "projectId": project_id,
        "targetDaw": target_daw,
        "artifacts": packaged,
        "zipFileName": f"VeloDeck_{target_daw}_Pack.zip",
        "zipBase64": encode_b64(zip_bytes),
    }


if __name__ == "__main__":
    mcp.run(transport="streamable-http", host="0.0.0.0", port=8000, stateless_http=True)
