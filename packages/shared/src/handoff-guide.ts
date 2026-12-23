import dawMappings from './daw-mappings.json' with { type: 'json' };
import type { TargetDaw, TrackRole } from './schemas/midi';
import type { StudioGuideStep } from './schemas/guide';

export interface HandoffTrackDescriptor {
  id: string;
  name: string;
  role: TrackRole;
  fileName: string;
  bars: number;
}

const ROLE_MIX_TIPS: Record<TrackRole, string> = {
  drums: 'Keep the kick and snare clear. Check that drum levels leave room for the bass.',
  bass: 'Keep the low end centered. Shorten notes where they mask the kick transient.',
  chords: 'High-pass the chords so the bass owns the low end. Keep the voicings even.',
  melody: 'Leave space for the chords and lead. Keep delay and reverb returns quiet.',
  fx: 'Use this track for transitions and texture. Keep it below the main instruments.',
};

function roleLabel(role: TrackRole): string {
  switch (role) {
    case 'drums':
      return 'drums';
    case 'bass':
      return 'bass';
    case 'chords':
      return 'chords';
    case 'melody':
      return 'melody';
    case 'fx':
      return 'effects';
  }
}

/**
 * Builds an optional handoff checklist for one export profile. It is called
 * only when the user asks for export help.
 */
export function buildHandoffGuideSteps(
  profile: TargetDaw,
  tracks: readonly HandoffTrackDescriptor[],
): StudioGuideStep[] {
  const config = dawMappings[profile];
  const stockPlugins = config.stockPlugins as Record<string, string | undefined>;
  return tracks.map((track) => {
    const stockPlugin =
      track.role === 'fx'
        ? 'Stock audio effect'
        : (stockPlugins[track.role] ?? 'Stock instrument');
    const label = roleLabel(track.role);
    return {
      id: `step-${track.id}`,
      trackRole: track.role,
      stockPlugin,
      presetPath: `${config.label} > ${stockPlugin} (starting point)`,
      placementInstruction: `Import ${track.fileName} as a ${track.bars}-bar ${label} part. Keep the note timing and velocities.`,
      mixTip: ROLE_MIX_TIPS[track.role],
      completed: false,
    };
  });
}
