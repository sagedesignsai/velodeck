import type { DragEvent } from 'react';
import type { TrackRole } from '@velodeck/shared';
import type { SoundCatalogPreset } from './sound-catalog';

export const SOUND_DRAG_MIME = 'application/x-velodeck-sound';

let draggedSound: SoundCatalogPreset | null = null;

export function isSoundCompatibleWithRole(
  role: TrackRole,
  sound: SoundCatalogPreset,
): boolean {
  if (role === 'drums') {
    return Boolean(sound.drumKit ?? sound.samplerPatch);
  }
  return Boolean(sound.synthPatch ?? sound.samplerPatch);
}

export function beginSoundDrag(
  event: DragEvent<HTMLElement>,
  sound: SoundCatalogPreset,
): void {
  draggedSound = sound;
  event.dataTransfer.effectAllowed = 'copy';
  event.dataTransfer.setData(SOUND_DRAG_MIME, sound.id);
  event.dataTransfer.setData('text/plain', sound.name);
}

export function endSoundDrag(): void {
  draggedSound = null;
}

export function getDraggedSound(): SoundCatalogPreset | null {
  return draggedSound;
}
