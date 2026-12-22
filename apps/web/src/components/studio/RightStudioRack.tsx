'use client';

import { useState } from 'react';
import { useTheme } from 'next-themes';
import { ChevronRight, Download, Sparkles, Sliders, ListChecks, FileMusic } from 'lucide-react';
import { IconMusic } from '@tabler/icons-react';
import {
  expandArrangementNotes,
  encodeMidiFromNotes,
  encodeWavFromAudioBuffer,
  renderTrackOffline,
} from '@velodeck/audio-engine';
import { resolveTrackSound } from '@velodeck/shared';
import { getAuthHeaders } from '@/lib/auth-client';
import {
  formatMissingSamplesError,
  preloadTrackSamples,
} from '@/lib/sampler-samples';
import { Badge } from '@velodeck/ui/components/badge';
import { Button } from '@velodeck/ui/components/button';
import { Checkbox } from '@velodeck/ui/components/checkbox';
import { ScrollArea } from '@velodeck/ui/components/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@velodeck/ui/components/tabs';
import { cn } from '@velodeck/ui/lib/utils';
import { useStudioStore } from '@/stores/use-studio-store';
import { SoundCatalogDialog } from './SoundCatalogDialog';
import { RackEffectsPanel } from './rack/RackEffectsPanel';
import { RackTweaksPanel } from './rack/RackTweaksPanel';
import { SoundEnginePanel } from './rack/SoundEnginePanel';
import { TRACK_COLOR_MAP } from './track-colors';

interface RightStudioRackProps {
  onAskAiAboutSound: (trackName: string) => void;
  onRequestExportUpgrade: () => void;
  isGuest?: boolean;
}

const SOUND_SECTIONS = [
  { id: 'engine', label: 'Engine' },
  { id: 'fx', label: 'FX' },
  { id: 'tweaks', label: 'Tweaks' },
] as const;

type SoundSection = (typeof SOUND_SECTIONS)[number]['id'];

export function RightStudioRack({
  onAskAiAboutSound,
  onRequestExportUpgrade,
  isGuest = true,
}: RightStudioRackProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [renderingWav, setRenderingWav] = useState(false);
  const [soundDialogOpen, setSoundDialogOpen] = useState(false);
  const [soundSection, setSoundSection] = useState<SoundSection>('engine');
  const { resolvedTheme } = useTheme();
  const themeKey = resolvedTheme ?? 'dark';

  const tracks = useStudioStore((s) => s.tracks);
  const projectId = useStudioStore((s) => s.projectId);
  const isSandbox = useStudioStore((s) => s.isSandbox);
  const selectedTrackId = useStudioStore((s) => s.selectedTrackId);
  const bpm = useStudioStore((s) => s.bpm);
  const loopBars = useStudioStore((s) => s.loopBars);
  const guideSteps = useStudioStore((s) => s.guideSteps);
  const targetDaw = useStudioStore((s) => s.targetDaw);
  const toggleGuideStep = useStudioStore((s) => s.toggleGuideStep);
  const sampleLoadWarning = useStudioStore((s) => s.sampleLoadWarning);

  const activeTrack = tracks.find((t) => t.id === selectedTrackId) ?? tracks[0];
  const color = activeTrack ? TRACK_COLOR_MAP[activeTrack.role] : TRACK_COLOR_MAP.drums;
  const macros = activeTrack?.synthPatch?.macros ??
    activeTrack?.drumKit?.macros ??
    activeTrack?.samplerPatch?.macros ?? {
      cutoff: 0.65,
      punch: 0.5,
      decay: 0.5,
      drive: 0.2,
      space: 0.25,
    };
  const soundIdentity = activeTrack ? resolveTrackSound(activeTrack) : null;
  const [exportError, setExportError] = useState<string | null>(null);

  function handleExportMidi() {
    if (!activeTrack) return;
    if (isGuest) {
      onRequestExportUpgrade();
      return;
    }
    const channel = activeTrack.role === 'drums' && targetDaw !== 'fl_desktop' ? 9 : 0;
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

  async function handleToggleStep(stepId: string, nextCompleted: boolean) {
    toggleGuideStep(stepId);
    if (!isSandbox && !isGuest) {
      await fetch(`/api/projects/${projectId}/guide`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ stepId, completed: nextCompleted }),
      });
    }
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

  if (collapsed) {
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
      className="flex w-[310px] shrink-0 flex-col border-l border-studio-border bg-studio-card"
    >
      <div className="flex h-9 items-center justify-between gap-2 border-b border-studio-border px-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
            Studio Rack
          </span>
          {activeTrack && (
            <>
              <span aria-hidden="true" className="h-3 w-px bg-studio-border" />
              <span className="truncate text-[11px] font-medium text-studio-fg">
                {activeTrack.name}
              </span>
            </>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          onClick={() => setCollapsed(true)}
          aria-label="Collapse rack"
          title="Collapse rack"
        >
          <ChevronRight className="size-4" />
        </Button>
      </div>

      <Tabs defaultValue="sound" className="flex flex-1 flex-col overflow-hidden">
        <div className="border-b border-studio-border px-3 py-2">
          <TabsList className="grid w-full grid-cols-2 bg-studio-bg">
            <TabsTrigger value="sound" className="gap-1.5 text-xs">
              <Sliders className="size-3.5" />
              Sound &amp; FX
            </TabsTrigger>
            <TabsTrigger value="guide" className="gap-1.5 text-xs">
              <ListChecks className="size-3.5" />
              DAW Guide
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="sound" className="flex-1 overflow-y-auto p-3">
          {activeTrack && (
            <div className="flex flex-col gap-3">
                <div className="rounded-md border border-studio-border bg-studio-elevated p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-studio-fg">
                    {soundIdentity?.presetName ?? activeTrack.name}
                  </span>
                  <Badge variant="outline" className={color.badgeClass}>
                    {soundIdentity?.engineName ?? activeTrack.role}
                  </Badge>
                </div>
                {soundIdentity && (
                  <p className="mt-1 text-[10px] text-studio-muted">
                    {soundIdentity.isCustom ? 'Custom sound' : 'Curated preset'} ·{' '}
                    {soundIdentity.presetId}
                  </p>
                )}

                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3 w-full justify-start gap-2 border-studio-border bg-studio-bg text-xs text-studio-fg hover:bg-studio-card"
                  onClick={() => setSoundDialogOpen(true)}
                >
                  <IconMusic className="size-3.5 text-primary" aria-hidden="true" />
                  Browse sounds
                </Button>
              </div>

              <div className="flex flex-col gap-2">
                <div
                  role="tablist"
                  aria-label="Sound and FX sections"
                  className="grid grid-cols-3 gap-1 rounded-md border border-studio-border bg-studio-bg p-1"
                >
                  {SOUND_SECTIONS.map((section) => {
                    const active = soundSection === section.id;
                    return (
                      <button
                        key={section.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setSoundSection(section.id)}
                        className={cn(
                          'rounded px-2 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                          active
                            ? 'bg-studio-elevated text-studio-fg'
                            : 'text-studio-muted hover:text-studio-fg',
                        )}
                      >
                        {section.label}
                      </button>
                    );
                  })}
                </div>

                {soundSection === 'engine' && (
                  <>
                    <RackTweaksPanel
                      key={`quick-macros-${activeTrack.id}`}
                      trackId={activeTrack.id}
                      macros={macros}
                      accentVar={color.cssVar}
                      themeKey={themeKey}
                      engineId={soundIdentity?.engineId}
                    />
                    <SoundEnginePanel
                      key={`engine-${activeTrack.id}`}
                      track={activeTrack}
                      accentVar={color.cssVar}
                      themeKey={themeKey}
                      onBrowse={() => setSoundDialogOpen(true)}
                    />
                  </>
                )}
                {soundSection === 'fx' && (
                  <RackEffectsPanel
                    key={`fx-${activeTrack.id}`}
                    trackId={activeTrack.id}
                    effects={activeTrack.effects ?? []}
                    accentVar={color.cssVar}
                    themeKey={themeKey}
                  />
                )}
                {soundSection === 'tweaks' && (
                  <RackTweaksPanel
                    key={`tweaks-${activeTrack.id}`}
                    trackId={activeTrack.id}
                    macros={macros}
                    accentVar={color.cssVar}
                    themeKey={themeKey}
                    engineId={soundIdentity?.engineId}
                  />
                )}
              </div>

              <div className="flex flex-col gap-2">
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
                  className="w-full gap-1.5 bg-studio-bg text-xs text-studio-fg hover:bg-studio-elevated border border-studio-border"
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
            </div>
          )}
        </TabsContent>

        <TabsContent value="guide" className="flex-1 overflow-hidden">
          <ScrollArea className="h-full p-3">
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between text-[11px] text-studio-muted">
                <span>Target: {targetDaw.replace('_', ' ').toUpperCase()}</span>
                <span>
                  {guideSteps.filter((s) => s.completed).length}/{guideSteps.length} done
                </span>
              </div>

              {guideSteps.map((step) => {
                const c = TRACK_COLOR_MAP[step.trackRole];
                return (
                  <div
                    key={step.id}
                    className="flex flex-col gap-1.5 rounded-md border border-studio-border bg-studio-elevated p-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Checkbox
                          checked={step.completed}
                          onCheckedChange={() =>
                            void handleToggleStep(step.id, !step.completed)
                          }
                        />
                        <span className="text-xs font-semibold text-studio-fg">
                          {step.stockPlugin}
                        </span>
                      </div>
                      <Badge variant="outline" className={c.badgeClass}>
                        {step.trackRole}
                      </Badge>
                    </div>
                    <p className="text-[11px] font-mono text-studio-muted">
                      {step.presetPath}
                    </p>
                    <p className="text-xs text-studio-fg/90">{step.placementInstruction}</p>
                    <p className="text-[11px] text-primary">Tip: {step.mixTip}</p>
                  </div>
                );
              })}
            </div>
          </ScrollArea>
        </TabsContent>
      </Tabs>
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
