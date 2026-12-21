import { useEffect, useRef, useState, type RefObject } from 'react';
import { Application } from 'pixi.js';

export interface StageSize {
  width: number;
  height: number;
}

export interface PixiAppCallbacks {
  onReady: (app: Application, size: StageSize) => void;
  onResize: (app: Application, size: StageSize) => void;
  onTick?: (app: Application, deltaMS: number) => void;
  onDestroy?: () => void;
}

export interface PixiAppOptions {
  canvasRef?: RefObject<HTMLCanvasElement | null>;
  role?: string;
  ariaLabel?: string;
  /** Whether the canvas itself should participate in keyboard tab order. */
  focusable?: boolean;
}

/**
 * Creates a single Pixi v8 Application bound to a canvas owned by the hook.
 *
 * Owning the canvas here (instead of rendering it with React) keeps React
 * strict-mode remounts safe: every Application instance gets a fresh WebGL
 * context, so destroying a cancelled instance can never lose the context of
 * the live one.
 */
export function usePixiApp(
  containerRef: RefObject<HTMLDivElement | null>,
  callbacks: PixiAppCallbacks,
  options: PixiAppOptions = {},
): { ready: boolean; unsupported: boolean } {
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const [ready, setReady] = useState(false);
  const [unsupported, setUnsupported] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', optionsRef.current.role ?? 'application');
    if (optionsRef.current.ariaLabel) {
      canvas.setAttribute('aria-label', optionsRef.current.ariaLabel);
    }
    canvas.tabIndex = optionsRef.current.focusable === false ? -1 : 0;
    canvas.className = 'studio-stage-canvas';
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    container.appendChild(canvas);

    const userCanvasRef = optionsRef.current.canvasRef;
    if (userCanvasRef) userCanvasRef.current = canvas;

    let disposed = false;
    let app: Application | null = null;
    let observer: ResizeObserver | null = null;
    let tickerFn: ((ticker: { deltaMS: number }) => void) | null = null;

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      if (!disposed) setUnsupported(true);
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);

    const measure = (): StageSize => {
      const rect = container.getBoundingClientRect();
      return {
        width: Math.max(1, Math.floor(rect.width)),
        height: Math.max(1, Math.floor(rect.height)),
      };
    };

    void (async () => {
      try {
        const next = new Application();
        const initial = measure();
        await next.init({
          canvas,
          width: initial.width,
          height: initial.height,
          backgroundAlpha: 0,
          antialias: true,
          autoDensity: true,
          resolution: Math.min(window.devicePixelRatio || 1, 2),
          preference: 'webgl',
        });

        if (disposed) {
          next.destroy({ removeView: false }, { children: true, texture: true });
          return;
        }

        app = next;
        callbacksRef.current.onReady(next, initial);

        tickerFn = (ticker) => {
          callbacksRef.current.onTick?.(next, ticker.deltaMS);
        };
        next.ticker.add(tickerFn);

        observer = new ResizeObserver(() => {
          if (disposed) return;
          const size = measure();
          next.renderer.resize(size.width, size.height);
          callbacksRef.current.onResize(next, size);
        });
        observer.observe(container);
        setReady(true);
      } catch (error) {
        if (!disposed) {
          console.error('[studio-stage] Pixi initialisation failed', error);
          setUnsupported(true);
        }
      }
    })();

    return () => {
      disposed = true;
      observer?.disconnect();
      if (app) {
        if (tickerFn) app.ticker.remove(tickerFn);
        callbacksRef.current.onDestroy?.();
        app.destroy({ removeView: false }, { children: true, texture: true });
        app = null;
      }
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.remove();
      if (userCanvasRef && userCanvasRef.current === canvas) {
        userCanvasRef.current = null;
      }
      setReady(false);
    };
  }, [containerRef]);

  return { ready, unsupported };
}

export function supportsWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl');
    if (!gl) return false;
    const lose = (gl as WebGLRenderingContext).getExtension('WEBGL_lose_context');
    lose?.loseContext();
    return true;
  } catch {
    return false;
  }
}
