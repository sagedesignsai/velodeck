'use client';

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useTheme } from 'next-themes';
import { ChevronRight, Download, Play, Sparkles, FileMusic, X } from 'lucide-react';
import {
  expandArrangementNotes,
  encodeMidiFromNotes,
  encodeWavFromAudioBuffer,
  renderTrackOffline,
} from '@velodeck/audio-engine';
import {
  resolveSamplerZones,
  resolveTrackSound,
  type SandboxTrackPreset,
  type SoundEngineId,
} from '@velodeck/shared';
import { RackOutputScope } from '@velodeck/studio-stage';
import {
  formatMissingSamplesError,
  preloadTrackSamples,
} from '@/lib/sampler-samples';
import { Badge } from '@velodeck/ui/components/badge';
import { Button } from '@velodeck/ui/components/button';
import { cn } from '@velodeck/ui/lib/utils';
import {
  getTrackOutputLevel,
  useStudioStore,
} from '@/stores/use-studio-store';
import { SoundCatalogDialog } from './SoundCatalogDialog';
import { PatchBar } from './rack/PatchBar';
import { RackEffectsPanel } from './rack/RackEffectsPanel';
import { SendsStrip } from './rack/SendsStrip';
import type { RackSectionRequest } from './rack/rack-events';
import { DrumFaceplate } from './rack/faceplate/DrumFaceplate';
import { KeysFaceplate } from './rack/faceplate/KeysFaceplate';
import { PlucksFaceplate } from './rack/faceplate/PlucksFaceplate';
import { SynthFaceplate } from './rack/faceplate/SynthFaceplate';
import { TRACK_COLOR_MAP } from './track-colors';

interface RightStudioRackProps {
  onAskAiAboutSound: (trackName: string) => void;
  onRequestExportUpgrade: () => void;
  isGuest?: boolean;
  isSheet?: boolean;
  focusRequest?: RackSectionRequest | null;
  onClose?: () => void;
}

const DEFAULT_RACK_WIDTH = 460;
const MIN_RACK_WIDTH = 420;
const MAX_RACK_WIDTH = 560;
const RACK_WIDTH_STORAGE_KEY = 'velodeck:studio-rack-width';
const RACK_COLLAPSED_STORAGE_KEY = 'velodeck:studio-rack-collapsed';

function clampRackWidth(value: number): number {
  return Math.max(MIN_RACK_WIDTH, Math.min(MAX_RACK_WIDTH, Math.round(value)));
}

function renderEngineFaceplate(
  track: SandboxTrackPreset,
  engineId: SoundEngineId,
  accentVar: string,
  themeKey: string,
) {
  if (engineId === 'drums_percussion' || track.role === 'drums') {
    if (track.drumKit || track.samplerPatch) {
      return (
        <DrumFaceplate
          track={track}
          accentVar={accentVar}
          themeKey={themeKey}
        />
      );
    }
    if (track.synthPatch) {
      return (
        <SynthFaceplate
          track={track}
          accentVar={accentVar}
          themeKey={themeKey}
          engineId={engineId}
        />
      );
    }
  }

  if (engineId === 'synth') {
    if (track.synthPatch) {
      return (
        <SynthFaceplate
          track={track}
          accentVar={accentVar}
          themeKey={themeKey}
          engineId="synth"
        />
      );
    }
    if (track.samplerPatch) {
      return (
        <KeysFaceplate
          track={track}
          accentVar={accentVar}
          themeKey={themeKey}
          engineId="synth"
        />
      );
    }
  }

  if (engineId === 'plucks') {
    if (track.samplerPatch) {
      return (
        <PlucksFaceplate
          track={track}
          accentVar={accentVar}
          themeKey={themeKey}
        />
      );
    }
    if (track.synthPatch) {
      return (
        <SynthFaceplate
          track={track}
          accentVar={accentVar}
          themeKey={themeKey}
          engineId="plucks"
        />
      );
    }
  }

  if (track.samplerPatch) {
    return (
      <KeysFaceplate
        track={track}
        accentVar={accentVar}
        themeKey={themeKey}
      />
    );
  }
  if (track.synthPatch) {
    return (
      <SynthFaceplate
        track={track}
        accentVar={accentVar}
        themeKey={themeKey}
        engineId={engineId}
      />
    );
  }
  return null;
}

export function RightStudioRack({
  onAskAiAboutSound,
  onRequestExportUpgrade,
  isGuest = true,
  isSheet = false,
  focusRequest = null,
  onClose,
}: RightStudioRackProps) {
  const asideRef = useRef<HTMLElement | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [rackWidth, setRackWidth] = useState(DEFAULT_RACK_WIDTH);
  const [resizing, setResizing] = useState(false);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [renderingWav, setRenderingWav] = useState(false);
  const [soundDialogOpen, setSoundDialogOpen] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const resizeRef = useRef<{
    pointerId: number;
    startX: number;
    startWidth: number;
  } | null>(null);
  const { resolvedTheme } = useTheme();
  const themeKey = resolvedTheme ?? 'dark';

  const tracks = useStudioStore((s) => s.tracks);
  const selectedTrackId = useStudioStore((s) => s.selectedTrackId);
  const bpm = useStudioStore((s) => s.bpm);
  const loopBars = useStudioStore((s) => s.loopBars);
  const sampleLoadWarning = useStudioStore((s) => s.sampleLoadWarning);
  const sendBuses = useStudioStore((s) => s.sendBuses);
  const toggleMute = useStudioStore((s) => s.toggleMute);
  const toggleSolo = useStudioStore((s) => s.toggleSolo);
  const setTrackVolume = useStudioStore((s) => s.setTrackVolume);
  const auditionPad = useStudioStore((s) => s.auditionPad);
  const beginEditHistory = useStudioStore((s) => s.beginEditHistory);
  const endEditHistory = useStudioStore((s) => s.endEditHistory);

  const activeTrack = tracks.find((t) => t.id === selectedTrackId) ?? tracks[0];
  const color = activeTrack
    ? TRACK_COLOR_MAP[activeTrack.role]
    : TRACK_COLOR_MAP.drums;
  const soundIdentity = activeTrack ? resolveTrackSound(activeTrack) : null;
  const effectCount = activeTrack?.effects?.length ?? 0;
  const enabledEffectCount =
    activeTrack?.effects?.filter((effect) => effect.enabled).length ?? 0;

  useEffect(() => {
    try {
      const storedWidth = window.localStorage.getItem(RACK_WIDTH_STORAGE_KEY);
      if (storedWidth) {
        const parsed = Number(storedWidth);
        if (Number.isFinite(parsed)) setRackWidth(clampRackWidth(parsed));
      }
      setCollapsed(
        window.localStorage.getItem(RACK_COLLAPSED_STORAGE_KEY) === 'true',
      );
    } catch {
      // Storage can be unavailable in private or embedded contexts.
    }
    setPrefsLoaded(true);
  }, []);

  useEffect(() => {
    if (!prefsLoaded) return;
    try {
      window.localStorage.setItem(RACK_WIDTH_STORAGE_KEY, String(rackWidth));
    } catch {
      // Ignore storage write failures.
    }
  }, [prefsLoaded, rackWidth]);

  useEffect(() => {
    if (!prefsLoaded) return;
    try {
      window.localStorage.setItem(
        RACK_COLLAPSED_STORAGE_KEY,
        collapsed ? 'true' : 'false',
      );
    } catch {
      // Ignore storage write failures.
    }
  }, [collapsed, prefsLoaded]);

  useEffect(() => {
    if (!focusRequest) return;
    const timeout = window.setTimeout(() => {
      const section = asideRef.current?.querySelector<HTMLElement>(
        `[data-rack-section="${focusRequest.section}"]`,
      );
      if (!section) return;
      const reduceMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      section.scrollIntoView({
        behavior: reduceMotion ? 'auto' : 'smooth',
        block: 'start',
      });
      section.focus({ preventScroll: true });
    }, 80);
    return () => window.clearTimeout(timeout);
  }, [focusRequest]);

  function handleResizePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is optional for synthetic events.
    }
    resizeRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: rackWidth,
    };
    setResizing(true);
  }

  function handleResizePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const resize = resizeRef.current;
    if (!resize || resize.pointerId !== event.pointerId) return;
    const nextWidth = resize.startWidth + (resize.startX - event.clientX);
    setRackWidth(clampRackWidth(nextWidth));
  }

  function finishResize(event?: ReactPointerEvent<HTMLDivElement>) {
    const resize = resizeRef.current;
    if (!resize) return;
    if (event && event.pointerId !== resize.pointerId) return;
    if (event) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore if capture was not set.
      }
    }
    resizeRef.current = null;
    setResizing(false);
  }

  function handleResizeKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setRackWidth((width) => clampRackWidth(width + 16));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      setRackWidth((width) => clampRackWidth(width - 16));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setRackWidth(MIN_RACK_WIDTH);
    } else if (event.key === 'End') {
      event.preventDefault();
      setRackWidth(MAX_RACK_WIDTH);
    }
  }

  function handleAudition() {
    if (!activeTrack) return;
    if (activeTrack.drumKit) {
      auditionPad(
        activeTrack.id,
        activeTrack.drumKit.pads[0]?.midiNote ?? 36,
        108,
      );
      return;
    }
    if (activeTrack.role === 'drums' && activeTrack.samplerPatch) {
      const firstZone = resolveSamplerZones(activeTrack.samplerPatch)[0];
      auditionPad(activeTrack.id, firstZone?.keyRange.low ?? 36, 108);
      return;
    }
    auditionPad(activeTrack.id, 60, 108);
  }

  function handleExportMidi() {
    if (!activeTrack) return;
    if (isGuest) {
      onRequestExportUpgrade();
      return;
    }
    const channel = activeTrack.role === 'drums' ? 9 : 0;
    const midiBlob = encodeMidiFromNotes(
      expandArrangementNotes(activeTrack.notes, activeTrack.arrangementClips),
      bpm,
      channel,
    );
    const url = URL.createObjectURL(midiBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeTrack.fileName;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleExportWav() {
    if (!activeTrack) return;
    if (isGuest) {
      onRequestExportUpgrade();
      return;
    }
    setRenderingWav(true);
    setExportError(null);
    try {
      const preload = await preloadTrackSamples([activeTrack]);
      if (!preload.ok) {
        setExportError(formatMissingSamplesError(preload.missing));
        return;
      }
      const buffer = await renderTrackOffline(
        activeTrack,
        bpm,
        loopBars,
        48000,
        sendBuses,
      );
      const wavBlob = encodeWavFromAudioBuffer(buffer);
      const url = URL.createObjectURL(wavBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = activeTrack.fileName.replace(/\.mid$/i, '.wav');
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setRenderingWav(false);
    }
  }

  if (collapsed && !isSheet) {
    return (
      <div className="flex w-9 shrink-0 flex-col items-center border-l border-studio-border bg-studio-card py-2">
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          onClick={() => setCollapsed(false)}
          aria-label="Expand rack"
          title="Expand rack"
        >
          <ChevronRight className="size-4 rotate-180" />
        </Button>
      </div>
    );
  }

  return (
    <aside
      ref={asideRef}
      aria-label="Studio rack"
      data-rack-sheet={isSheet ? 'true' : undefined}
      className={cn(
        'relative flex flex-col border-l border-studio-border bg-studio-card',
        isSheet ? 'h-full w-full border-l-0' : 'shrink-0',
      )}
      style={!isSheet ? { width: rackWidth } : undefined}
    >
      {!isSheet && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize studio rack"
          aria-valuemin={MIN_RACK_WIDTH}
          aria-valuemax={MAX_RACK_WIDTH}
          aria-valuenow={rackWidth}
          aria-valuetext={`${rackWidth} pixels`}
          tabIndex={0}
          title="Drag to resize rack (arrow keys also work)"
          onPointerDown={handleResizePointerDown}
          onPointerMove={handleResizePointerMove}
          onPointerUp={(event) => finishResize(event)}
          onPointerCancel={(event) => finishResize(event)}
          onLostPointerCapture={() => {
            if (resizeRef.current) finishResize();
          }}
          onKeyDown={handleResizeKeyDown}
          className={cn(
            'absolute inset-y-0 left-0 z-30 w-1.5 -translate-x-1/2 cursor-col-resize touch-none transition-colors hover:bg-primary/40 focus-visible:bg-primary/60 focus-visible:outline-none',
            resizing && 'bg-primary/60',
          )}
        />
      )}

      <div className="flex shrink-0 flex-col border-b border-studio-border">
        <div className="flex items-center gap-2 px-3 py-2.5">
          <span
            aria-hidden="true"
            className="inline-block size-2 shrink-0 rounded-full"
            style={{ backgroundColor: `var(${color.cssVar})` }}
          />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-xs font-semibold text-studio-fg">
                {activeTrack?.name ?? 'No track'}
              </span>
              {activeTrack && (
                <Badge variant="outline" className={color.badgeClass}>
                  {soundIdentity?.engineName ?? activeTrack.role}
                </Badge>
              )}
            </div>
            {soundIdentity && (
              <p className="truncate text-[9px] text-studio-muted">
                {soundIdentity.presetName} ·{' '}
                {soundIdentity.isCustom ? 'Custom' : 'Preset'}
              </p>
            )}
          </div>

          {activeTrack && (
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={handleAudition}
                aria-label={`Audition ${activeTrack.name}`}
                title="Audition track"
                className="grid size-9 place-items-center rounded border border-studio-border bg-studio-bg text-studio-muted transition-colors hover:text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:size-7"
              >
                <Play className="size-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => toggleMute(activeTrack.id)}
                aria-label={`${activeTrack.muted ? 'Unmute' : 'Mute'} ${activeTrack.name}`}
                aria-pressed={activeTrack.muted}
                title={activeTrack.muted ? 'Unmute' : 'Mute'}
                className={cn(
                  'grid size-9 place-items-center rounded border text-[10px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:size-7',
                  activeTrack.muted
                    ? 'border-primary/70 bg-primary/15 text-studio-fg'
                    : 'border-studio-border bg-studio-bg text-studio-muted hover:text-studio-fg',
                )}
              >
                M
              </button>
              <button
                type="button"
                onClick={() => toggleSolo(activeTrack.id)}
                aria-label={`${activeTrack.solo ? 'Unsolo' : 'Solo'} ${activeTrack.name}`}
                aria-pressed={activeTrack.solo}
                title={activeTrack.solo ? 'Unsolo' : 'Solo'}
                className={cn(
                  'grid size-9 place-items-center rounded border text-[10px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:size-7',
                  activeTrack.solo
                    ? 'border-primary/70 bg-primary/15 text-studio-fg'
                    : 'border-studio-border bg-studio-bg text-studio-muted hover:text-studio-fg',
                )}
              >
                S
              </button>
            </div>
          )}

          {!isSheet && (
            <Button
              variant="ghost"
              size="icon"
              className="size-11 shrink-0 lg:size-7"
              onClick={() => setCollapsed(true)}
              aria-label="Collapse rack"
              title="Collapse rack"
            >
              <ChevronRight className="size-4" />
            </Button>
          )}
          {isSheet && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close rack"
              title="Close rack"
              className="grid size-11 shrink-0 place-items-center rounded-md border border-studio-border bg-studio-bg text-studio-muted transition-colors hover:text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {activeTrack ? (
          <>
            <PatchBar
              key={`patch-${activeTrack.id}`}
              track={activeTrack}
              accentVar={color.cssVar}
              onBrowse={() => setSoundDialogOpen(true)}
            />

            <div key={`face-${activeTrack.id}`}>
              {renderEngineFaceplate(
                activeTrack,
                soundIdentity?.engineId ?? 'synth',
                color.cssVar,
                themeKey,
              )}
            </div>

            <section
              aria-label="Track effects"
              data-rack-section="effects"
              tabIndex={-1}
              className="scroll-mt-2 border-t border-studio-border px-2.5 py-3 outline-none"
            >
              <div className="mb-2 flex items-center gap-2 px-1">
                <h2 className="text-[9px] font-semibold uppercase tracking-[0.16em] text-studio-muted">
                  Effects
                </h2>
                <span className="ml-auto font-mono text-[8px] uppercase tracking-[0.08em] text-studio-muted">
                  {effectCount === 0
                    ? 'Empty'
                    : `${enabledEffectCount}/${effectCount} active`}
                </span>
              </div>
              <RackEffectsPanel
                key={`fx-${activeTrack.id}`}
                trackId={activeTrack.id}
                effects={activeTrack.effects ?? []}
                accentVar={color.cssVar}
                themeKey={themeKey}
              />
            </section>

            <section
              aria-label="Sends and returns"
              data-rack-section="sends"
              tabIndex={-1}
              className="scroll-mt-2 border-t border-studio-border px-2.5 py-3 outline-none"
            >
              <div className="mb-2 flex items-center gap-2 px-1">
                <h2 className="text-[9px] font-semibold uppercase tracking-[0.16em] text-studio-muted">
                  Sends &amp; Returns
                </h2>
                <span className="ml-auto font-mono text-[8px] uppercase tracking-[0.08em] text-studio-muted">
                  {[sendBuses.a, sendBuses.b].filter((bus) => bus.enabled).length}
                  /2 active
                </span>
              </div>
              <SendsStrip
                track={activeTrack}
                sendBuses={sendBuses}
                accentVar={color.cssVar}
              />
            </section>

            <div className="flex flex-col gap-2.5 border-t border-studio-border p-3">
              <div className="flex items-center gap-2">
                <span className="w-8 shrink-0 text-[9px] font-semibold uppercase tracking-wide text-studio-muted">
                  Out
                </span>
                <div className="min-w-0 flex-1">
                  <RackOutputScope
                    getLevel={() => getTrackOutputLevel(activeTrack.id)}
                    accentVar={color.cssVar}
                    themeKey={themeKey}
                    height={36}
                    ariaLabel={`${activeTrack.name} output level`}
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="w-8 shrink-0 text-[9px] font-semibold uppercase tracking-wide text-studio-muted">
                  Vol
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={activeTrack.volume}
                  aria-label={`${activeTrack.name} volume`}
                  onChange={(event) =>
                    setTrackVolume(
                      activeTrack.id,
                      Number(event.currentTarget.value),
                    )
                  }
                  onPointerDown={() => beginEditHistory()}
                  onPointerUp={() => endEditHistory()}
                  onPointerCancel={() => endEditHistory()}
                  onLostPointerCapture={() => endEditHistory()}
                  className="h-4 min-w-0 flex-1 accent-[var(--primary)]"
                />
                <span className="w-7 shrink-0 text-right font-mono text-[9px] text-studio-muted">
                  {Math.round(activeTrack.volume * 100)}
                </span>
              </div>

              <Button
                variant="outline"
                size="sm"
                className="w-full gap-1.5 border-studio-border bg-studio-elevated text-xs"
                onClick={() => onAskAiAboutSound(activeTrack.name)}
                title={`Ask the Co-Producer about ${activeTrack.name}`}
              >
                <Sparkles className="size-3.5 text-primary" />
                Describe Sound Change
              </Button>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 border-studio-border bg-studio-bg text-xs text-studio-fg hover:bg-studio-elevated"
                  onClick={handleExportMidi}
                  title={`Export ${activeTrack.name} MIDI stem`}
                >
                  <FileMusic className="size-3.5 shrink-0 text-track-drums" />
                  Export MIDI
                </Button>
                <Button
                  size="sm"
                  disabled={renderingWav}
                  className="gap-1.5 border border-studio-border bg-studio-bg text-xs text-studio-fg hover:bg-studio-elevated"
                  onClick={handleExportWav}
                  title={`Export ${activeTrack.name} WAV stem`}
                >
                  <Download className="size-3.5 shrink-0 text-primary" />
                  {renderingWav ? 'Rendering...' : 'Export WAV'}
                </Button>
              </div>
              {exportError && (
                <p
                  role="alert"
                  className="text-[10px] leading-relaxed text-destructive"
                >
                  {exportError}
                </p>
              )}
              {sampleLoadWarning && (
                <p
                  role="status"
                  className="text-[10px] leading-relaxed text-amber-600 dark:text-amber-400"
                >
                  {sampleLoadWarning}
                </p>
              )}
            </div>
          </>
        ) : (
          <p className="px-3 py-6 text-center text-[11px] text-studio-muted">
            Select a track to edit its sound.
          </p>
        )}
      </div>

      {activeTrack && (
        <SoundCatalogDialog
          open={soundDialogOpen}
          onOpenChange={setSoundDialogOpen}
          track={activeTrack}
        />
      )}
    </aside>
  );
}
