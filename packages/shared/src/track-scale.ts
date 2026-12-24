import type { SandboxTrackPreset } from './presets/demo-amapiano';

export interface ResolvedTrackScale {
  musicalKey: string;
  scale: string;
  isOverride: boolean;
}

export function resolveTrackScale(
  track: Pick<SandboxTrackPreset, 'scaleOverride'> | undefined,
  projectKey: string,
  projectScale: string,
): ResolvedTrackScale {
  if (track?.scaleOverride) {
    return {
      musicalKey: track.scaleOverride.musicalKey,
      scale: track.scaleOverride.scale,
      isOverride: true,
    };
  }
  return { musicalKey: projectKey, scale: projectScale, isOverride: false };
}

export function getCaptureTargetTrack(
  tracks: readonly SandboxTrackPreset[],
  selectedTrackId: string,
): SandboxTrackPreset | undefined {
  const selected = tracks.find((track) => track.id === selectedTrackId);
  if (selected && selected.role !== 'drums') return selected;
  return (
    tracks.find((track) => track.role !== 'drums') ??
    selected ??
    tracks[0]
  );
}
