"""Stateless FastMCP server for VeloDeck symbolic MIDI generation."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Literal

from fastmcp import FastMCP

mcp = FastMCP("velodeck-midi-mcp")

DAW_MAPPINGS_PATH = (
    Path(__file__).resolve().parents[2] / "packages" / "shared" / "src" / "daw-mappings.json"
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


if __name__ == "__main__":
    mcp.run(transport="http", host="0.0.0.0", port=8000)
