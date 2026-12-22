"""Deterministic music theory helpers for VeloDeck MIDI generation.

Keep note spellings, scale intervals, and scale aliases aligned with
`packages/shared/src/music-theory.ts` so Python and TypeScript agree.
"""

from __future__ import annotations

NOTE_TO_SEMITONE: dict[str, int] = {
    "C": 0, "B#": 0,
    "C#": 1, "Db": 1,
    "D": 2,
    "D#": 3, "Eb": 3,
    "E": 4, "Fb": 4,
    "F": 5, "E#": 5,
    "F#": 6, "Gb": 6,
    "G": 7,
    "G#": 8, "Ab": 8,
    "A": 9,
    "A#": 10, "Bb": 10,
    "B": 11, "Cb": 11,
}

SCALE_INTERVALS: dict[str, list[int]] = {
    "major": [0, 2, 4, 5, 7, 9, 11],
    "minor": [0, 2, 3, 5, 7, 8, 10],
    "dorian": [0, 2, 3, 5, 7, 9, 10],
    "phrygian": [0, 1, 3, 5, 7, 8, 10],
    "lydian": [0, 2, 4, 6, 7, 9, 11],
    "mixolydian": [0, 2, 4, 5, 7, 9, 10],
    "pentatonic_minor": [0, 3, 5, 7, 10],
    "pentatonic_major": [0, 2, 4, 7, 9],
    "blues": [0, 3, 5, 6, 7, 10],
}

SCALE_ALIASES: dict[str, str] = {
    "major": "major",
    "ionian": "major",
    "minor": "minor",
    "natural_minor": "minor",
    "aeolian": "minor",
    "dorian": "dorian",
    "phrygian": "phrygian",
    "lydian": "lydian",
    "mixolydian": "mixolydian",
    "pentatonic_minor": "pentatonic_minor",
    "minor_pentatonic": "pentatonic_minor",
    "pentatonicmajor": "pentatonic_major",
    "major_pentatonic": "pentatonic_major",
    "pentatonic_major": "pentatonic_major",
    "blues": "blues",
    "blues_scale": "blues",
}


def normalize_scale_type(scale: str) -> str:
    key = scale.strip().lower().replace("-", "_")
    key = "_".join(key.split())
    return SCALE_ALIASES.get(key, "minor")


def normalize_note_name(name: str) -> str:
    trimmed = name.strip()
    return "".join(trimmed[:1].upper() + trimmed[1:])


def get_scale_pitches(key: str, scale: str, octave: int = 4) -> list[int]:
    root = NOTE_TO_SEMITONE.get(normalize_note_name(key), 0)
    intervals = SCALE_INTERVALS[normalize_scale_type(scale)]
    base = 12 * (octave + 1) + root
    return [base + i for i in intervals]


def parse_chord_symbol(symbol: str, octave: int = 3) -> list[int]:
    """Parse common beginner chord symbols (Fm7, Dbmaj7, C, Gm, Eb6) into MIDI notes."""
    s = symbol.strip()
    if len(s) >= 2 and s[1] in ("#", "b"):
        root_name, quality = s[:2], s[2:].lower()
    else:
        root_name, quality = s[:1], s[1:].lower()
    root_name = normalize_note_name(root_name)

    root = 12 * (octave + 1) + NOTE_TO_SEMITONE.get(root_name, 0)
    if quality in ("m7", "min7"):
        intervals = [0, 3, 7, 10]
    elif quality in ("maj7", "m7maj"):
        intervals = [0, 4, 7, 11]
    elif quality in ("m", "min"):
        intervals = [0, 3, 7]
    elif quality == "7":
        intervals = [0, 4, 7, 10]
    elif quality == "6":
        intervals = [0, 4, 7, 9]
    else:
        intervals = [0, 4, 7]
    return [root + i for i in intervals]
