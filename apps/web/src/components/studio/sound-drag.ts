import type { DragEvent } from 'react';
import type { SoundEnginePreset } from '@velodeck/shared';

export const SOUND_DRAG_MIME = 'application/x-velodeck-sound';

let draggedSound: SoundEnginePreset | null = null;

export function beginSoundDrag(
  event: DragEvent<HTMLElement>,
  sound: SoundEnginePreset,
): void {
  draggedSound = sound;
  event.dataTransfer.effectAllowed = 'copy';
  event.dataTransfer.setData(SOUND_DRAG_MIME, sound.id);
  event.dataTransfer.setData('text/plain', sound.name);
}

export function endSoundDrag(): void {
  draggedSound = null;
}

export function getDraggedSound(): SoundEnginePreset | null {
  return draggedSound;
}
