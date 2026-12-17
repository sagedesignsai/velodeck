import type { TrackRole } from '@velodeck/shared';

export interface TrackColorSpec {
  hex: string;
  textClass: string;
  bgClass: string;
  borderClass: string;
  badgeClass: string;
}

export const TRACK_COLOR_MAP: Record<TrackRole, TrackColorSpec> = {
  drums: {
    hex: '#F59E0B',
    textClass: 'text-[#F59E0B]',
    bgClass: 'bg-[#F59E0B]',
    borderClass: 'border-[#F59E0B]/40',
    badgeClass: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/30',
  },
  bass: {
    hex: '#22C55E',
    textClass: 'text-[#22C55E]',
    bgClass: 'bg-[#22C55E]',
    borderClass: 'border-[#22C55E]/40',
    badgeClass: 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/30',
  },
  chords: {
    hex: '#FB923C',
    textClass: 'text-[#FB923C]',
    bgClass: 'bg-[#FB923C]',
    borderClass: 'border-[#FB923C]/40',
    badgeClass: 'bg-[#FB923C]/15 text-[#FB923C] border-[#FB923C]/30',
  },
  melody: {
    hex: '#EC4899',
    textClass: 'text-[#EC4899]',
    bgClass: 'bg-[#EC4899]',
    borderClass: 'border-[#EC4899]/40',
    badgeClass: 'bg-[#EC4899]/15 text-[#EC4899] border-[#EC4899]/30',
  },
  fx: {
    hex: '#06B6D4',
    textClass: 'text-[#06B6D4]',
    bgClass: 'bg-[#06B6D4]',
    borderClass: 'border-[#06B6D4]/40',
    badgeClass: 'bg-[#06B6D4]/15 text-[#06B6D4] border-[#06B6D4]/30',
  },
};
