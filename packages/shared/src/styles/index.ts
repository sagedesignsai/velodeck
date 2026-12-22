import type { StyleProfile } from '../schemas/style';
import { AFROBEATS_PROFILE } from './afrobeats';
import { AMAPIANO_PROFILE } from './amapiano';
import { GQOM_PROFILE } from './gqom';
import { KWAITO_PROFILE } from './kwaito';
import { POP_PROFILE } from './pop';
import { SA_AFROPOP_PROFILE } from './sa-afropop';
import { SA_GOSPEL_PROFILE } from './sa-gospel';
import { SA_HIPHOP_BOOMBAP_PROFILE } from './sa-hiphop-boombap';
import { SA_HIPHOP_LOCAL_PROFILE } from './sa-hiphop-local';
import { SA_HIPHOP_TRAP_PROFILE } from './sa-hiphop-trap';

export const STYLE_PROFILES: readonly StyleProfile[] = [
  AMAPIANO_PROFILE,
  SA_AFROPOP_PROFILE,
  SA_GOSPEL_PROFILE,
  GQOM_PROFILE,
  KWAITO_PROFILE,
  SA_HIPHOP_TRAP_PROFILE,
  SA_HIPHOP_BOOMBAP_PROFILE,
  SA_HIPHOP_LOCAL_PROFILE,
  POP_PROFILE,
  AFROBEATS_PROFILE,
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
  AFROBEATS_PROFILE,
  AMAPIANO_PROFILE,
  GQOM_PROFILE,
  KWAITO_PROFILE,
  POP_PROFILE,
  SA_AFROPOP_PROFILE,
  SA_GOSPEL_PROFILE,
  SA_HIPHOP_BOOMBAP_PROFILE,
  SA_HIPHOP_LOCAL_PROFILE,
  SA_HIPHOP_TRAP_PROFILE,
};
