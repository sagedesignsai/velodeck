import { TIER_LIMITS } from '@velodeck/shared';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { currentPeriodMonth, getUsageSnapshot } from '@/lib/quota';

export async function GET(req: Request) {
  try {
    const session = await auth.api.getSession({ headers: req.headers });
    if (!session) {
      return Response.json({
        tier: 'guest',
        periodMonth: currentPeriodMonth(),
        aiMessagesUsed: 0,
        midiExportsUsed: 0,
        imageCount: 0,
        videoSeconds: 0,
        audioSeconds: 0,
        audioCharacters: 0,
        toolCalls: 0,
        inputTokens: 0,
        outputTokens: 0,
      });
    }

    const {
      tier,
      periodMonth,
      aiMessagesUsed,
      midiExportsUsed,
      imageCount,
      videoSeconds,
      audioSeconds,
      audioCharacters,
      toolCalls,
      inputTokens,
      outputTokens,
    } = await getUsageSnapshot(getDb(), session.user.id);
    return Response.json({
      tier,
      periodMonth,
      aiMessagesUsed,
      midiExportsUsed,
      imageCount,
      videoSeconds,
      audioSeconds,
      audioCharacters,
      toolCalls,
      inputTokens,
      outputTokens,
    });
  } catch {
    return Response.json(
      { error: 'Usage is temporarily unavailable.' },
      { status: 503 },
    );
  }
}
