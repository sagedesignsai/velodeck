import { createGateway, createProviderRegistry } from 'ai';
import { createGoogle } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';

function buildRegistry() {
  return createProviderRegistry({
    gateway: createGateway({
      apiKey: process.env.AI_GATEWAY_API_KEY ?? '',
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

/**
 * Resolves a LanguageModel from a `provider:model` string or picks the best
 * available configured provider from environment variables.
 */
export function resolveDefaultModelId(): ProviderModelId {
  if (process.env.VELODECK_MODEL_ID) {
    return process.env.VELODECK_MODEL_ID as ProviderModelId;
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
