import {
  SYNTH_WAVETABLES,
  type SynthFilterType,
  type SynthLfoSyncDivision,
  type SynthLfoWaveform,
  type SynthModDestination,
  type SynthModSource,
  type SynthOscMode,
  type SynthVoiceConfig,
  type SynthWaveform,
} from '@velodeck/shared';

export const SYNTH_OSC_MODES: Array<{
  value: SynthOscMode;
  label: string;
  title: string;
}> = [
  { value: 'analog', label: 'Analog', title: 'Analog waveform oscillator' },
  { value: 'fm', label: 'FM', title: 'Two-operator FM oscillator' },
  { value: 'wavetable', label: 'WT', title: 'Procedural wavetable oscillator' },
];

export const SYNTH_ANALOG_WAVEFORMS: Array<{
  value: SynthWaveform;
  label: string;
}> = [
  { value: 'sine', label: 'Sine' },
  { value: 'triangle', label: 'Tri' },
  { value: 'sawtooth', label: 'Saw' },
  { value: 'square', label: 'Sqr' },
  { value: 'pulse', label: 'Pulse' },
  { value: 'noise', label: 'Noise' },
];

export const SYNTH_CARRIER_WAVEFORMS: Array<{
  value: SynthWaveform;
  label: string;
}> = [
  { value: 'sine', label: 'Sine' },
  { value: 'triangle', label: 'Tri' },
  { value: 'sawtooth', label: 'Saw' },
  { value: 'square', label: 'Sqr' },
  { value: 'pulse', label: 'Pulse' },
];

export const SYNTH_BASIC_WAVEFORMS: Array<{
  value: 'sine' | 'triangle' | 'sawtooth' | 'square';
  label: string;
}> = [
  { value: 'sine', label: 'Sine' },
  { value: 'triangle', label: 'Tri' },
  { value: 'sawtooth', label: 'Saw' },
  { value: 'square', label: 'Sqr' },
];

export const SYNTH_FILTER_TYPES: Array<{
  value: SynthFilterType;
  label: string;
  title: string;
}> = [
  { value: 'lowpass', label: 'LP', title: 'Low-pass filter' },
  { value: 'highpass', label: 'HP', title: 'High-pass filter' },
  { value: 'bandpass', label: 'BP', title: 'Band-pass filter' },
  { value: 'notch', label: 'Notch', title: 'Notch filter' },
];

export const SYNTH_LFO_WAVEFORMS: Array<{
  value: SynthLfoWaveform;
  label: string;
}> = [
  { value: 'sine', label: 'Sine' },
  { value: 'triangle', label: 'Tri' },
  { value: 'sawtooth', label: 'Saw' },
  { value: 'square', label: 'Sqr' },
  { value: 'sampleHold', label: 'S&H' },
];

export const SYNTH_LFO_SYNC_DIVISIONS: Array<{
  value: SynthLfoSyncDivision;
  label: string;
}> = [
  { value: '1/1', label: '1/1' },
  { value: '1/2', label: '1/2' },
  { value: '1/4', label: '1/4' },
  { value: '1/8', label: '1/8' },
  { value: '1/16', label: '1/16' },
];

export const SYNTH_VOICE_MODES: Array<{
  value: SynthVoiceConfig['mode'];
  label: string;
  title: string;
}> = [
  { value: 'poly', label: 'Poly', title: 'Polyphonic voices' },
  { value: 'mono', label: 'Mono', title: 'Monophonic with glide' },
  { value: 'legato', label: 'Legato', title: 'Overlapping notes glide without retrigger' },
];

export const SYNTH_MOD_SOURCES: Array<{
  value: SynthModSource;
  label: string;
}> = [
  { value: 'lfo1', label: 'LFO 1' },
  { value: 'lfo2', label: 'LFO 2' },
  { value: 'ampEnv', label: 'Amp Env' },
  { value: 'modEnv', label: 'Filter Env' },
  { value: 'velocity', label: 'Velocity' },
  { value: 'modWheel', label: 'Mod Wheel' },
  { value: 'pitchBend', label: 'Pitch Bend' },
  { value: 'keytrack', label: 'Key Track' },
  { value: 'macroCutoff', label: 'Macro Tone' },
  { value: 'macroPunch', label: 'Macro Shape' },
  { value: 'macroDecay', label: 'Macro Decay' },
  { value: 'macroDrive', label: 'Macro Drive' },
  { value: 'macroSpace', label: 'Macro Space' },
];

export const SYNTH_MOD_DESTINATIONS: Array<{
  value: SynthModDestination;
  label: string;
}> = [
  { value: 'osc1Pitch', label: 'Osc 1 Pitch' },
  { value: 'osc2Pitch', label: 'Osc 2 Pitch' },
  { value: 'osc3Pitch', label: 'Osc 3 Pitch' },
  { value: 'osc1Level', label: 'Osc 1 Level' },
  { value: 'osc2Level', label: 'Osc 2 Level' },
  { value: 'osc3Level', label: 'Osc 3 Level' },
  { value: 'osc1Pan', label: 'Osc 1 Pan' },
  { value: 'osc2Pan', label: 'Osc 2 Pan' },
  { value: 'osc3Pan', label: 'Osc 3 Pan' },
  { value: 'osc1FmIndex', label: 'Osc 1 FM Index' },
  { value: 'osc2FmIndex', label: 'Osc 2 FM Index' },
  { value: 'osc3FmIndex', label: 'Osc 3 FM Index' },
  { value: 'osc1WtPosition', label: 'Osc 1 WT Pos' },
  { value: 'osc2WtPosition', label: 'Osc 2 WT Pos' },
  { value: 'osc3WtPosition', label: 'Osc 3 WT Pos' },
  { value: 'filter1Cutoff', label: 'Filter 1 Cutoff' },
  { value: 'filter2Cutoff', label: 'Filter 2 Cutoff' },
  { value: 'amp', label: 'Amp Level' },
  { value: 'fx', label: 'FX Tone' },
];

export const SYNTH_WAVETABLE_OPTIONS = SYNTH_WAVETABLES.map((table) => ({
  value: table.id,
  label: table.name,
}));

export function formatSignedPercent(value: number): string {
  const percent = Math.round(value * 100);
  return `${percent > 0 ? '+' : ''}${percent}%`;
}

export function formatRatio(value: number): string {
  return `${value.toFixed(2)}×`;
}

export function formatRateHz(value: number): string {
  if (value >= 10) return `${value.toFixed(1)} Hz`;
  return `${value.toFixed(2)} Hz`;
}

export function formatBendRange(value: number): string {
  return `${Math.round(value)} st`;
}

export function formatPan(value: number): string {
  const percent = Math.round(value * 100);
  if (percent === 0) return 'C';
  return percent < 0 ? `L${Math.abs(percent)}` : `R${percent}`;
}
