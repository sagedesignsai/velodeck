import { describe, expect, it } from 'vitest';
import type { ProjectContext, StudioSnapshot } from '@velodeck/shared';
import { resolveAgentProjectContext } from './project-context';

function requestedContext(overrides: Partial<ProjectContext> = {}): ProjectContext {
  return {
    id: 'proj-client',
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
        bpm: 120,
        musicalKey: 'C',
        scale: 'major',
      },
      snapshot: undefined,
    });
    expect(resolved).toEqual({
      id: 'proj-db',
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
        bpm: 120,
        musicalKey: 'C',
        scale: 'major',
      },
      snapshot: snapshotProject({
        id: 'proj-db',
        title: 'Live edits',
        bpm: 128,
        musicalKey: 'F#',
        scale: 'dorian',
        loopBars: 8,
        isDirty: true,
      }),
    });
    expect(resolved.bpm).toBe(128);
    expect(resolved.musicalKey).toBe('F#');
    expect(resolved.scale).toBe('dorian');
    expect(resolved.id).toBe('proj-db');
  });

  it('ignores snapshots that belong to another project', () => {
    const resolved = resolveAgentProjectContext({
      requested: requestedContext({ id: 'proj-db' }),
      stored: {
        id: 'proj-db',
        bpm: 120,
        musicalKey: 'C',
        scale: 'major',
      },
      snapshot: snapshotProject({
        id: 'proj-other',
        title: 'Other',
        bpm: 90,
        musicalKey: 'G',
        scale: 'blues',
      }),
    });
    expect(resolved.bpm).toBe(120);
    expect(resolved.musicalKey).toBe('C');
  });

  it('applies live guest sandbox settings when no stored project exists', () => {
    const resolved = resolveAgentProjectContext({
      requested: requestedContext({ id: 'sandbox-1', bpm: 100 }),
      stored: null,
      snapshot: snapshotProject({
        id: 'sandbox-1',
        title: 'Guest jam',
        bpm: 104,
        musicalKey: 'E',
        scale: 'pentatonic_minor',
        isPlaying: true,
        currentBeat: 2,
        isDirty: true,
        isSandbox: true,
      }),
    });
    expect(resolved.bpm).toBe(104);
    expect(resolved.musicalKey).toBe('E');
    expect(resolved.scale).toBe('pentatonic_minor');
    expect(resolved.id).toBe('sandbox-1');
  });

  it('drops malformed snapshot values instead of failing the whole request', () => {
    const resolved = resolveAgentProjectContext({
      requested: requestedContext({ id: 'proj-db' }),
      stored: {
        id: 'proj-db',
        bpm: 120,
        musicalKey: 'C',
        scale: 'major',
      },
      snapshot: snapshotProject({
        id: 'proj-db',
        title: 'Odd edits',
        bpm: 999,
        musicalKey: 'H#',
        scale: 'lydian+',
        isDirty: true,
      }),
    });
    expect(resolved.bpm).toBe(120);
    expect(resolved.musicalKey).toBe('C');
    expect(resolved.scale).toBe('major');
  });
});
