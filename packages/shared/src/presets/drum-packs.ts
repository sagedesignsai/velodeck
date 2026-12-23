import {
  normalizeDrumKitPatch,
  type DrumBusConfig,
  type DrumKitPatch,
  type DrumPadSource,
  type DrumVoiceType,
  type SynthMacros,
} from '../schemas/synth';
import { SOUND_SYSTEM_VERSION } from '../schemas/sound-engine';

export interface DrumPackPreset {
  id: string;
  engineId: 'drums_percussion';
  name: string;
  description: string;
  tags: string[];
  role: 'drums';
  previewNote: number;
  source: string;
  sampleIds: string[];
  drumKit: DrumKitPatch;
}

function synthSource(
  voice: DrumVoiceType,
  options: { pitchHz?: number; decayMs?: number; tone?: number } = {},
): DrumPadSource {
  return {
    kind: 'synth',
    voice,
    ...(options.pitchHz !== undefined ? { pitchHz: options.pitchHz } : {}),
    decayMs: options.decayMs ?? 180,
    tone: options.tone ?? 0.5,
  };
}

function sampleSource(
  sampleId: string,
  options: { tuneSemitones?: number; decayMs?: number; tone?: number } = {},
): DrumPadSource {
  return {
    kind: 'sample',
    sampleId,
    tuneSemitones: options.tuneSemitones ?? 0,
    decayMs: options.decayMs ?? 500,
    tone: options.tone ?? 0.5,
  };
}

interface PadOptions {
  level?: number;
  pan?: number;
  sendA?: number;
  sendB?: number;
  mute?: boolean;
  solo?: boolean;
  enabled?: boolean;
}

function pad(
  midiNote: number,
  label: string,
  source: DrumPadSource,
  options: PadOptions = {},
) {
  return {
    id: `pad-${midiNote}`,
    midiNote,
    label,
    enabled: options.enabled ?? true,
    source,
    level: options.level ?? 1,
    pan: options.pan ?? 0,
    mute: options.mute ?? false,
    solo: options.solo ?? false,
    sendA: options.sendA ?? 0,
    sendB: options.sendB ?? 0,
  };
}

interface DrumPackInput {
  id: string;
  packId: string;
  packName: string;
  name: string;
  description: string;
  tags: string[];
  macros: SynthMacros;
  bus: DrumBusConfig;
  pads: ReturnType<typeof pad>[];
}

function buildPack(input: DrumPackInput): DrumPackPreset {
  const kit = normalizeDrumKitPatch({
    kitName: input.name,
    packId: input.packId,
    packName: input.packName,
    pads: input.pads,
    bus: input.bus,
    macros: input.macros,
    soundEngineId: 'drums_percussion',
    presetId: input.id,
    soundVersion: SOUND_SYSTEM_VERSION,
  });
  const sampleIds = [
    ...new Set(
      kit.pads.flatMap((item) =>
        item.source.kind === 'sample' ? [item.source.sampleId] : [],
      ),
    ),
  ];
  return {
    id: input.id,
    engineId: 'drums_percussion',
    name: input.name,
    description: input.description,
    tags: input.tags,
    role: 'drums',
    previewNote: 36,
    source: 'Original VeloDeck sound design',
    sampleIds,
    drumKit: kit,
  };
}

/**
 * Five complete genre drum packs. Every pack is a full DrumKitPatch v3 with a
 * 16-pad map, hybrid sample/synth sources, tuned defaults, per-pad mixer
 * settings, a kit bus, stored send levels and performance macros.
 */
export const DRUM_PACK_PRESETS: DrumPackPreset[] = [
  buildPack({
    id: 'drums-trap-kit',
    packId: 'trap',
    packName: 'Trap',
    name: 'Trap 808 Kit',
    description: 'Long 808 kick, tight layered snare, crisp hats and dark synth toms.',
    tags: ['trap', 'hip-hop', '808', 'hybrid', 'pack'],
    macros: { cutoff: 0.76, punch: 0.82, decay: 0.5, drive: 0.3, space: 0.12 },
    bus: { drive: 0.32, tone: 0.72, glue: 0.36, room: 0.08, level: 0.94, sendA: 0.12, sendB: 0.08 },
    pads: [
      pad(36, '808 Kick', sampleSource('drum-kick-trap-808', { tuneSemitones: -2, decayMs: 820, tone: 0.58 }), { level: 1.08, sendA: 0.04, sendB: 0.02 }),
      pad(38, 'Trap Snare', sampleSource('drum-snare-trap', { decayMs: 260, tone: 0.62 }), { level: 0.96, pan: 0.02, sendA: 0.16, sendB: 0.1 }),
      pad(39, 'Layered Clap', sampleSource('drum-clap-club', { tuneSemitones: -1, decayMs: 240, tone: 0.6 }), { level: 0.78, pan: -0.04, sendA: 0.22, sendB: 0.12 }),
      pad(37, 'Trap Rim', sampleSource('perc-trap-rim', { decayMs: 120, tone: 0.72 }), { level: 0.72, pan: 0.18, sendA: 0.14, sendB: 0.18 }),
      pad(42, 'Closed Hat', sampleSource('drum-hat-closed', { decayMs: 90, tone: 0.78 }), { level: 0.78, pan: 0.12, sendA: 0.06, sendB: 0.04 }),
      pad(46, 'Open Hat', sampleSource('drum-hat-open', { tuneSemitones: 2, decayMs: 300, tone: 0.76 }), { level: 0.72, pan: -0.12, sendA: 0.12, sendB: 0.08 }),
      pad(45, 'Low Tom', synthSource('tom', { pitchHz: 96, decayMs: 260, tone: 0.42 }), { level: 0.82, pan: -0.2, sendA: 0.12, sendB: 0.08 }),
      pad(47, 'Mid Tom', synthSource('tom', { pitchHz: 132, decayMs: 220, tone: 0.48 }), { level: 0.78, pan: 0.2, sendA: 0.12, sendB: 0.08 }),
      pad(35, '808 Sub', sampleSource('drum-kick-trap-808', { tuneSemitones: -7, decayMs: 900, tone: 0.44 }), { level: 0.88, sendA: 0.02, sendB: 0.02 }),
      pad(40, 'Snare Ghost', sampleSource('drum-snare-trap', { tuneSemitones: 3, decayMs: 180, tone: 0.7 }), { level: 0.62, pan: 0.15, sendA: 0.18, sendB: 0.08 }),
      pad(50, 'High Tom', synthSource('tom', { pitchHz: 176, decayMs: 180, tone: 0.54 }), { level: 0.74, pan: 0.26, sendA: 0.14, sendB: 0.08 }),
      pad(44, 'Pedal Hat', synthSource('closedHat', { decayMs: 48, tone: 0.76 }), { level: 0.62, pan: -0.18, sendA: 0.05, sendB: 0.04 }),
      pad(49, 'Crash', sampleSource('drum-hat-open', { tuneSemitones: 7, decayMs: 420, tone: 0.64 }), { level: 0.62, pan: 0.28, sendA: 0.24, sendB: 0.16 }),
      pad(51, 'Ride', synthSource('perc', { pitchHz: 6400, decayMs: 280, tone: 0.7 }), { level: 0.6, pan: -0.26, sendA: 0.18, sendB: 0.12 }),
      pad(54, 'Hat Shaker', sampleSource('perc-house-shaker', { decayMs: 140, tone: 0.74 }), { level: 0.58, pan: -0.16, sendA: 0.08, sendB: 0.06 }),
      pad(56, 'Cowbell', synthSource('rim', { pitchHz: 560, decayMs: 110, tone: 0.66 }), { level: 0.66, pan: 0.22, sendA: 0.2, sendB: 0.16 }),
    ],
  }),
  buildPack({
    id: 'drums-afro-percussion',
    packId: 'afro',
    packName: 'Afro',
    name: 'Afro Percussion Kit',
    description: 'Talking drum, agogo, conga, shakers and warm low-end for Afrobeats grooves.',
    tags: ['afro', 'afrobeats', 'percussion', 'hybrid', 'pack'],
    macros: { cutoff: 0.82, punch: 0.68, decay: 0.52, drive: 0.16, space: 0.22 },
    bus: { drive: 0.16, tone: 0.84, glue: 0.24, room: 0.2, level: 0.92, sendA: 0.16, sendB: 0.1 },
    pads: [
      pad(36, 'Afro Kick', sampleSource('drum-kick-amapiano', { tuneSemitones: 0, decayMs: 420, tone: 0.6 }), { level: 1.02, sendA: 0.04, sendB: 0.02 }),
      pad(38, 'Talking Snare', sampleSource('perc-afro-talking-drum', { tuneSemitones: 2, decayMs: 300, tone: 0.62 }), { level: 0.9, pan: 0.08, sendA: 0.18, sendB: 0.1 }),
      pad(39, 'Club Clap', sampleSource('drum-clap-club', { tuneSemitones: 1, decayMs: 240, tone: 0.65 }), { level: 0.82, pan: -0.08, sendA: 0.22, sendB: 0.12 }),
      pad(37, 'Rim Click', sampleSource('perc-rim-click', { tuneSemitones: 1, decayMs: 110, tone: 0.7 }), { level: 0.78, pan: 0.2, sendA: 0.18, sendB: 0.18 }),
      pad(42, 'Afro Shaker', sampleSource('perc-afro-shaker', { decayMs: 130, tone: 0.72 }), { level: 0.74, pan: 0.16, sendA: 0.08, sendB: 0.06 }),
      pad(46, 'Open Hat', sampleSource('drum-hat-open', { tuneSemitones: 1, decayMs: 320, tone: 0.72 }), { level: 0.68, pan: -0.14, sendA: 0.14, sendB: 0.1 }),
      pad(45, 'Low Tom', sampleSource('perc-tom-low', { tuneSemitones: -2, decayMs: 300, tone: 0.56 }), { level: 0.86, pan: -0.22, sendA: 0.16, sendB: 0.1 }),
      pad(47, 'Mid Talking', sampleSource('perc-afro-talking-drum', { tuneSemitones: -2, decayMs: 280, tone: 0.58 }), { level: 0.8, pan: 0.2, sendA: 0.2, sendB: 0.12 }),
      pad(35, 'Sub Kick', synthSource('kick', { pitchHz: 46, decayMs: 340, tone: 0.42 }), { level: 0.82, sendA: 0.02, sendB: 0.02 }),
      pad(40, 'Conga', sampleSource('perc-conga-afro', { tuneSemitones: 2, decayMs: 220, tone: 0.66 }), { level: 0.82, pan: 0.24, sendA: 0.18, sendB: 0.12 }),
      pad(50, 'High Tom', synthSource('tom', { pitchHz: 165, decayMs: 190, tone: 0.55 }), { level: 0.72, pan: 0.28, sendA: 0.16, sendB: 0.1 }),
      pad(44, 'Pedal Shaker', sampleSource('perc-afro-shaker', { tuneSemitones: -3, decayMs: 90, tone: 0.68 }), { level: 0.58, pan: -0.2, sendA: 0.06, sendB: 0.04 }),
      pad(49, 'Agogo High', sampleSource('perc-afro-agogo', { tuneSemitones: 4, decayMs: 300, tone: 0.7 }), { level: 0.64, pan: 0.3, sendA: 0.24, sendB: 0.16 }),
      pad(51, 'Agogo Low', sampleSource('perc-afro-agogo', { tuneSemitones: -2, decayMs: 340, tone: 0.64 }), { level: 0.62, pan: -0.28, sendA: 0.22, sendB: 0.14 }),
      pad(54, 'Bright Shaker', sampleSource('perc-afro-shaker', { tuneSemitones: 2, decayMs: 150, tone: 0.78 }), { level: 0.62, pan: -0.18, sendA: 0.1, sendB: 0.08 }),
      pad(56, 'Talking High', sampleSource('perc-afro-talking-drum', { tuneSemitones: 5, decayMs: 220, tone: 0.68 }), { level: 0.66, pan: 0.22, sendA: 0.22, sendB: 0.14 }),
    ],
  }),
  buildPack({
    id: 'drums-amapiano-percussion',
    packId: 'amapiano',
    packName: 'Amapiano',
    name: 'Amapiano Log Kit',
    description: 'Punchy Amapiano kick, resonant log drums, shaker pocket and club clap.',
    tags: ['amapiano', 'south-africa', 'log-drum', 'percussion', 'hybrid', 'pack'],
    macros: { cutoff: 0.83, punch: 0.74, decay: 0.46, drive: 0.16, space: 0.17 },
    bus: { drive: 0.18, tone: 0.82, glue: 0.28, room: 0.15, level: 0.94, sendA: 0.12, sendB: 0.07 },
    pads: [
      pad(36, 'Amapiano Kick', sampleSource('drum-kick-amapiano', { decayMs: 480, tone: 0.62 }), { level: 1.06, sendA: 0.03, sendB: 0.02 }),
      pad(38, 'Tight Snare', sampleSource('drum-snare-tight', { decayMs: 240, tone: 0.64 }), { level: 0.84, sendA: 0.16, sendB: 0.08 }),
      pad(39, 'Club Clap', sampleSource('drum-clap-club', { decayMs: 260, tone: 0.68 }), { level: 0.88, pan: -0.04, sendA: 0.2, sendB: 0.12 }),
      pad(37, 'Rim Click', sampleSource('perc-rim-click', { decayMs: 100, tone: 0.7 }), { level: 0.82, pan: 0.16, sendA: 0.16, sendB: 0.16 }),
      pad(42, 'Closed Hat', sampleSource('drum-hat-closed', { decayMs: 90, tone: 0.74 }), { level: 0.76, pan: 0.12, sendA: 0.06, sendB: 0.04 }),
      pad(46, 'Open Hat', sampleSource('drum-hat-open', { decayMs: 300, tone: 0.72 }), { level: 0.68, pan: -0.12, sendA: 0.12, sendB: 0.08 }),
      pad(45, 'Log Drum', sampleSource('perc-log-drum', { decayMs: 520, tone: 0.58 }), { level: 0.98, sendA: 0.1, sendB: 0.04 }),
      pad(47, 'Mid Tom', synthSource('tom', { pitchHz: 126, decayMs: 230, tone: 0.48 }), { level: 0.74, pan: 0.18, sendA: 0.12, sendB: 0.08 }),
      pad(35, 'High Log', sampleSource('perc-amapiano-log-hi', { decayMs: 420, tone: 0.6 }), { level: 0.88, sendA: 0.12, sendB: 0.06 }),
      pad(40, 'Shaker Roll', sampleSource('perc-shaker-amapiano', { tuneSemitones: 2, decayMs: 150, tone: 0.72 }), { level: 0.68, pan: 0.22, sendA: 0.08, sendB: 0.06 }),
      pad(50, 'High Tom', synthSource('tom', { pitchHz: 172, decayMs: 180, tone: 0.54 }), { level: 0.68, pan: 0.26, sendA: 0.14, sendB: 0.08 }),
      pad(44, 'Pedal Hat', sampleSource('perc-shaker-amapiano', { tuneSemitones: -2, decayMs: 100, tone: 0.68 }), { level: 0.56, pan: -0.18, sendA: 0.05, sendB: 0.04 }),
      pad(49, 'Rim High', sampleSource('perc-rim-click', { tuneSemitones: 4, decayMs: 95, tone: 0.74 }), { level: 0.64, pan: 0.28, sendA: 0.2, sendB: 0.14 }),
      pad(51, 'Log Low', sampleSource('perc-log-drum', { tuneSemitones: -4, decayMs: 560, tone: 0.5 }), { level: 0.78, pan: -0.2, sendA: 0.08, sendB: 0.04 }),
      pad(54, 'Shaker', sampleSource('perc-shaker-amapiano', { decayMs: 160, tone: 0.74 }), { level: 0.7, pan: -0.16, sendA: 0.08, sendB: 0.06 }),
      pad(56, 'Conga', sampleSource('perc-conga-afro', { decayMs: 220, tone: 0.66 }), { level: 0.68, pan: 0.22, sendA: 0.18, sendB: 0.12 }),
    ],
  }),
  buildPack({
    id: 'drums-house-kit',
    packId: 'house',
    packName: 'House',
    name: 'House Club Kit',
    description: 'Four-on-the-floor house kick, wide clap, bright open hats and shaker drive.',
    tags: ['house', 'club', 'four-on-the-floor', 'hybrid', 'pack'],
    macros: { cutoff: 0.86, punch: 0.78, decay: 0.48, drive: 0.24, space: 0.16 },
    bus: { drive: 0.24, tone: 0.87, glue: 0.32, room: 0.13, level: 0.96, sendA: 0.1, sendB: 0.08 },
    pads: [
      pad(36, 'House Kick', sampleSource('drum-kick-house', { decayMs: 420, tone: 0.64 }), { level: 1.08, sendA: 0.03, sendB: 0.02 }),
      pad(38, 'Tight Snare', sampleSource('drum-snare-tight', { decayMs: 240, tone: 0.66 }), { level: 0.86, sendA: 0.16, sendB: 0.1 }),
      pad(39, 'House Clap', sampleSource('drum-clap-house', { decayMs: 280, tone: 0.68 }), { level: 0.94, pan: 0.02, sendA: 0.22, sendB: 0.12 }),
      pad(37, 'Rim Click', sampleSource('perc-rim-click', { decayMs: 100, tone: 0.7 }), { level: 0.72, pan: 0.18, sendA: 0.16, sendB: 0.18 }),
      pad(42, 'Closed Hat', sampleSource('drum-hat-closed', { decayMs: 90, tone: 0.78 }), { level: 0.78, pan: 0.12, sendA: 0.06, sendB: 0.04 }),
      pad(46, 'Open Hat', sampleSource('drum-hat-house-open', { decayMs: 300, tone: 0.76 }), { level: 0.8, pan: -0.12, sendA: 0.14, sendB: 0.1 }),
      pad(45, 'Low Tom', synthSource('tom', { pitchHz: 102, decayMs: 240, tone: 0.48 }), { level: 0.74, pan: -0.2, sendA: 0.12, sendB: 0.08 }),
      pad(47, 'Mid Tom', synthSource('tom', { pitchHz: 138, decayMs: 210, tone: 0.52 }), { level: 0.72, pan: 0.2, sendA: 0.12, sendB: 0.08 }),
      pad(35, 'Kick Layer', sampleSource('drum-kick-house', { tuneSemitones: -5, decayMs: 360, tone: 0.5 }), { level: 0.82, sendA: 0.02, sendB: 0.02 }),
      pad(40, 'Clap Layer', sampleSource('drum-clap-house', { tuneSemitones: 2, decayMs: 220, tone: 0.72 }), { level: 0.7, pan: 0.14, sendA: 0.2, sendB: 0.12 }),
      pad(50, 'High Tom', synthSource('tom', { pitchHz: 180, decayMs: 170, tone: 0.56 }), { level: 0.68, pan: 0.26, sendA: 0.14, sendB: 0.08 }),
      pad(44, 'Pedal Hat', sampleSource('drum-hat-closed', { tuneSemitones: -2, decayMs: 120, tone: 0.72 }), { level: 0.58, pan: -0.18, sendA: 0.05, sendB: 0.04 }),
      pad(49, 'Crash', sampleSource('drum-hat-house-open', { tuneSemitones: 7, decayMs: 380, tone: 0.66 }), { level: 0.62, pan: 0.28, sendA: 0.24, sendB: 0.16 }),
      pad(51, 'Ride', synthSource('perc', { pitchHz: 6800, decayMs: 260, tone: 0.72 }), { level: 0.6, pan: -0.26, sendA: 0.18, sendB: 0.12 }),
      pad(54, 'House Shaker', sampleSource('perc-house-shaker', { decayMs: 140, tone: 0.74 }), { level: 0.66, pan: -0.16, sendA: 0.08, sendB: 0.06 }),
      pad(56, 'Club Perc', sampleSource('perc-conga-afro', { tuneSemitones: 2, decayMs: 210, tone: 0.68 }), { level: 0.68, pan: 0.22, sendA: 0.18, sendB: 0.12 }),
    ],
  }),
  buildPack({
    id: 'drums-boom-bap-kit',
    packId: 'boom-bap',
    packName: 'Boom Bap',
    name: 'Boom Bap Dusty Kit',
    description: 'Dusty boom-bap kick and snare, mellow hats, low toms and tape-ready percussion.',
    tags: ['boom-bap', 'hip-hop', 'lofi', 'dusty', 'hybrid', 'pack'],
    macros: { cutoff: 0.68, punch: 0.64, decay: 0.56, drive: 0.26, space: 0.18 },
    bus: { drive: 0.28, tone: 0.58, glue: 0.4, room: 0.12, level: 0.92, sendA: 0.08, sendB: 0.05 },
    pads: [
      pad(36, 'Dusty Kick', sampleSource('drum-kick-boom-bap', { decayMs: 440, tone: 0.48 }), { level: 1.06, sendA: 0.03, sendB: 0.02 }),
      pad(38, 'Dusty Snare', sampleSource('drum-snare-boom-bap', { decayMs: 300, tone: 0.5 }), { level: 1.0, pan: 0.02, sendA: 0.14, sendB: 0.08 }),
      pad(39, 'Club Clap', sampleSource('drum-clap-club', { tuneSemitones: -2, decayMs: 240, tone: 0.48 }), { level: 0.78, pan: -0.06, sendA: 0.18, sendB: 0.1 }),
      pad(37, 'Rim Click', sampleSource('perc-rim-click', { decayMs: 110, tone: 0.6 }), { level: 0.78, pan: 0.18, sendA: 0.16, sendB: 0.14 }),
      pad(42, 'Dusty Hat', sampleSource('drum-hat-boom-bap', { decayMs: 100, tone: 0.58 }), { level: 0.78, pan: 0.12, sendA: 0.05, sendB: 0.04 }),
      pad(46, 'Open Hat', sampleSource('drum-hat-open', { tuneSemitones: -2, decayMs: 280, tone: 0.54 }), { level: 0.7, pan: -0.12, sendA: 0.12, sendB: 0.08 }),
      pad(45, 'Low Tom', sampleSource('perc-tom-low', { tuneSemitones: -3, decayMs: 300, tone: 0.5 }), { level: 0.84, pan: -0.22, sendA: 0.14, sendB: 0.08 }),
      pad(47, 'Mid Tom', synthSource('tom', { pitchHz: 118, decayMs: 250, tone: 0.44 }), { level: 0.76, pan: 0.2, sendA: 0.12, sendB: 0.08 }),
      pad(35, 'Soft Kick', sampleSource('drum-kick-boom-bap', { tuneSemitones: -4, decayMs: 380, tone: 0.4 }), { level: 0.84, sendA: 0.02, sendB: 0.02 }),
      pad(40, 'Ghost Snare', sampleSource('drum-snare-boom-bap', { tuneSemitones: 3, decayMs: 180, tone: 0.56 }), { level: 0.62, pan: 0.14, sendA: 0.16, sendB: 0.08 }),
      pad(50, 'High Tom', synthSource('tom', { pitchHz: 160, decayMs: 200, tone: 0.48 }), { level: 0.7, pan: 0.26, sendA: 0.14, sendB: 0.08 }),
      pad(44, 'Pedal Hat', sampleSource('drum-hat-boom-bap', { tuneSemitones: -3, decayMs: 80, tone: 0.54 }), { level: 0.58, pan: -0.18, sendA: 0.05, sendB: 0.04 }),
      pad(49, 'Crash', sampleSource('drum-hat-open', { tuneSemitones: 4, decayMs: 360, tone: 0.5 }), { level: 0.6, pan: 0.28, sendA: 0.22, sendB: 0.14 }),
      pad(51, 'Ride', synthSource('perc', { pitchHz: 5800, decayMs: 280, tone: 0.58 }), { level: 0.58, pan: -0.26, sendA: 0.16, sendB: 0.1 }),
      pad(54, 'Tape Shaker', sampleSource('perc-house-shaker', { tuneSemitones: -2, decayMs: 140, tone: 0.52 }), { level: 0.62, pan: -0.16, sendA: 0.08, sendB: 0.06 }),
      pad(56, 'Conga', sampleSource('perc-conga-afro', { tuneSemitones: -2, decayMs: 220, tone: 0.52 }), { level: 0.66, pan: 0.22, sendA: 0.16, sendB: 0.1 }),
    ],
  }),
  buildPack({
    id: 'drums-chamber-acoustic-kit',
    packId: 'chamber-acoustic',
    packName: 'Chamber Acoustic',
    name: 'Chamber Acoustic Kit',
    description: 'CC0 orchestral and hand percussion with acoustic kick, snare, log drums and metal accents.',
    tags: ['acoustic', 'chamber', 'percussion', 'orchestral', 'hybrid', 'pack'],
    macros: { cutoff: 0.82, punch: 0.68, decay: 0.54, drive: 0.14, space: 0.24 },
    bus: { drive: 0.16, tone: 0.84, glue: 0.26, room: 0.2, level: 0.92, sendA: 0.14, sendB: 0.1 },
    pads: [
      pad(36, 'Acoustic Kick', sampleSource('perc-acoustic-kick', { decayMs: 520, tone: 0.58 }), { level: 1.04, sendA: 0.04, sendB: 0.02 }),
      pad(35, 'Sub Kick', synthSource('kick', { pitchHz: 46, decayMs: 340, tone: 0.42 }), { level: 0.84, sendA: 0.02, sendB: 0.02 }),
      pad(38, 'Acoustic Snare', sampleSource('perc-acoustic-snare', { decayMs: 260, tone: 0.62 }), { level: 0.94, pan: 0.02, sendA: 0.16, sendB: 0.1 }),
      pad(40, 'Clave Ghost', sampleSource('perc-acoustic-claves', { tuneSemitones: 3, decayMs: 130, tone: 0.68 }), { level: 0.68, pan: 0.14, sendA: 0.16, sendB: 0.12 }),
      pad(39, 'Club Clap', synthSource('clap', { decayMs: 160, tone: 0.68 }), { level: 0.82, pan: -0.05, sendA: 0.2, sendB: 0.12 }),
      pad(37, 'Clave Rim', sampleSource('perc-acoustic-claves', { decayMs: 110, tone: 0.7 }), { level: 0.76, pan: 0.16, sendA: 0.14, sendB: 0.14 }),
      pad(42, 'Closed Hat', synthSource('closedHat', { decayMs: 68, tone: 0.8 }), { level: 0.74, pan: 0.12, sendA: 0.06, sendB: 0.04 }),
      pad(46, 'Open Hat', synthSource('openHat', { decayMs: 250, tone: 0.74 }), { level: 0.68, pan: -0.12, sendA: 0.12, sendB: 0.08 }),
      pad(45, 'Low Log', sampleSource('perc-acoustic-logdrum-lo', { decayMs: 420, tone: 0.56 }), { level: 0.92, pan: -0.2, sendA: 0.1, sendB: 0.06 }),
      pad(47, 'High Log', sampleSource('perc-acoustic-logdrum-hi', { decayMs: 360, tone: 0.6 }), { level: 0.84, pan: 0.18, sendA: 0.1, sendB: 0.06 }),
      pad(50, 'Quinto', sampleSource('perc-acoustic-quinto', { tuneSemitones: 2, decayMs: 220, tone: 0.66 }), { level: 0.82, pan: 0.24, sendA: 0.18, sendB: 0.12 }),
      pad(44, 'Conga', sampleSource('perc-acoustic-conga', { decayMs: 240, tone: 0.64 }), { level: 0.84, pan: 0.14, sendA: 0.18, sendB: 0.12 }),
      pad(54, 'Tumba', sampleSource('perc-acoustic-tumba', { tuneSemitones: -2, decayMs: 260, tone: 0.58 }), { level: 0.82, pan: -0.18, sendA: 0.16, sendB: 0.1 }),
      pad(56, 'Acoustic Cowbell', sampleSource('perc-acoustic-cowbell', { decayMs: 160, tone: 0.66 }), { level: 0.72, pan: 0.22, sendA: 0.18, sendB: 0.14 }),
      pad(49, 'Acoustic Crash', sampleSource('perc-acoustic-crash', { decayMs: 420, tone: 0.64 }), { level: 0.68, pan: 0.28, sendA: 0.22, sendB: 0.16 }),
      pad(51, 'Tambourine', sampleSource('perc-acoustic-tambourine', { decayMs: 180, tone: 0.72 }), { level: 0.74, pan: -0.22, sendA: 0.1, sendB: 0.08 }),
    ],
  }),
];

export const DRUM_PACK_IDS = DRUM_PACK_PRESETS.map((pack) => pack.id);

export function getDrumPackPreset(id: string): DrumPackPreset | undefined {
  return DRUM_PACK_PRESETS.find(
    (pack) => pack.id === id || pack.drumKit.packId === id,
  );
}
