'use client';

import { useState, type ReactNode } from 'react';
import { useTheme } from 'next-themes';
import { ChevronRight, Download, Play, Sparkles, FileMusic } from 'lucide-react';
import { IconMusic } from '@tabler/icons-react';
import {
  expandArrangementNotes,
  encodeMidiFromNotes,
  encodeWavFromAudioBuffer,
  renderTrackOffline,
  resolveEffectivePatch,
} from '@velodeck/audio-engine';
import { resolveTrackSound } from '@velodeck/shared';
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
import { RackEffectsPanel } from './rack/RackEffectsPanel';
import { RackTweaksPanel } from './rack/RackTweaksPanel';
import { SoundEnginePanel } from './rack/SoundEnginePanel';
import {
  formatHz,
  formatMs,
  formatPercent,
  MACRO_DEFAULTS,
} from './rack/rack-controls';
import { TRACK_COLOR_MAP } from './track-colors';

interface RightStudioRackProps {
  onAskAiAboutSound: (trackName: string) => void;
  onRequestExportUpgrade: () => void;
  isGuest?: boolean;
  isSheet?: boolean;
}

type RackSlotId = 'source' | 'filter' | 'envelope' | 'effects';

function RackSlot({
  title,
  summary,
  open,
  onToggle,
  children,
}: {
  title: string;
  summary: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className="border-b border-studio-border last:border-b-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex min-h-10 w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-studio-elevated/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/70"
      >
        <ChevronRight
          className={cn(
            'size-3.5 shrink-0 text-studio-muted transition-transform',
            open && 'rotate-90',
          )}
          aria-hidden="true"
        />
        <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-studio-fg">
          {title}
        </span>
        <span className="ml-auto max-w-[58%] truncate font-mono text-[9px] text-studio-muted">
          {summary}
        </span>
      </button>
      {open && <div className="px-2.5 pb-3 pt-0.5">{children}</div>}
    </section>
  );
}

export function RightStudioRack({
  onAskAiAboutSound,
  onRequestExportUpgrade,
  isGuest = true,
  isSheet = false,
}: RightStudioRackProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [renderingWav, setRenderingWav] = useState(false);
  const [soundDialogOpen, setSoundDialogOpen] = useState(false);
  const [openSlots, setOpenSlots] = useState<Record<RackSlotId, boolean>>({
    source: true,
    filter: true,
    envelope: true,
    effects: true,
  });
  const [exportError, setExportError] = useState<string | null>(null);
  const { resolvedTheme } = useTheme();
  const themeKey = resolvedTheme ?? 'dark';

  const tracks = useStudioStore((s) => s.tracks);
  const selectedTrackId = useStudioStore((s) => s.selectedTrackId);
  const bpm = useStudioStore((s) => s.bpm);
  const loopBars = useStudioStore((s) => s.loopBars);
  const sampleLoadWarning = useStudioStore((s) => s.sampleLoadWarning);
  const toggleMute = useStudioStore((s) => s.toggleMute);
  const toggleSolo = useStudioStore((s) => s.toggleSolo);
  const setTrackVolume = useStudioStore((s) => s.setTrackVolume);
  const auditionPad = useStudioStore((s) => s.auditionPad);
  const beginEditHistory = useStudioStore((s) => s.beginEditHistory);
  const endEditHistory = useStudioStore((s) => s.endEditHistory);

  const activeTrack = tracks.find((t) => t.id === selectedTrackId) ?? tracks[0];
  const color = activeTrack ? TRACK_COLOR_MAP[activeTrack.role] : TRACK_COLOR_MAP.drums;
  const macros =
    activeTrack?.synthPatch?.macros ??
    activeTrack?.drumKit?.macros ??
    activeTrack?.samplerPatch?.macros ?? { ...MACRO_DEFAULTS };
  const soundIdentity = activeTrack ? resolveTrackSound(activeTrack) : null;

  const tonePatch = activeTrack?.synthPatch ?? activeTrack?.samplerPatch;
  const resolvedTone = tonePatch ? resolveEffectivePatch(tonePatch) : null;
  const filterSource = tonePatch?.filter ?? null;
  const filterSummary = filterSource
    ? `${filterSource.type === 'lowpass' ? 'LP' : filterSource.type === 'highpass' ? 'HP' : 'BP'} · ${formatHz(resolvedTone?.effectiveCutoff ?? filterSource.cutoffHz)}`
    : '';
  const envelopeSummary = resolvedTone
    ? `${formatMs(resolvedTone.attackSec * 1000)} → ${formatMs(resolvedTone.releaseSec * 1000)} · ${formatPercent(resolvedTone.sustain)}`
    : '';
  const effectCount = activeTrack?.effects?.length ?? 0;
  const enabledEffectCount =
    activeTrack?.effects?.filter((effect) => effect.enabled).length ?? 0;
  const effectsSummary =
    effectCount === 0 ? 'Empty' : `${enabledEffectCount}/${effectCount} active`;

  function toggleSlot(slot: RackSlotId) {
    setOpenSlots((current) => ({ ...current, [slot]: !current[slot] }));
  }

  function handleAudition() {
    if (!activeTrack) return;
    if (activeTrack.drumKit) {
      auditionPad(activeTrack.id, activeTrack.drumKit.pads[0]?.midiNote ?? 36, 108);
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
      const buffer = await renderTrackOffline(activeTrack, bpm, loopBars);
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
      aria-label="Studio rack"
      className={cn(
        'flex flex-col border-studio-border bg-studio-card',
        isSheet ? 'h-full w-full' : 'w-[310px] shrink-0 border-l',
      )}
    >
      <div
        className={cn(
          'flex shrink-0 flex-col border-b border-studio-border',
          isSheet && 'pr-9',
        )}
      >
        <div className="flex items-center gap-2 px-3 pt-2.5">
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
          {!isSheet && (
            <Button
              variant="ghost"
              size="icon"
              className="size-7 shrink-0"
              onClick={() => setCollapsed(true)}
              aria-label="Collapse rack"
              title="Collapse rack"
            >
              <ChevronRight className="size-4" />
            </Button>
          )}
        </div>

        {activeTrack && (
          <>
            <div className="flex items-center gap-2 px-3 pt-2">
              <div className="min-w-0 flex-1">
                <RackOutputScope
                  getLevel={() => getTrackOutputLevel(activeTrack.id)}
                  accentVar={color.cssVar}
                  themeKey={themeKey}
                  height={38}
                  ariaLabel={`${activeTrack.name} output level`}
                />
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={handleAudition}
                  aria-label={`Audition ${activeTrack.name}`}
                  title="Audition track"
                  className="grid size-10 place-items-center rounded border border-studio-border bg-studio-bg text-studio-muted transition-colors hover:text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:size-8"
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
                    'grid size-10 place-items-center rounded border text-[10px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:size-8',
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
                    'grid size-10 place-items-center rounded border text-[10px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 lg:size-8',
                    activeTrack.solo
                      ? 'border-primary/70 bg-primary/15 text-studio-fg'
                      : 'border-studio-border bg-studio-bg text-studio-muted hover:text-studio-fg',
                  )}
                >
                  S
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 px-3 py-2">
              <span className="w-6 shrink-0 text-[9px] font-semibold uppercase tracking-wide text-studio-muted">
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
                  setTrackVolume(activeTrack.id, Number(event.currentTarget.value))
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
              <Button
                variant="outline"
                size="sm"
                className="h-10 shrink-0 gap-1.5 border-studio-border bg-studio-bg px-2 text-[10px] text-studio-fg hover:bg-studio-elevated lg:h-8"
                onClick={() => setSoundDialogOpen(true)}
              >
                <IconMusic className="size-3.5 text-primary" aria-hidden="true" />
                Browse
              </Button>
            </div>
          </>
        )}
      </div>

      {activeTrack && (
        <RackTweaksPanel
          key={`macros-${activeTrack.id}`}
          trackId={activeTrack.id}
          macros={macros}
          accentVar={color.cssVar}
          themeKey={themeKey}
          engineId={soundIdentity?.engineId}
        />
      )}

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {activeTrack ? (
          <>
            <RackSlot
              title="Source"
              summary={soundIdentity?.presetName ?? soundIdentity?.engineName ?? activeTrack.role}
              open={openSlots.source}
              onToggle={() => toggleSlot('source')}
            >
              <SoundEnginePanel
                key={`source-${activeTrack.id}`}
                track={activeTrack}
                accentVar={color.cssVar}
                themeKey={themeKey}
                section="source"
                onBrowse={() => setSoundDialogOpen(true)}
              />
            </RackSlot>

            {tonePatch && (
              <>
                <RackSlot
                  title="Filter"
                  summary={filterSummary}
                  open={openSlots.filter}
                  onToggle={() => toggleSlot('filter')}
                >
                  <SoundEnginePanel
                    key={`filter-${activeTrack.id}`}
                    track={activeTrack}
                    accentVar={color.cssVar}
                    themeKey={themeKey}
                    section="filter"
                    onBrowse={() => setSoundDialogOpen(true)}
                  />
                </RackSlot>

                <RackSlot
                  title="Envelope"
                  summary={envelopeSummary}
                  open={openSlots.envelope}
                  onToggle={() => toggleSlot('envelope')}
                >
                  <SoundEnginePanel
                    key={`envelope-${activeTrack.id}`}
                    track={activeTrack}
                    accentVar={color.cssVar}
                    themeKey={themeKey}
                    section="envelope"
                    onBrowse={() => setSoundDialogOpen(true)}
                  />
                </RackSlot>
              </>
            )}

            <RackSlot
              title="Effects"
              summary={effectsSummary}
              open={openSlots.effects}
              onToggle={() => toggleSlot('effects')}
            >
              <RackEffectsPanel
                key={`fx-${activeTrack.id}`}
                trackId={activeTrack.id}
                effects={activeTrack.effects ?? []}
                accentVar={color.cssVar}
                themeKey={themeKey}
              />
            </RackSlot>

            <div className="flex flex-col gap-2 border-t border-studio-border p-3">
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

              <Button
                size="sm"
                variant="outline"
                className="w-full gap-1.5 border-studio-border bg-studio-bg text-xs text-studio-fg hover:bg-studio-elevated"
                onClick={handleExportMidi}
                title={`Export ${activeTrack.name} MIDI stem`}
              >
                <FileMusic className="size-3.5 text-track-drums" />
                Export MIDI Stem (.mid)
              </Button>

              <Button
                size="sm"
                disabled={renderingWav}
                className="w-full gap-1.5 border border-studio-border bg-studio-bg text-xs text-studio-fg hover:bg-studio-elevated"
                onClick={handleExportWav}
                title={`Export ${activeTrack.name} WAV stem`}
              >
                <Download className="size-3.5 text-primary" />
                {renderingWav ? 'Rendering 48kHz WAV...' : 'Export Audio Stem (.wav)'}
              </Button>
              {exportError && (
                <p role="alert" className="text-[10px] leading-relaxed text-destructive">
                  {exportError}
                </p>
              )}
              {sampleLoadWarning && (
                <p role="status" className="text-[10px] leading-relaxed text-amber-400">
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
