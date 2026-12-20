'use client';

/**
 * Subtle DOM overlay that adds cinematic depth to the WebGL stage without
 * intercepting pointer or keyboard input.
 */
export function StageAmbience() {
  return <div aria-hidden="true" className="studio-stage-ambience" />;
}
