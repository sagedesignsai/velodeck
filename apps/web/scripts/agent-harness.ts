/**
 * Headless VeloDeck co-producer runner.
 *
 * Runs the real producer agent against the real Studio Zustand store with no
 * browser, HTTP server, auth, or database required. Browser-bound tools are
 * executed in-process, and generated beats are applied like the Co-Producer
 * panel does. Every step is printed and written to a JSONL trace.
 */
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  isChatCapableModelId,
  isModelProviderConfigured,
  resolveDefaultModelId,
  type MidiPersistenceResult,
  type ProducerAgentContext,
  type ProviderModelId,
} from '@velodeck/ai-services';
import type { StudioSnapshot } from '@velodeck/shared';
import { useStudioStore } from '@/stores/use-studio-store';
import {
  createInMemoryMemoryPort,
  runHeadlessAgent,
  type HeadlessAgentEvent,
} from '@/lib/ai/headless-agent';
import {
  initializeHeadlessStudio,
  restoreHeadlessStudioState,
  serializeHeadlessStudioState,
  type GeneratedTrackApplyMode,
  type HeadlessApprovalPolicy,
  type SerializedStudioState,
} from '@/lib/ai/headless-studio';

interface CliOptions {
  prompts: string[];
  modelId?: string;
  outDir?: string;
  traceFile?: string;
  stateIn?: string;
  stateOut?: string;
  memoryIn?: string;
  envFile?: string;
  approveAll: boolean;
  approveActions: string[];
  applyGenerated: GeneratedTrackApplyMode;
  guest: boolean;
  showReasoning: boolean;
  maxRequestsPerTurn: number;
  bpm: number;
  musicalKey: string;
  scale: string;
  loopBars: number;
  title: string;
  projectId: string;
  json: boolean;
  debug: boolean;
  help: boolean;
}

const USAGE = `VeloDeck headless co-producer harness

Usage:
  pnpm --filter @velodeck/web agent:run -- --prompt "<prompt>"
  pnpm agent:run -- --prompt "<first turn>" --prompt "<follow-up turn>"
  pnpm agent:run -- "<single prompt>"

Options:
  -p, --prompt <text>          Add a user turn (repeat for multi-turn sessions)
  --model <provider:model>     Chat model id (defaults to VELODECK_MODEL_ID or first configured provider)
  --out-dir <dir>              Artifact folder (default: /tmp/opencode/velodeck-agent/<timestamp>)
  --trace <file>               JSONL trace file (default: <out-dir>/trace.jsonl)
  --state-in <file>            Restore Studio state saved by a previous run
  --state-out <file>           Save final Studio state (default: <out-dir>/studio-state.json)
  --memory-in <file>           Seed durable memory from a JSON { path: content } file
  --env-file <file>            Env file to load (default: apps/web/.env.local)
  --approve                    Auto-approve commands that need approval
  --approve-actions <a,b>      Auto-approve only the listed command actions
  --apply-generated <mode>     auto | append | replace | none (default: auto)
  --guest                      Run as a guest session (no memory/persistence)
  --bpm <n> --key <key> --scale <scale> --loop-bars <n> --title <title>
  --project-id <id>            Project id for a fresh headless Studio
  --max-requests <n>           Safety limit per turn (default: 16)
  --show-reasoning             Print reasoning deltas when the model emits them
  --json                       Print JSONL events to stdout instead of readable steps
  --debug                      Print stack traces on failure
  -h, --help                   Show this help

The harness bypasses HTTP, auth, Postgres, and object storage. Delivery
commands (save_project/export_stem) and review_studio_audio are browser-only and
return clear failures instead of faking success. Generated MIDI, SFX, and
speech artifacts are written under --out-dir.`;

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    prompts: [],
    approveAll: false,
    approveActions: [],
    applyGenerated: 'auto',
    guest: false,
    showReasoning: false,
    maxRequestsPerTurn: 16,
    bpm: 120,
    musicalKey: 'C',
    scale: 'minor',
    loopBars: 4,
    title: 'Headless Studio Session',
    projectId: 'headless-project',
    json: false,
    debug: false,
    help: false,
  };
  const positional: string[] = [];

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]!;
    if (token === '--') continue;
    if (!token.startsWith('-')) {
      positional.push(token);
      continue;
    }
    const equalsAt = token.indexOf('=');
    const name = equalsAt === -1 ? token : token.slice(0, equalsAt);
    const inlineValue = equalsAt === -1 ? undefined : token.slice(equalsAt + 1);
    const readValue = (): string => {
      if (inlineValue !== undefined) return inlineValue;
      const next = argv[index + 1];
      if (next === undefined) throw new Error(`Missing value for ${name}.`);
      index += 1;
      return next;
    };

    switch (name) {
      case '-p':
      case '--prompt':
        options.prompts.push(readValue());
        break;
      case '--model':
        options.modelId = readValue();
        break;
      case '--out-dir':
        options.outDir = readValue();
        break;
      case '--trace':
        options.traceFile = readValue();
        break;
      case '--state-in':
        options.stateIn = readValue();
        break;
      case '--state-out':
        options.stateOut = readValue();
        break;
      case '--memory-in':
        options.memoryIn = readValue();
        break;
      case '--env-file':
        options.envFile = readValue();
        break;
      case '--approve':
        options.approveAll = true;
        break;
      case '--approve-actions':
        options.approveActions.push(
          ...readValue()
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean),
        );
        break;
      case '--apply-generated': {
        const value = readValue();
        if (
          value !== 'auto' &&
          value !== 'append' &&
          value !== 'replace' &&
          value !== 'none'
        ) {
          throw new Error(
            '--apply-generated must be auto, append, replace, or none.',
          );
        }
        options.applyGenerated = value;
        break;
      }
      case '--guest':
        options.guest = true;
        break;
      case '--show-reasoning':
        options.showReasoning = true;
        break;
      case '--max-requests': {
        const value = Number(readValue());
        if (!Number.isInteger(value) || value < 1) {
          throw new Error('--max-requests must be a positive integer.');
        }
        options.maxRequestsPerTurn = value;
        break;
      }
      case '--bpm': {
        const value = Number(readValue());
        if (!Number.isInteger(value) || value < 40 || value > 240) {
          throw new Error('--bpm must be an integer between 40 and 240.');
        }
        options.bpm = value;
        break;
      }
      case '--key':
        options.musicalKey = readValue();
        break;
      case '--scale':
        options.scale = readValue();
        break;
      case '--loop-bars': {
        const value = Number(readValue());
        if (!Number.isInteger(value) || value < 1 || value > 16) {
          throw new Error('--loop-bars must be an integer between 1 and 16.');
        }
        options.loopBars = value;
        break;
      }
      case '--title':
        options.title = readValue();
        break;
      case '--project-id':
        options.projectId = readValue();
        break;
      case '--json':
        options.json = true;
        break;
      case '--debug':
        options.debug = true;
        break;
      case '-h':
      case '--help':
        options.help = true;
        break;
      default:
        throw new Error(`Unknown option: ${name}`);
    }
  }

  if (positional.length > 0) {
    options.prompts.push(positional.join(' '));
  }
  return options;
}

function loadEnvironment(options: CliOptions, webRoot: string): void {
  if (options.envFile) {
    const envPath = resolve(options.envFile);
    if (!existsSync(envPath)) {
      throw new Error(`Env file not found: ${envPath}`);
    }
    process.loadEnvFile(envPath);
    return;
  }
  const candidates = [
    join(webRoot, '.env.local'),
    join(webRoot, '..', '..', '.env.local'),
  ];
  for (const envPath of candidates) {
    if (existsSync(envPath)) process.loadEnvFile(envPath);
  }
}

function sanitizeForTrace(
  value: unknown,
  depth = 0,
  key = '',
): unknown {
  if (typeof value === 'string') {
    if (/base64/i.test(key)) return `<base64 ${value.length} chars>`;
    return value.length > 4000
      ? `${value.slice(0, 4000)}… [${value.length} chars total]`
      : value;
  }
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return value.toISOString();
  if (depth > 8) return '[max depth]';
  if (Array.isArray(value)) {
    const shortArrayKeys = new Set([
      'notes',
      'previewNotes',
      'drumPads',
      'oscillators',
      'modMatrix',
      'lfos',
      'fx',
      'effects',
      'pitchClassCounts',
    ]);
    const limit = shortArrayKeys.has(key) ? 8 : 40;
    if (value.length <= limit) {
      return value.map((item) => sanitizeForTrace(item, depth + 1, key));
    }
    return [
      ...value
        .slice(0, limit)
        .map((item) => sanitizeForTrace(item, depth + 1, key)),
      `… ${value.length - limit} more items (${value.length} total)`,
    ];
  }
  const record = value as Record<string, unknown>;
  const output: Record<string, unknown> = {};
  for (const [entryKey, entryValue] of Object.entries(record)) {
    output[entryKey] = sanitizeForTrace(entryValue, depth + 1, entryKey);
  }
  return output;
}

function truncate(value: string, max: number): string {
  const singleLine = value.replace(/\s+/g, ' ').trim();
  return singleLine.length > max
    ? `${singleLine.slice(0, max)}…`
    : singleLine;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function summarizeInput(input: unknown): string {
  if (!isRecord(input)) return truncate(JSON.stringify(input), 400);
  const command = input.command;
  if (isRecord(command) && typeof command.action === 'string') {
    const rest = Object.fromEntries(
      Object.entries(command).filter(([key]) => key !== 'action'),
    );
    const restJson = Object.keys(rest).length > 0 ? ` ${JSON.stringify(rest)}` : '';
    return `${command.action}${truncate(restJson, 420)}`;
  }
  return truncate(JSON.stringify(input), 420);
}

function summarizeSnapshot(snapshot: StudioSnapshot): string {
  const project = snapshot.project;
  return [
    `${project.bpm} BPM`,
    `${project.musicalKey} ${project.scale}`,
    `${project.loopBars}-bar loop`,
    `${snapshot.tracks.length} track(s)`,
    `selected=${project.selectedTrackId ?? 'none'}`,
    `dirty=${String(project.isDirty)}`,
  ].join(' · ');
}

function summarizeToolOutput(toolName: string, output: unknown): string {
  if (!isRecord(output)) return truncate(JSON.stringify(output), 500);

  if (isRecord(output.snapshot)) {
    return `${output.success === false ? 'failed' : 'ok'} · ${summarizeSnapshot(output.snapshot as unknown as StudioSnapshot)}`;
  }

  const parts: string[] = [];
  if ('success' in output) parts.push(`success=${String(output.success)}`);
  if (typeof output.action === 'string') parts.push(`action=${output.action}`);
  if (typeof output.code === 'string') parts.push(`code=${output.code}`);
  if (typeof output.summary === 'string' && output.summary) {
    parts.push(truncate(output.summary, 360));
  } else if (typeof output.message === 'string' && output.message) {
    parts.push(truncate(output.message, 360));
  }
  if (typeof output.reason === 'string' && output.reason) {
    parts.push(truncate(output.reason, 240));
  }
  if (output.persisted !== undefined) {
    parts.push(`persisted=${String(output.persisted)}`);
  }
  if (Array.isArray(output.previewStems)) {
    const roles = output.previewStems
      .map((stem) =>
        isRecord(stem)
          ? `${String(stem.trackRole ?? '?')}:${String(stem.fileName ?? '?')}`
          : '?',
      )
      .join(', ');
    parts.push(`stems=${output.previewStems.length} [${roles}]`);
  }
  if (Array.isArray(output.artifactIds)) {
    parts.push(`files=${output.artifactIds.length}`);
  }
  const styleId =
    typeof output.styleProfileId === 'string'
      ? output.styleProfileId
      : isRecord(output.styleProfile) && typeof output.styleProfile.id === 'string'
        ? output.styleProfile.id
        : undefined;
  if (styleId) parts.push(`style=${styleId}`);
  if (Array.isArray(output.references)) {
    parts.push(`references=${output.references.length}`);
  }
  if (Array.isArray(output.results)) parts.push(`results=${output.results.length}`);
  if (Array.isArray(output.files)) parts.push(`files=${output.files.length}`);
  if (Array.isArray(output.notes)) parts.push(`notes=${output.notes.length}`);
  if (typeof output.noteCount === 'number') {
    parts.push(`noteCount=${output.noteCount}`);
  }
  if (typeof output.available === 'boolean') {
    parts.push(`available=${String(output.available)}`);
  }

  if (parts.length > 0) return parts.join(' · ');
  const label = toolName.replaceAll('_', ' ');
  return truncate(`${label}: ${JSON.stringify(output)}`, 500);
}

function formatUsage(usage: {
  inputTokens: number;
  outputTokens: number;
}): string {
  return `${usage.inputTokens} in / ${usage.outputTokens} out tokens`;
}

function createFilePorts(outDir: string): {
  persistMidiStems: NonNullable<ProducerAgentContext['persistMidiStems']>;
  persistSfx: NonNullable<ProducerAgentContext['persistSfx']>;
  persistSpeechAudio: NonNullable<ProducerAgentContext['persistSpeechAudio']>;
} {
  const persistMidiStems: NonNullable<
    ProducerAgentContext['persistMidiStems']
  > = async (stems, { packId }) => {
    const artifactIds: string[] = [];
    const failedFiles: string[] = [];
    const dir = join(outDir, 'stems', packId);
    for (const stem of stems) {
      if (!/^[a-zA-Z0-9_-]+\.mid$/i.test(stem.fileName)) {
        failedFiles.push(stem.fileName);
        continue;
      }
      try {
        mkdirSync(dir, { recursive: true });
        writeFileSync(
          join(dir, stem.fileName),
          Buffer.from(stem.midiBase64, 'base64'),
        );
        artifactIds.push(`stems/${packId}/${stem.fileName}`);
      } catch {
        failedFiles.push(stem.fileName);
      }
    }
    return {
      success: artifactIds.length === stems.length,
      persisted: artifactIds.length > 0,
      packId,
      artifactIds,
      failedFiles,
      ...(failedFiles.length > 0
        ? { reason: 'Some generated MIDI stems could not be written.' }
        : {}),
    } satisfies MidiPersistenceResult;
  };

  const writeBlob = async (
    kind: 'sfx' | 'voice',
    fileName: string,
    bytes: Uint8Array,
  ): Promise<{ key: string; url: string }> => {
    const safeName = basename(fileName);
    const dir = join(outDir, kind);
    mkdirSync(dir, { recursive: true });
    const absolutePath = join(dir, safeName);
    writeFileSync(absolutePath, bytes);
    return {
      key: `${kind}/${safeName}`,
      url: pathToFileURL(absolutePath).href,
    };
  };

  return {
    persistMidiStems,
    persistSfx: (fileName, bytes) => writeBlob('sfx', fileName, bytes),
    persistSpeechAudio: (fileName, bytes) => writeBlob('voice', fileName, bytes),
  };
}

function formatStudioSummary(): string[] {
  const state = useStudioStore.getState();
  const lines: string[] = [];
  const style = state.activeStyleProfile
    ? `${state.activeStyleProfile.id} v${state.activeStyleProfile.version}`
    : 'none';
  lines.push(
    `Studio: "${state.title}" · ${state.musicalKey} ${state.scale} · ${state.bpm} BPM · ${state.loopBars}-bar loop · style=${style}`,
  );
  lines.push(
    `History: canUndo=${String(state.canUndo)} · canRedo=${String(state.canRedo)} · dirty=${String(state.isDirty)}`,
  );
  if (state.tracks.length === 0) {
    lines.push('Tracks: (empty)');
    return lines;
  }
  lines.push(`Tracks (${state.tracks.length}):`);
  for (const track of state.tracks) {
    const clips = track.arrangementClips?.length ?? 0;
    lines.push(
      `  - ${track.name} [${track.role}] · ${track.bars} bars · ${track.notes.length} notes · ${clips} clip(s) · vol ${track.volume}${track.muted ? ' · muted' : ''}${track.solo ? ' · solo' : ''}`,
    );
  }
  return lines;
}

async function main(): Promise<number> {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(USAGE);
    return 0;
  }
  if (options.prompts.length === 0) {
    console.error('No prompt provided. Use --prompt "..." or pass a prompt argument.');
    console.error(`\n${USAGE}`);
    return 2;
  }

  const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  loadEnvironment(options, webRoot);

  const modelId = options.modelId as ProviderModelId | undefined;
  if (modelId) {
    if (!isChatCapableModelId(modelId)) {
      console.error(`Model "${modelId}" is not a supported chat model.`);
      return 2;
    }
    if (!isModelProviderConfigured(modelId)) {
      console.error(
        `Model provider for "${modelId}" is not configured in the loaded environment.`,
      );
      return 2;
    }
  }
  const resolvedModelId = modelId ?? resolveDefaultModelId();

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outDir = resolve(
    options.outDir ?? join('/tmp/opencode/velodeck-agent', timestamp),
  );
  mkdirSync(outDir, { recursive: true });
  const tracePath = resolve(options.traceFile ?? join(outDir, 'trace.jsonl'));
  mkdirSync(dirname(tracePath), { recursive: true });
  writeFileSync(tracePath, '');
  const statePath = resolve(
    options.stateOut ?? join(outDir, 'studio-state.json'),
  );
  mkdirSync(dirname(statePath), { recursive: true });

  if (options.stateIn) {
    const statePathIn = resolve(options.stateIn);
    const raw = JSON.parse(readFileSync(statePathIn, 'utf8')) as SerializedStudioState;
    if (raw?.version !== 1 || !Array.isArray(raw.tracks)) {
      throw new Error(
        `State file ${statePathIn} is not a version 1 headless Studio state.`,
      );
    }
    restoreHeadlessStudioState(raw);
  } else {
    initializeHeadlessStudio({
      projectId: options.projectId,
      title: options.title,
      bpm: options.bpm,
      musicalKey: options.musicalKey,
      scale: options.scale,
      loopBars: options.loopBars,
    });
  }

  let memorySeed: Record<string, string> = {};
  if (options.memoryIn) {
    const memoryPathIn = resolve(options.memoryIn);
    const raw = JSON.parse(readFileSync(memoryPathIn, 'utf8'));
    if (!isRecord(raw)) throw new Error('Memory seed must be a JSON object.');
    memorySeed = Object.fromEntries(
      Object.entries(raw).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string',
      ),
    );
  }
  const memory = createInMemoryMemoryPort(memorySeed);
  const ports = createFilePorts(outDir);
  const approvalPolicy: HeadlessApprovalPolicy = options.approveAll
    ? 'approve'
    : (action) => options.approveActions.includes(action);

  let textOpen = false;
  let reasoningOpen = false;
  const flushTextLine = () => {
    if (textOpen) {
      process.stdout.write('\n');
      textOpen = false;
    }
    if (reasoningOpen) {
      process.stdout.write('\n');
      reasoningOpen = false;
    }
  };

  const handleEvent = (event: HeadlessAgentEvent): void => {
    const sanitized = sanitizeForTrace(event) as Record<string, unknown>;
    appendFileSync(tracePath, `${JSON.stringify(sanitized)}\n`);
    if (options.json) {
      process.stdout.write(`${JSON.stringify(sanitized)}\n`);
      return;
    }

    switch (event.type) {
      case 'turn-start':
        flushTextLine();
        console.log(`\n▶ Turn ${event.turn}: ${event.prompt}`);
        break;
      case 'request-start':
        flushTextLine();
        console.log(
          `  ↳ request ${event.request} · ${event.projectContext.musicalKey} ${event.projectContext.scale} · ${event.projectContext.bpm} BPM · ${event.trackCount} track(s)`,
        );
        break;
      case 'text-delta':
        if (!textOpen) {
          process.stdout.write('  assistant: ');
          textOpen = true;
        }
        process.stdout.write(event.text);
        break;
      case 'reasoning-delta':
        if (!options.showReasoning) break;
        if (!reasoningOpen) {
          process.stdout.write('  reasoning: ');
          reasoningOpen = true;
        }
        process.stdout.write(event.text);
        break;
      case 'tool-call':
        flushTextLine();
        console.log(`  · ${event.toolName} ${summarizeInput(event.input)}`);
        break;
      case 'tool-result': {
        flushTextLine();
        const failed =
          isRecord(event.output) && event.output.success === false;
        const duration =
          event.durationMs !== undefined ? ` (${event.durationMs}ms)` : '';
        const source = event.source === 'headless' ? ' [headless]' : '';
        console.log(
          `  ${failed ? '✗' : '✓'} ${event.toolName}${source}${duration} → ${summarizeToolOutput(event.toolName, event.output)}`,
        );
        break;
      }
      case 'tool-error':
        flushTextLine();
        console.log(
          `  ✗ ${event.toolName ?? 'tool'}${event.toolCallId ? ` (${event.toolCallId})` : ''} error: ${event.error}`,
        );
        break;
      case 'studio-applied':
        flushTextLine();
        console.log(
          `  ⚙ studio: ${event.mode === 'replace' ? 'replaced arrangement with' : 'appended'} ${event.trackIds.length} generated track(s)${event.profile ? ` · active style ${event.profile.id} v${event.profile.version}` : ''}`,
        );
        break;
      case 'request-finish':
        flushTextLine();
        console.log(
          `  ─ finish=${event.finishReason ?? 'unknown'}${event.stoppedBy ? ` · stoppedBy=${event.stoppedBy}` : ''} · ${formatUsage(event.usage)}`,
        );
        break;
      case 'turn-finish':
        flushTextLine();
        break;
      case 'step-finish':
        break;
      case 'error':
        flushTextLine();
        console.error(`  ! error: ${event.message}`);
        break;
    }
  };

  if (!options.json) {
    console.log(`VeloDeck headless agent · model=${resolvedModelId}`);
    console.log(`artifacts: ${outDir}`);
  }

  let exitCode = 0;
  let runError: unknown = null;
  let result: Awaited<ReturnType<typeof runHeadlessAgent>> | null = null;
  try {
    result = await runHeadlessAgent({
      prompts: options.prompts,
      modelId: modelId ?? resolvedModelId,
      isGuest: options.guest,
      memory,
      ...ports,
      approvalPolicy,
      applyGenerated: options.applyGenerated,
      maxRequestsPerTurn: options.maxRequestsPerTurn,
      onEvent: handleEvent,
    });
  } catch (error) {
    runError = error;
    exitCode = 1;
    const message = error instanceof Error ? error.message : String(error);
    appendFileSync(
      tracePath,
      `${JSON.stringify({ type: 'harness-error', message })}\n`,
    );
    flushTextLine();
    console.error(`\nHeadless run failed: ${message}`);
    if (options.debug && error instanceof Error && error.stack) {
      console.error(error.stack);
    }
  }

  // Always persist the final Studio state and memory for debugging.
  const finalState = serializeHeadlessStudioState();
  writeFileSync(statePath, `${JSON.stringify(finalState, null, 2)}\n`);
  const memoryPath = join(outDir, 'memory.json');
  writeFileSync(memoryPath, `${JSON.stringify(memory.exportFiles(), null, 2)}\n`);
  const studioLines = formatStudioSummary();

  if (options.json) {
    process.stdout.write(
      `${JSON.stringify(sanitizeForTrace({
        type: 'summary',
        ok: exitCode === 0,
        model: resolvedModelId,
        requests: result?.requests ?? null,
        usage: result?.usage ?? null,
        texts: result?.texts ?? [],
        studio: {
          projectId: finalState.projectId,
          title: finalState.title,
          bpm: finalState.bpm,
          musicalKey: finalState.musicalKey,
          scale: finalState.scale,
          loopBars: finalState.loopBars,
          activeStyleProfile: finalState.activeStyleProfile,
          trackCount: finalState.tracks.length,
          tracks: finalState.tracks.map((track) => ({
            id: track.id,
            name: track.name,
            role: track.role,
            bars: track.bars,
            noteCount: track.notes.length,
            clips: track.arrangementClips?.length ?? 0,
            volume: track.volume,
            muted: track.muted,
            solo: track.solo,
          })),
          canUndo: useStudioStore.getState().canUndo,
          canRedo: useStudioStore.getState().canRedo,
        },
        artifacts: {
          outDir,
          trace: tracePath,
          state: statePath,
          memory: memoryPath,
          stems: join(outDir, 'stems'),
        },
      }))}\n`,
    );
    return exitCode;
  }

  console.log('\n── Run summary ──');
  if (result) {
    console.log(
      `requests: ${result.requests} · ${formatUsage(result.usage)}`,
    );
  }
  for (const line of studioLines) console.log(line);
  console.log('Artifacts:');
  console.log(`  trace:  ${tracePath}`);
  console.log(`  state:  ${statePath}`);
  console.log(`  memory: ${memoryPath}`);
  console.log(`  stems:  ${join(outDir, 'stems')}`);
  if (finalState.tracks.length > 0) {
    const totalNotes = finalState.tracks.reduce(
      (sum, track) => sum + track.notes.length,
      0,
    );
    console.log(`  total notes: ${totalNotes}`);
  }
  if (runError) console.log('Status: failed');

  return exitCode;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    if (process.env.VELODECK_HARNESS_DEBUG === '1' && error instanceof Error) {
      console.error(error.stack);
    }
    process.exitCode = 1;
  });
