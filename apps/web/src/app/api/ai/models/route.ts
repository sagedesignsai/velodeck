import {
  getAiProviderOptions,
  resolveDefaultModelId,
} from '@velodeck/ai-services';

export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json({
    defaultModelId: resolveDefaultModelId(),
    providers: getAiProviderOptions(),
  });
}
