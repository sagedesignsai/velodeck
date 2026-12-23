import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AlibabaApiError,
  generateImageWithAlibaba,
  getVideoTaskWithAlibaba,
  synthesizeWithAlibaba,
  submitVideoWithAlibaba,
  transcribeWithAlibaba,
} from './http';

const ENV_KEYS = [
  'NODE_ENV',
  'VERCEL_ENV',
  'ALIBABA_PROVIDER_MODE',
  'ALIBABA_API_KEY',
  'ALIBABA_BASE_URL',
  'ALIBABA_MODEL_STUDIO_BASE_URL',
  'ALIBABA_TOKEN_PLAN_API_KEY',
  'ALIBABA_TOKEN_PLAN_BASE_URL',
] as const;

const previousEnv = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]]),
);
const originalFetch = globalThis.fetch;

afterEach(() => {
  vi.restoreAllMocks();
  globalThis.fetch = originalFetch;
  for (const key of ENV_KEYS) {
    const value = previousEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function useModelStudio(): void {
  process.env.NODE_ENV = 'development';
  process.env.ALIBABA_PROVIDER_MODE = 'model-studio';
  process.env.ALIBABA_API_KEY = 'sk-model-studio-test';
  delete process.env.ALIBABA_TOKEN_PLAN_API_KEY;
}

describe('Alibaba native HTTP services', () => {
  it('transcribes audio with the ASR native request and returns provider-neutral usage', async () => {
    useModelStudio();
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        request_id: 'asr-123',
        output: { text: 'kick and bass', sentence: { text: 'kick and bass' } },
        usage: { duration: 8 },
      }),
    );
    globalThis.fetch = fetchMock;

    const result = await transcribeWithAlibaba({
      bytes: new Uint8Array([1, 2, 3]),
      mimeType: 'audio/wav',
      format: 'wav',
      sampleRate: 16000,
      languageHints: ['en', 'fr'],
    });

    expect(result).toMatchObject({
      model: 'qwen-audio-3.0-asr-flash',
      transcript: 'kick and bass',
      durationSeconds: 8,
      usage: { durationSeconds: 8 },
      requestId: 'asr-123',
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(
      'https://dashscope-intl.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation',
    );
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      'Bearer sk-model-studio-test',
    );
    expect(JSON.parse(String(init?.body))).toMatchObject({
      model: 'qwen-audio-3.0-asr-flash',
      input: {
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'input_audio',
                input_audio: {
                  data: 'data:audio/wav;base64,AQID',
                },
              },
            ],
          },
        ],
      },
      parameters: {
        format: 'wav',
        sample_rate: '16000',
        language_hints: ['en', 'fr'],
      },
    });
  });

  it('downloads TTS output immediately and reports billed characters', async () => {
    useModelStudio();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          request_id: 'tts-456',
          output: { audio: { url: 'https://cdn.example.com/voice.mp3' } },
          usage: { characters: 18 },
        }),
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array([4, 5, 6]), {
          headers: { 'content-type': 'audio/mpeg' },
        }),
      );
    globalThis.fetch = fetchMock;

    const result = await synthesizeWithAlibaba({
      text: 'A short producer tip.',
      voice: 'longanhuan_v3.6',
      format: 'mp3',
    });

    expect(result).toMatchObject({
      model: 'qwen-audio-3.0-tts-plus',
      bytes: new Uint8Array([4, 5, 6]),
      contentType: 'audio/mpeg',
      format: 'mp3',
      characters: 18,
      requestId: 'tts-456',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      model: 'qwen-audio-3.0-tts-plus',
      input: {
        text: 'A short producer tip.',
        voice: 'longanhuan_v3.6',
        format: 'mp3',
        sample_rate: 22050,
      },
    });
  });

  it('downloads generated images and rejects malformed provider URLs', async () => {
    useModelStudio();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          request_id: 'image-789',
          output: {
            choices: [
              {
                message: {
                  content: [{ image: 'https://cdn.example.com/generated.png' }],
                },
              },
            ],
          },
          usage: { image_count: 1, width: 1024, height: 1024 },
        }),
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array([7, 8, 9]), {
          headers: { 'content-type': 'image/png' },
        }),
      );
    globalThis.fetch = fetchMock;

    const result = await generateImageWithAlibaba({
      model: 'qwen-image-3.0-pro',
      prompt: 'A warm analog synth in a small studio.',
      size: '1024*1024',
    });

    expect(result).toMatchObject({
      model: 'qwen-image-3.0-pro',
      usage: { imageCount: 1, width: 1024, height: 1024 },
      requestId: 'image-789',
      images: [{ contentType: 'image/png', bytes: new Uint8Array([7, 8, 9]) }],
    });
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      model: 'qwen-image-3.0-pro',
      input: {
        messages: [
          {
            role: 'user',
            content: [{ text: 'A warm analog synth in a small studio.' }],
          },
        ],
      },
      parameters: { size: '1024*1024' },
    });
  });

  it('does not expose provider response bodies or credentials in API errors', async () => {
    useModelStudio();
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        {
          request_id: 'failed-123',
          message: 'private provider details',
          token: 'do-not-return',
        },
        { status: 429 },
      ),
    );
    globalThis.fetch = fetchMock;

    await expect(
      transcribeWithAlibaba({
        bytes: new Uint8Array([1]),
        mimeType: 'audio/wav',
        format: 'wav',
      }),
    ).rejects.toMatchObject({
      name: 'AlibabaApiError',
      status: 429,
      requestId: 'failed-123',
    });
  });

  it('refuses provider calls when the production guardrail blocks configuration', async () => {
    process.env.NODE_ENV = 'production';
    process.env.ALIBABA_PROVIDER_MODE = 'token-plan';
    process.env.ALIBABA_TOKEN_PLAN_API_KEY = 'sk-sp-test-key';
    const fetchMock = vi.fn<typeof fetch>();
    globalThis.fetch = fetchMock;

    await expect(
      transcribeWithAlibaba({
        bytes: new Uint8Array([1]),
        mimeType: 'audio/wav',
        format: 'wav',
      }),
    ).rejects.toThrow(/disabled in production/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects non-HTTPS provider media URLs without fetching them', async () => {
    useModelStudio();
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      Response.json({
        output: { audio: { url: 'http://cdn.example.com/voice.mp3' } },
      }),
    );
    globalThis.fetch = fetchMock;

    await expect(
      synthesizeWithAlibaba({ text: 'Hello', format: 'mp3' }),
    ).rejects.toBeInstanceOf(AlibabaApiError);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('submits video as an asynchronous task and polls task status', async () => {
    useModelStudio();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          request_id: 'video-submit-123',
          output: { task_id: 'provider-task-123', task_status: 'PENDING' },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          request_id: 'video-poll-456',
          output: {
            task_id: 'provider-task-123',
            task_status: 'SUCCEEDED',
            video_url: 'https://cdn.example.com/result.mp4',
          },
        }),
      );
    globalThis.fetch = fetchMock;

    const submitted = await submitVideoWithAlibaba({
      model: 'happyhorse-1.1-t2v',
      prompt: 'A synthesizer on a stage under amber lights.',
      resolution: '720P',
      ratio: '16:9',
      durationSeconds: 5,
    });
    const task = await getVideoTaskWithAlibaba('provider-task-123');

    expect(submitted).toEqual({
      taskId: 'provider-task-123',
      status: 'PENDING',
      requestId: 'video-submit-123',
    });
    expect(task).toEqual({
      taskId: 'provider-task-123',
      status: 'SUCCEEDED',
      videoUrl: 'https://cdn.example.com/result.mp4',
      requestId: 'video-poll-456',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [submitUrl, submitInit] = fetchMock.mock.calls[0]!;
    expect(submitUrl).toBe(
      'https://dashscope-intl.aliyuncs.com/api/v1/services/aigc/video-generation/video-synthesis',
    );
    expect((submitInit?.headers as Record<string, string>)['X-DashScope-Async']).toBe(
      'enable',
    );
    expect(JSON.parse(String(submitInit?.body))).toMatchObject({
      model: 'happyhorse-1.1-t2v',
      input: { prompt: 'A synthesizer on a stage under amber lights.' },
      parameters: {
        resolution: '720P',
        ratio: '16:9',
        duration: 5,
      },
    });
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'https://dashscope-intl.aliyuncs.com/api/v1/tasks/provider-task-123',
    );
  });

  it('enforces per-model video duration limits before contacting Alibaba', async () => {
    useModelStudio();
    const fetchMock = vi.fn<typeof fetch>();
    globalThis.fetch = fetchMock;

    await expect(
      submitVideoWithAlibaba({
        model: 'wan3.0-video',
        prompt: 'A short loop.',
        resolution: '720P',
        ratio: '16:9',
        durationSeconds: 31,
      }),
    ).rejects.toThrow(/up to 30 seconds/);
    await expect(
      submitVideoWithAlibaba({
        model: 'happyhorse-1.1-t2v',
        prompt: 'A short loop.',
        resolution: '720P',
        ratio: '16:9',
        durationSeconds: 2,
      }),
    ).rejects.toThrow(/3 to 15 seconds/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
