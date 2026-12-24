import type { DrumVoiceType } from './schemas/synth';

/**
 * Default synthesized pitch for a drum voice. Shared by the audio engine and
 * UI controls so faceplate defaults always match playback.
 */
export function getDefaultDrumPadPitch(voice: DrumVoiceType): number {
  switch (voice) {
    case 'kick':
      return 52;
    case 'logDrum':
      return 82;
    case 'tom':
      return 110;
    case 'snare':
      return 190;
    case 'clap':
      return 1400;
    case 'rim':
      return 420;
    case 'closedHat':
    case 'openHat':
      return 6500;
    default:
      return 320;
  }
}
