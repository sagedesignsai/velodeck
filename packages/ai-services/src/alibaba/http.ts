import { isIP } from 'node:net';
import {
  AlibabaProviderConfigError,
  requireAlibabaProviderConfig,
  type AlibabaProviderConfig,
} from './config';

export class AlibabaApiError extends Error {
  readonly status: number;
  readonly requestId?: string;

  constructor(message: string, status: number, requestId?: string) {
    super(message);
    this.name = 'AlibabaApiError';
    this.status = status;
    this.requestId = requestId;
  }
}

export interface AlibabaUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  imageCount?: number;
  durationSeconds?: number;
  characters?: number;
  width?: number;
  height?: number;
}

export interface AlibabaSpeechResult {
  model: string;
  usage: AlibabaUsage;
  requestId?: string;
}

export interface AlibabaTranscriptionResult extends AlibabaSpeechResult {
  transcript: string;
  durationSeconds?: number;
  sentences?: unknown[];
}

export interface AlibabaSynthesisResult extends AlibabaSpeechResult {
  bytes: Uint8Array;
  contentType: string;
  format: 'mp3' | 'pcm' | 'wav' | 'opus';
  characters: number;
}

export interface AlibabaImageResult {
  model: string;
  images: Array<{
    bytes: Uint8Array;
    contentType: string;
    width?: number;
    height?: number;
  }>;
  usage: AlibabaUsage;
  requestId?: string;
}

export type AlibabaVideoModel =
  | 'happywan'
  | 'wan3.0-video'
  | 'happyhorse-1.1-t2v';

export type AlibabaVideoTaskStatus =
  | 'PENDING'
  | 'RUNNING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'CANCELED'
  | 'UNKNOWN';

export interface AlibabaVideoTask {
  taskId: string;
  status: AlibabaVideoTaskStatus;
  videoUrl?: string;
  errorCode?: string;
  requestId?: string;
}

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : {};
}

function asFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

function readUsage(value: unknown): AlibabaUsage {
  const usage = asRecord(value);
  return {
    ...(asFiniteNumber(usage.input_tokens) !== undefined
      ? { inputTokens: asFiniteNumber(usage.input_tokens) }
      : {}),
    ...(asFiniteNumber(usage.output_tokens) !== undefined
      ? { outputTokens: asFiniteNumber(usage.output_tokens) }
      : {}),
    ...(asFiniteNumber(usage.total_tokens) !== undefined
      ? { totalTokens: asFiniteNumber(usage.total_tokens) }
      : {}),
    ...(asFiniteNumber(usage.image_count) !== undefined
      ? { imageCount: asFiniteNumber(usage.image_count) }
      : {}),
    ...(asFiniteNumber(usage.duration) !== undefined
      ? { durationSeconds: asFiniteNumber(usage.duration) }
      : {}),
    ...(asFiniteNumber(usage.characters) !== undefined
      ? { characters: asFiniteNumber(usage.characters) }
      : {}),
    ...(asFiniteNumber(usage.width) !== undefined
      ? { width: asFiniteNumber(usage.width) }
      : {}),
    ...(asFiniteNumber(usage.height) !== undefined
      ? { height: asFiniteNumber(usage.height) }
      : {}),
  };
}

function getRequestId(payload: unknown): string | undefined {
  const requestId = asRecord(payload).request_id;
  return typeof requestId === 'string' ? requestId : undefined;
}

function contentTypeForFormat(format: string): string {
  switch (format) {
    case 'mp3':
      return 'audio/mpeg';
    case 'wav':
      return 'audio/wav';
    case 'opus':
      return 'audio/opus';
    default:
      return 'application/octet-stream';
  }
}

function parsePublicHttpsUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new AlibabaApiError('Alibaba returned an invalid media URL.', 502);
  }
  const hostname = url.hostname.toLowerCase();
  if (
    url.protocol !== 'https:' ||
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname === 'metadata.google.internal' ||
    isIP(hostname)
  ) {
    throw new AlibabaApiError('Alibaba returned an invalid media URL.', 502);
  }
  return url;
}

function sanitizedProviderError(status: number, payload: unknown): AlibabaApiError {
  const requestId = getRequestId(payload);
  return new AlibabaApiError(
    `Alibaba request failed with HTTP ${status}${requestId ? ` (request ${requestId})` : ''}.`,
    status,
    requestId,
  );
}

async function postJson(
  config: AlibabaProviderConfig,
  path: string,
  body: JsonRecord,
  options?: { headers?: Record<string, string>; signal?: AbortSignal },
): Promise<{ response: Response; payload: JsonRecord }> {
  const response = await fetch(`${config.nativeBaseUrl}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
      ...options?.headers,
    },
    body: JSON.stringify(body),
    signal: options?.signal,
  });

  let payload: unknown = {};
  try {
    payload = await response.json();
  } catch {
    payload = {};
  }
  if (!response.ok) throw sanitizedProviderError(response.status, payload);
  return { response, payload: asRecord(payload) };
}

export function getAlibabaAdapterConfig(): AlibabaProviderConfig {
  try {
    return requireAlibabaProviderConfig();
  } catch (error) {
    if (error instanceof AlibabaProviderConfigError) throw error;
    throw new AlibabaProviderConfigError(
      'Alibaba provider configuration is invalid.',
    );
  }
}

export async function transcribeWithAlibaba(options: {
  bytes: Uint8Array;
  mimeType: string;
  format: 'wav' | 'mp3' | 'opus';
  sampleRate?: number;
  languageHints?: string[];
  signal?: AbortSignal;
}): Promise<AlibabaTranscriptionResult> {
  if (options.bytes.byteLength === 0) {
    throw new TypeError('Audio content must not be empty.');
  }
  const config = getAlibabaAdapterConfig();
  const data = `data:${options.mimeType};base64,${Buffer.from(options.bytes).toString('base64')}`;
  const { payload } = await postJson(
    config,
    '/services/aigc/multimodal-generation/generation',
    {
      model: 'qwen-audio-3.0-asr-flash',
      input: {
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'input_audio',
                input_audio: { data },
              },
            ],
          },
        ],
      },
      parameters: {
        format: options.format,
        ...(options.sampleRate ? { sample_rate: String(options.sampleRate) } : {}),
        ...(options.languageHints?.length
          ? { language_hints: options.languageHints.slice(0, 4) }
          : {}),
      },
    },
    { signal: options.signal },
  );

  const output = asRecord(payload.output);
  const transcript = typeof output.text === 'string' ? output.text.trim() : '';
  if (!transcript) {
    throw new AlibabaApiError(
      'Alibaba speech recognition returned no transcript.',
      502,
      getRequestId(payload),
    );
  }
  const usage = readUsage(payload.usage);
  return {
    model: 'qwen-audio-3.0-asr-flash',
    transcript,
    usage,
    ...(usage.durationSeconds !== undefined
      ? { durationSeconds: usage.durationSeconds }
      : {}),
    ...(Array.isArray(output.sentences)
      ? { sentences: output.sentences }
      : output.sentence
        ? { sentences: [output.sentence] }
        : {}),
    ...(getRequestId(payload) ? { requestId: getRequestId(payload) } : {}),
  };
}

export async function synthesizeWithAlibaba(options: {
  text: string;
  voice?: string;
  format?: 'mp3' | 'pcm' | 'wav' | 'opus';
  sampleRate?: 8000 | 12000 | 16000 | 22050 | 24000 | 44100 | 48000;
  signal?: AbortSignal;
}): Promise<AlibabaSynthesisResult> {
  const text = options.text.trim();
  if (!text || text.length > 10_000) {
    throw new TypeError('Speech text must be between 1 and 10,000 characters.');
  }
  const format = options.format ?? 'mp3';
  const sampleRate = options.sampleRate ?? (format === 'opus' ? 24000 : 22050);
  const config = getAlibabaAdapterConfig();
  const { payload } = await postJson(
    config,
    '/services/audio/tts/SpeechSynthesizer',
    {
      model: 'qwen-audio-3.0-tts-plus',
      input: {
        text,
        voice: options.voice ?? 'longanhuan_v3.6',
        format,
        sample_rate: sampleRate,
      },
    },
    { signal: options.signal },
  );

  const audioUrl = asRecord(asRecord(payload.output).audio).url;
  if (typeof audioUrl !== 'string') {
    throw new AlibabaApiError(
      'Alibaba speech synthesis returned no audio URL.',
      502,
      getRequestId(payload),
    );
  }
  const parsedAudioUrl = parsePublicHttpsUrl(audioUrl);
  const audioResponse = await fetch(parsedAudioUrl, { signal: options.signal });
  if (!audioResponse.ok) {
    throw new AlibabaApiError(
      `Alibaba audio download failed with HTTP ${audioResponse.status}.`,
      audioResponse.status,
      getRequestId(payload),
    );
  }
  const bytes = new Uint8Array(await audioResponse.arrayBuffer());
  if (bytes.byteLength === 0) {
    throw new AlibabaApiError(
      'Alibaba speech synthesis returned an empty audio file.',
      502,
      getRequestId(payload),
    );
  }
  return {
    model: 'qwen-audio-3.0-tts-plus',
    bytes,
    contentType: contentTypeForFormat(format),
    format,
    characters:
      asFiniteNumber(asRecord(payload.usage).characters) ?? text.length,
    usage: readUsage(payload.usage),
    ...(getRequestId(payload) ? { requestId: getRequestId(payload) } : {}),
  };
}

export async function generateImageWithAlibaba(options: {
  model: 'qwen-image-3.0-pro' | 'wan2.7-image' | 'wan2.7-image-pro';
  prompt: string;
  size?: string;
  signal?: AbortSignal;
}): Promise<AlibabaImageResult> {
  const prompt = options.prompt.trim();
  const promptLimit = options.model === 'qwen-image-3.0-pro' ? 4_500 : 5_000;
  if (!prompt || prompt.length > promptLimit) {
    throw new TypeError(
      `Image prompt must be between 1 and ${promptLimit} characters.`,
    );
  }
  const config = getAlibabaAdapterConfig();
  const { payload } = await postJson(
    config,
    '/services/aigc/multimodal-generation/generation',
    {
      model: options.model,
      input: {
        messages: [
          {
            role: 'user',
            content: [{ text: prompt }],
          },
        ],
      },
      ...(options.size || options.model !== 'qwen-image-3.0-pro'
        ? {
            parameters: {
              ...(options.size ? { size: options.size } : {}),
              ...(options.model !== 'qwen-image-3.0-pro' ? { n: 1 } : {}),
            },
          }
        : {}),
    },
    { signal: options.signal },
  );

  const choices = asRecord(payload.output).choices;
  const images: AlibabaImageResult['images'] = [];
  if (Array.isArray(choices)) {
    for (const choice of choices) {
      const content = asRecord(asRecord(choice).message).content;
      if (!Array.isArray(content)) continue;
      for (const part of content) {
        const imageUrl = asRecord(part).image;
        if (typeof imageUrl !== 'string') continue;
        const parsedImageUrl = parsePublicHttpsUrl(imageUrl);
        const imageResponse = await fetch(parsedImageUrl, {
          signal: options.signal,
        });
        if (!imageResponse.ok) {
          throw new AlibabaApiError(
            `Alibaba image download failed with HTTP ${imageResponse.status}.`,
            imageResponse.status,
            getRequestId(payload),
          );
        }
        const bytes = new Uint8Array(await imageResponse.arrayBuffer());
        if (bytes.byteLength === 0) continue;
        const contentType =
          imageResponse.headers.get('content-type')?.split(';')[0] ??
          'image/png';
        images.push({
          bytes,
          contentType,
        });
      }
    }
  }
  if (images.length === 0) {
    throw new AlibabaApiError(
      'Alibaba image generation returned no downloadable images.',
      502,
      getRequestId(payload),
    );
  }

  return {
    model: options.model,
    images,
    usage: readUsage(payload.usage),
    ...(getRequestId(payload) ? { requestId: getRequestId(payload) } : {}),
  };
}

export async function submitVideoWithAlibaba(options: {
  model: AlibabaVideoModel;
  prompt: string;
  resolution: '480P' | '720P' | '1080P';
  ratio: '16:9' | '9:16' | '1:1';
  durationSeconds: number;
  signal?: AbortSignal;
}): Promise<{ taskId: string; status: AlibabaVideoTaskStatus; requestId?: string }> {
  const promptLimit = options.model === 'happywan' ? 25_000 : 5_000;
  if (!options.prompt.trim() || options.prompt.length > promptLimit) {
    throw new TypeError(
      `Video prompt must be between 1 and ${promptLimit} characters.`,
    );
  }
  if (!Number.isInteger(options.durationSeconds) || options.durationSeconds < 2 || options.durationSeconds > 45) {
    throw new TypeError('Video duration must be a whole number between 2 and 45 seconds.');
  }
  if (
    options.model === 'happyhorse-1.1-t2v' &&
    (options.durationSeconds < 3 || options.durationSeconds > 15)
  ) {
    throw new TypeError(
      'HappyHorse 1.1 T2V supports durations from 3 to 15 seconds.',
    );
  }
  if (
    options.model === 'wan3.0-video' &&
    options.durationSeconds > 30
  ) {
    throw new TypeError('Wan 3.0 Video supports durations up to 30 seconds.');
  }

  const config = getAlibabaAdapterConfig();
  const { payload } = await postJson(
    config,
    '/services/aigc/video-generation/video-synthesis',
    {
      model: options.model,
      input: { prompt: options.prompt.trim() },
      parameters: {
        resolution: options.resolution,
        ratio: options.ratio,
        duration: options.durationSeconds,
        ...(options.model === 'happywan'
          ? { reference_task_type: 'auto', audio: true }
          : {}),
      },
    },
    {
      headers: { 'X-DashScope-Async': 'enable' },
      signal: options.signal,
    },
  );
  const output = asRecord(payload.output);
  const taskId = output.task_id;
  const rawStatus = output.task_status;
  if (typeof taskId !== 'string' || typeof rawStatus !== 'string') {
    throw new AlibabaApiError(
      'Alibaba video generation returned an invalid task response.',
      502,
      getRequestId(payload),
    );
  }
  const validStatuses = new Set<AlibabaVideoTaskStatus>([
    'PENDING',
    'RUNNING',
    'SUCCEEDED',
    'FAILED',
    'CANCELED',
    'UNKNOWN',
  ]);
  if (!validStatuses.has(rawStatus as AlibabaVideoTaskStatus)) {
    throw new AlibabaApiError(
      'Alibaba video generation returned an unknown task status.',
      502,
      getRequestId(payload),
    );
  }
  return {
    taskId,
    status: rawStatus as AlibabaVideoTaskStatus,
    ...(getRequestId(payload) ? { requestId: getRequestId(payload) } : {}),
  };
}

export async function getVideoTaskWithAlibaba(
  taskId: string,
  signal?: AbortSignal,
): Promise<AlibabaVideoTask> {
  if (!taskId || taskId.length > 200) {
    throw new TypeError('A valid video task ID is required.');
  }
  const config = getAlibabaAdapterConfig();
  const response = await fetch(
    `${config.nativeBaseUrl}/tasks/${encodeURIComponent(taskId)}`,
    {
      headers: { Authorization: `Bearer ${config.apiKey}` },
      signal,
    },
  );
  let payload: unknown = {};
  try {
    payload = await response.json();
  } catch {
    payload = {};
  }
  if (!response.ok) throw sanitizedProviderError(response.status, payload);
  const output = asRecord(asRecord(payload).output);
  const rawStatus = output.task_status;
  const validStatuses = new Set<AlibabaVideoTaskStatus>([
    'PENDING',
    'RUNNING',
    'SUCCEEDED',
    'FAILED',
    'CANCELED',
    'UNKNOWN',
  ]);
  if (typeof rawStatus !== 'string' || !validStatuses.has(rawStatus as AlibabaVideoTaskStatus)) {
    throw new AlibabaApiError(
      'Alibaba returned an invalid video task status.',
      502,
      getRequestId(payload),
    );
  }
  return {
    taskId,
    status: rawStatus as AlibabaVideoTaskStatus,
    ...(typeof output.video_url === 'string' ? { videoUrl: output.video_url } : {}),
    ...(typeof output.code === 'string' ? { errorCode: output.code } : {}),
    ...(getRequestId(payload) ? { requestId: getRequestId(payload) } : {}),
  };
}

export async function downloadAlibabaVideo(
  videoUrl: string,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const url = parsePublicHttpsUrl(videoUrl);
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new AlibabaApiError(
      `Alibaba video download failed with HTTP ${response.status}.`,
      response.status,
    );
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength === 0) {
    throw new AlibabaApiError('Alibaba returned an empty video file.', 502);
  }
  return bytes;
}
