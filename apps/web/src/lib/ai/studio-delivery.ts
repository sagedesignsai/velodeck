'use client';

import {
  StudioCommandSchema,
  type StudioCommandResult,
} from '@velodeck/shared';
import {
  encodeMidiFromNotes,
  encodeWavFromAudioBuffer,
  expandArrangementNotes,
  renderTrackOffline,
} from '@velodeck/audio-engine';
import { getAuthHeaders } from '@/lib/auth-client';
import {
  formatMissingSamplesError,
  preloadTrackSamples,
} from '@/lib/sampler-samples';
import { useStudioStore } from '@/stores/use-studio-store';

export interface StudioDeliveryOptions {
  isGuest: boolean;
  /** Called when a signed-in action is requested from the guest sandbox. */
  onRequireAuth?: () => void;
  /** Called after a sandbox project is persisted for the first time. */
  onProjectCreated?: (projectId: string) => void;
}

function deliveryFailure(
  action: 'save_project' | 'export_stem',
  message: string,
): StudioCommandResult {
  return { success: false, action, code: 'execution_failed', message };
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

/**
 * Browser-only Studio delivery workflow: persisting a project and starting a
 * stem download. Results distinguish "download started" and "saved" from
 * failures; a started download is never reported as a confirmed file write.
 */
export async function executeStudioDeliveryCommand(
  input: unknown,
  options: StudioDeliveryOptions,
): Promise<StudioCommandResult> {
  const parsed = StudioCommandSchema.safeParse(input);
  if (!parsed.success || (parsed.data.action !== 'save_project' && parsed.data.action !== 'export_stem')) {
    return {
      success: false,
      action: 'unknown',
      code: 'invalid_state',
      message: 'The requested delivery command did not pass validation.',
    };
  }
  const command = parsed.data;

  if (command.action === 'save_project') {
    if (options.isGuest) {
      options.onRequireAuth?.();
      return {
        success: false,
        action: command.action,
        code: 'invalid_state',
        message: 'Saving requires a signed-in session; the Studio opened the sign-in prompt.',
      };
    }

    const state = useStudioStore.getState();
    const title = state.title.trim() || 'Untitled Session';
    let targetId = state.projectId;
    state.setSaving(true);
    try {
      if (state.isSandbox) {
        const createRes = await fetch('/api/projects', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAuthHeaders(),
          },
          body: JSON.stringify({
            title,
            bpm: state.bpm,
            loopBars: state.loopBars,
            musicalKey: state.musicalKey,
            scale: state.scale,
          }),
        });
        if (!createRes.ok) {
          return deliveryFailure(
            command.action,
            'The project could not be created for saving.',
          );
        }
        const created = (await createRes.json()) as { project: { id: string } };
        targetId = created.project.id;
      }

      const saveRes = await fetch(`/api/projects/${targetId}/save`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          title,
          bpm: state.bpm,
          loopBars: state.loopBars,
          musicalKey: state.musicalKey,
          scale: state.scale,
          tracks: state.tracks.map((track) => ({
            id: track.id,
            name: track.name,
            role: track.role,
            fileName: track.fileName,
            bars: track.bars,
            volume: track.volume,
            muted: track.muted,
            solo: track.solo,
            notes: track.notes,
            arrangementClips: track.arrangementClips,
            synthPatch: track.synthPatch,
            samplerPatch: track.samplerPatch,
            drumKit: track.drumKit,
            effects: track.effects,
            sends: track.sends,
            scaleOverride: track.scaleOverride,
          })),
          customPatches: state.customPatches,
          sendBuses: state.sendBuses,
        }),
      });
      if (!saveRes.ok) {
        return deliveryFailure(command.action, 'The Studio project could not be saved.');
      }
      useStudioStore.getState().markSaved();
      if (state.isSandbox) options.onProjectCreated?.(targetId);
      return {
        success: true,
        action: command.action,
        summary: state.isSandbox
          ? `Saved the sandbox session as a new project (${title}).`
          : `Saved the project (${title}).`,
        projectDirty: false,
        savedProjectId: targetId,
      };
    } catch {
      return deliveryFailure(command.action, 'Saving failed before reaching the server.');
    } finally {
      useStudioStore.getState().setSaving(false);
    }
  }

  if (options.isGuest) {
    options.onRequireAuth?.();
    return {
      success: false,
      action: command.action,
      code: 'invalid_state',
      message: 'Stem export requires a signed-in session; the Studio opened the sign-in prompt.',
    };
  }

  const state = useStudioStore.getState();
  const track = state.tracks.find((item) => item.id === command.trackId);
  if (!track) {
    return {
      success: false,
      action: command.action,
      code: 'target_not_found',
      message: 'That track is no longer in the Studio.',
    };
  }

  try {
    if (command.format === 'midi') {
      const exportProfile = command.exportProfile ?? 'general_midi';
      const channel = track.role === 'drums' && exportProfile !== 'fl_desktop' ? 9 : 0;
      const midiBlob = encodeMidiFromNotes(
        expandArrangementNotes(track.notes, track.arrangementClips),
        state.bpm,
        channel,
      );
      downloadBlob(midiBlob, track.fileName);
    } else {
      const preload = await preloadTrackSamples([track]);
      if (!preload.ok) {
        return deliveryFailure(
          command.action,
          formatMissingSamplesError(preload.missing),
        );
      }
      const buffer = await renderTrackOffline(
        track,
        state.bpm,
        state.loopBars,
        48000,
        state.sendBuses,
      );
      const wavBlob = encodeWavFromAudioBuffer(buffer);
      downloadBlob(wavBlob, track.fileName.replace(/\.mid$/i, '.wav'));
    }
  } catch {
    return deliveryFailure(
      command.action,
      `The ${command.format.toUpperCase()} export could not be rendered.`,
    );
  }

  return {
    success: true,
    action: command.action,
    summary: `Started the ${command.format.toUpperCase()} download for ${track.name} (${track.fileName}).`,
    projectDirty: state.isDirty,
    downloadStarted: true,
  };
}
