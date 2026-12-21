import { describe, expect, it } from 'vitest';
import type { ProjectContext, StudioSnapshot } from '@velodeck/shared';
import { resolveAgentProjectContext } from './project-context';

function requestedContext(overrides: Partial<ProjectContext> = {}): ProjectContext {
  return {
    id: 'proj-client',
    targetDaw: 'fl_desktop',
    bpm: 113,
    musicalKey: 'A',
    scale: 'minor',
    timeSignature: '4/4',
    ...overrides,
  };
}

function snapshotProject(
  project: Partial<StudioSnapshot['project']>,
): StudioSnapshot {
  const base: StudioSnapshot['project'] = {
    id: 'proj-db',
    title: 'Defaults',
    targetDaw: 'fl_desktop',
    bpm: 120,
    musicalKey: 'C',
    scale: 'major',
    loopBars: 4,
    isPlaying: false,
    currentBeat: 0,
    isDirty: false,
    isSandbox: false,
    canUndo: false,
    canRedo: false,
    checkpoints: [],
    selectedTrackId: 'trk-1',
    selectedClipId: null,
    ...project,
  };
  return { project: base, tracks: [] } as StudioSnapshot;
}

describe('resolveAgentProjectContext', () => {
  it('uses stored project ownership settings for signed-in sessions', () => {
    const resolved = resolveAgentProjectContext({
      requested: requestedContext({ id: 'proj-client', bpm: 100 }),
      stored: {
        id: 'proj-db',
        targetDaw: 'garageband',
        bpm: 120,
        musicalKey: 'C',
        scale: 'major',
      },
      snapshot: undefined,
    });
    expect(resolved).toEqual({
      id: 'proj-db',
      targetDaw: 'garageband',
      bpm: 120,
      musicalKey: 'C',
      scale: 'major',
      timeSignature: '4/4',
    });
  });

  it('prefers live snapshot settings over stale stored rows', () => {
    const resolved = resolveAgentProjectContext({
      requested: requestedContext({ id: 'proj-db' }),
      stored: {
        id: 'proj-db',
        targetDaw: 'fl_desktop',
        bpm: 120,
        musicalKey: 'C',
        scale: 'major',
      },
      snapshot: snapshotProject({
        id: 'proj-db',
        title: 'Live edits',
        targetDaw: 'fl_mobile',
        bpm: 128,
        musicalKey: 'F#',
        scale: 'dorian',
        loopBars: 8,
        isPlaying: false,
        currentBeat: 0,
        isDirty: true,
        isSandbox: false,
        selectedTrackId: 'trk-1',
        selectedClipId: null,
      }),
    });
    expect(resolved.bpm).toBe(128);
    expect(resolved.targetDaw).toBe('fl_mobile');
    expect(resolved.musicalKey).toBe('F#');
    expect(resolved.scale).toBe('dorian');
    expect(resolved.id).toBe('proj-db');
  });

  it('ignores snapshots that belong to another project', () => {
    const resolved = resolveAgentProjectContext({
      requested: requestedContext({ id: 'proj-db' }),
      stored: {
        id: 'proj-db',
        targetDaw: 'fl_desktop',
        bpm: 120,
        musicalKey: 'C',
        scale: 'major',
      },
      snapshot: snapshotProject({
        id: 'proj-other',
        title: 'Other',
        targetDaw: 'garageband',
        bpm: 90,
        musicalKey: 'G',
        scale: 'blues',
        loopBars: 4,
        isPlaying: false,
        currentBeat: 0,
        isDirty: false,
        isSandbox: false,
        selectedTrackId: 'trk-1',
        selectedClipId: null,
      }),
    });
    expect(resolved.bpm).toBe(120);
    expect(resolved.targetDaw).toBe('fl_desktop');
  });

  it('applies live guest sandbox settings when no stored project exists', () => {
    const resolved = resolveAgentProjectContext({
      requested: requestedContext({ id: 'sandbox-1', bpm: 100 }),
      stored: null,
      snapshot: snapshotProject({
        id: 'sandbox-1',
        title: 'Guest jam',
        targetDaw: 'garageband',
        bpm: 104,
        musicalKey: 'E',
        scale: 'pentatonic_minor',
        loopBars: 4,
        isPlaying: true,
        currentBeat: 2,
        isDirty: true,
        isSandbox: true,
        selectedTrackId: 'trk-1',
        selectedClipId: null,
      }),
    });
    expect(resolved.bpm).toBe(104);
    expect(resolved.musicalKey).toBe('E');
    expect(resolved.scale).toBe('pentatonic_minor');
    expect(resolved.targetDaw).toBe('garageband');
    expect(resolved.id).toBe('sandbox-1');
  });

  it('drops malformed snapshot values instead of failing the whole request', () => {
    const resolved = resolveAgentProjectContext({
      requested: requestedContext({ id: 'proj-db' }),
      stored: {
        id: 'proj-db',
        targetDaw: 'fl_desktop',
        bpm: 120,
        musicalKey: 'C',
        scale: 'major',
      },
      snapshot: snapshotProject({
        id: 'proj-db',
        title: 'Odd edits',
        targetDaw: 'not-a-daw' as StudioSnapshot['project']['targetDaw'],
        bpm: 999,
        musicalKey: 'H#',
        scale: 'lydian+',
        loopBars: 4,
        isPlaying: false,
        currentBeat: 0,
        isDirty: true,
        isSandbox: false,
        selectedTrackId: 'trk-1',
        selectedClipId: null,
      }),
    });
    expect(resolved.targetDaw).toBe('fl_desktop');
    expect(resolved.bpm).toBe(120);
    expect(resolved.musicalKey).toBe('C');
    expect(resolved.scale).toBe('major');
  });
});
