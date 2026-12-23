import { describe, expect, it } from 'vitest';
import {
  AlibabaProviderConfigError,
  ALIBABA_MODEL_STUDIO_DEFAULT_ORIGIN,
  ALIBABA_TOKEN_PLAN_DEFAULT_ORIGIN,
  getAlibabaProviderStatus,
  isAlibabaProviderConfigured,
  isProductionEnvironment,
  isTokenPlanHostname,
  requireAlibabaProviderConfig,
  resolveAlibabaProviderConfig,
} from './config';

describe('Alibaba provider mode configuration', () => {
  it('resolves the Token Plan adapter in development', () => {
    const config = resolveAlibabaProviderConfig({
      NODE_ENV: 'development',
      ALIBABA_PROVIDER_MODE: 'token-plan',
      ALIBABA_TOKEN_PLAN_API_KEY: 'sk-sp-test-key',
    });

    expect(config).toMatchObject({
      mode: 'token-plan',
      label: 'Alibaba Token Plan',
      apiKey: 'sk-sp-test-key',
      configured: true,
      isProduction: false,
      isTokenPlan: true,
      origin: ALIBABA_TOKEN_PLAN_DEFAULT_ORIGIN,
      compatibleBaseUrl: `${ALIBABA_TOKEN_PLAN_DEFAULT_ORIGIN}/compatible-mode/v1`,
      nativeBaseUrl: `${ALIBABA_TOKEN_PLAN_DEFAULT_ORIGIN}/api/v1`,
      decisionUrl: `${ALIBABA_TOKEN_PLAN_DEFAULT_ORIGIN}/compatible-mode/v1/systemone`,
      realtimeUrl:
        'wss://token-plan.ap-southeast-1.maas.aliyuncs.com/api-ws/v1/realtime',
    });
  });

  it('infers Token Plan locally when only its key is configured', () => {
    const config = resolveAlibabaProviderConfig({
      NODE_ENV: 'development',
      ALIBABA_TOKEN_PLAN_API_KEY: 'sk-sp-test-key',
      ALIBABA_TOKEN_PLAN_BASE_URL:
        'https://token-plan.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1',
    });

    expect(config.mode).toBe('token-plan');
    expect(config.origin).toBe(ALIBABA_TOKEN_PLAN_DEFAULT_ORIGIN);
    expect(config.compatibleBaseUrl).toBe(
      'https://token-plan.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1',
    );
  });

  it('resolves the Model Studio adapter with its standard endpoints', () => {
    const config = resolveAlibabaProviderConfig({
      NODE_ENV: 'development',
      ALIBABA_PROVIDER_MODE: 'model-studio',
      ALIBABA_API_KEY: 'sk-model-studio-key',
    });

    expect(config).toMatchObject({
      mode: 'model-studio',
      label: 'Alibaba Model Studio',
      apiKey: 'sk-model-studio-key',
      configured: true,
      isTokenPlan: false,
      origin: ALIBABA_MODEL_STUDIO_DEFAULT_ORIGIN,
      compatibleBaseUrl: `${ALIBABA_MODEL_STUDIO_DEFAULT_ORIGIN}/compatible-mode/v1`,
      nativeBaseUrl: `${ALIBABA_MODEL_STUDIO_DEFAULT_ORIGIN}/api/v1`,
      decisionUrl: `${ALIBABA_MODEL_STUDIO_DEFAULT_ORIGIN}/compatible-mode/v1/systemone`,
      realtimeUrl: 'wss://dashscope-intl.aliyuncs.com/api-ws/v1/realtime',
    });
  });

  it('accepts a workspace-specific Model Studio origin and strips a compatible suffix', () => {
    const config = resolveAlibabaProviderConfig({
      NODE_ENV: 'production',
      ALIBABA_PROVIDER_MODE: 'model-studio',
      ALIBABA_API_KEY: 'sk-model-studio-key',
      ALIBABA_BASE_URL:
        'https://ws-123.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1/',
    });

    expect(config.origin).toBe(
      'https://ws-123.ap-southeast-1.maas.aliyuncs.com',
    );
    expect(config.compatibleBaseUrl).toBe(
      'https://ws-123.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1',
    );
  });

  it('allows an unconfigured provider so callers can report status', () => {
    const config = resolveAlibabaProviderConfig({ NODE_ENV: 'development' });
    expect(config.mode).toBe('model-studio');
    expect(config.configured).toBe(false);
    expect(isAlibabaProviderConfigured({ NODE_ENV: 'development' })).toBe(false);
    expect(() =>
      requireAlibabaProviderConfig({ NODE_ENV: 'development' }),
    ).toThrow(AlibabaProviderConfigError);
  });

  it('requires an explicit mode when both keys are present', () => {
    expect(() =>
      resolveAlibabaProviderConfig({
        NODE_ENV: 'development',
        ALIBABA_TOKEN_PLAN_API_KEY: 'sk-sp-test-key',
        ALIBABA_API_KEY: 'sk-model-studio-key',
      }),
    ).toThrow(/ALIBABA_PROVIDER_MODE/);
  });

  it('rejects invalid provider modes and keys', () => {
    expect(() =>
      resolveAlibabaProviderConfig({
        NODE_ENV: 'development',
        ALIBABA_PROVIDER_MODE: 'auto',
      }),
    ).toThrow(/token-plan.*model-studio/);

    expect(() =>
      resolveAlibabaProviderConfig({
        NODE_ENV: 'development',
        ALIBABA_PROVIDER_MODE: 'token-plan',
        ALIBABA_TOKEN_PLAN_API_KEY: 'sk-not-token-plan',
      }),
    ).toThrow(/sk-sp-/);

    expect(() =>
      resolveAlibabaProviderConfig({
        NODE_ENV: 'development',
        ALIBABA_PROVIDER_MODE: 'model-studio',
        ALIBABA_API_KEY: 'sk-sp-test-key',
      }),
    ).toThrow(/Token Plan key/);
  });

  it('rejects the Token Plan host outside Token Plan mode', () => {
    expect(() =>
      resolveAlibabaProviderConfig({
        NODE_ENV: 'development',
        ALIBABA_PROVIDER_MODE: 'model-studio',
        ALIBABA_API_KEY: 'sk-model-studio-key',
        ALIBABA_BASE_URL: 'https://token-plan.ap-southeast-1.maas.aliyuncs.com',
      }),
    ).toThrow(/Token Plan host/);
  });

  it('only sends Token Plan credentials to the official Token Plan host', () => {
    expect(() =>
      resolveAlibabaProviderConfig({
        NODE_ENV: 'development',
        ALIBABA_PROVIDER_MODE: 'token-plan',
        ALIBABA_TOKEN_PLAN_API_KEY: 'sk-sp-test-key',
        ALIBABA_TOKEN_PLAN_BASE_URL: 'https://example.com',
      }),
    ).toThrow(/official Alibaba Token Plan host/);
  });

  it('fails closed in production for Token Plan mode, keys, and hosts', () => {
    const productionBase = {
      NODE_ENV: 'production',
      ALIBABA_PROVIDER_MODE: 'model-studio',
      ALIBABA_API_KEY: 'sk-model-studio-key',
    };

    expect(() =>
      resolveAlibabaProviderConfig({
        ...productionBase,
        ALIBABA_PROVIDER_MODE: 'token-plan',
      }),
    ).toThrow(/disabled in production/);

    expect(() =>
      resolveAlibabaProviderConfig({
        ...productionBase,
        ALIBABA_TOKEN_PLAN_API_KEY: 'sk-sp-test-key',
      }),
    ).toThrow(/must not be configured in production/);

    expect(() =>
      resolveAlibabaProviderConfig({
        ...productionBase,
        ALIBABA_API_KEY: 'sk-sp-test-key',
      }),
    ).toThrow(/not allowed in production/);

    expect(() =>
      resolveAlibabaProviderConfig({
        ...productionBase,
        ALIBABA_BASE_URL: 'https://token-plan.ap-southeast-1.maas.aliyuncs.com',
      }),
    ).toThrow(/Token Plan host/);

    expect(() =>
      resolveAlibabaProviderConfig({
        ...productionBase,
        ALIBABA_TOKEN_PLAN_BASE_URL:
          'https://token-plan.ap-southeast-1.maas.aliyuncs.com',
      }),
    ).toThrow(/must not be configured in production/);

    expect(() =>
      resolveAlibabaProviderConfig({
        ...productionBase,
        VERCEL_ENV: 'production',
      }),
    ).not.toThrow();
    expect(isProductionEnvironment({ VERCEL_ENV: 'production' })).toBe(true);
  });

  it('requires explicit Model Studio mode for configured production credentials', () => {
    expect(() =>
      resolveAlibabaProviderConfig({
        NODE_ENV: 'production',
        ALIBABA_API_KEY: 'sk-model-studio-key',
      }),
    ).toThrow(/requires ALIBABA_PROVIDER_MODE=model-studio/);

    expect(
      resolveAlibabaProviderConfig({ NODE_ENV: 'production' }).configured,
    ).toBe(false);
  });

  it('reports guardrail failures as an unconfigured status without leaking secrets', () => {
    const status = getAlibabaProviderStatus({
      NODE_ENV: 'production',
      ALIBABA_PROVIDER_MODE: 'model-studio',
      ALIBABA_API_KEY: 'sk-sp-secret-value',
    });

    expect(status.configured).toBe(false);
    expect(status.error).toMatch(/not allowed in production/);
    expect(status.error).not.toContain('sk-sp-secret-value');
  });

  it('validates URLs and token-plan host detection', () => {
    expect(() =>
      resolveAlibabaProviderConfig({
        NODE_ENV: 'development',
        ALIBABA_PROVIDER_MODE: 'model-studio',
        ALIBABA_API_KEY: 'sk-model-studio-key',
        ALIBABA_BASE_URL: 'not-a-url',
      }),
    ).toThrow(/valid URL/);

    expect(() =>
      resolveAlibabaProviderConfig({
        NODE_ENV: 'production',
        ALIBABA_PROVIDER_MODE: 'model-studio',
        ALIBABA_API_KEY: 'sk-model-studio-key',
        ALIBABA_BASE_URL: 'http://dashscope-intl.aliyuncs.com',
      }),
    ).toThrow(/must use https/);

    expect(() =>
      resolveAlibabaProviderConfig({
        NODE_ENV: 'development',
        ALIBABA_PROVIDER_MODE: 'model-studio',
        ALIBABA_API_KEY: 'sk-model-studio-key',
        ALIBABA_BASE_URL: 'https://dashscope-intl.aliyuncs.com/some-other-path',
      }),
    ).toThrow(/provider origin/);

    expect(
      isTokenPlanHostname(
        'https://token-plan.ap-southeast-1.maas.aliyuncs.com/api/v1',
      ),
    ).toBe(true);
    expect(isTokenPlanHostname('https://dashscope-intl.aliyuncs.com')).toBe(
      false,
    );
  });
});
