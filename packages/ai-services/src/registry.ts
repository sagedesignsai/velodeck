import { createGateway, createProviderRegistry } from 'ai';
import { createGoogle } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';

const ALIBABA_TOKEN_PLAN_DEFAULT_BASE_URL =
  'https://token-plan.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1';

export const ALIBABA_TOKEN_PLAN_MODEL_ID = 'deepseek-v4.1-flash-1214';

export type AiProviderId =
  | 'alibaba'
  | 'openai'
  | 'gateway'
  | 'gemini'
  | 'openrouter'
  | 'groq'
  | 'nvidia'
  | 'v0';

interface ProviderModelDefinition {
  id: string;
  label: string;
}

interface ProviderDefinition {
  id: AiProviderId;
  label: string;
  envKey: string;
  models: readonly ProviderModelDefinition[];
}

export interface AiModelOption {
  id: string;
  value: string;
  label: string;
}

export interface AiProviderOption {
  id: AiProviderId;
  label: string;
  configured: boolean;
  models: AiModelOption[];
}

const PROVIDERS: readonly ProviderDefinition[] = [
  {
    id: 'alibaba',
    label: 'Alibaba Token Plan',
    envKey: 'ALIBABA_TOKEN_PLAN_API_KEY',
    models: [
      {
        id: ALIBABA_TOKEN_PLAN_MODEL_ID,
        label: 'DeepSeek V4.1 Flash',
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
  return createProviderRegistry({
    gateway: createGateway({
      apiKey: process.env.AI_GATEWAY_API_KEY ?? '',
    }),
    alibaba: createOpenAICompatible({
      name: 'alibaba',
      apiKey: process.env.ALIBABA_TOKEN_PLAN_API_KEY ?? '',
      baseURL:
        process.env.ALIBABA_TOKEN_PLAN_BASE_URL ||
        ALIBABA_TOKEN_PLAN_DEFAULT_BASE_URL,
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

function isProviderConfigured(provider: ProviderDefinition): boolean {
  return Boolean(process.env[provider.envKey]?.trim());
}

function findProvider(providerId: string): ProviderDefinition | undefined {
  return PROVIDERS.find((provider) => provider.id === providerId);
}

export function getAiProviderOptions(): AiProviderOption[] {
  return PROVIDERS.map((provider) => ({
    id: provider.id,
    label: provider.label,
    configured: isProviderConfigured(provider),
    models: provider.models.map((model) => ({
      id: model.id,
      value: `${provider.id}:${model.id}`,
      label: model.label,
    })),
  }));
}

export function getProviderIdFromModelId(modelId: string): AiProviderId | null {
  const separator = modelId.indexOf(':');
  if (separator <= 0) return null;
  const providerId = modelId.slice(0, separator);
  const model = modelId.slice(separator + 1).trim();
  if (!model) return null;
  return findProvider(providerId)?.id ?? null;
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
    return process.env.VELODECK_MODEL_ID as ProviderModelId;
  }
  if (process.env.ALIBABA_TOKEN_PLAN_API_KEY) {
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
  return getAiRegistry().languageModel(modelId ?? resolveDefaultModelId());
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
