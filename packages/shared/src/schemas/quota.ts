import { z } from 'zod';

export const SubscriptionTierSchema = z.enum(['guest', 'free', 'pro', 'studio']);
export type SubscriptionTier = z.infer<typeof SubscriptionTierSchema>;

export interface TierLimits {
  aiMessagesPerMonth: number;
  midiExportsPerMonth: number;
  allowWavStemExport: boolean;
  allowCustomSynthPatching: boolean;
  allowTauriHud: boolean;
}

export const TIER_LIMITS: Record<SubscriptionTier, TierLimits> = {
  guest: {
    aiMessagesPerMonth: 2,
    midiExportsPerMonth: 0,
    allowWavStemExport: false,
    allowCustomSynthPatching: false,
    allowTauriHud: false,
  },
  free: {
    aiMessagesPerMonth: 15,
    midiExportsPerMonth: 5,
    allowWavStemExport: false,
    allowCustomSynthPatching: false,
    allowTauriHud: false,
  },
  pro: {
    aiMessagesPerMonth: 300,
    midiExportsPerMonth: Infinity,
    allowWavStemExport: true,
    allowCustomSynthPatching: true,
    allowTauriHud: false,
  },
  studio: {
    aiMessagesPerMonth: 1000,
    midiExportsPerMonth: Infinity,
    allowWavStemExport: true,
    allowCustomSynthPatching: true,
    allowTauriHud: true,
  },
};
