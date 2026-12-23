import type { PreviewNote, TrackRole } from '../schemas/midi';
import {
  normalizeSamplerPatch,
  resolveSamplerZones,
  type SamplerPatch,
  type SamplerZone,
} from '../schemas/sampler';
import {
  normalizeDrumKitPatch,
  normalizeSynthPatch,
  type DrumKitPatch,
  type EnvelopeConfig,
  type FilterConfig,
  type SynthMacros,
  type SynthPatch,
} from '../schemas/synth';
import type { SoundEngineId } from '../schemas/sound-engine';
import { SOUND_SYSTEM_VERSION } from '../schemas/sound-engine';
import { DRUM_PACK_PRESETS } from './drum-packs';
import { getBuiltInSample } from './samples';
import { VIBE_STARTERS } from './vibe-starters';

export interface SoundEngineMacroDefinition {
  key: keyof SynthMacros;
  label: string;
  hint: string;
}

export interface SoundEnginePreset {
  id: string;
  engineId: SoundEngineId;
  name: string;
  description: string;
  tags: string[];
  role: TrackRole;
  previewNote: number;
  source: string;
  sampleIds?: string[];
  synthPatch?: SynthPatch;
  samplerPatch?: SamplerPatch;
  drumKit?: DrumKitPatch;
}

export interface SoundEngineDefinition {
  id: SoundEngineId;
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  core: 'sampler' | 'drum_pad' | 'synth';
  compatibleRoles: TrackRole[];
  icon: 'piano' | 'drums' | 'pluck' | 'synth';
  accentClass: string;
  macros: SoundEngineMacroDefinition[];
  presets: SoundEnginePreset[];
}

export interface SoundSamplePackDefinition {
  id: string;
  name: string;
  description: string;
  engineId: SoundEngineId;
  assetIds: string[];
}

export const SOUND_SAMPLE_PACKS: SoundSamplePackDefinition[] = [
  {
    id: 'pack-concert-piano',
    name: 'Salamander Grand Layers',
    description: 'Five pitched piano zones with soft and full velocity layers.',
    engineId: 'piano_keys',
    assetIds: [
      'salamander-c2',
      'salamander-c3',
      'salamander-c4',
      'salamander-c5',
      'salamander-c6',
      'salamander-c2-soft',
      'salamander-c3-soft',
      'salamander-c4-soft',
      'salamander-c5-soft',
      'salamander-c6-soft',
    ],
  },
  {
    id: 'pack-electric-keys',
    name: 'Electric Keys',
    description: 'Original Rhodes-style tine and reed keys one-shots.',
    engineId: 'piano_keys',
    assetIds: ['keys-rhodes-c4', 'keys-wurli-c4'],
  },
  {
    id: 'pack-amapiano-percussion',
    name: 'Amapiano Percussion',
    description: 'Log drum, shaker, rim, conga and club one-shots.',
    engineId: 'drums_percussion',
    assetIds: [
      'drum-kick-amapiano',
      'drum-clap-club',
      'drum-snare-tight',
      'drum-hat-closed',
      'drum-hat-open',
      'perc-log-drum',
      'perc-shaker-amapiano',
      'perc-rim-click',
      'perc-conga-afro',
      'perc-tom-low',
      'perc-amapiano-log-hi',
    ],
  },
  {
    id: 'pack-trap-808',
    name: 'Trap 808',
    description: '808 kick, trap snare, rimshot and crisp top-end one-shots.',
    engineId: 'drums_percussion',
    assetIds: [
      'drum-kick-trap-808',
      'drum-snare-trap',
      'perc-trap-rim',
      'drum-hat-closed',
      'drum-hat-open',
      'drum-clap-club',
    ],
  },
  {
    id: 'pack-house-club',
    name: 'House Club',
    description: 'Four-on-the-floor kick, wide clap, bright hats and shaker.',
    engineId: 'drums_percussion',
    assetIds: [
      'drum-kick-house',
      'drum-clap-house',
      'drum-hat-house-open',
      'perc-house-shaker',
      'perc-conga-afro',
    ],
  },
  {
    id: 'pack-boom-bap-dusty',
    name: 'Boom Bap Dusty',
    description: 'Dusty kick, snare, hat and low tom one-shots.',
    engineId: 'drums_percussion',
    assetIds: [
      'drum-kick-boom-bap',
      'drum-snare-boom-bap',
      'drum-hat-boom-bap',
      'perc-tom-low',
    ],
  },
  {
    id: 'pack-afro-percussion',
    name: 'Afro Percussion',
    description: 'Talking drum, agogo, conga and shaker one-shots.',
    engineId: 'drums_percussion',
    assetIds: [
      'perc-afro-talking-drum',
      'perc-afro-shaker',
      'perc-afro-agogo',
      'perc-conga-afro',
      'perc-rim-click',
    ],
  },
  {
    id: 'pack-acoustic-plucks',
    name: 'Acoustic Plucks',
    description: 'Marimba, kalimba and nylon pluck source samples.',
    engineId: 'plucks',
    assetIds: ['pluck-marimba-c4', 'pluck-kalimba-c4', 'pluck-nylon-c4'],
  },
  {
    id: 'pack-public-chamber-flute',
    name: 'Chamber Flute',
    description: 'Five-zone sustained flute recorded by Versilian Studios.',
    engineId: 'synth',
    assetIds: [
      'public-flute-c4',
      'public-flute-e4',
      'public-flute-a4',
      'public-flute-c5',
      'public-flute-e5',
    ],
  },
  {
    id: 'pack-public-chamber-harp',
    name: 'Chamber Harp',
    description: 'Nine-zone orchestral harp from VSCO 2 Community Edition.',
    engineId: 'plucks',
    assetIds: [
      'public-harp-a2',
      'public-harp-c3',
      'public-harp-e3',
      'public-harp-d4',
      'public-harp-f4',
      'public-harp-a4',
      'public-harp-c5',
      'public-harp-e5',
      'public-harp-a6',
    ],
  },
  {
    id: 'pack-public-synth-textures',
    name: 'Bowed & Shimmer Textures',
    description: 'CC0 bowed cymbal and bell tree recordings for sample-backed pads.',
    engineId: 'synth',
    assetIds: ['public-bowed-cymbal', 'public-bell-tree'],
  },
  {
    id: 'pack-public-chamber-percussion',
    name: 'Chamber Percussion',
    description: 'Acoustic kick, snare, claves, congas, log drums and metal percussion.',
    engineId: 'drums_percussion',
    assetIds: [
      'perc-acoustic-kick',
      'perc-acoustic-snare',
      'perc-acoustic-claves',
      'perc-acoustic-conga',
      'perc-acoustic-quinto',
      'perc-acoustic-tumba',
      'perc-acoustic-cowbell',
      'perc-acoustic-tambourine',
      'perc-acoustic-shaker',
      'perc-acoustic-logdrum-hi',
      'perc-acoustic-logdrum-lo',
      'perc-acoustic-crash',
    ],
  },
];

const MACROS = {
  keys: [
    { key: 'cutoff', label: 'Tone', hint: 'Darken or brighten the instrument' },
    { key: 'punch', label: 'Dynamics', hint: 'Soften or tighten the attack' },
    { key: 'decay', label: 'Decay', hint: 'Shorten or lengthen the tail' },
    { key: 'drive', label: 'Drive', hint: 'Clean or saturated colour' },
    { key: 'space', label: 'Space', hint: 'Dry room or wide ambience' },
  ],
  plucks: [
    { key: 'cutoff', label: 'Tone', hint: 'Mellow or glassy top end' },
    { key: 'punch', label: 'Attack', hint: 'Round or sharp pluck' },
    { key: 'decay', label: 'Decay', hint: 'Dead notes or ringing tails' },
    { key: 'drive', label: 'Drive', hint: 'Clean or saturated colour' },
    { key: 'space', label: 'Space', hint: 'Tight or washed ambience' },
  ],
  drums: [
    { key: 'cutoff', label: 'Tone', hint: 'Low-pass grit or bright snap' },
    { key: 'punch', label: 'Punch', hint: 'Tighten transients and decay' },
    { key: 'decay', label: 'Decay', hint: 'Short hits or roomy tails' },
    { key: 'drive', label: 'Drive', hint: 'Clean or saturated colour' },
    { key: 'space', label: 'Space', hint: 'Dry or deep room' },
  ],
  synth: [
    { key: 'cutoff', label: 'Tone', hint: 'Filter brightness' },
    { key: 'punch', label: 'Shape', hint: 'Snap and envelope tightness' },
    { key: 'decay', label: 'Decay', hint: 'Short or sustained movement' },
    { key: 'drive', label: 'Drive', hint: 'Saturation amount' },
    { key: 'space', label: 'Space', hint: 'Ambience and effects' },
  ],
} satisfies Record<string, SoundEngineMacroDefinition[]>;

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function jsonClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function stampPatch<T extends SynthPatch | SamplerPatch | DrumKitPatch>(
  patch: T,
  engineId: SoundEngineId,
  presetId: string,
): T {
  return {
    ...jsonClone(patch),
    soundEngineId: engineId,
    presetId,
    soundVersion: SOUND_SYSTEM_VERSION,
  };
}

const PIANO_ZONE_LAYOUT = [
  { label: 'C2', rootNote: 36, low: 0, high: 41, sample: 'salamander-c2', soft: 'salamander-c2-soft' },
  { label: 'C3', rootNote: 48, low: 42, high: 53, sample: 'salamander-c3', soft: 'salamander-c3-soft' },
  { label: 'C4', rootNote: 60, low: 54, high: 65, sample: 'salamander-c4', soft: 'salamander-c4-soft' },
  { label: 'C5', rootNote: 72, low: 66, high: 77, sample: 'salamander-c5', soft: 'salamander-c5-soft' },
  { label: 'C6', rootNote: 84, low: 78, high: 127, sample: 'salamander-c6', soft: 'salamander-c6-soft' },
] as const;

function pianoZones(softOnly = false): SamplerZone[] {
  const zones: SamplerZone[] = [];
  for (const layer of PIANO_ZONE_LAYOUT) {
    const basePan = Math.max(
      -0.16,
      Math.min(0.16, (layer.rootNote - 60) / 180),
    );
    if (softOnly) {
      zones.push({
        id: `${layer.label.toLowerCase()}-soft`,
        sampleId: layer.soft,
        rootNote: layer.rootNote,
        keyTrack: true,
        keyRange: { low: layer.low, high: layer.high },
        velocityRange: { low: 1, high: 127 },
        gain: 1.08,
        pan: Number((basePan - 0.04).toFixed(3)),
        tuneSemitones: 0,
        startSec: 0,
      });
      continue;
    }
    zones.push(
      {
        id: `${layer.label.toLowerCase()}-soft`,
        sampleId: layer.soft,
        rootNote: layer.rootNote,
        keyTrack: true,
        keyRange: { low: layer.low, high: layer.high },
        velocityRange: { low: 1, high: 63 },
        gain: 1.12,
        pan: Number((basePan - 0.04).toFixed(3)),
        tuneSemitones: 0,
        startSec: 0,
      },
      {
        id: `${layer.label.toLowerCase()}-main`,
        sampleId: layer.sample,
        rootNote: layer.rootNote,
        keyTrack: true,
        keyRange: { low: layer.low, high: layer.high },
        velocityRange: { low: 64, high: 127 },
        gain: 1,
        pan: Number((basePan + 0.04).toFixed(3)),
        tuneSemitones: 0,
        startSec: 0,
      },
    );
  }
  return zones;
}

interface KeysPatchOptions {
  zones?: SamplerZone[];
  sampleId?: string;
  rootNote?: number;
  pan?: number;
  filter?: Partial<FilterConfig>;
  envelope?: Partial<EnvelopeConfig>;
  fx?: SamplerPatch['fx'];
  macros?: Partial<SynthMacros>;
}

function keysPatch(
  patchName: string,
  engineId: SoundEngineId,
  presetId: string,
  options: KeysPatchOptions,
): SamplerPatch {
  const zones = options.zones;
  const sampleId = options.sampleId ?? zones?.[0]?.sampleId ?? 'salamander-c4';
  const rootNote = options.rootNote ?? zones?.[0]?.rootNote ?? 60;
  const patch: SamplerPatch = {
    patchName,
    engine: 'sampler',
    sampleId,
    rootNote,
    keyTrack: true,
    gain: 1,
    pan: options.pan ?? 0,
    startSec: 0,
    ...(zones ? { zones } : {}),
    filter: {
      type: 'lowpass',
      cutoffHz: 14000,
      resonance: 0.4,
      ...options.filter,
    },
    envelope: {
      attackMs: 3,
      decayMs: 800,
      sustain: 0.78,
      releaseMs: 320,
      ...options.envelope,
    },
    fx: options.fx ?? [],
    macros: {
      cutoff: 0.8,
      punch: 0.5,
      decay: 0.55,
      drive: 0.06,
      space: 0.2,
      ...options.macros,
    },
  };
  return stampPatch(patch, engineId, presetId);
}

function singleZone(
  sampleId: string,
  rootNote: number,
  options: Partial<SamplerZone> = {},
): SamplerZone {
  return {
    id: `${sampleId}-zone`,
    sampleId,
    rootNote,
    keyTrack: true,
    keyRange: { low: 0, high: 127 },
    velocityRange: { low: 1, high: 127 },
    gain: 1,
    tuneSemitones: 0,
    startSec: 0,
    ...options,
  };
}

function mappedZones(
  layout: ReadonlyArray<{
    sampleId: string;
    rootNote: number;
    low: number;
    high: number;
    gain?: number;
    pan?: number;
  }>,
): SamplerZone[] {
  return layout.map((entry) => ({
    id: `${entry.sampleId}-zone`,
    sampleId: entry.sampleId,
    rootNote: entry.rootNote,
    keyTrack: true,
    keyRange: { low: entry.low, high: entry.high },
    velocityRange: { low: 1, high: 127 },
    gain: entry.gain ?? 1,
    pan: entry.pan ?? 0,
    tuneSemitones: 0,
    startSec: 0,
  }));
}

const CHAMBER_FLUTE_ZONES = mappedZones([
  { sampleId: 'public-flute-c4', rootNote: 60, low: 0, high: 62, pan: -0.08 },
  { sampleId: 'public-flute-e4', rootNote: 64, low: 63, high: 66, pan: -0.03 },
  { sampleId: 'public-flute-a4', rootNote: 69, low: 67, high: 70, pan: 0.02 },
  { sampleId: 'public-flute-c5', rootNote: 72, low: 71, high: 74, pan: 0.06 },
  { sampleId: 'public-flute-e5', rootNote: 76, low: 75, high: 127, pan: 0.09 },
]);

const CHAMBER_HARP_ZONES = mappedZones([
  { sampleId: 'public-harp-a2', rootNote: 45, low: 0, high: 46, pan: -0.12 },
  { sampleId: 'public-harp-c3', rootNote: 48, low: 47, high: 50, pan: -0.08 },
  { sampleId: 'public-harp-e3', rootNote: 52, low: 51, high: 57, pan: -0.04 },
  { sampleId: 'public-harp-d4', rootNote: 62, low: 58, high: 63, pan: 0 },
  { sampleId: 'public-harp-f4', rootNote: 65, low: 64, high: 67, pan: 0.03 },
  { sampleId: 'public-harp-a4', rootNote: 69, low: 68, high: 70, pan: 0.06 },
  { sampleId: 'public-harp-c5', rootNote: 72, low: 71, high: 74, pan: 0.08 },
  { sampleId: 'public-harp-e5', rootNote: 76, low: 75, high: 81, pan: 0.1 },
  { sampleId: 'public-harp-a6', rootNote: 93, low: 82, high: 127, pan: 0.12 },
]);

const pianoPresets: SoundEnginePreset[] = [
  (() => {
    const id = 'keys-concert-grand';
    const patch = keysPatch('Concert Grand Piano', 'piano_keys', id, {
      zones: pianoZones(),
      filter: { cutoffHz: 15500, resonance: 0.4 },
      envelope: { attackMs: 2, decayMs: 950, sustain: 0.8, releaseMs: 340 },
      fx: [{ type: 'reverb', decaySec: 1.25, mix: 0.1 }],
      macros: { cutoff: 0.84, punch: 0.5, decay: 0.56, drive: 0.05, space: 0.18 },
    });
    return {
      id,
      engineId: 'piano_keys',
      name: 'Concert Grand',
      description: 'Bright five-zone concert grand with soft and loud velocity layers.',
      tags: ['piano', 'acoustic', 'pop', 'amapiano', 'gospel'],
      role: 'chords',
      previewNote: 60,
      source: 'Salamander Grand V3 · CC BY 3.0',
      samplerPatch: patch,
    };
  })(),
  (() => {
    const id = 'keys-felt-piano';
    const patch = keysPatch('Felt Piano', 'piano_keys', id, {
      zones: pianoZones(true),
      filter: { cutoffHz: 5200, resonance: 0.5 },
      envelope: { attackMs: 7, decayMs: 1150, sustain: 0.7, releaseMs: 460 },
      fx: [{ type: 'reverb', decaySec: 1.8, mix: 0.22 }],
      macros: { cutoff: 0.58, punch: 0.34, decay: 0.64, drive: 0.04, space: 0.34 },
    });
    return {
      id,
      engineId: 'piano_keys',
      name: 'Felt Piano',
      description: 'Soft, close felt piano for intimate loops and late-night chords.',
      tags: ['piano', 'felt', 'lofi', 'ambient'],
      role: 'chords',
      previewNote: 60,
      source: 'Salamander Grand V3 · CC BY 3.0',
      samplerPatch: patch,
    };
  })(),
  (() => {
    const id = 'keys-bright-upright';
    const patch = keysPatch('Bright Upright', 'piano_keys', id, {
      zones: pianoZones(),
      filter: { cutoffHz: 17500, resonance: 0.35 },
      envelope: { attackMs: 1, decayMs: 680, sustain: 0.68, releaseMs: 250 },
      fx: [{ type: 'reverb', decaySec: 0.9, mix: 0.07 }],
      macros: { cutoff: 0.9, punch: 0.58, decay: 0.46, drive: 0.08, space: 0.12 },
    });
    return {
      id,
      engineId: 'piano_keys',
      name: 'Bright Upright',
      description: 'Snappy upright piano that cuts through busy Amapiano and house mixes.',
      tags: ['piano', 'upright', 'house', 'amapiano'],
      role: 'chords',
      previewNote: 60,
      source: 'Salamander Grand V3 · CC BY 3.0',
      samplerPatch: patch,
    };
  })(),
  (() => {
    const id = 'keys-suitcase-electric';
    const patch = keysPatch('Suitcase Electric', 'piano_keys', id, {
      sampleId: 'keys-rhodes-c4',
      rootNote: 60,
      pan: -0.06,
      filter: { cutoffHz: 9200, resonance: 0.45 },
      envelope: { attackMs: 4, decayMs: 1450, sustain: 0.58, releaseMs: 420 },
      fx: [{ type: 'reverb', decaySec: 1.3, mix: 0.14 }],
      macros: { cutoff: 0.76, punch: 0.42, decay: 0.66, drive: 0.07, space: 0.22 },
    });
    return {
      id,
      engineId: 'piano_keys',
      name: 'Suitcase Electric',
      description: 'Warm tine electric keys for Rhodes chords, neo-soul and Amapiano.',
      tags: ['rhodes', 'electric', 'lofi', 'neo-soul', 'amapiano'],
      role: 'chords',
      previewNote: 60,
      source: 'Original VeloDeck sound design',
      samplerPatch: patch,
    };
  })(),
  (() => {
    const id = 'keys-warm-tine';
    const patch = keysPatch('Warm Tine Keys', 'piano_keys', id, {
      sampleId: 'keys-rhodes-c4',
      rootNote: 60,
      pan: 0.06,
      filter: { cutoffHz: 5200, resonance: 0.55 },
      envelope: { attackMs: 12, decayMs: 1700, sustain: 0.52, releaseMs: 520 },
      fx: [
        { type: 'delay', timeMs: 320, feedback: 0.18, mix: 0.09 },
        { type: 'reverb', decaySec: 1.7, mix: 0.18 },
      ],
      macros: { cutoff: 0.58, punch: 0.32, decay: 0.72, drive: 0.09, space: 0.3 },
    });
    return {
      id,
      engineId: 'piano_keys',
      name: 'Warm Tine Keys',
      description: 'Dark, mellow electric keys with a gentle stereo echo.',
      tags: ['rhodes', 'keys', 'lofi', 'soul'],
      role: 'chords',
      previewNote: 60,
      source: 'Original VeloDeck sound design',
      samplerPatch: patch,
    };
  })(),
  (() => {
    const id = 'keys-reed-keys';
    const patch = keysPatch('Reed Keys', 'piano_keys', id, {
      sampleId: 'keys-wurli-c4',
      rootNote: 60,
      pan: -0.04,
      filter: { cutoffHz: 7800, resonance: 0.65 },
      envelope: { attackMs: 3, decayMs: 1200, sustain: 0.62, releaseMs: 300 },
      fx: [{ type: 'saturation', drive: 0.14 }, { type: 'reverb', decaySec: 1.1, mix: 0.1 }],
      macros: { cutoff: 0.72, punch: 0.55, decay: 0.6, drive: 0.22, space: 0.16 },
    });
    return {
      id,
      engineId: 'piano_keys',
      name: 'Reed Keys',
      description: 'Barky reed electric piano for funk, house and gospel stabs.',
      tags: ['wurli', 'reed', 'funk', 'house'],
      role: 'chords',
      previewNote: 60,
      source: 'Original VeloDeck sound design',
      samplerPatch: patch,
    };
  })(),
  (() => {
    const id = 'keys-velvet-loop';
    const patch = keysPatch('Velvet Loop Keys', 'piano_keys', id, {
      zones: [
        singleZone('keys-rhodes-c4', 60, {
          pan: -0.08,
          endSec: 3.1,
          loop: {
            enabled: true,
            startSec: 0.55,
            endSec: 2.55,
            crossfadeMs: 80,
          },
        }),
      ],
      filter: { cutoffHz: 6800, resonance: 0.55 },
      envelope: { attackMs: 18, decayMs: 1500, sustain: 0.78, releaseMs: 650 },
      fx: [
        { type: 'delay', timeMs: 320, feedback: 0.18, mix: 0.08 },
        { type: 'reverb', decaySec: 1.8, mix: 0.2 },
      ],
      macros: { cutoff: 0.66, punch: 0.3, decay: 0.7, drive: 0.08, space: 0.3 },
    });
    return {
      id,
      engineId: 'piano_keys',
      name: 'Velvet Loop Keys',
      description: 'Sustained electric keys with a crossfaded sample loop for pads and long chords.',
      tags: ['rhodes', 'keys', 'pad', 'looped', 'amapiano'],
      role: 'chords',
      previewNote: 60,
      source: 'Original VeloDeck sound design',
      samplerPatch: patch,
    };
  })(),
];

const drumsPresets: SoundEnginePreset[] = DRUM_PACK_PRESETS.map((pack) => ({
  ...pack,
  drumKit: structuredClone(pack.drumKit),
}));

const seenDrumKitNames = new Set<string>();
for (const starter of VIBE_STARTERS) {
  for (const track of starter.tracks) {
    const kit = track.drumKit;
    if (!kit || seenDrumKitNames.has(kit.kitName)) continue;
    seenDrumKitNames.add(kit.kitName);
    const id = `drums-${slugify(kit.kitName)}`;
    drumsPresets.push({
      id,
      engineId: 'drums_percussion',
      name: kit.kitName,
      description: `${starter.title} synthesized drum machine kit.`,
      tags: [starter.id, 'drum-machine', 'synth-drums'],
      role: 'drums',
      previewNote: 36,
      source: starter.title,
      drumKit: stampPatch(
        normalizeDrumKitPatch(kit),
        'drums_percussion',
        id,
      ),
    });
  }
}

const plucksPresets: SoundEnginePreset[] = [
  (() => {
    const id = 'plucks-warm-marimba';
    const patch = keysPatch('Warm Marimba', 'plucks', id, {
      zones: [singleZone('pluck-marimba-c4', 60, { pan: -0.12 })],
      filter: { cutoffHz: 12000, resonance: 0.45 },
      envelope: { attackMs: 2, decayMs: 720, sustain: 0.34, releaseMs: 260 },
      fx: [{ type: 'reverb', decaySec: 1.15, mix: 0.13 }],
      macros: { cutoff: 0.78, punch: 0.52, decay: 0.54, drive: 0.05, space: 0.2 },
    });
    return {
      id,
      engineId: 'plucks',
      name: 'Warm Marimba',
      description: 'Woody marimba pluck for Amapiano hooks and house melodies.',
      tags: ['marimba', 'amapiano', 'house', 'mallet', 'sample'],
      role: 'melody',
      previewNote: 60,
      source: 'Original VeloDeck sound design',
      samplerPatch: patch,
    };
  })(),
  (() => {
    const id = 'plucks-kalimba-drops';
    const patch = keysPatch('Kalimba Drops', 'plucks', id, {
      zones: [singleZone('pluck-kalimba-c4', 60, { pan: 0.12 })],
      filter: { cutoffHz: 13500, resonance: 0.4 },
      envelope: { attackMs: 2, decayMs: 900, sustain: 0.24, releaseMs: 320 },
      fx: [
        { type: 'delay', timeMs: 300, feedback: 0.24, mix: 0.13 },
        { type: 'reverb', decaySec: 1.3, mix: 0.14 },
      ],
      macros: { cutoff: 0.82, punch: 0.48, decay: 0.62, drive: 0.04, space: 0.26 },
    });
    return {
      id,
      engineId: 'plucks',
      name: 'Kalimba Drops',
      description: 'Glassy kalimba with a dotted feel and gentle ping-pong echo.',
      tags: ['kalimba', 'afrobeats', 'lofi', 'pluck', 'sample'],
      role: 'melody',
      previewNote: 60,
      source: 'Original VeloDeck sound design',
      samplerPatch: patch,
    };
  })(),
  (() => {
    const id = 'plucks-nylon-sunrise';
    const patch = keysPatch('Nylon Sunrise', 'plucks', id, {
      zones: [singleZone('pluck-nylon-c4', 60, { pan: 0.04 })],
      filter: { cutoffHz: 10500, resonance: 0.5 },
      envelope: { attackMs: 4, decayMs: 1050, sustain: 0.3, releaseMs: 360 },
      fx: [{ type: 'reverb', decaySec: 1.5, mix: 0.17 }],
      macros: { cutoff: 0.74, punch: 0.45, decay: 0.58, drive: 0.06, space: 0.25 },
    });
    return {
      id,
      engineId: 'plucks',
      name: 'Nylon Sunrise',
      description: 'Soft nylon-string pluck for warm melodic answers.',
      tags: ['guitar', 'nylon', 'pluck', 'acoustic', 'sample'],
      role: 'melody',
      previewNote: 60,
      source: 'Original VeloDeck sound design',
      samplerPatch: patch,
    };
  })(),
  (() => {
    const id = 'plucks-raindrop-synth';
    const patch: SynthPatch = normalizeSynthPatch({
      patchName: 'Raindrop Synth Pluck',
      engine: 'fm_subtractive',
      oscillators: [
        {
          mode: 'fm',
          waveform: 'sine',
          fm: { ratio: 2.01, index: 2.8, feedback: 0.18 },
          detuneCents: -4,
          octaveOffset: 0,
          gain: 0.62,
          pan: -0.12,
        },
        {
          mode: 'analog',
          waveform: 'triangle',
          detuneCents: 7,
          octaveOffset: 1,
          gain: 0.22,
          pan: 0.16,
        },
      ],
      sub: { enabled: true, waveform: 'sine', octave: -1, gain: 0.16 },
      noise: { enabled: false, gain: 0.05, color: 0.7 },
      filters: [
        {
          enabled: true,
          type: 'lowpass',
          cutoffHz: 3300,
          resonance: 1.9,
          keyTrack: 0.32,
          drive: 0.06,
        },
        { enabled: false, type: 'lowpass', cutoffHz: 2400, resonance: 1.2 },
      ],
      filterRouting: 'serial',
      envelope: { attackMs: 2, decayMs: 260, sustain: 0.08, releaseMs: 240 },
      modEnvelope: {
        attackMs: 1,
        decayMs: 180,
        sustain: 0.12,
        releaseMs: 160,
        amount: 0.55,
        destination: 'filter1',
      },
      lfos: [
        {
          waveform: 'sine',
          rateHz: 4.5,
          amount: 0.3,
          retrigger: true,
          phase: 0.25,
        },
        {
          waveform: 'triangle',
          rateHz: 0.35,
          amount: 0.2,
          retrigger: true,
          phase: 0,
        },
      ],
      modMatrix: [
        {
          source: 'lfo1',
          destination: 'osc1FmIndex',
          amount: 0.18,
        },
        {
          source: 'velocity',
          destination: 'filter1Cutoff',
          amount: 0.22,
        },
      ],
      voice: { mode: 'poly', maxVoices: 8, glideMs: 0, pitchBendRange: 2 },
      fx: [
        { type: 'delay', timeMs: 260, feedback: 0.26, mix: 0.18 },
        { type: 'reverb', decaySec: 1.2, mix: 0.14 },
      ],
      macros: { cutoff: 0.66, punch: 0.6, decay: 0.36, drive: 0.08, space: 0.24 },
    });
    return {
      id,
      engineId: 'plucks',
      name: 'Raindrop Synth',
      description: 'Short FM synth pluck with a sub layer and velocity-opened filter.',
      tags: ['synth', 'pluck', 'lead', 'house'],
      role: 'melody',
      previewNote: 72,
      source: 'VeloDeck',
      synthPatch: stampPatch(patch, 'plucks', id),
    };
  })(),
  (() => {
    const id = 'plucks-chamber-harp';
    const patch = keysPatch('Chamber Harp', 'plucks', id, {
      zones: structuredClone(CHAMBER_HARP_ZONES),
      filter: { cutoffHz: 15000, resonance: 0.4 },
      envelope: { attackMs: 2, decayMs: 1500, sustain: 0.18, releaseMs: 520 },
      fx: [{ type: 'reverb', decaySec: 1.5, mix: 0.15 }],
      macros: { cutoff: 0.82, punch: 0.5, decay: 0.62, drive: 0.04, space: 0.24 },
    });
    return {
      id,
      engineId: 'plucks',
      name: 'Chamber Harp',
      description: 'Nine-zone acoustic concert harp for sparkling melodies and rolled chords.',
      tags: ['sample-backed', 'harp', 'acoustic', 'orchestral', 'pluck'],
      role: 'melody',
      previewNote: 69,
      source: 'VSCO 2 CE · CC0 1.0',
      sampleIds: CHAMBER_HARP_ZONES.map((zone) => zone.sampleId),
      samplerPatch: patch,
    };
  })(),
];

const synthPresets: SoundEnginePreset[] = [];
const seenSynthNames = new Set<string>();
for (const starter of VIBE_STARTERS) {
  for (const track of starter.tracks) {
    const patch = track.synthPatch;
    if (!patch || track.role === 'drums' || seenSynthNames.has(patch.patchName)) continue;
    seenSynthNames.add(patch.patchName);
    const id = `synth-${slugify(patch.patchName)}`;
    synthPresets.push({
      id,
      engineId: 'synth',
      name: patch.patchName,
      description: `${starter.title} ${track.role} patch.`,
      tags: [starter.id, track.role, 'synth'],
      role: track.role,
      previewNote: track.role === 'bass' ? 36 : track.role === 'melody' ? 72 : 60,
      source: starter.title,
      synthPatch: stampPatch(patch, 'synth', id),
    });
  }
}

(() => {
  const id = 'synth-glass-horizon';
  const patch: SynthPatch = normalizeSynthPatch({
    patchName: 'Glass Horizon',
    engine: 'fm_subtractive',
    oscillators: [
      {
        mode: 'wavetable',
        waveform: 'sine',
        wavetableId: 'glass-bell',
        wtPosition: 0.62,
        detuneCents: -7,
        octaveOffset: 0,
        gain: 0.62,
        pan: -0.14,
        unisonVoices: 3,
        unisonSpread: 0.42,
      },
      {
        mode: 'analog',
        waveform: 'triangle',
        detuneCents: 8,
        octaveOffset: 1,
        gain: 0.24,
        pan: 0.14,
      },
      {
        mode: 'wavetable',
        waveform: 'sine',
        wavetableId: 'vox-formant',
        wtPosition: 0.32,
        detuneCents: -4,
        octaveOffset: 0,
        semitoneOffset: 7,
        gain: 0.2,
        pan: 0.05,
      },
    ],
    sub: { enabled: false, waveform: 'sine', octave: -1, gain: 0.24 },
    noise: { enabled: true, gain: 0.035, color: 0.34 },
    filters: [
      {
        enabled: true,
        type: 'lowpass',
        cutoffHz: 2500,
        resonance: 0.8,
        keyTrack: 0.18,
        drive: 0.08,
      },
      {
        enabled: true,
        type: 'highpass',
        cutoffHz: 180,
        resonance: 0.7,
        keyTrack: 0.1,
        drive: 0,
      },
    ],
    filterRouting: 'serial',
    envelope: { attackMs: 520, decayMs: 1400, sustain: 0.72, releaseMs: 1100 },
    modEnvelope: {
      attackMs: 900,
      decayMs: 1800,
      sustain: 0.45,
      releaseMs: 1400,
      amount: 0.42,
      destination: 'filter1',
    },
    lfos: [
      {
        waveform: 'sine',
        rateHz: 0.22,
        amount: 0.45,
        retrigger: false,
        phase: 0,
      },
      {
        waveform: 'triangle',
        rateHz: 0.08,
        amount: 0.25,
        retrigger: false,
        phase: 0.25,
      },
    ],
    modMatrix: [
      {
        source: 'lfo1',
        destination: 'osc1WtPosition',
        amount: 0.32,
      },
      {
        source: 'lfo2',
        destination: 'filter1Cutoff',
        amount: 0.24,
      },
      {
        source: 'velocity',
        destination: 'filter1Cutoff',
        amount: 0.18,
      },
    ],
    voice: { mode: 'poly', maxVoices: 12, glideMs: 0, pitchBendRange: 2 },
    fx: [{ type: 'reverb', decaySec: 2.4, mix: 0.32 }],
    macros: { cutoff: 0.62, punch: 0.18, decay: 0.76, drive: 0.04, space: 0.48 },
  });
  synthPresets.push({
    id,
    engineId: 'synth',
    name: 'Glass Horizon',
    description: 'A slow wavetable pad with unison shimmer, dual filters and drifting LFOs.',
    tags: ['pad', 'ambient', 'chords', 'synth'],
    role: 'chords',
    previewNote: 60,
    source: 'VeloDeck',
    synthPatch: stampPatch(patch, 'synth', id),
  });
})();

(() => {
  const id = 'synth-chamber-flute';
  const patch = keysPatch('Chamber Flute', 'synth', id, {
    zones: structuredClone(CHAMBER_FLUTE_ZONES),
    filter: { cutoffHz: 11000, resonance: 0.5 },
    envelope: { attackMs: 24, decayMs: 900, sustain: 0.78, releaseMs: 420 },
    fx: [{ type: 'reverb', decaySec: 1.7, mix: 0.2 }],
    macros: { cutoff: 0.76, punch: 0.42, decay: 0.58, drive: 0.04, space: 0.3 },
  });
  synthPresets.push({
    id,
    engineId: 'synth',
    name: 'Chamber Flute',
    description: 'Five-zone sustained acoustic flute layered with the synth engine controls.',
    tags: ['sample-backed', 'flute', 'acoustic', 'melody', 'chamber'],
    role: 'melody',
    previewNote: 69,
    source: 'VSCO 2 CE · CC0 1.0',
    sampleIds: CHAMBER_FLUTE_ZONES.map((zone) => zone.sampleId),
    samplerPatch: patch,
  });
})();

(() => {
  const id = 'synth-bowed-cymbal';
  const patch = keysPatch('Bowed Cymbal Drift', 'synth', id, {
    zones: [
      singleZone('public-bowed-cymbal', 60, {
        pan: -0.12,
        loop: { enabled: true, startSec: 1.5, endSec: 12, crossfadeMs: 180 },
      }),
    ],
    filter: { cutoffHz: 4200, resonance: 0.9 },
    envelope: { attackMs: 360, decayMs: 1800, sustain: 0.76, releaseMs: 1200 },
    fx: [{ type: 'reverb', decaySec: 2.4, mix: 0.3 }],
    macros: { cutoff: 0.58, punch: 0.2, decay: 0.72, drive: 0.06, space: 0.46 },
  });
  synthPresets.push({
    id,
    engineId: 'synth',
    name: 'Bowed Cymbal Drift',
    description: 'Looped bowed-metal texture for eerie atmospheric pads and transitions.',
    tags: ['sample-backed', 'texture', 'ambient', 'pad', 'metallic'],
    role: 'chords',
    previewNote: 60,
    source: 'VSCO 2 CE · CC0 1.0',
    sampleIds: ['public-bowed-cymbal'],
    samplerPatch: patch,
  });
})();

(() => {
  const id = 'synth-bell-tree';
  const patch = keysPatch('Bell Tree Shimmer', 'synth', id, {
    zones: [singleZone('public-bell-tree', 72, { pan: 0.08 })],
    filter: { cutoffHz: 15000, resonance: 0.45 },
    envelope: { attackMs: 4, decayMs: 1100, sustain: 0.16, releaseMs: 650 },
    fx: [
      { type: 'delay', timeMs: 280, feedback: 0.2, mix: 0.14 },
      { type: 'reverb', decaySec: 1.8, mix: 0.22 },
    ],
    macros: { cutoff: 0.84, punch: 0.52, decay: 0.6, drive: 0.03, space: 0.32 },
  });
  synthPresets.push({
    id,
    engineId: 'synth',
    name: 'Bell Tree Shimmer',
    description: 'Pitched bell-tree cascade for crystalline accents and melodic sparkle.',
    tags: ['sample-backed', 'bell', 'shimmer', 'melody', 'texture'],
    role: 'melody',
    previewNote: 72,
    source: 'VSCO 2 CE · CC0 1.0',
    sampleIds: ['public-bell-tree'],
    samplerPatch: patch,
  });
})();

(() => {
  const id = 'synth-bowed-brass-horizon';
  const patch = normalizeSynthPatch({
    patchName: 'Bowed Brass Horizon',
    engine: 'fm_subtractive',
    oscillators: [
      {
        mode: 'analog',
        waveform: 'sawtooth',
        detuneCents: -6,
        octaveOffset: 0,
        gain: 0.48,
        pan: -0.12,
        unisonVoices: 3,
        unisonSpread: 0.38,
      },
      {
        mode: 'wavetable',
        waveform: 'sine',
        wavetableId: 'warm-saw',
        wtPosition: 0.46,
        detuneCents: 5,
        octaveOffset: 0,
        gain: 0.24,
        pan: 0.12,
      },
    ],
    sub: { enabled: true, waveform: 'sine', octave: -1, gain: 0.14 },
    noise: { enabled: false, gain: 0.04, color: 0.4 },
    sampleLayer: {
      enabled: true,
      sampleId: 'public-bowed-cymbal',
      rootNote: 60,
      keyTrack: true,
      gain: 0.3,
      pan: -0.08,
      startSec: 0.4,
      loop: false,
    },
    filters: [
      { enabled: true, type: 'lowpass', cutoffHz: 3100, resonance: 1.1, keyTrack: 0.22, drive: 0.08 },
      { enabled: false, type: 'highpass', cutoffHz: 160, resonance: 0.7 },
    ],
    filterRouting: 'serial',
    envelope: { attackMs: 210, decayMs: 1300, sustain: 0.72, releaseMs: 850 },
    modEnvelope: { attackMs: 600, decayMs: 1500, sustain: 0.4, releaseMs: 900, amount: 0.32, destination: 'filter1' },
    lfos: [
      { waveform: 'sine', rateHz: 0.18, amount: 0.35, retrigger: false, phase: 0 },
      { waveform: 'triangle', rateHz: 0.07, amount: 0.2, retrigger: false, phase: 0.25 },
    ],
    modMatrix: [
      { source: 'lfo1', destination: 'filter1Cutoff', amount: 0.24 },
      { source: 'velocity', destination: 'filter1Cutoff', amount: 0.18 },
    ],
    voice: { mode: 'poly', maxVoices: 8, glideMs: 0, pitchBendRange: 2 },
    fx: [{ type: 'reverb', decaySec: 2.2, mix: 0.28 }],
    macros: { cutoff: 0.64, punch: 0.26, decay: 0.68, drive: 0.1, space: 0.42 },
  });
  synthPresets.push({
    id,
    engineId: 'synth',
    name: 'Bowed Brass Horizon',
    description: 'Analog saw and wavetable brass layered with a played-back bowed cymbal sample.',
    tags: ['hybrid', 'sample-layer', 'sample-backed', 'pad', 'brass'],
    role: 'chords',
    previewNote: 60,
    source: 'VeloDeck + VSCO 2 CE · CC0 1.0',
    sampleIds: ['public-bowed-cymbal'],
    synthPatch: stampPatch(patch, 'synth', id),
  });
})();

(() => {
  const id = 'synth-glass-bell-hybrid';
  const patch = normalizeSynthPatch({
    patchName: 'Glass Bell Hybrid',
    engine: 'fm_subtractive',
    oscillators: [
      {
        mode: 'fm',
        waveform: 'sine',
        fm: { ratio: 2.01, index: 2.4, feedback: 0.12 },
        detuneCents: -3,
        octaveOffset: 0,
        gain: 0.56,
        pan: -0.08,
      },
      {
        mode: 'analog',
        waveform: 'triangle',
        detuneCents: 7,
        octaveOffset: 1,
        gain: 0.2,
        pan: 0.14,
      },
    ],
    sub: { enabled: false, waveform: 'sine', octave: -1, gain: 0.16 },
    noise: { enabled: false, gain: 0.03, color: 0.65 },
    sampleLayer: {
      enabled: true,
      sampleId: 'public-bell-tree',
      rootNote: 72,
      keyTrack: true,
      gain: 0.24,
      pan: 0.1,
      startSec: 0,
    },
    filters: [
      { enabled: true, type: 'lowpass', cutoffHz: 6200, resonance: 1.3, keyTrack: 0.28, drive: 0.04 },
      { enabled: false, type: 'highpass', cutoffHz: 180, resonance: 0.7 },
    ],
    filterRouting: 'serial',
    envelope: { attackMs: 3, decayMs: 420, sustain: 0.18, releaseMs: 520 },
    modEnvelope: { attackMs: 2, decayMs: 260, sustain: 0.12, releaseMs: 240, amount: 0.46, destination: 'filter1' },
    lfos: [
      { waveform: 'sine', rateHz: 3.8, amount: 0.22, retrigger: true, phase: 0.15 },
      { waveform: 'triangle', rateHz: 0.24, amount: 0.16, retrigger: true, phase: 0 },
    ],
    modMatrix: [
      { source: 'lfo1', destination: 'osc1FmIndex', amount: 0.14 },
      { source: 'velocity', destination: 'filter1Cutoff', amount: 0.24 },
    ],
    voice: { mode: 'poly', maxVoices: 8, glideMs: 0, pitchBendRange: 2 },
    fx: [
      { type: 'delay', timeMs: 270, feedback: 0.22, mix: 0.14 },
      { type: 'reverb', decaySec: 1.5, mix: 0.18 },
    ],
    macros: { cutoff: 0.72, punch: 0.56, decay: 0.4, drive: 0.06, space: 0.3 },
  });
  synthPresets.push({
    id,
    engineId: 'synth',
    name: 'Glass Bell Hybrid',
    description: 'FM glass bell with a pitched bell-tree sample layer for crystalline melodic plucks.',
    tags: ['hybrid', 'sample-layer', 'sample-backed', 'bell', 'melody'],
    role: 'melody',
    previewNote: 72,
    source: 'VeloDeck + VSCO 2 CE · CC0 1.0',
    sampleIds: ['public-bell-tree'],
    synthPatch: stampPatch(patch, 'synth', id),
  });
})();

export const SOUND_ENGINES: SoundEngineDefinition[] = [
  {
    id: 'piano_keys',
    name: 'Piano & Keys',
    shortName: 'Keys',
    tagline: 'Grand piano, felt, electric keys and organs',
    description:
      'Velocity-layered acoustic piano and electric keys for chords, drops and stabs.',
    core: 'sampler',
    compatibleRoles: ['chords', 'melody', 'bass', 'fx'],
    icon: 'piano',
    accentClass: 'text-track-chords',
    macros: MACROS.keys,
    presets: pianoPresets,
  },
  {
    id: 'drums_percussion',
    name: 'Drums & Percussion',
    shortName: 'Drums',
    tagline: 'Log drums, shakers, 808s and drum machine kits',
    description:
      'Genre-ready drum kits and sampled percussion mapped across the pads.',
    core: 'drum_pad',
    compatibleRoles: ['drums'],
    icon: 'drums',
    accentClass: 'text-track-drums',
    macros: MACROS.drums,
    presets: drumsPresets,
  },
  {
    id: 'plucks',
    name: 'Plucks',
    shortName: 'Plucks',
    tagline: 'Marimba, kalimba, nylon and synth plucks',
    description: 'Short, expressive melodic plucks for hooks and answering phrases.',
    core: 'sampler',
    compatibleRoles: ['melody', 'chords', 'bass', 'fx'],
    icon: 'pluck',
    accentClass: 'text-track-melody',
    macros: MACROS.plucks,
    presets: plucksPresets,
  },
  {
    id: 'synth',
    name: 'Synth',
    shortName: 'Synth',
    tagline: 'Oscillators, hybrid textures and sampled sources',
    description:
      'Analog, FM and wavetable oscillators with dual filters, LFOs and mod matrix, plus curated sample-backed presets.',
    core: 'synth',
    compatibleRoles: ['bass', 'chords', 'melody', 'fx'],
    icon: 'synth',
    accentClass: 'text-primary',
    macros: MACROS.synth,
    presets: synthPresets,
  },
];

export const SOUND_ENGINE_PRESETS: SoundEnginePreset[] = SOUND_ENGINES.flatMap(
  (engine) => engine.presets,
);

export function getSoundEngine(id: SoundEngineId): SoundEngineDefinition | undefined {
  return SOUND_ENGINES.find((engine) => engine.id === id);
}

export function getSoundEnginePreset(id: string): SoundEnginePreset | undefined {
  return SOUND_ENGINE_PRESETS.find((preset) => preset.id === id);
}

export function getSoundPresetDisplayName(preset: SoundEnginePreset): string {
  return preset.name;
}

export function getSoundEngineForRole(
  role: TrackRole,
  preferredId?: SoundEngineId,
): SoundEngineDefinition {
  if (preferredId) {
    const preferred = getSoundEngine(preferredId);
    if (preferred?.compatibleRoles.includes(role)) return preferred;
  }
  if (role === 'drums') return SOUND_ENGINES[1]!;
  if (role === 'melody') return SOUND_ENGINES[2]!;
  if (role === 'bass') return getSoundEngine('synth')!;
  return SOUND_ENGINES[0]!;
}

export interface TrackSoundFields {
  role: TrackRole;
  synthPatch?: SynthPatch;
  samplerPatch?: SamplerPatch;
  drumKit?: DrumKitPatch;
}

export interface ResolvedTrackSound {
  engineId: SoundEngineId;
  engineName: string;
  presetId: string;
  presetName: string;
  preset?: SoundEnginePreset;
  isCustom: boolean;
}

function findPresetByPatch(track: TrackSoundFields): SoundEnginePreset | undefined {
  if (track.samplerPatch) {
    const byId = track.samplerPatch.presetId
      ? getSoundEnginePreset(track.samplerPatch.presetId)
      : undefined;
    if (byId) return byId;
    return SOUND_ENGINE_PRESETS.find(
      (preset) =>
        preset.samplerPatch?.patchName === track.samplerPatch?.patchName &&
        (!track.samplerPatch?.soundEngineId ||
          preset.engineId === track.samplerPatch.soundEngineId),
    );
  }
  if (track.drumKit) {
    const byId = track.drumKit.presetId
      ? getSoundEnginePreset(track.drumKit.presetId)
      : undefined;
    if (byId) return byId;
    return SOUND_ENGINE_PRESETS.find(
      (preset) =>
        preset.drumKit?.kitName === track.drumKit?.kitName &&
        (!track.drumKit?.soundEngineId ||
          preset.engineId === track.drumKit.soundEngineId),
    );
  }
  if (track.synthPatch) {
    const byId = track.synthPatch.presetId
      ? getSoundEnginePreset(track.synthPatch.presetId)
      : undefined;
    if (byId) return byId;
    return SOUND_ENGINE_PRESETS.find(
      (preset) =>
        preset.synthPatch?.patchName === track.synthPatch?.patchName &&
        (!track.synthPatch?.soundEngineId ||
          preset.engineId === track.synthPatch.soundEngineId),
    );
  }
  return undefined;
}

/** Resolves the engine/preset identity for any track, including legacy data. */
export function resolveTrackSound(track: TrackSoundFields): ResolvedTrackSound {
  const matched = findPresetByPatch(track);
  if (matched) {
    return {
      engineId: matched.engineId,
      engineName: getSoundEngine(matched.engineId)?.name ?? matched.engineId,
      presetId: matched.id,
      presetName: matched.name,
      preset: matched,
      isCustom: false,
    };
  }

  const engineId: SoundEngineId =
    track.samplerPatch?.soundEngineId ??
    track.drumKit?.soundEngineId ??
    track.synthPatch?.soundEngineId ??
    (track.role === 'drums'
      ? 'drums_percussion'
      : track.samplerPatch
        ? track.role === 'melody'
          ? 'plucks'
          : 'piano_keys'
        : 'synth');
  const name =
    track.samplerPatch?.patchName ??
    track.drumKit?.kitName ??
    track.synthPatch?.patchName ??
    'Untitled Sound';
  return {
    engineId,
    engineName: getSoundEngine(engineId)?.name ?? engineId,
    presetId:
      track.samplerPatch?.presetId ??
      track.drumKit?.presetId ??
      track.synthPatch?.presetId ??
      `custom-${slugify(name)}`,
    presetName: name,
    preset: undefined,
    isCustom: true,
  };
}

/**
 * Migrates a track's sound patches to the versioned engine/preset model while
 * keeping its audible settings and notes unchanged.
 */
function samplePadLabel(sampleId: string, fallback: string): string {
  const name = getBuiltInSample(sampleId)?.asset.name ?? fallback;
  const trimmed = name.replace(/ Kit$/, '').trim();
  return (trimmed.length > 24 ? `${trimmed.slice(0, 23)}…` : trimmed) || 'Pad';
}

/**
 * Converts legacy sample-backed percussion sampler patches into canonical v3
 * sample-pad drum kits. Used when loading older drum tracks and presets.
 */
export function drumKitFromSamplerPatch(
  patch: SamplerPatch,
  options: { packId?: string; packName?: string; kitName?: string } = {},
): DrumKitPatch {
  const zones = resolveSamplerZones(patch).slice(0, 16);
  const pads = zones.map((zone, index) => {
    const isFullRange = zone.keyRange.low === 0 && zone.keyRange.high === 127;
    const midiNote = isFullRange
      ? Math.min(127, 36 + index)
      : zone.keyRange.low;
    return {
      id: `pad-${index + 1}-${midiNote}`,
      midiNote,
      label: samplePadLabel(zone.sampleId, zone.id),
      enabled: true,
      source: {
        kind: 'sample' as const,
        sampleId: zone.sampleId,
        tuneSemitones: zone.tuneSemitones,
        decayMs: 500,
        tone: 0.5,
      },
      level: zone.gain,
      pan: 0,
      mute: false,
      solo: false,
      sendA: 0,
      sendB: 0,
    };
  });
  return normalizeDrumKitPatch({
    kitName: options.kitName ?? patch.patchName,
    packId: options.packId ?? 'custom',
    packName: options.packName ?? (options.kitName ?? patch.patchName),
    pads:
      pads.length > 0
        ? pads
        : [
            {
              id: 'pad-1-36',
              midiNote: 36,
              label: 'Kick',
              enabled: true,
              source: {
                kind: 'sample',
                sampleId: patch.sampleId,
                tuneSemitones: 0,
                decayMs: 500,
                tone: 0.5,
              },
              level: 1,
              pan: 0,
              mute: false,
              solo: false,
              sendA: 0,
              sendB: 0,
            },
          ],
    macros: patch.macros,
    ...(patch.soundEngineId ? { soundEngineId: patch.soundEngineId } : {}),
    ...(patch.presetId ? { presetId: patch.presetId } : {}),
    ...(patch.soundVersion ? { soundVersion: patch.soundVersion } : {}),
  });
}

export function normalizeTrackSound<T extends TrackSoundFields>(track: T): T {
  if (track.role === 'drums' && track.samplerPatch && !track.drumKit) {
    const converted = drumKitFromSamplerPatch(track.samplerPatch);
    const identity =
      converted.soundEngineId && converted.presetId
        ? undefined
        : findPresetByPatch({ ...track, samplerPatch: undefined, drumKit: converted });
    const normalizedKit: DrumKitPatch = {
      ...converted,
      soundEngineId:
        converted.soundEngineId ?? identity?.engineId ?? 'drums_percussion',
      presetId:
        converted.presetId ??
        identity?.id ??
        `custom-${slugify(converted.kitName)}`,
      soundVersion: converted.soundVersion ?? SOUND_SYSTEM_VERSION,
    };
    return {
      ...track,
      drumKit: normalizedKit,
      samplerPatch: undefined,
    } as T;
  }
  if (track.drumKit) {
    const kit = normalizeDrumKitPatch(track.drumKit);
    const identity = findPresetByPatch({ ...track, drumKit: kit });
    return {
      ...track,
      drumKit: {
        ...kit,
        soundEngineId:
          kit.soundEngineId ?? identity?.engineId ?? 'drums_percussion',
        presetId: kit.presetId ?? identity?.id ?? `custom-${slugify(kit.kitName)}`,
        soundVersion: kit.soundVersion ?? SOUND_SYSTEM_VERSION,
      },
    };
  }
  if (track.samplerPatch) {
    let normalized = normalizeSamplerPatch(track.samplerPatch);
    const identity =
      normalized.soundEngineId && normalized.presetId
        ? undefined
        : findPresetByPatch({ ...track, samplerPatch: normalized });
    normalized = {
      ...normalized,
      soundEngineId:
        normalized.soundEngineId ??
        identity?.engineId ??
        resolveTrackSound({ ...track, samplerPatch: normalized }).engineId,
      presetId:
        normalized.presetId ??
        identity?.id ??
        `custom-${slugify(normalized.patchName)}`,
      soundVersion: normalized.soundVersion ?? SOUND_SYSTEM_VERSION,
    };
    return { ...track, samplerPatch: normalized };
  }
  if (track.synthPatch) {
    const patch = normalizeSynthPatch(track.synthPatch);
    const identity = findPresetByPatch({ ...track, synthPatch: patch });
    return {
      ...track,
      synthPatch: {
        ...patch,
        soundEngineId: patch.soundEngineId ?? identity?.engineId ?? 'synth',
        presetId:
          patch.presetId ?? identity?.id ?? `custom-${slugify(patch.patchName)}`,
        soundVersion: patch.soundVersion ?? SOUND_SYSTEM_VERSION,
      },
    };
  }
  return track;
}

/** Sample ids referenced by a track's sampler zones (legacy included). */
export function getSamplerPatchSampleIds(patch: SamplerPatch | undefined): string[] {
  if (!patch) return [];
  const ids = new Set(resolveSamplerZones(patch).map((zone) => zone.sampleId));
  if (ids.size === 0) ids.add(patch.sampleId);
  return [...ids];
}

/** Sample ids referenced by a synth sample layer. */
export function getSynthPatchSampleIds(patch: SynthPatch | undefined): string[] {
  if (!patch?.sampleLayer?.enabled) return [];
  return [patch.sampleLayer.sampleId];
}

/** Sample ids referenced by sample-backed drum pads. */
export function getDrumKitSampleIds(kit: DrumKitPatch | undefined): string[] {
  if (!kit) return [];
  const ids = new Set<string>();
  for (const pad of kit.pads) {
    if (pad.source.kind === 'sample') ids.add(pad.source.sampleId);
  }
  return [...ids];
}

/** All sample assets needed to play a track (sampler zones + drum pads + synth sample layer). */
export function getTrackSampleIds(track: {
  synthPatch?: SynthPatch;
  samplerPatch?: SamplerPatch;
  drumKit?: DrumKitPatch;
}): string[] {
  return [
    ...new Set([
      ...getSynthPatchSampleIds(track.synthPatch),
      ...getSamplerPatchSampleIds(track.samplerPatch),
      ...getDrumKitSampleIds(track.drumKit),
    ]),
  ];
}

/** Small preview note helper reused by catalog auditioning. */
export function getSoundPresetPreviewNote(preset: SoundEnginePreset): number {
  return preset.previewNote;
}

export function getSoundPresetNotesForPreview(preset: SoundEnginePreset): PreviewNote[] {
  return [
    {
      pitch: getSoundPresetPreviewNote(preset),
      startBeat: 0,
      durationBeats: 0.5,
      velocity: 108,
    },
  ];
}
