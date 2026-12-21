import {
  ProjectContextSchema,
  StudioMusicalKeySchema,
  StudioScaleSchema,
  StudioLoopBarsSchema,
  TargetDawSchema,
  type ProjectContext,
  type StudioSnapshot,
} from '@velodeck/shared';

export interface StoredProjectSettings {
  id: string;
  targetDaw: string;
  bpm: number;
  musicalKey: string;
  scale: string;
}

/**
 * Resolves the agent's project context. Ownership is always taken from the
 * stored project; musical settings prefer the browser's live snapshot because
 * the Studio may hold newer unsaved edits than the persisted project row.
 */
export function resolveAgentProjectContext(input: {
  requested: ProjectContext;
  stored?: StoredProjectSettings | null;
  snapshot?: StudioSnapshot | undefined;
}): ProjectContext {
  const stored = input.stored ?? null;
  const base: ProjectContext = stored
    ? {
        ...input.requested,
        id: stored.id,
        targetDaw: stored.targetDaw as ProjectContext['targetDaw'],
        bpm: stored.bpm,
        musicalKey: stored.musicalKey,
        scale: stored.scale,
      }
    : input.requested;

  const overlay =
    input.snapshot && input.snapshot.project.id === base.id
      ? input.snapshot.project
      : undefined;

  const merged: Record<string, unknown> = { ...base };
  if (overlay) {
    const targetDaw = TargetDawSchema.safeParse(overlay.targetDaw);
    if (targetDaw.success) merged.targetDaw = targetDaw.data;
    if (
      Number.isInteger(overlay.bpm) &&
      overlay.bpm >= 40 &&
      overlay.bpm <= 240
    ) {
      merged.bpm = overlay.bpm;
    }
    if (StudioMusicalKeySchema.safeParse(overlay.musicalKey).success) {
      merged.musicalKey = overlay.musicalKey;
    }
    if (StudioScaleSchema.safeParse(overlay.scale).success) {
      merged.scale = overlay.scale;
    }
    if (StudioLoopBarsSchema.safeParse(overlay.loopBars).success) {
      merged.loopBars = overlay.loopBars;
    }
  }

  return ProjectContextSchema.parse(merged);
}
