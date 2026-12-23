import { createGateway, createProviderRegistry } from 'ai';
import { createGoogle } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import {
  ALIBABA_MODEL_STUDIO_DEFAULT_ORIGIN,
  AlibabaProviderConfigError,
  getAlibabaProviderStatus,
  requireAlibabaProviderConfig,
  resolveAlibabaProviderConfig,
} from './alibaba/config';

export const ALIBABA_TOKEN_PLAN_MODEL_ID = 'deepseek-v4.1-flash-1214';
export const ALIBABA_DEFAULT_MODEL_ID = ALIBABA_TOKEN_PLAN_MODEL_ID;

export type AiProviderId =
  | 'alibaba'
  | 'openai'
  | 'gateway'
  | 'gemini'
  | 'openrouter'
  | 'groq'
  | 'nvidia'
  | 'v0';

export type AiModelCapability =
  | 'text'
  | 'reasoning'
  | 'vision'
  | 'speech-recognition'
  | 'realtime-voice'
  | 'speech-synthesis'
  | 'image-generation'
  | 'video-generation'
  | 'decision';

export type AiProviderToolId =
  | 'web_search'
  | 'code_interpreter'
  | 'web_extractor'
  | 'image_search'
  | 'text_to_image_search';

interface ProviderModelDefinition {
  id: string;
  label: string;
  capabilities?: readonly AiModelCapability[];
}

interface ProviderToolDefinition {
  id: AiProviderToolId;
  label: string;
  description: string;
}

interface ProviderDefinition {
  id: AiProviderId;
  label: string;
  envKey?: string;
  models: readonly ProviderModelDefinition[];
  tools?: readonly ProviderToolDefinition[];
}

export interface AiModelOption {
  id: string;
  value: string;
  label: string;
  capabilities: AiModelCapability[];
  chatCapable: boolean;
}

export interface AiProviderToolOption {
  id: AiProviderToolId;
  label: string;
  description: string;
}

export interface AiProviderOption {
  id: AiProviderId;
  label: string;
  configured: boolean;
  configurationError?: string;
  models: AiModelOption[];
  tools: AiProviderToolOption[];
}

const PROVIDERS: readonly ProviderDefinition[] = [
  {
    id: 'alibaba',
    label: 'Alibaba',
    models: [
      {
        id: 'auto',
        label: 'Qwen Auto',
        capabilities: ['text', 'reasoning'],
      },
      {
        id: 'qwen4-max',
        label: 'Qwen4 Max',
        capabilities: ['text', 'reasoning', 'vision'],
      },
      {
        id: 'qwen3.8-max',
        label: 'Qwen3.8 Max',
        capabilities: ['text', 'reasoning', 'vision'],
      },
      {
        id: 'qwen3.8-flash',
        label: 'Qwen3.8 Flash',
        capabilities: ['text', 'reasoning', 'vision'],
      },
      {
        id: 'qwen3.7-plus',
        label: 'Qwen3.7 Plus',
        capabilities: ['text', 'reasoning', 'vision'],
      },
      {
        id: 'qwen3.7-max',
        label: 'Qwen3.7 Max',
        capabilities: ['text', 'reasoning'],
      },
      {
        id: 'qwen3.6-flash',
        label: 'Qwen3.6 Flash',
        capabilities: ['text', 'reasoning', 'vision'],
      },
      {
        id: 'qwen-audio-3.0-asr-flash',
        label: 'Qwen Audio 3.0 ASR Flash',
        capabilities: ['speech-recognition'],
      },
      {
        id: 'qwen-audio-3.0-realtime-plus',
        label: 'Qwen Audio 3.0 Realtime Plus',
        capabilities: ['realtime-voice'],
      },
      {
        id: 'qwen-audio-3.0-tts-plus',
        label: 'Qwen Audio 3.0 TTS Plus',
        capabilities: ['speech-synthesis'],
      },
      {
        id: 'qwen-image-3.0-pro',
        label: 'Qwen Image 3.0 Pro',
        capabilities: ['image-generation'],
      },
      {
        id: 'qwen4-35b-a3b',
        label: 'Qwen4 35B A3B',
        capabilities: ['text', 'reasoning', 'vision'],
      },
      {
        id: 'happywan',
        label: 'HappyWan',
        capabilities: ['video-generation'],
      },
      {
        id: 'wan2.7-image',
        label: 'Wan 2.7 Image',
        capabilities: ['image-generation'],
      },
      {
        id: 'wan2.7-image-pro',
        label: 'Wan 2.7 Image Pro',
        capabilities: ['image-generation'],
      },
      {
        id: 'wan3.0-video',
        label: 'Wan 3.0 Video',
        capabilities: ['video-generation'],
      },
      {
        id: 'happyhorse-1.1-r2v',
        label: 'HappyHorse 1.1 R2V',
        capabilities: ['video-generation'],
      },
      {
        id: 'happyhorse-1.1-t2v',
        label: 'HappyHorse 1.1 T2V',
        capabilities: ['video-generation'],
      },
      {
        id: 'happyhorse-1.1-i2v',
        label: 'HappyHorse 1.1 I2V',
        capabilities: ['video-generation'],
      },
      {
        id: 'decision-model',
        label: 'Qwen Decision Model',
        capabilities: ['decision'],
      },
      {
        id: ALIBABA_TOKEN_PLAN_MODEL_ID,
        label: 'DeepSeek V4.1 Flash (1214)',
        capabilities: ['text', 'reasoning', 'vision'],
      },
      {
        id: 'deepseek-v4.1-flash-1017',
        label: 'DeepSeek V4.1 Flash (1017)',
        capabilities: ['text', 'reasoning', 'vision'],
      },
      {
        id: 'deepseek-v4.1-flash',
        label: 'DeepSeek V4.1 Flash',
        capabilities: ['text', 'reasoning', 'vision'],
      },
      {
        id: 'deepseek-v4-pro-0813',
        label: 'DeepSeek V4 Pro (0813)',
        capabilities: ['text', 'reasoning'],
      },
      {
        id: 'deepseek-v4-pro',
        label: 'DeepSeek V4 Pro',
        capabilities: ['text', 'reasoning'],
      },
      {
        id: 'deepseek-v4-flash-0731',
        label: 'DeepSeek V4 Flash (0731)',
        capabilities: ['text', 'reasoning'],
      },
      {
        id: 'glm-5.4',
        label: 'GLM-5.4',
        capabilities: ['text', 'reasoning', 'vision'],
      },
      {
        id: 'glm-5.3',
        label: 'GLM-5.3',
        capabilities: ['text', 'reasoning'],
      },
      {
        id: 'glm-5.2',
        label: 'GLM-5.2',
        capabilities: ['text', 'reasoning'],
      },
    ],
    tools: [
      {
        id: 'web_search',
        label: 'Web Search',
        description:
          'Search the internet and generate answers based on search results.',
      },
      {
        id: 'code_interpreter',
        label: 'Code Interpreter',
        description:
          'Write and run Python code in a sandbox environment for mathematical calculations, data analysis, and other scenarios.',
      },
      {
        id: 'web_extractor',
        label: 'Web Extractor',
        description:
          'Access specified URLs and extract content to provide information for large models.',
      },
      {
        id: 'image_search',
        label: 'Image Search',
        description:
          'Search the internet for visually similar images based on input images, suitable for finding similar items and tracing visual content sources.',
      },
      {
        id: 'text_to_image_search',
        label: 'Text-to-Image Search',
        description:
          'Search the internet for relevant images based on text descriptions, suitable for visual Q&A and image recommendation scenarios.',
      },
    ],
  },
  {
    id: 'openai',
    label: 'OpenAI',
    envKey: 'OPENAI_API_KEY',
    models: [
      { id: 'gpt-5', label: 'GPT-5' },
      { id: 'gpt-4o-mini', label: 'GPT-4o mini' },
    ],
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    envKey: 'GEMINI_API_KEY',
    models: [
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
    ],
  },
  {
    id: 'gateway',
    label: 'AI Gateway',
    envKey: 'AI_GATEWAY_API_KEY',
    models: [{ id: 'openai/gpt-4o', label: 'OpenAI GPT-4o' }],
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    envKey: 'OPENROUTER_API_KEY',
    models: [
      { id: 'openai/gpt-4o', label: 'OpenAI GPT-4o' },
      { id: 'openai/gpt-4o-mini', label: 'OpenAI GPT-4o mini' },
    ],
  },
  {
    id: 'groq',
    label: 'Groq',
    envKey: 'GROQ_API_KEY',
    models: [
      { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B' },
      { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B' },
    ],
  },
  {
    id: 'nvidia',
    label: 'NVIDIA NIM',
    envKey: 'NVIDIA_API_KEY',
    models: [
      { id: 'meta/llama-3.3-70b-instruct', label: 'Llama 3.3 70B Instruct' },
    ],
  },
  {
    id: 'v0',
    label: 'v0',
    envKey: 'V0_API_KEY',
    models: [{ id: 'v0-1.0-md', label: 'v0 1.0 MD' }],
  },
];

function buildRegistry() {
  const alibaba = resolveAlibabaForRegistry();
  return createProviderRegistry({
    gateway: createGateway({
      apiKey: process.env.AI_GATEWAY_API_KEY ?? '',
    }),
    alibaba: createOpenAICompatible({
      name: 'alibaba',
      apiKey: alibaba.apiKey,
      baseURL: alibaba.compatibleBaseUrl,
    }),
    openai: createOpenAI({
      apiKey: process.env.OPENAI_API_KEY ?? '',
    }),
    openrouter: createOpenAICompatible({
      name: 'openrouter',
      apiKey: process.env.OPENROUTER_API_KEY ?? '',
      baseURL: 'https://openrouter.ai/api/v1',
    }),
    nvidia: createOpenAICompatible({
      name: 'nvidia',
      apiKey: process.env.NVIDIA_API_KEY ?? '',
      baseURL: 'https://integrate.api.nvidia.com/v1',
    }),
    groq: createOpenAICompatible({
      name: 'groq',
      apiKey: process.env.GROQ_API_KEY ?? '',
      baseURL: 'https://api.groq.com/openai/v1',
    }),
    gemini: createOpenAICompatible({
      name: 'gemini',
      apiKey: process.env.GEMINI_API_KEY ?? '',
      baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai',
    }),
    v0: createOpenAICompatible({
      name: 'v0',
      apiKey: process.env.V0_API_KEY ?? '',
      baseURL: 'https://api.v0.dev/v1',
    }),
  });
}

let cachedRegistry: ReturnType<typeof buildRegistry> | null = null;

export function getAiRegistry() {
  if (!cachedRegistry) {
    cachedRegistry = buildRegistry();
  }
  return cachedRegistry;
}

export type ProviderModelId = Parameters<
  ReturnType<typeof buildRegistry>['languageModel']
>[0];

function resolveAlibabaForRegistry() {
  try {
    return resolveAlibabaProviderConfig();
  } catch {
    // Never construct an Alibaba provider from forbidden or invalid config.
    // Requests targeting Alibaba are rejected by getLanguageModel() and
    // isModelProviderConfigured(); other providers remain usable.
    return {
      apiKey: '',
      compatibleBaseUrl: `${ALIBABA_MODEL_STUDIO_DEFAULT_ORIGIN}/compatible-mode/v1`,
    };
  }
}

function isProviderConfigured(provider: ProviderDefinition): boolean {
  if (provider.id === 'alibaba') {
    return getAlibabaProviderStatus().configured;
  }
  return Boolean(provider.envKey && process.env[provider.envKey]?.trim());
}

function findProvider(providerId: string): ProviderDefinition | undefined {
  return PROVIDERS.find((provider) => provider.id === providerId);
}

function getModelCapabilities(
  model: ProviderModelDefinition,
): AiModelCapability[] {
  return [...(model.capabilities ?? ['text'])];
}

function getCataloguedModel(modelId: string): {
  provider: ProviderDefinition;
  model: ProviderModelDefinition;
} | null {
  const providerId = getProviderIdFromModelId(modelId);
  if (!providerId) return null;
  const provider = findProvider(providerId);
  if (!provider) return null;
  const modelIdPart = modelId.slice(modelId.indexOf(':') + 1).trim();
  const model = provider.models.find((item) => item.id === modelIdPart);
  return model ? { provider, model } : null;
}

export function getModelCapabilitiesById(
  modelId: string,
): AiModelCapability[] | null {
  const catalogued = getCataloguedModel(modelId);
  if (!catalogued) return null;
  return getModelCapabilities(catalogued.model);
}

export function modelSupportsCapability(
  modelId: string,
  capability: AiModelCapability,
): boolean {
  return getModelCapabilitiesById(modelId)?.includes(capability) ?? false;
}

export function isVisionCapableModelId(modelId: string): boolean {
  return modelSupportsCapability(modelId, 'vision');
}

export function getAiModelsByCapability(
  providerId: AiProviderId,
  capability: AiModelCapability,
): AiModelOption[] {
  const provider = findProvider(providerId);
  if (!provider) return [];
  return provider.models
    .filter((model) => getModelCapabilities(model).includes(capability))
    .map((model) => {
      const capabilities = getModelCapabilities(model);
      return {
        id: model.id,
        value: `${provider.id}:${model.id}`,
        label: model.label,
        capabilities,
        chatCapable: capabilities.includes('text'),
      };
    });
}

export function getAiProviderOptions(): AiProviderOption[] {
  const alibabaStatus = getAlibabaProviderStatus();
  return PROVIDERS.map((provider) => {
    const isAlibaba = provider.id === 'alibaba';
    return {
      id: provider.id,
      label: isAlibaba ? alibabaStatus.label : provider.label,
      configured: isAlibaba
        ? alibabaStatus.configured
        : isProviderConfigured(provider),
      ...(isAlibaba && alibabaStatus.error
        ? { configurationError: alibabaStatus.error }
        : {}),
      models: provider.models.map((model) => {
        const capabilities = getModelCapabilities(model);
        return {
          id: model.id,
          value: `${provider.id}:${model.id}`,
          label: model.label,
          capabilities,
          chatCapable: capabilities.includes('text'),
        };
      }),
      tools: (provider.tools ?? []).map((tool) => ({ ...tool })),
    };
  });
}

export function getProviderIdFromModelId(modelId: string): AiProviderId | null {
  const separator = modelId.indexOf(':');
  if (separator <= 0) return null;
  const providerId = modelId.slice(0, separator);
  const model = modelId.slice(separator + 1).trim();
  if (!model) return null;
  return findProvider(providerId)?.id ?? null;
}

/**
 * Returns false when a model is listed by a known provider but cannot handle
 * chat/text-generation requests. Uncatalogued model IDs remain allowed so
 * providers can add models without a client update.
 */
export function isChatCapableModelId(modelId: string): boolean {
  const providerId = getProviderIdFromModelId(modelId);
  if (!providerId) return false;
  const provider = findProvider(providerId);
  if (!provider) return false;
  const modelIdPart = modelId.slice(modelId.indexOf(':') + 1).trim();
  const model = provider.models.find((item) => item.id === modelIdPart);
  if (!model) return true;
  return getModelCapabilities(model).includes('text');
}

export function isModelProviderConfigured(modelId: string): boolean {
  const providerId = getProviderIdFromModelId(modelId);
  if (!providerId) return false;
  const provider = findProvider(providerId);
  return provider ? isProviderConfigured(provider) : false;
}

/**
 * Resolves a LanguageModel from a `provider:model` string or picks the best
 * available configured provider from environment variables.
 */
export function resolveDefaultModelId(): ProviderModelId {
  if (process.env.VELODECK_MODEL_ID) {
    const configuredModel = process.env.VELODECK_MODEL_ID as ProviderModelId;
    if (
      getProviderIdFromModelId(configuredModel) === 'alibaba' &&
      !isModelProviderConfigured(configuredModel)
    ) {
      throw new AlibabaProviderConfigError(
        getAlibabaProviderStatus().error ??
          'The selected Alibaba provider is not configured.',
      );
    }
    return configuredModel;
  }
  const alibabaStatus = getAlibabaProviderStatus();
  if (alibabaStatus.error) {
    throw new AlibabaProviderConfigError(alibabaStatus.error);
  }
  if (alibabaStatus.configured) {
    return `alibaba:${ALIBABA_TOKEN_PLAN_MODEL_ID}`;
  }
  if (process.env.AI_GATEWAY_API_KEY) {
    return 'gateway:openai/gpt-4o';
  }
  if (process.env.GEMINI_API_KEY) {
    return 'gemini:gemini-2.5-flash';
  }
  if (process.env.OPENROUTER_API_KEY) {
    return 'openrouter:openai/gpt-4o-mini';
  }
  if (process.env.GROQ_API_KEY) {
    return 'groq:llama-3.3-70b-versatile';
  }
  if (process.env.OPENAI_API_KEY) {
    return 'openai:gpt-5';
  }
  return 'openai:gpt-5';
}

export function getLanguageModel(modelId?: ProviderModelId) {
  const resolvedModelId = modelId ?? resolveDefaultModelId();
  const providerId = getProviderIdFromModelId(resolvedModelId);
  if (providerId === 'alibaba') {
    // Fail closed when Alibaba is selected but misconfigured or forbidden.
    requireAlibabaProviderConfig();
  }
  return getAiRegistry().languageModel(resolvedModelId);
}

export function getAudioReviewModels() {
  const google = createGoogle({
    apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY ?? '',
  });
  const modelIds = [
    process.env.VELODECK_AUDIO_REVIEW_MODEL_ID ?? 'gemini-3.8-flash',
    process.env.VELODECK_AUDIO_REVIEW_FALLBACK_MODEL_ID ??
      'gemini-3.5-flash-lite',
  ];
  return [...new Set(modelIds)].map((modelId) => google(modelId));
}
