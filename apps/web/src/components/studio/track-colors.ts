import type { TrackRole } from '@velodeck/shared';

export interface TrackColorSpec {
  cssVar: string;
  textClass: string;
  bgClass: string;
  borderClass: string;
  badgeClass: string;
}

export const TRACK_COLOR_MAP: Record<TrackRole, TrackColorSpec> = {
  drums: {
    cssVar: '--track-drums',
    textClass: 'text-track-drums',
    bgClass: 'bg-track-drums',
    borderClass: 'border-track-drums/40',
    badgeClass: 'bg-track-drums/15 text-track-drums border-track-drums/30',
  },
  bass: {
    cssVar: '--track-bass',
    textClass: 'text-track-bass',
    bgClass: 'bg-track-bass',
    borderClass: 'border-track-bass/40',
    badgeClass: 'bg-track-bass/15 text-track-bass border-track-bass/30',
  },
  chords: {
    cssVar: '--track-chords',
    textClass: 'text-track-chords',
    bgClass: 'bg-track-chords',
    borderClass: 'border-track-chords/40',
    badgeClass: 'bg-track-chords/15 text-track-chords border-track-chords/30',
  },
  melody: {
    cssVar: '--track-melody',
    textClass: 'text-track-melody',
    bgClass: 'bg-track-melody',
    borderClass: 'border-track-melody/40',
    badgeClass: 'bg-track-melody/15 text-track-melody border-track-melody/30',
  },
  fx: {
    cssVar: '--track-fx',
    textClass: 'text-track-fx',
    bgClass: 'bg-track-fx',
    borderClass: 'border-track-fx/40',
    badgeClass: 'bg-track-fx/15 text-track-fx border-track-fx/30',
  },
};

export function getThemeColor(element: Element, propertyName: string): string {
  return getComputedStyle(element).getPropertyValue(propertyName).trim();
}
