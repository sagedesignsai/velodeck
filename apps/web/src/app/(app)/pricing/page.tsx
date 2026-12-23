'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, LogIn, RefreshCw } from 'lucide-react';
import {
  TIER_LIMITS,
  type SubscriptionTier,
  type TierLimits,
} from '@velodeck/shared';
import { Badge } from '@velodeck/ui/components/badge';
import { Button, buttonVariants } from '@velodeck/ui/components/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@velodeck/ui/components/card';
import { PageContainer } from '@/components/app-shell/PageContainer';
import { getAuthHeaders } from '@/lib/auth-client';

interface UsageSummary {
  tier: SubscriptionTier;
  periodMonth: string;
  aiMessagesUsed: number;
  midiExportsUsed: number;
}

const TIER_LABELS: Record<SubscriptionTier, string> = {
  guest: 'Guest sandbox',
  free: 'Free',
  pro: 'Pro',
  studio: 'Studio',
};

function formatNumber(value: number): string {
  return Number.isFinite(value) ? String(value) : 'Unlimited';
}

function exportFeature(limits: TierLimits): string {
  return Number.isFinite(limits.midiExportsPerMonth)
    ? `${limits.midiExportsPerMonth} MIDI exports / month`
    : 'Unlimited MIDI exports';
}

function buildFeatures(limits: TierLimits): string[] {
  const features = [
    `${formatNumber(limits.aiMessagesPerMonth)} AI Co-Producer messages / month`,
    exportFeature(limits),
  ];
  if (limits.allowWavStemExport) features.push('WAV stem export');
  if (limits.allowCustomSynthPatching) {
    features.push('Custom synth design and macro editing');
  }
  return features;
}

const FREE_LIMITS = TIER_LIMITS.free;
const PRO_LIMITS = TIER_LIMITS.pro;
const STUDIO_LIMITS = TIER_LIMITS.studio;

const PLANS: Array<{
  tier: 'free' | 'pro' | 'studio';
  name: string;
  price: string;
  period: string;
  description: string;
  features: string[];
  highlighted: boolean;
}> = [
  {
    tier: 'free',
    name: TIER_LABELS.free,
    price: '$0',
    period: 'forever',
    description: 'Play and sketch tracks in your browser studio.',
    features: [
      'Unlimited studio playback',
      'Editable tracks, piano roll, and drum pads',
      ...buildFeatures(FREE_LIMITS),
    ],
    highlighted: false,
  },
  {
    tier: 'pro',
    name: TIER_LABELS.pro,
    price: '$14',
    period: '/month',
    description: 'More AI prompts and exports for full track sessions.',
    features: buildFeatures(PRO_LIMITS),
    highlighted: true,
  },
  {
    tier: 'studio',
    name: TIER_LABELS.studio,
    price: '$29',
    period: '/month',
    description: 'The highest monthly AI limit for long arranging sessions.',
    features: [
      `Everything in ${TIER_LABELS.pro}`,
      ...buildFeatures(STUDIO_LIMITS),
    ],
    highlighted: false,
  },
];

function UsageMeter({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit: number;
}) {
  const unlimited = !Number.isFinite(limit);
  const percent = unlimited
    ? 0
    : Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-xs text-studio-muted">{label}</span>
        <span className="font-mono text-xs text-studio-fg">
          {unlimited ? `${used} used` : `${used} / ${limit}`}
        </span>
      </div>
      {!unlimited && (
        <div className="mt-2 h-1 w-full overflow-hidden rounded-md bg-studio-elevated">
          <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
        </div>
      )}
    </div>
  );
}

function PlanStatusPanel({
  usage,
  loading,
  error,
  onRetry,
}: {
  usage: UsageSummary | null;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}) {
  if (loading) {
    return (
      <div
        className="rounded-md border border-studio-border bg-studio-card p-5"
        role="status"
      >
        <span className="text-xs text-studio-muted">Loading your plan...</span>
      </div>
    );
  }

  if (error || !usage) {
    return (
      <div className="flex flex-col gap-3 rounded-md border border-studio-border bg-studio-card p-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-studio-muted">
          Your plan usage is not available right now.
        </p>
        <Button
          size="sm"
          variant="outline"
          onClick={onRetry}
          className="shrink-0 gap-1.5 border-studio-border"
        >
          <RefreshCw className="size-3.5" />
          Try again
        </Button>
      </div>
    );
  }

  if (usage.tier === 'guest') {
    return (
      <div className="flex flex-col gap-4 rounded-md border border-studio-border bg-studio-card p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Badge
            variant="outline"
            className="border-primary/40 bg-primary/10 text-primary"
          >
            {TIER_LABELS.guest}
          </Badge>
          <p className="mt-2 font-medium">
            You get {TIER_LIMITS.guest.aiMessagesPerMonth} AI prompts in the
            sandbox.
          </p>
          <p className="mt-1 text-sm text-studio-muted">
            Sign in to save projects and get{' '}
            {TIER_LIMITS.free.aiMessagesPerMonth} AI messages and{' '}
            {TIER_LIMITS.free.midiExportsPerMonth} MIDI exports each month.
          </p>
        </div>
        <Link
          href="/sign-in?redirect=/pricing"
          className={buttonVariants({
            size: 'sm',
            className: 'shrink-0 gap-2',
          })}
        >
          <LogIn className="size-3.5" />
          Sign in
        </Link>
      </div>
    );
  }

  const limits = TIER_LIMITS[usage.tier];
  const monthLabel = (() => {
    const date = new Date(`${usage.periodMonth}-01T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return usage.periodMonth;
    return date.toLocaleDateString(undefined, {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  })();

  return (
    <div className="rounded-md border border-studio-border bg-studio-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className="border-primary/40 bg-primary/10 text-primary"
          >
            {TIER_LABELS[usage.tier]} plan
          </Badge>
          <span className="text-xs text-studio-muted">
            Usage for {monthLabel}
          </span>
        </div>
        <span className="font-mono text-[11px] text-studio-muted">
          Resets on the 1st
        </span>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <UsageMeter
          label="AI Co-Producer messages"
          used={usage.aiMessagesUsed}
          limit={limits.aiMessagesPerMonth}
        />
        <UsageMeter
          label="MIDI exports"
          used={usage.midiExportsUsed}
          limit={limits.midiExportsPerMonth}
        />
      </div>
    </div>
  );
}

export default function PricingPage() {
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [usageLoading, setUsageLoading] = useState(true);
  const [usageError, setUsageError] = useState(false);

  const loadUsage = useCallback(async () => {
    setUsageLoading(true);
    setUsageError(false);
    try {
      const res = await fetch('/api/usage', {
        headers: { ...getAuthHeaders() },
      });
      if (!res.ok) throw new Error('usage_failed');
      const data = (await res.json()) as UsageSummary;
      setUsage(data);
    } catch {
      setUsageError(true);
    } finally {
      setUsageLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsage();
  }, [loadUsage]);

  const currentTier = usage?.tier ?? null;

  return (
    <PageContainer width="default" className="flex flex-col gap-8">
      <div className="text-center">
        <Badge variant="outline" className="mb-3 border-primary/40 text-primary">
          Plans &amp; usage
        </Badge>
        <h1 className="font-display text-3xl font-semibold tracking-tight">
          Plans &amp; Export Credits
        </h1>
        <p className="mx-auto mt-2 max-w-2xl text-sm leading-6 text-studio-muted">
          Sketch, arrange, and preview tracks for free. Paid plans add more AI
          prompts, more MIDI exports, WAV export, and custom synth design.
        </p>
      </div>

      <PlanStatusPanel
        usage={usage}
        loading={usageLoading}
        error={usageError}
        onRetry={() => void loadUsage()}
      />

      <div className="grid gap-5 md:grid-cols-3">
        {PLANS.map((plan) => {
          const isCurrent = currentTier === plan.tier;
          const isPaid = plan.tier !== 'free';
          return (
            <Card
              key={plan.tier}
              className={
                plan.highlighted
                  ? 'border-primary bg-studio-card text-studio-fg'
                  : 'border-studio-border bg-studio-card text-studio-fg'
              }
            >
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-lg">{plan.name}</CardTitle>
                  {isCurrent && (
                    <Badge
                      variant="outline"
                      className="shrink-0 border-primary/40 text-primary"
                    >
                      Current plan
                    </Badge>
                  )}
                </div>
                <div className="mt-2 flex items-baseline gap-1">
                  <span className="text-3xl font-bold">{plan.price}</span>
                  <span className="text-xs text-studio-muted">{plan.period}</span>
                </div>
                <CardDescription className="text-xs text-studio-muted">
                  {plan.description}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2.5">
                {plan.features.map((feat) => (
                  <div key={feat} className="flex items-start gap-2 text-xs">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-primary" />
                    <span>{feat}</span>
                  </div>
                ))}
              </CardContent>
              <CardFooter>
                {isCurrent ? (
                  <Button variant="outline" className="w-full" disabled>
                    Current plan
                  </Button>
                ) : isPaid ? (
                  <Button variant="outline" className="w-full" disabled>
                    Upgrade unavailable
                  </Button>
                ) : currentTier === 'guest' ? (
                  <Link
                    href="/sign-in?redirect=/pricing"
                    className={buttonVariants({ className: 'w-full' })}
                  >
                    Sign in for free
                  </Link>
                ) : (
                  <Link
                    href="/sandbox"
                    className={buttonVariants({
                      variant: plan.highlighted ? 'default' : 'outline',
                      className: 'w-full',
                    })}
                  >
                    Open sandbox
                  </Link>
                )}
              </CardFooter>
            </Card>
          );
        })}
      </div>

      <p className="text-center text-xs leading-5 text-studio-muted">
        Self-serve checkout is not available yet. You can use the Free plan now,
        and the limits above match what the app currently enforces.
      </p>
    </PageContainer>
  );
}
