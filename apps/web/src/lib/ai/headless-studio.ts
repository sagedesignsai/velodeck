import type {
  ActiveStyleProfile,
  SandboxTrackPreset,
  SendBuses,
  StudioAudioReviewResult,
  StudioCommand,
  StudioCommandResult,
  StudioNotesInspectionResult,
  StudioPatch,
} from '@velodeck/shared';
import { useStudioStore } from '@/stores/use-studio-store';
import { extractGeneratedTracks } from './generated-tracks';
import {
  executeStudioCommand,
  executeStudioNotesInspection,
  planStudioCommandExecution,
} from './studio-commands';

export const HEADLESS_STUDIO_TOOL_NAMES = [
  'apply_studio_command',
  'inspect_studio_notes',
  'review_studio_audio',
] as const;

export type HeadlessStudioToolName = (typeof HEADLESS_STUDIO_TOOL_NAMES)[number];

export function isHeadlessStudioToolName(
  toolName: string,
): toolName is HeadlessStudioToolName {
  return (HEADLESS_STUDIO_TOOL_NAMES as readonly string[]).includes(toolName);
}

export type HeadlessApprovalPolicy =
  | 'deny'
  | 'approve'
  | ((action: StudioCommand['action']) => boolean);

export type GeneratedTrackApplyMode = 'auto' | 'append' | 'replace' | 'none';

export interface HeadlessStudioInitOptions {
  projectId?: string;
  title?: string;
  bpm?: number;
  musicalKey?: string;
  scale?: string;
  loopBars?: number;
  isSandbox?: boolean;
}

export interface SerializedStudioState {
  version: 1;
  projectId: string;
  title: string;
  bpm: number;
  musicalKey: string;
  scale: string;
  loopBars: number;
  isSandbox: boolean;
  tracks: SandboxTrackPreset[];
  customPatches: StudioPatch[];
  sendBuses: SendBuses;
  activeStyleProfile: ActiveStyleProfile | null;
}

/** Resets the real Zustand Studio store to a clean headless project. */
export function initializeHeadlessStudio(
  options: HeadlessStudioInitOptions = {},
): void {
  useStudioStore.getState().hydrateProject({
    projectId: options.projectId ?? 'headless-project',
    title: options.title ?? 'Headless Studio Session',
    bpm: options.bpm ?? 120,
    loopBars: options.loopBars ?? 4,
    musicalKey: options.musicalKey ?? 'C',
    scale: options.scale ?? 'minor',
    tracks: [],
    isSandbox: options.isSandbox ?? true,
  });
}

export function serializeHeadlessStudioState(): SerializedStudioState {
  const state = useStudioStore.getState();
  return {
    version: 1,
    projectId: state.projectId,
    title: state.title,
    bpm: state.bpm,
    musicalKey: state.musicalKey,
    scale: state.scale,
    loopBars: state.loopBars,
    isSandbox: state.isSandbox,
    tracks: state.tracks,
    customPatches: state.customPatches,
    sendBuses: state.sendBuses,
    activeStyleProfile: state.activeStyleProfile,
  };
}

/** Rehydrates the real Studio store from a serialized headless state. */
export function restoreHeadlessStudioState(
  state: SerializedStudioState,
): void {
  const studio = useStudioStore.getState();
  studio.hydrateProject({
    projectId: state.projectId,
    title: state.title,
    bpm: state.bpm,
    loopBars: state.loopBars,
    musicalKey: state.musicalKey,
    scale: state.scale,
    tracks: state.tracks,
    customPatches: state.customPatches,
    sendBuses: state.sendBuses,
    isSandbox: state.isSandbox,
  });
  studio.setActiveStyleProfile(state.activeStyleProfile);
}

function shouldApproveCommand(
  policy: HeadlessApprovalPolicy | undefined,
  command: StudioCommand,
): boolean {
  if (!policy || policy === 'deny') return false;
  if (policy === 'approve') return true;
  return policy(command.action);
}

/**
 * Executes one browser-bound Studio tool against the real Studio store.
 * Delivery and audio-review workflows stay browser-only and report that
 * clearly instead of faking a success acknowledgement.
 */
export function executeHeadlessStudioTool(
  toolName: HeadlessStudioToolName,
  input: unknown,
  options: { approvalPolicy?: HeadlessApprovalPolicy } = {},
): StudioCommandResult | StudioNotesInspectionResult | StudioAudioReviewResult {
  if (toolName === 'inspect_studio_notes') {
    return executeStudioNotesInspection(input);
  }

  if (toolName === 'review_studio_audio') {
    return {
      success: false,
      code: 'review_unavailable',
      message:
        'Audio review requires the browser audio renderer. No audio was sent in headless mode.',
    };
  }

  const rawCommand =
    input && typeof input === 'object' && 'command' in input
      ? (input as { command: unknown }).command
      : input;
  const plan = planStudioCommandExecution(rawCommand);
  const command = plan.command;
  if (plan.kind === 'invalid' || !command) {
    return {
      success: false,
      action: 'unknown',
      code: 'invalid_state',
      message: 'The requested Studio command did not pass validation.',
    };
  }

  if (plan.kind === 'delivery') {
    return {
      success: false,
      action: command.action,
      code: 'execution_failed',
      message: `${command.action} requires the browser delivery workflow and was not executed in headless mode.`,
    };
  }

  if (plan.kind === 'approval') {
    if (!shouldApproveCommand(options.approvalPolicy, command)) {
      return {
        success: false,
        action: command.action,
        code: 'approval_denied',
        message:
          'The headless approval policy declined this change; the Studio was not modified.',
      };
    }
    return executeStudioCommand(command, { approvalGranted: true });
  }

  return executeStudioCommand(command);
}

export interface GeneratedTrackApplicationResult {
  applied: boolean;
  mode: 'append' | 'replace';
  trackIds: string[];
  profile: ActiveStyleProfile | null;
}

/** Mirrors the browser panel: generated MIDI becomes playable Studio tracks. */
export function applyGeneratedTracksFromToolOutput(
  toolName: string,
  toolCallId: string,
  output: unknown,
  applyMode: GeneratedTrackApplyMode = 'auto',
): GeneratedTrackApplicationResult {
  const empty: GeneratedTrackApplicationResult = {
    applied: false,
    mode: 'append',
    trackIds: [],
    profile: null,
  };
  if (applyMode === 'none') return empty;

  const generated = extractGeneratedTracks(toolName, toolCallId, output);
  if (!generated || generated.tracks.length === 0) return empty;

  const studio = useStudioStore.getState();
  const replace =
    applyMode === 'replace' ||
    (applyMode === 'auto' &&
      toolName === 'compose_original_beat' &&
      studio.tracks.length === 0);

  studio.setTracks(
    replace ? generated.tracks : [...studio.tracks, ...generated.tracks],
  );
  if (generated.profile) {
    studio.setActiveStyleProfile(generated.profile);
  }

  return {
    applied: true,
    mode: replace ? 'replace' : 'append',
    trackIds: generated.tracks.map((track) => track.id),
    profile: generated.profile,
  };
}
