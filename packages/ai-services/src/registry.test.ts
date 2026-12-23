import { afterEach, describe, expect, it } from 'vitest';
import {
  getAiModelsByCapability,
  getAiProviderOptions,
  getAudioReviewModels,
  getModelCapabilitiesById,
  isChatCapableModelId,
  isModelProviderConfigured,
  isVisionCapableModelId,
  modelSupportsCapability,
  resolveDefaultModelId,
} from './registry';

const MODEL_ENV_KEYS = [
  'VELODECK_AUDIO_REVIEW_MODEL_ID',
  'VELODECK_AUDIO_REVIEW_FALLBACK_MODEL_ID',
] as const;

const ALIBABA_ENV_KEYS = [
  'NODE_ENV',
  'VERCEL_ENV',
  'VELODECK_MODEL_ID',
  'ALIBABA_PROVIDER_MODE',
  'ALIBABA_API_KEY',
  'ALIBABA_BASE_URL',
  'ALIBABA_MODEL_STUDIO_BASE_URL',
  'ALIBABA_TOKEN_PLAN_API_KEY',
  'ALIBABA_TOKEN_PLAN_BASE_URL',
  'AI_GATEWAY_API_KEY',
  'GEMINI_API_KEY',
  'OPENROUTER_API_KEY',
  'GROQ_API_KEY',
  'OPENAI_API_KEY',
] as const;

function modelIds(): string[] {
  return getAudioReviewModels().map(
    (model) => (model as unknown as { modelId: string }).modelId,
  );
}

function saveEnv(keys: readonly string[]): Record<string, string | undefined> {
  return Object.fromEntries(keys.map((key) => [key, process.env[key]]));
}

function restoreEnv(previous: Record<string, string | undefined>): void {
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

describe('getAudioReviewModels', () => {
  const previous = saveEnv(MODEL_ENV_KEYS);

  afterEach(() => {
    restoreEnv(previous);
  });

  it('uses the free-tier Gemini primary and lite fallback by default', () => {
    delete process.env.VELODECK_AUDIO_REVIEW_MODEL_ID;
    delete process.env.VELODECK_AUDIO_REVIEW_FALLBACK_MODEL_ID;
    expect(modelIds()).toEqual(['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
  });

  it('honours overrides and removes duplicate models', () => {
    process.env.VELODECK_AUDIO_REVIEW_MODEL_ID = 'gemini-custom';
    process.env.VELODECK_AUDIO_REVIEW_FALLBACK_MODEL_ID = 'gemini-custom';
    expect(modelIds()).toEqual(['gemini-custom']);
  });
});

describe('getAiProviderOptions', () => {
  it('exposes the full Alibaba Token Plan model and tool catalog', () => {
    const alibaba = getAiProviderOptions().find(
      (provider) => provider.id === 'alibaba',
    );
    expect(alibaba).toBeDefined();
    const modelIds = alibaba!.models.map((model) => model.id);
    expect(modelIds).toContain('auto');
    expect(modelIds).toContain('qwen4-max');
    expect(modelIds).toContain('qwen-audio-3.0-tts-plus');
    expect(modelIds).toContain('qwen-image-3.0-pro');
    expect(modelIds).toContain('deepseek-v4-pro');
    expect(modelIds).toContain('glm-5.4');
    expect(modelIds).toHaveLength(29);
    expect(alibaba!.tools.map((tool) => tool.id)).toEqual([
      'web_search',
      'code_interpreter',
      'web_extractor',
      'image_search',
      'text_to_image_search',
    ]);

    const chatModel = alibaba!.models.find(
      (model) => model.id === 'qwen3.8-flash',
    );
    expect(chatModel?.chatCapable).toBe(true);
    expect(chatModel?.capabilities).toEqual(['text', 'reasoning', 'vision']);

    const imageModel = alibaba!.models.find(
      (model) => model.id === 'qwen-image-3.0-pro',
    );
    expect(imageModel?.chatCapable).toBe(false);
    expect(imageModel?.capabilities).toEqual(['image-generation']);

    const decisionModel = alibaba!.models.find(
      (model) => model.id === 'decision-model',
    );
    expect(decisionModel?.chatCapable).toBe(false);
    expect(decisionModel?.capabilities).toEqual(['decision']);
  });

  it('flags catalogued non-chat models as chat-incompatible', () => {
    expect(isChatCapableModelId('alibaba:qwen4-max')).toBe(true);
    expect(isChatCapableModelId('alibaba:qwen-image-3.0-pro')).toBe(false);
    expect(isChatCapableModelId('alibaba:decision-model')).toBe(false);
    expect(isChatCapableModelId('alibaba:custom-model')).toBe(true);
    expect(isChatCapableModelId('unknown:model')).toBe(false);
  });

  it('exposes capability helpers for vision and non-chat models', () => {
    expect(getModelCapabilitiesById('alibaba:qwen3.8-flash')).toEqual([
      'text',
      'reasoning',
      'vision',
    ]);
    expect(getModelCapabilitiesById('alibaba:custom-model')).toBeNull();
    expect(isVisionCapableModelId('alibaba:qwen3.8-flash')).toBe(true);
    expect(isVisionCapableModelId('alibaba:qwen-image-3.0-pro')).toBe(false);
    expect(modelSupportsCapability('alibaba:decision-model', 'decision')).toBe(
      true,
    );
    expect(
      getAiModelsByCapability('alibaba', 'image-generation').map(
        (model) => model.id,
      ),
    ).toEqual(['qwen-image-3.0-pro', 'wan2.7-image', 'wan2.7-image-pro']);
  });
});

describe('Alibaba provider mode integration', () => {
  const previous = saveEnv(ALIBABA_ENV_KEYS);

  afterEach(() => {
    restoreEnv(previous);
  });

  function clearAlibabaEnv(): void {
    for (const key of ALIBABA_ENV_KEYS) delete process.env[key];
    process.env.NODE_ENV = 'development';
  }

  it('labels and configures the provider from Token Plan mode', () => {
    clearAlibabaEnv();
    process.env.ALIBABA_PROVIDER_MODE = 'token-plan';
    process.env.ALIBABA_TOKEN_PLAN_API_KEY = 'sk-sp-test-key';

    const alibaba = getAiProviderOptions().find(
      (provider) => provider.id === 'alibaba',
    );
    expect(alibaba?.label).toBe('Alibaba Token Plan');
    expect(alibaba?.configured).toBe(true);
    expect(alibaba?.configurationError).toBeUndefined();
    expect(isModelProviderConfigured('alibaba:deepseek-v4.1-flash-1214')).toBe(
      true,
    );
    expect(resolveDefaultModelId()).toBe(
      'alibaba:deepseek-v4.1-flash-1214',
    );
  });

  it('labels and configures the provider from Model Studio mode', () => {
    clearAlibabaEnv();
    process.env.ALIBABA_PROVIDER_MODE = 'model-studio';
    process.env.ALIBABA_API_KEY = 'sk-model-studio-key';

    const alibaba = getAiProviderOptions().find(
      (provider) => provider.id === 'alibaba',
    );
    expect(alibaba?.label).toBe('Alibaba Model Studio');
    expect(alibaba?.configured).toBe(true);
    expect(isModelProviderConfigured('alibaba:qwen3.8-flash')).toBe(true);
  });

  it('fails closed in production when Token Plan settings are present', () => {
    clearAlibabaEnv();
    process.env.NODE_ENV = 'production';
    process.env.ALIBABA_TOKEN_PLAN_API_KEY = 'sk-sp-test-key';

    const alibaba = getAiProviderOptions().find(
      (provider) => provider.id === 'alibaba',
    );
    expect(alibaba?.configured).toBe(false);
    expect(alibaba?.configurationError).toMatch(/production/);
    expect(isModelProviderConfigured('alibaba:qwen3.8-flash')).toBe(false);
    expect(() => resolveDefaultModelId()).toThrow(/production/);
  });
});
