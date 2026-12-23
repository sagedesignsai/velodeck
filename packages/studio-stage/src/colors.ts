export interface StagePalette {
  bg: number;
  card: number;
  elevated: number;
  border: number;
  fg: number;
  muted: number;
  primary: number;
  accent: number;
}

const PALETTE_VARS: Record<keyof Omit<StagePalette, 'accent'>, string> = {
  bg: '--studio-bg',
  card: '--studio-card',
  elevated: '--studio-elevated',
  border: '--studio-border',
  fg: '--studio-fg',
  muted: '--studio-muted',
  primary: '--primary',
};

let probeCtx: CanvasRenderingContext2D | null | undefined;
let probeEl: HTMLDivElement | null = null;

function getProbeContext(): CanvasRenderingContext2D | null {
  if (probeCtx !== undefined) return probeCtx;
  if (typeof document === 'undefined') {
    probeCtx = null;
    return probeCtx;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  probeCtx = canvas.getContext('2d', { willReadFrequently: true });
  return probeCtx;
}

function getProbeElement(): HTMLDivElement | null {
  if (probeEl) return probeEl;
  if (typeof document === 'undefined') return null;
  probeEl = document.createElement('div');
  probeEl.setAttribute('aria-hidden', 'true');
  probeEl.style.cssText =
    'position:fixed;left:-9999px;top:-9999px;width:0;height:0;visibility:hidden;pointer-events:none;';
  document.body.appendChild(probeEl);
  return probeEl;
}

function resolveCssColorExpression(cssValue: string, fallback: number): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return fallback;
  }

  const probe = getProbeElement();
  const ctx = getProbeContext();
  if (!probe || !ctx || !cssValue) return fallback;

  probe.style.color = '';
  probe.style.color = cssValue;
  const computed = getComputedStyle(probe).color;
  probe.style.color = '';

  if (!computed) return fallback;

  ctx.clearRect(0, 0, 1, 1);
  // Sentinel lets us detect an invalid color assignment (browser ignores it).
  ctx.fillStyle = '#ff00ff';
  ctx.fillStyle = computed;
  ctx.fillRect(0, 0, 1, 1);
  const data = ctx.getImageData(0, 0, 1, 1).data;
  if (data[0] === 255 && data[1] === 0 && data[2] === 255) {
    return fallback;
  }
  return (data[0] << 16) | (data[1] << 8) | data[2];
}

/**
 * Resolves a CSS custom property (including nested var()/color-mix() values)
 * to a Pixi-friendly 0xRRGGBB number by letting the browser resolve it and
 * sampling a 1x1 canvas pixel.
 */
export function resolveCssColor(
  _element: Element,
  cssVar: string,
  fallback = 0xffffff,
): number {
  return resolveCssColorExpression(`var(${cssVar})`, fallback);
}

/** Resolves any CSS color expression (oklch, rgb, var(), color-mix()) to Pixi hex. */
export function resolveCssColorValue(
  cssValue: string,
  fallback = 0xffffff,
): number {
  return resolveCssColorExpression(cssValue, fallback);
}

export function resolveStagePalette(
  element: Element,
  accentVar = '--track-melody',
): StagePalette {
  return {
    bg: resolveCssColor(element, PALETTE_VARS.bg, 0x0b0d10),
    card: resolveCssColor(element, PALETTE_VARS.card, 0x14171c),
    elevated: resolveCssColor(element, PALETTE_VARS.elevated, 0x1c2027),
    border: resolveCssColor(element, PALETTE_VARS.border, 0x2a2f38),
    fg: resolveCssColor(element, PALETTE_VARS.fg, 0xf8fafc),
    muted: resolveCssColor(element, PALETTE_VARS.muted, 0x8b93a1),
    primary: resolveCssColor(element, PALETTE_VARS.primary, 0x10b981),
    accent: resolveCssColor(element, accentVar, 0x10b981),
  };
}
