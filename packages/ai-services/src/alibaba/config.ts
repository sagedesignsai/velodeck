export type AlibabaProviderMode = 'token-plan' | 'model-studio';

export const ALIBABA_TOKEN_PLAN_DEFAULT_ORIGIN =
  'https://token-plan.ap-southeast-1.maas.aliyuncs.com';
export const ALIBABA_MODEL_STUDIO_DEFAULT_ORIGIN =
  'https://dashscope-intl.aliyuncs.com';

export const ALIBABA_PROVIDER_LABELS: Record<AlibabaProviderMode, string> = {
  'token-plan': 'Alibaba Token Plan',
  'model-studio': 'Alibaba Model Studio',
};

export class AlibabaProviderConfigError extends Error {
  readonly code: string;

  constructor(message: string, code = 'alibaba_provider_config_error') {
    super(message);
    this.name = 'AlibabaProviderConfigError';
    this.code = code;
  }
}

export interface AlibabaProviderConfig {
  mode: AlibabaProviderMode;
  label: string;
  apiKey: string;
  configured: boolean;
  isProduction: boolean;
  isTokenPlan: boolean;
  origin: string;
  compatibleBaseUrl: string;
  nativeBaseUrl: string;
  decisionUrl: string;
  realtimeUrl: string;
}

export interface AlibabaProviderStatus {
  mode: AlibabaProviderMode | null;
  label: string;
  configured: boolean;
  error?: string;
}

type EnvRecord = Readonly<Record<string, string | undefined>>;

function readEnv(env: EnvRecord, key: string): string {
  return env[key]?.trim() ?? '';
}

export function isProductionEnvironment(env: EnvRecord = process.env): boolean {
  return env.NODE_ENV === 'production' || env.VERCEL_ENV === 'production';
}

export function isTokenPlanHostname(value: string | undefined | null): boolean {
  const trimmed = value?.trim().toLowerCase();
  if (!trimmed) return false;
  try {
    return new URL(trimmed).hostname.includes('token-plan');
  } catch {
    return trimmed.includes('token-plan');
  }
}

function resolveMode(
  env: EnvRecord,
  production: boolean,
): AlibabaProviderMode {
  const explicit = readEnv(env, 'ALIBABA_PROVIDER_MODE').toLowerCase();
  if (explicit) {
    if (explicit === 'token-plan' || explicit === 'model-studio') {
      return explicit;
    }
    throw new AlibabaProviderConfigError(
      'ALIBABA_PROVIDER_MODE must be either "token-plan" or "model-studio".',
      'invalid_provider_mode',
    );
  }

  const hasTokenPlanKey = Boolean(readEnv(env, 'ALIBABA_TOKEN_PLAN_API_KEY'));
  const hasModelStudioKey = Boolean(readEnv(env, 'ALIBABA_API_KEY'));
  if (hasTokenPlanKey && hasModelStudioKey) {
    throw new AlibabaProviderConfigError(
      'Both ALIBABA_TOKEN_PLAN_API_KEY and ALIBABA_API_KEY are set. Set ALIBABA_PROVIDER_MODE explicitly to choose a provider.',
      'ambiguous_provider_mode',
    );
  }
  if (!production && hasTokenPlanKey) return 'token-plan';
  if (
    production &&
    (hasModelStudioKey ||
      Boolean(readEnv(env, 'ALIBABA_BASE_URL')) ||
      Boolean(readEnv(env, 'ALIBABA_MODEL_STUDIO_BASE_URL'))) &&
    explicit !== 'model-studio'
  ) {
    throw new AlibabaProviderConfigError(
      'Production Alibaba configuration requires ALIBABA_PROVIDER_MODE=model-studio.',
      'production_provider_mode_required',
    );
  }
  return 'model-studio';
}

function normalizeOrigin(
  rawValue: string,
  envName: string,
  production: boolean,
): string {
  let url: URL;
  try {
    url = new URL(rawValue);
  } catch {
    throw new AlibabaProviderConfigError(
      `${envName} must be a valid URL.`,
      'invalid_provider_url',
    );
  }
  if (url.username || url.password) {
    throw new AlibabaProviderConfigError(
      `${envName} must not include credentials.`,
      'invalid_provider_url',
    );
  }
  if (url.search || url.hash) {
    throw new AlibabaProviderConfigError(
      `${envName} must not include a query string or fragment.`,
      'invalid_provider_url',
    );
  }
  if (url.protocol !== 'https:') {
    const isLocalHttp =
      url.protocol === 'http:' &&
      !production &&
      (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
    if (!isLocalHttp) {
      throw new AlibabaProviderConfigError(
        `${envName} must use https (http is only allowed for localhost in development).`,
        'invalid_provider_url',
      );
    }
  }

  let pathname = url.pathname.replace(/\/+$/, '');
  if (pathname === '/compatible-mode/v1' || pathname === '/api/v1') {
    pathname = '';
  }
  if (pathname && pathname !== '/') {
    throw new AlibabaProviderConfigError(
      `${envName} must be the provider origin, optionally ending in /compatible-mode/v1 or /api/v1.`,
      'invalid_provider_url',
    );
  }

  return url.origin;
}

function assertProductionGuardrails(
  env: EnvRecord,
  mode: AlibabaProviderMode,
  tokenPlanKey: string,
  modelStudioKey: string,
): void {
  if (mode === 'token-plan') {
    throw new AlibabaProviderConfigError(
      'Alibaba Token Plan mode is disabled in production. Set ALIBABA_PROVIDER_MODE=model-studio and use a Model Studio API key.',
      'token_plan_in_production',
    );
  }
  if (tokenPlanKey) {
    throw new AlibabaProviderConfigError(
      'ALIBABA_TOKEN_PLAN_API_KEY must not be configured in production. Remove the Token Plan key and use ALIBABA_API_KEY with Model Studio.',
      'token_plan_key_in_production',
    );
  }
  if (readEnv(env, 'ALIBABA_TOKEN_PLAN_BASE_URL')) {
    throw new AlibabaProviderConfigError(
      'ALIBABA_TOKEN_PLAN_BASE_URL must not be configured in production.',
      'token_plan_url_in_production',
    );
  }
  if (modelStudioKey.startsWith('sk-sp-')) {
    throw new AlibabaProviderConfigError(
      'Token Plan API keys (sk-sp-...) are not allowed in production. Use a Model Studio API key (sk-...).',
      'token_plan_key_in_production',
    );
  }
  for (const envName of [
    'ALIBABA_API_KEY',
    'ALIBABA_BASE_URL',
    'ALIBABA_MODEL_STUDIO_BASE_URL',
  ] as const) {
    const value = readEnv(env, envName);
    if (!value) continue;
    if (value.startsWith('sk-sp-')) {
      throw new AlibabaProviderConfigError(
        `${envName} contains a Token Plan key (sk-sp-...), which is not allowed in production.`,
        'token_plan_key_in_production',
      );
    }
    if (isTokenPlanHostname(value)) {
      throw new AlibabaProviderConfigError(
        `${envName} points to the Token Plan host, which is not allowed in production. Use the Model Studio endpoint instead.`,
        'token_plan_host_in_production',
      );
    }
  }
}

/**
 * Resolves the Alibaba provider adapter configuration for the active mode.
 * Missing credentials are allowed here so callers can display an unconfigured
 * provider; guardrail violations always throw.
 */
export function resolveAlibabaProviderConfig(
  env: EnvRecord = process.env,
): AlibabaProviderConfig {
  const production = isProductionEnvironment(env);
  const mode = resolveMode(env, production);
  const tokenPlanKey = readEnv(env, 'ALIBABA_TOKEN_PLAN_API_KEY');
  const modelStudioKey = readEnv(env, 'ALIBABA_API_KEY');

  if (production) {
    assertProductionGuardrails(env, mode, tokenPlanKey, modelStudioKey);
  }

  const apiKey = mode === 'token-plan' ? tokenPlanKey : modelStudioKey;

  if (mode === 'token-plan' && apiKey && !apiKey.startsWith('sk-sp-')) {
    throw new AlibabaProviderConfigError(
      'ALIBABA_TOKEN_PLAN_API_KEY must be a Token Plan API key starting with "sk-sp-".',
      'invalid_token_plan_key',
    );
  }
  if (mode === 'model-studio' && apiKey) {
    if (apiKey.startsWith('sk-sp-')) {
      throw new AlibabaProviderConfigError(
        'ALIBABA_API_KEY is a Token Plan key (sk-sp-...). Token Plan keys are only allowed in ALIBABA_PROVIDER_MODE=token-plan.',
        'token_plan_key_in_model_studio_mode',
      );
    }
    if (!apiKey.startsWith('sk-')) {
      throw new AlibabaProviderConfigError(
        'ALIBABA_API_KEY must be a Model Studio API key starting with "sk-".',
        'invalid_model_studio_key',
      );
    }
  }

  const rawOrigin =
    mode === 'token-plan'
      ? readEnv(env, 'ALIBABA_TOKEN_PLAN_BASE_URL') ||
        ALIBABA_TOKEN_PLAN_DEFAULT_ORIGIN
      : readEnv(env, 'ALIBABA_BASE_URL') ||
        readEnv(env, 'ALIBABA_MODEL_STUDIO_BASE_URL') ||
        ALIBABA_MODEL_STUDIO_DEFAULT_ORIGIN;
  const envName =
    mode === 'token-plan'
      ? 'ALIBABA_TOKEN_PLAN_BASE_URL'
      : readEnv(env, 'ALIBABA_BASE_URL')
        ? 'ALIBABA_BASE_URL'
        : 'ALIBABA_MODEL_STUDIO_BASE_URL';
  const origin = normalizeOrigin(rawOrigin, envName, production);

  if (
    mode === 'token-plan' &&
    new URL(origin).hostname !==
      new URL(ALIBABA_TOKEN_PLAN_DEFAULT_ORIGIN).hostname
  ) {
    throw new AlibabaProviderConfigError(
      `${envName} must use the official Alibaba Token Plan host.`,
      'invalid_token_plan_host',
    );
  }
  if (mode !== 'token-plan' && isTokenPlanHostname(origin)) {
    throw new AlibabaProviderConfigError(
      `${envName} points to the Token Plan host, which is only allowed when ALIBABA_PROVIDER_MODE=token-plan.`,
      'token_plan_host_outside_token_plan_mode',
    );
  }

  const parsedOrigin = new URL(origin);
  const realtimeProtocol = parsedOrigin.protocol === 'https:' ? 'wss:' : 'ws:';
  const compatibleBaseUrl = `${origin}/compatible-mode/v1`;
  const nativeBaseUrl = `${origin}/api/v1`;

  return {
    mode,
    label: ALIBABA_PROVIDER_LABELS[mode],
    apiKey,
    configured: Boolean(apiKey),
    isProduction: production,
    isTokenPlan: mode === 'token-plan',
    origin,
    compatibleBaseUrl,
    nativeBaseUrl,
    decisionUrl: `${compatibleBaseUrl}/systemone`,
    realtimeUrl: `${realtimeProtocol}//${parsedOrigin.host}/api-ws/v1/realtime`,
  };
}

export function requireAlibabaProviderConfig(
  env: EnvRecord = process.env,
): AlibabaProviderConfig {
  const config = resolveAlibabaProviderConfig(env);
  if (!config.configured) {
    const envName = config.isTokenPlan
      ? 'ALIBABA_TOKEN_PLAN_API_KEY'
      : 'ALIBABA_API_KEY';
    throw new AlibabaProviderConfigError(
      `${config.label} is not configured. Set ${envName}.`,
      'alibaba_provider_not_configured',
    );
  }
  return config;
}

export function getAlibabaProviderStatus(
  env: EnvRecord = process.env,
): AlibabaProviderStatus {
  try {
    const config = resolveAlibabaProviderConfig(env);
    return {
      mode: config.mode,
      label: config.label,
      configured: config.configured,
    };
  } catch (error) {
    let mode: AlibabaProviderMode | null = null;
    const explicit = readEnv(env, 'ALIBABA_PROVIDER_MODE').toLowerCase();
    if (explicit === 'token-plan' || explicit === 'model-studio') {
      mode = explicit;
    }
    return {
      mode,
      label: mode ? ALIBABA_PROVIDER_LABELS[mode] : 'Alibaba',
      configured: false,
      error:
        error instanceof Error
          ? error.message
          : 'Alibaba provider configuration is invalid.',
    };
  }
}

export function isAlibabaProviderConfigured(
  env: EnvRecord = process.env,
): boolean {
  try {
    return resolveAlibabaProviderConfig(env).configured;
  } catch {
    return false;
  }
}
