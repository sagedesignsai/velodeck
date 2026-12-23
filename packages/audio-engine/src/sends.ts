import {
  createDefaultSendBuses,
  type DrumKitPatch,
  type SendBuses,
  type TrackEffect,
  type TrackSends,
} from '@velodeck/shared';
import { createEffectStage, getEffectTailSec } from './effects';

export interface SendBusInputs {
  a: GainNode;
  b: GainNode;
}

export interface SendBusGraph {
  inputs: SendBusInputs;
  cleanup: () => void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Builds the two shared return buses: send inputs -> wet effect -> return
 * level/pan -> master destination. Used by live playback, auditioning and
 * offline rendering so sends behave identically in every path.
 */
export function createSendBusGraph(
  ctx: BaseAudioContext,
  destination: AudioNode,
  buses: SendBuses = createDefaultSendBuses(),
): SendBusGraph {
  const cleanups: Array<() => void> = [];
  const inputs: SendBusInputs = {
    a: ctx.createGain(),
    b: ctx.createGain(),
  };
  inputs.a.gain.value = 1;
  inputs.b.gain.value = 1;
  cleanups.push(() => {
    inputs.a.disconnect();
    inputs.b.disconnect();
  });

  for (const id of ['a', 'b'] as const) {
    const bus = buses[id];
    const input = inputs[id];
    if (!bus.enabled) continue;

    let current: AudioNode = input;
    if (bus.effect.enabled) {
      const stage = createEffectStage(ctx, {
        ...bus.effect,
        mix: 1,
      } as TrackEffect);
      current.connect(stage.input);
      current = stage.output;
      cleanups.push(stage.cleanup);
    }

    const level = ctx.createGain();
    level.gain.value = clamp(bus.level, 0, 1.5);
    current.connect(level);
    current = level;
    cleanups.push(() => level.disconnect());

    if (
      Math.abs(bus.pan) > 0.001 &&
      typeof ctx.createStereoPanner === 'function'
    ) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = clamp(bus.pan, -1, 1);
      current.connect(panner);
      current = panner;
      cleanups.push(() => panner.disconnect());
    }

    current.connect(destination);
  }

  return {
    inputs,
    cleanup() {
      for (const cleanup of cleanups.reverse()) cleanup();
    },
  };
}

export function getSendBusTailSec(
  bus: SendBuses['a'] | undefined,
): number {
  if (!bus?.enabled || !bus.effect.enabled) return 0;
  return getEffectTailSec(bus.effect);
}

export function getSendBusesTailSec(buses: SendBuses | undefined): number {
  if (!buses) return 0;
  return Math.max(
    getSendBusTailSec(buses.a),
    getSendBusTailSec(buses.b),
  );
}

export function hasActiveTrackSends(track: {
  sends?: TrackSends;
  drumKit?: DrumKitPatch;
}): boolean {
  const sends = track.sends;
  if ((sends?.a ?? 0) > 0.001 || (sends?.b ?? 0) > 0.001) return true;
  const kit = track.drumKit;
  if (!kit) return false;
  if ((kit.bus.sendA ?? 0) > 0.001 || (kit.bus.sendB ?? 0) > 0.001) {
    return true;
  }
  return kit.pads.some(
    (pad) => (pad.sendA ?? 0) > 0.001 || (pad.sendB ?? 0) > 0.001,
  );
}

export function getTrackSendTailSec(
  track: { sends?: TrackSends; drumKit?: DrumKitPatch },
  buses: SendBuses | undefined,
): number {
  return hasActiveTrackSends(track) ? getSendBusesTailSec(buses) : 0;
}
