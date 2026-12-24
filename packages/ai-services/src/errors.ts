import {
  APICallError,
  EmptyResponseBodyError,
  InvalidArgumentError,
  InvalidDataContentError,
  InvalidMessageRoleError,
  InvalidPromptError,
  InvalidResponseDataError,
  InvalidToolInputError,
  LoadAPIKeyError,
  LoadSettingError,
  MissingToolResultsError,
  MessageConversionError,
  NoOutputGeneratedError,
  NoSuchModelError,
  NoSuchProviderError,
  NoSuchToolError,
  RetryError,
  StreamProviderError,
  TypeValidationError,
  UIMessageStreamError,
  UnsupportedFunctionalityError,
} from 'ai';

export type ChatErrorCode =
  | 'invalid_request'
  | 'provider_auth'
  | 'provider_rate_limit'
  | 'provider_unavailable'
  | 'provider_request'
  | 'invalid_model_output'
  | 'unsupported_input'
  | 'internal';

export interface ChatErrorInfo {
  code: ChatErrorCode;
  message: string;
  status: number;
  retryable: boolean;
}

const PROVIDER_RETRY_MESSAGE =
  'The co-producer is temporarily unavailable. Please try again shortly.';

/**
 * Map AI SDK and application errors to a stable, safe client contract.
 * Provider details can contain private prompts or credentials and are not
 * returned to callers.
 */
export function classifyChatError(error: unknown): ChatErrorInfo {
  if (APICallError.isInstance(error) || StreamProviderError.isInstance(error)) {
    const statusCode = error.statusCode;

    if (statusCode === 429) {
      return {
        code: 'provider_rate_limit',
        message: 'The AI provider is busy. Please wait a moment and retry.',
        status: 429,
        retryable: true,
      };
    }

    if (statusCode === 401 || statusCode === 403) {
      return {
        code: 'provider_auth',
        message: PROVIDER_RETRY_MESSAGE,
        status: 503,
        retryable: false,
      };
    }

    if (
      error.isRetryable ||
      (statusCode !== undefined && statusCode >= 500)
    ) {
      return {
        code: 'provider_unavailable',
        message: PROVIDER_RETRY_MESSAGE,
        status: 503,
        retryable: true,
      };
    }

    return {
      code: 'provider_request',
      message: 'The AI provider could not process this request. Please try again.',
      status: 502,
      retryable: false,
    };
  }

  if (LoadAPIKeyError.isInstance(error) || LoadSettingError.isInstance(error)) {
    return {
      code: 'provider_auth',
      message: PROVIDER_RETRY_MESSAGE,
      status: 503,
      retryable: false,
    };
  }

  if (NoSuchModelError.isInstance(error) || NoSuchProviderError.isInstance(error)) {
    return {
      code: 'provider_auth',
      message: PROVIDER_RETRY_MESSAGE,
      status: 503,
      retryable: false,
    };
  }

  if (
    TypeValidationError.isInstance(error) ||
    InvalidResponseDataError.isInstance(error) ||
    NoSuchToolError.isInstance(error) ||
    InvalidToolInputError.isInstance(error) ||
    MissingToolResultsError.isInstance(error) ||
    NoOutputGeneratedError.isInstance(error) ||
    UIMessageStreamError.isInstance(error)
  ) {
    return {
      code: 'invalid_model_output',
      message: 'The co-producer returned an incomplete response. Please retry.',
      status: 502,
      retryable: true,
    };
  }

  if (
    InvalidArgumentError.isInstance(error) ||
    InvalidDataContentError.isInstance(error) ||
    InvalidMessageRoleError.isInstance(error) ||
    InvalidPromptError.isInstance(error) ||
    MessageConversionError.isInstance(error) ||
    UnsupportedFunctionalityError.isInstance(error)
  ) {
    return {
      code: 'unsupported_input',
      message: 'This request includes content the co-producer cannot process.',
      status: 400,
      retryable: false,
    };
  }

  if (EmptyResponseBodyError.isInstance(error) || RetryError.isInstance(error)) {
    return {
      code: 'provider_unavailable',
      message: PROVIDER_RETRY_MESSAGE,
      status: 503,
      retryable: true,
    };
  }

  return {
    code: 'internal',
    message: 'The co-producer could not finish this request. Please try again.',
    status: 500,
    retryable: true,
  };
}

export function logChatError(
  label: string,
  error: unknown,
  context: Record<string, string | number | boolean | undefined> = {},
): ChatErrorInfo {
  const info = classifyChatError(error);
  console.error(label, {
    ...context,
    errorName: error instanceof Error ? error.name : 'UnknownError',
    errorCode: info.code,
    retryable: info.retryable,
  });
  return info;
}
