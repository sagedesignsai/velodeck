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
  {
    id: 'sampled-harp',
    name: 'Sampled Harp',
    description: 'Harmonic profile extracted from the CC0 VSCO 2 chamber harp A2 recording.',
    mellow: buildSpectrum([
      [1, 1],
      [2, 0.3318],
      [3, 0.3971],
      [4, 0.2643],
      [5, 0.0432],
      [6, 0.0274],
      [7, 0.0005],
      [8, 0.0019],
    ]),
    bright: buildSpectrum([
      [1, 1],
      [2, 0.479],
      [3, 0.0502],
      [4, 0.0081],
      [5, 0.0013],
      [6, 0.0014],
      [7, 0.0012],
      [8, 0.0014],
    ]),
  },
  {
    id: 'sampled-bowed-metal',
    name: 'Sampled Bowed Metal',
    description: 'Inharmonic-rich profile derived from the CC0 VSCO 2 bowed cymbal recording.',
    mellow: buildSpectrum([
      [2, 1],
      [3, 0.265],
      [4, 0.0373],
      [5, 0.0369],
      [6, 0.2003],
      [8, 0.0289],
      [9, 0.089],
      [10, 0.0877],
      [11, 0.0905],
      [12, 0.078],
      [13, 0.1108],
      [14, 0.1007],
      [15, 0.246],
      [16, 0.0281],
    ]),
    bright: buildSpectrum([
      [2, 1],
      [3, 0.3053],
      [4, 0.0569],
      [5, 0.1063],
      [6, 0.3598],
      [8, 0.0507],
      [9, 0.2486],
      [10, 0.2465],
      [11, 0.4219],
      [12, 0.3989],
      [13, 0.1258],
      [14, 0.2008],
      [15, 0.7287],
      [16, 0.0508],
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
