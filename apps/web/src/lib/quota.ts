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
