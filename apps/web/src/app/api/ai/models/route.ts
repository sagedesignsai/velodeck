import {
  getAiProviderOptions,
  resolveDefaultModelId,
} from '@velodeck/ai-services';

export const dynamic = 'force-dynamic';

export async function GET() {
  let defaultModelId: string | undefined;
  try {
    defaultModelId = resolveDefaultModelId();
  } catch {
    // Keep the rest of the provider catalog available for recovery when the
    // Alibaba fail-closed guard rejects its current environment configuration.
  }
  return Response.json({
    ...(defaultModelId ? { defaultModelId } : {}),
    providers: getAiProviderOptions(),
  });
}
