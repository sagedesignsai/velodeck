import type { SampleAsset } from '../schemas/sampler';

export interface BuiltInSample {
  asset: SampleAsset;
  url: string;
}

const SALAMANDER_ATTRIBUTION = {
  author: 'Alexander Holm',
  sourceUrl: 'https://archive.org/details/SalamanderGrandPianoV3',
  license: 'CC-BY-3.0' as const,
  licenseUrl: 'https://creativecommons.org/licenses/by/3.0/',
};

const ORIGINAL_ATTRIBUTION = {
  author: 'VeloDeck Sound Labs',
  license: 'original' as const,
  creditText: 'Original VeloDeck sound design',
};

function builtIn(
  id: string,
  name: string,
  fileName: string,
  durationSec: number,
  attribution: SampleAsset['attribution'],
  url = `/samples/packs/${fileName}`,
): BuiltInSample {
  return {
    asset: {
      id,
      name,
      fileName,
      mimeType: 'audio/mpeg',
      durationSec,
      sampleRate: 44100,
      audioUrl: url,
      attribution,
    },
    url,
  };
}

const salamanderAttribution = (pitchLabel: string) => ({
  ...SALAMANDER_ATTRIBUTION,
  creditText: `${pitchLabel} derived from Salamander Grand Piano V3 by Alexander Holm, CC BY 3.0`,
});

/**
 * Sample assets that ship with VeloDeck.
 * Every entry must state its author, source, and license.
 */
export const BUILT_IN_SAMPLES: BuiltInSample[] = [
  builtIn(
    'salamander-c4',
    'Salamander Piano C4',
    'salamander-c4.mp3',
    16.19,
    salamanderAttribution('C4'),
    '/samples/salamander-c4.mp3',
  ),
  builtIn('salamander-c2', 'Salamander Piano C2', 'piano-c2.mp3', 8, salamanderAttribution('C2')),
  builtIn('salamander-c3', 'Salamander Piano C3', 'piano-c3.mp3', 7, salamanderAttribution('C3')),
  builtIn('salamander-c5', 'Salamander Piano C5', 'piano-c5.mp3', 6, salamanderAttribution('C5')),
  builtIn('salamander-c6', 'Salamander Piano C6', 'piano-c6.mp3', 5, salamanderAttribution('C6')),
  builtIn(
    'salamander-c2-soft',
    'Salamander Piano C2 Soft',
    'piano-c2-soft.mp3',
    8,
    salamanderAttribution('C2 soft layer'),
  ),
  builtIn(
    'salamander-c3-soft',
    'Salamander Piano C3 Soft',
    'piano-c3-soft.mp3',
    7,
    salamanderAttribution('C3 soft layer'),
  ),
  builtIn(
    'salamander-c4-soft',
    'Salamander Piano C4 Soft',
    'piano-c4-soft.mp3',
    10,
    salamanderAttribution('C4 soft layer'),
  ),
  builtIn(
    'salamander-c5-soft',
    'Salamander Piano C5 Soft',
    'piano-c5-soft.mp3',
    6,
    salamanderAttribution('C5 soft layer'),
  ),
  builtIn(
    'salamander-c6-soft',
    'Salamander Piano C6 Soft',
    'piano-c6-soft.mp3',
    5,
    salamanderAttribution('C6 soft layer'),
  ),
  builtIn('keys-rhodes-c4', 'Electric Keys C4', 'keys-rhodes-c4.mp3', 3.6, ORIGINAL_ATTRIBUTION),
  builtIn('keys-wurli-c4', 'Reed Keys C4', 'keys-wurli-c4.mp3', 3.2, ORIGINAL_ATTRIBUTION),
  builtIn('pluck-marimba-c4', 'Marimba C4', 'pluck-marimba-c4.mp3', 1.15, ORIGINAL_ATTRIBUTION),
  builtIn('pluck-kalimba-c4', 'Kalimba C4', 'pluck-kalimba-c4.mp3', 1.5, ORIGINAL_ATTRIBUTION),
  builtIn('pluck-nylon-c4', 'Nylon Pluck C4', 'pluck-nylon-c4.mp3', 1.7, ORIGINAL_ATTRIBUTION),
  builtIn('drum-kick-amapiano', 'Amapiano Kick', 'drum-kick-amapiano.mp3', 0.55, ORIGINAL_ATTRIBUTION),
  builtIn('drum-snare-tight', 'Tight Snare', 'drum-snare-tight.mp3', 0.32, ORIGINAL_ATTRIBUTION),
  builtIn('drum-clap-club', 'Club Clap', 'drum-clap-club.mp3', 0.34, ORIGINAL_ATTRIBUTION),
  builtIn('drum-hat-closed', 'Closed Hat', 'drum-hat-closed.mp3', 0.11, ORIGINAL_ATTRIBUTION),
  builtIn('drum-hat-open', 'Open Hat', 'drum-hat-open.mp3', 0.42, ORIGINAL_ATTRIBUTION),
  builtIn('perc-shaker-amapiano', 'Amapiano Shaker', 'perc-shaker-amapiano.mp3', 0.14, ORIGINAL_ATTRIBUTION),
  builtIn('perc-rim-click', 'Rim Click', 'perc-rim-click.mp3', 0.09, ORIGINAL_ATTRIBUTION),
  builtIn('perc-log-drum', 'Log Drum', 'perc-log-drum.mp3', 0.62, ORIGINAL_ATTRIBUTION),
  builtIn('perc-tom-low', 'Low Tom', 'perc-tom-low.mp3', 0.38, ORIGINAL_ATTRIBUTION),
  builtIn('perc-conga-afro', 'Afro Conga', 'perc-conga-afro.mp3', 0.28, ORIGINAL_ATTRIBUTION),
  builtIn('drum-kick-trap-808', 'Trap 808 Kick', 'drum-kick-trap-808.mp3', 0.95, ORIGINAL_ATTRIBUTION),
  builtIn('drum-snare-trap', 'Trap Snare', 'drum-snare-trap.mp3', 0.32, ORIGINAL_ATTRIBUTION),
  builtIn('perc-trap-rim', 'Trap Rimshot', 'perc-trap-rim.mp3', 0.10, ORIGINAL_ATTRIBUTION),
  builtIn('drum-kick-house', 'House Kick', 'drum-kick-house.mp3', 0.48, ORIGINAL_ATTRIBUTION),
  builtIn('drum-clap-house', 'House Clap', 'drum-clap-house.mp3', 0.38, ORIGINAL_ATTRIBUTION),
  builtIn('drum-hat-house-open', 'House Open Hat', 'drum-hat-house-open.mp3', 0.34, ORIGINAL_ATTRIBUTION),
  builtIn('drum-kick-boom-bap', 'Boom Bap Kick', 'drum-kick-boom-bap.mp3', 0.52, ORIGINAL_ATTRIBUTION),
  builtIn('drum-snare-boom-bap', 'Boom Bap Snare', 'drum-snare-boom-bap.mp3', 0.36, ORIGINAL_ATTRIBUTION),
  builtIn('drum-hat-boom-bap', 'Boom Bap Hat', 'drum-hat-boom-bap.mp3', 0.15, ORIGINAL_ATTRIBUTION),
  builtIn('perc-afro-talking-drum', 'Afro Talking Drum', 'perc-afro-talking-drum.mp3', 0.42, ORIGINAL_ATTRIBUTION),
  builtIn('perc-afro-shaker', 'Afro Shaker', 'perc-afro-shaker.mp3', 0.17, ORIGINAL_ATTRIBUTION),
  builtIn('perc-afro-agogo', 'Afro Agogo', 'perc-afro-agogo.mp3', 0.44, ORIGINAL_ATTRIBUTION),
  builtIn('perc-amapiano-log-hi', 'Amapiano High Log', 'perc-amapiano-log-hi.mp3', 0.46, ORIGINAL_ATTRIBUTION),
  builtIn('perc-house-shaker', 'House Shaker', 'perc-house-shaker.mp3', 0.14, ORIGINAL_ATTRIBUTION),
];

export function getBuiltInSample(id: string): BuiltInSample | undefined {
  return BUILT_IN_SAMPLES.find((sample) => sample.asset.id === id);
}
