'use client';

import { useEffect, useState } from 'react';

export type StudioStageVariant = 'legacy' | 'pixi';

function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      canvas.getContext('webgl2') ||
        canvas.getContext('webgl') ||
        canvas.getContext('experimental-webgl'),
    );
  } catch {
    return false;
  }
}

/**
 * Chooses the studio renderer. The Pixi stage is the default; force the
 * original DOM/2D-canvas stage globally with NEXT_PUBLIC_STUDIO_STAGE=legacy,
 * or per-session with ?stage=pixi / ?stage=legacy. Falls back to legacy when
 * WebGL is unavailable.
 */
export function useStudioStageVariant(): StudioStageVariant {
  const envDefault: StudioStageVariant =
    process.env.NEXT_PUBLIC_STUDIO_STAGE === 'legacy' ? 'legacy' : 'pixi';
  const [variant, setVariant] = useState<StudioStageVariant>(envDefault);

  useEffect(() => {
    const query = new URLSearchParams(window.location.search).get('stage');
    if (query === 'pixi' || query === 'legacy') {
      if (query === 'pixi' && !isWebGLAvailable()) {
        setVariant('legacy');
        return;
      }
      setVariant(query);
      return;
    }
    if (envDefault === 'pixi' && !isWebGLAvailable()) {
      setVariant('legacy');
      return;
    }
    setVariant(envDefault);
  }, [envDefault]);

  return variant;
}
