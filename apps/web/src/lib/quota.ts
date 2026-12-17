import { eq } from 'drizzle-orm';
import { TIER_LIMITS, type SubscriptionTier } from '@velodeck/shared';
import type { VeloDeckDb } from '@/db';
import { usageLedger } from '@/db/schema';

function currentPeriodMonth(): string {
  return new Date().toISOString().slice(0, 7);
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
