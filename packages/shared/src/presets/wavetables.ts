export interface SynthWavetableDefinition {
  id: string;
  name: string;
  description: string;
  /** Mellow and bright harmonic spectra (harmonics 1..16). */
  mellow: readonly number[];
  bright: readonly number[];
}

const HARMONICS = 16;

const buildSpectrum = (entries: Array<[number, number]>): number[] => {
  const spectrum = new Array<number>(HARMONICS).fill(0);
  for (const [harmonic, amplitude] of entries) {
    if (harmonic >= 1 && harmonic <= HARMONICS) {
      spectrum[harmonic - 1] = amplitude;
    }
  }
  return spectrum;
};

export const SYNTH_WAVETABLES: readonly SynthWavetableDefinition[] = [
  {
    id: 'warm-saw',
    name: 'Warm Saw',
    description: 'Rounded saw that opens into bright stacked harmonics.',
    mellow: buildSpectrum([
      [1, 1],
      [2, 0.35],
      [3, 0.16],
      [4, 0.08],
      [5, 0.04],
    ]),
    bright: buildSpectrum(
      Array.from({ length: HARMONICS }, (_, index) => [
        index + 1,
        Number((1 / (index + 1)).toFixed(4)),
      ]),
    ),
  },
  {
    id: 'hollow-square',
    name: 'Hollow Square',
    description: 'Odd-harmonic square with a hollow, vocal midrange.',
    mellow: buildSpectrum([
      [1, 1],
      [3, 0.18],
      [5, 0.05],
    ]),
    bright: buildSpectrum(
      Array.from({ length: HARMONICS / 2 }, (_, index) => {
        const harmonic = index * 2 + 1;
        return [harmonic, Number((1 / harmonic).toFixed(4))];
      }),
    ),
  },
  {
    id: 'glass-bell',
    name: 'Glass Bell',
    description: 'Sparse upper partials for metallic plucks and bells.',
    mellow: buildSpectrum([
      [1, 1],
      [3, 0.2],
      [5, 0.12],
      [7, 0.05],
    ]),
    bright: buildSpectrum([
      [1, 1],
      [2, 0.15],
      [3, 0.55],
      [5, 0.42],
      [7, 0.3],
      [9, 0.22],
      [11, 0.16],
      [13, 0.12],
      [15, 0.08],
    ]),
  },
  {
    id: 'vox-formant',
    name: 'Vox Formant',
    description: 'Peaky harmonic clusters evoking vowel-like pads.',
    mellow: buildSpectrum([
      [1, 0.75],
      [2, 1],
      [3, 0.45],
      [4, 0.2],
      [5, 0.08],
    ]),
    bright: buildSpectrum([
      [1, 0.5],
      [2, 0.9],
      [3, 0.7],
      [4, 0.55],
      [5, 0.42],
      [6, 0.18],
      [7, 0.32],
      [8, 0.26],
      [9, 0.18],
      [10, 0.12],
    ]),
  },
];

export function getSynthWavetable(id: string): SynthWavetableDefinition {
  return SYNTH_WAVETABLES.find((table) => table.id === id) ?? SYNTH_WAVETABLES[0]!;
}

/**
 * Returns cosine/sine harmonic arrays for a wavetable at a 0..1 morph position.
 * Shared by the WebAudio PeriodicWave builder and the rack waveform display.
 */
export function buildWavetableHarmonics(
  id: string,
  position: number,
): { real: number[]; imag: number[] } {
  const table = getSynthWavetable(id);
  const t = Math.max(0, Math.min(1, position));
  const real = new Array<number>(HARMONICS + 1).fill(0);
  const imag = new Array<number>(HARMONICS + 1).fill(0);
  let peak = 0;
  for (let index = 0; index < HARMONICS; index++) {
    const mellow = table.mellow[index] ?? 0;
    const bright = table.bright[index] ?? 0;
    const coefficient = mellow * (1 - t) + bright * t;
    imag[index + 1] = coefficient;
    peak = Math.max(peak, coefficient);
  }
  if (peak > 0) {
    for (let index = 1; index <= HARMONICS; index++) {
      imag[index] = (imag[index] ?? 0) / peak;
    }
  }
  return { real, imag };
}

/** Deterministic single-cycle wavetable preview in roughly [-1, 1]. */
export function sampleWavetable(id: string, position: number, phase: number): number {
  const { real, imag } = buildWavetableHarmonics(id, position);
  const angle = 2 * Math.PI * (phase - Math.floor(phase));
  let value = 0;
  for (let harmonic = 1; harmonic < real.length; harmonic++) {
    const n = harmonic;
    value +=
      (real[harmonic] ?? 0) * Math.cos(angle * n) +
      (imag[harmonic] ?? 0) * Math.sin(angle * n);
  }
  return Math.max(-1, Math.min(1, value));
}
