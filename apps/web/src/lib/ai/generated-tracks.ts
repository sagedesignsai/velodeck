import {
  ActiveStyleProfileSchema,
  StyleEvidenceSchema,
  type ActiveStyleProfile,
  type DrumKitPatch,
  type PreviewNote,
  type SandboxTrackPreset,
  type StyleEvidence,
  type SynthPatch,
  type TrackRole,
} from '@velodeck/shared';

export interface GeneratedTrackApplication {
  tracks: SandboxTrackPreset[];
  profile: ActiveStyleProfile | null;
  evidence: StyleEvidence | null;
}

export function isGeneratedMidiTool(toolName: string): boolean {
  return toolName === 'compose_original_beat' || toolName.startsWith('generate_');
}

/**
 * Maps a generated-MIDI tool output into playable Studio tracks. Shared by the
 * browser Co-Producer panel and the headless agent harness so both apply
 * generated beats the same way.
 */
export function extractGeneratedTracks(
  toolName: string,
  toolCallId: string,
  output: unknown,
): GeneratedTrackApplication | null {
  if (!isGeneratedMidiTool(toolName)) return null;
  if (!output || typeof output !== 'object') return null;
  const record = output as Record<string, unknown>;
  if (!Array.isArray(record.previewStems)) return null;

  const stems = record.previewStems as Array<{
    trackRole: TrackRole;
    bars?: number;
    fileName: string;
    previewNotes: PreviewNote[];
    synthPatch?: SynthPatch;
    drumKit?: DrumKitPatch;
    effects?: SandboxTrackPreset['effects'];
    trackName?: string;
    volume?: number;
  }>;
  const tracks: SandboxTrackPreset[] = stems.map((stem) => ({
    id: `ai-trk-${toolCallId}-${stem.trackRole}-${stem.fileName}`,
    name: stem.trackName ?? stem.fileName.replace(/\.mid$/i, ''),
    role: stem.trackRole,
    fileName: stem.fileName,
    bars: stem.bars ?? 4,
    volume: stem.volume ?? 0.85,
    muted: false,
    solo: false,
    notes: stem.previewNotes ?? [],
    synthPatch: stem.synthPatch,
    drumKit: stem.drumKit,
    effects: stem.effects ?? [],
  }));

  const isCompose = toolName === 'compose_original_beat';
  const parsedProfile = isCompose
    ? ActiveStyleProfileSchema.safeParse(record.styleProfile)
    : null;
  const parsedEvidence = isCompose
    ? StyleEvidenceSchema.safeParse(record.styleEvidence)
    : null;

  return {
    tracks,
    profile: parsedProfile?.success ? parsedProfile.data : null,
    evidence: parsedEvidence?.success ? parsedEvidence.data : null,
  };
}
