import { eq } from 'drizzle-orm';
import {
  TIER_LIMITS,
  type SubscriptionTier,
  type TierLimits,
} from '@velodeck/shared';
import type { VeloDeckDb } from '@/db';
import { usageLedger } from '@/db/schema';

export function currentPeriodMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

export interface UsageSummary {
  tier: SubscriptionTier;
  periodMonth: string;
  aiMessagesUsed: number;
  midiExportsUsed: number;
  imageCount: number;
  videoSeconds: number;
  audioSeconds: number;
  audioCharacters: number;
  toolCalls: number;
  inputTokens: number;
  outputTokens: number;
}

export interface UsageSnapshot extends UsageSummary {
  limits: TierLimits;
}

/** Read-only usage totals for display. It does not write or reset rows. */
export async function getUsageSnapshot(
  db: VeloDeckDb,
  userId: string,
): Promise<UsageSnapshot> {
  const periodMonth = currentPeriodMonth();
  const [existing] = await db
    .select()
    .from(usageLedger)
    .where(eq(usageLedger.userId, userId));
  const tier = (existing?.tier ?? 'free') as SubscriptionTier;
  const samePeriod = existing !== undefined && existing.periodMonth === periodMonth;
  return {
    tier,
    periodMonth,
    aiMessagesUsed: samePeriod && existing ? existing.aiMessagesUsed : 0,
    midiExportsUsed: samePeriod && existing ? existing.midiExportsUsed : 0,
    imageCount: samePeriod && existing ? existing.imageCount : 0,
    videoSeconds: samePeriod && existing ? existing.videoSeconds : 0,
    audioSeconds: samePeriod && existing ? existing.audioSeconds : 0,
    audioCharacters: samePeriod && existing ? existing.audioCharacters : 0,
    toolCalls: samePeriod && existing ? existing.toolCalls : 0,
    inputTokens: samePeriod && existing ? existing.inputTokens : 0,
    outputTokens: samePeriod && existing ? existing.outputTokens : 0,
    limits: TIER_LIMITS[tier],
  };
}

export async function getOrInitUsage(db: VeloDeckDb, userId: string) {
  const period = currentPeriodMonth();
  const [existing] = await db
    .select()
    .from(usageLedger)
    .where(eq(usageLedger.userId, userId));

  if (!existing) {
    const [created] = await db
      .insert(usageLedger)
      .values({
        userId,
        tier: 'free',
        periodMonth: period,
        aiMessagesUsed: 0,
        midiExportsUsed: 0,
        imageCount: 0,
        videoSeconds: 0,
        audioSeconds: 0,
        audioCharacters: 0,
        toolCalls: 0,
        inputTokens: 0,
        outputTokens: 0,
      })
      .returning();
    return created!;
  }

  if (existing.periodMonth !== period) {
    const [reset] = await db
      .update(usageLedger)
      .set({
        periodMonth: period,
        aiMessagesUsed: 0,
        midiExportsUsed: 0,
        imageCount: 0,
        videoSeconds: 0,
        audioSeconds: 0,
        audioCharacters: 0,
        toolCalls: 0,
        inputTokens: 0,
        outputTokens: 0,
        updatedAt: new Date(),
      })
      .where(eq(usageLedger.userId, userId))
      .returning();
    return reset!;
  }

  return existing;
}

export async function checkAiQuota(db: VeloDeckDb, userId: string) {
  const usage = await getOrInitUsage(db, userId);
  const tier = usage.tier as SubscriptionTier;
  const limit = TIER_LIMITS[tier].aiMessagesPerMonth;
  return {
    allowed: usage.aiMessagesUsed < limit,
    tier,
    used: usage.aiMessagesUsed,
    limit,
  };
}

export async function checkExportQuota(db: VeloDeckDb, userId: string) {
  const usage = await getOrInitUsage(db, userId);
  const tier = usage.tier as SubscriptionTier;
  const limit = TIER_LIMITS[tier].midiExportsPerMonth;
  return {
    allowed: usage.midiExportsUsed < limit,
    tier,
    used: usage.midiExportsUsed,
    limit,
  };
}

export async function incrementAiUsage(db: VeloDeckDb, userId: string) {
  const usage = await getOrInitUsage(db, userId);
  await db
    .update(usageLedger)
    .set({
      aiMessagesUsed: usage.aiMessagesUsed + 1,
      updatedAt: new Date(),
    })
    .where(eq(usageLedger.userId, userId));
}

export interface MediaUsageDelta {
  imageCount?: number;
  videoSeconds?: number;
  audioSeconds?: number;
  audioCharacters?: number;
  toolCalls?: number;
  inputTokens?: number;
  outputTokens?: number;
}

export async function incrementMediaUsage(
  db: VeloDeckDb,
  userId: string,
  delta: MediaUsageDelta,
) {
  const usage = await getOrInitUsage(db, userId);
  await db
    .update(usageLedger)
    .set({
      imageCount: usage.imageCount + (delta.imageCount ?? 0),
      videoSeconds: usage.videoSeconds + (delta.videoSeconds ?? 0),
      audioSeconds: usage.audioSeconds + (delta.audioSeconds ?? 0),
      audioCharacters: usage.audioCharacters + (delta.audioCharacters ?? 0),
      toolCalls: usage.toolCalls + (delta.toolCalls ?? 0),
      inputTokens: usage.inputTokens + (delta.inputTokens ?? 0),
      outputTokens: usage.outputTokens + (delta.outputTokens ?? 0),
      updatedAt: new Date(),
    })
    .where(eq(usageLedger.userId, userId));
}
