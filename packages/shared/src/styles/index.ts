import type { StyleProfile } from '../schemas/style';
import { AMAPIANO_PROFILE } from './amapiano';
import { GQOM_PROFILE } from './gqom';
import { KWAITO_PROFILE } from './kwaito';
import { SA_AFROPOP_PROFILE } from './sa-afropop';
import { SA_GOSPEL_PROFILE } from './sa-gospel';

export const STYLE_PROFILES: readonly StyleProfile[] = [
  AMAPIANO_PROFILE,
  SA_AFROPOP_PROFILE,
  SA_GOSPEL_PROFILE,
  GQOM_PROFILE,
  KWAITO_PROFILE,
];

export const STYLE_PROFILE_IDS = STYLE_PROFILES.map((profile) => profile.id);

export function getStyleProfile(id: string): StyleProfile | undefined {
  return STYLE_PROFILES.find((profile) => profile.id === id);
}

export function requireStyleProfile(id: string): StyleProfile {
  const profile = getStyleProfile(id);
  if (!profile) throw new Error(`Unknown style profile "${id}".`);
  return profile;
}

export {
  AMAPIANO_PROFILE,
  GQOM_PROFILE,
  KWAITO_PROFILE,
  SA_AFROPOP_PROFILE,
  SA_GOSPEL_PROFILE,
};
