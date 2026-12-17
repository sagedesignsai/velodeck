'use client';

import { useState } from 'react';
import { ChevronRight, Download, Sparkles, Sliders, ListChecks } from 'lucide-react';
import { encodeWavFromAudioBuffer, renderTrackOffline } from '@velodeck/audio-engine';
import { Badge } from '@velodeck/ui/components/badge';
import { Button } from '@velodeck/ui/components/button';
import { Checkbox } from '@velodeck/ui/components/checkbox';
import { ScrollArea } from '@velodeck/ui/components/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@velodeck/ui/components/tabs';
import { useStudioStore } from '@/stores/use-studio-store';
import { MacroKnob } from './MacroKnob';
import { TRACK_COLOR_MAP } from './track-colors';

interface RightStudioRackProps {
  onAskAiAboutSound: (trackName: string) => void;
  onRequestExportUpgrade: () => void;
  isGuest?: boolean;
}

export function RightStudioRack({
  onAskAiAboutSound,
  onRequestExportUpgrade,
  isGuest = true,
}: RightStudioRackProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [renderingWav, setRenderingWav] = useState(false);

  const tracks = useStudioStore((s) => s.tracks);
  const selectedTrackId = useStudioStore((s) => s.selectedTrackId);
  const bpm = useStudioStore((s) => s.bpm);
  const guideSteps = useStudioStore((s) => s.guideSteps);
  const targetDaw = useStudioStore((s) => s.targetDaw);
  const updateTrackMacros = useStudioStore((s) => s.updateTrackMacros);
  const toggleGuideStep = useStudioStore((s) => s.toggleGuideStep);

  const activeTrack = tracks.find((t) => t.id === selectedTrackId) ?? tracks[0];
  const color = activeTrack ? TRACK_COLOR_MAP[activeTrack.role] : TRACK_COLOR_MAP.drums;
  const macros = activeTrack?.synthPatch?.macros ?? activeTrack?.drumKit?.macros ?? {
    cutoff: 0.65,
    punch: 0.5,
    decay: 0.5,
    drive: 0.2,
    space: 0.25,
  };

  async function handleExportWav() {
    if (!activeTrack) return;
    if (isGuest) {
      onRequestExportUpgrade();
      return;
    }
    setRenderingWav(true);
    try {
      const buffer = await renderTrackOffline(activeTrack, bpm, activeTrack.bars);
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
          aria-label="Expand Rack"
        >
          <ChevronRight className="size-4 rotate-180" />
        </Button>
      </div>
    );
  }

  return (
    <aside className="flex w-[310px] shrink-0 flex-col border-l border-studio-border bg-studio-card">
      <div className="flex h-9 items-center justify-between border-b border-studio-border px-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-studio-muted">
          Studio Rack
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          onClick={() => setCollapsed(true)}
          aria-label="Collapse Rack"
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
            <div className="flex flex-col gap-4">
              <div className="rounded-lg border border-studio-border bg-studio-elevated p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-studio-fg">
                    {activeTrack.synthPatch?.patchName ??
                      activeTrack.drumKit?.kitName ??
                      activeTrack.name}
                  </span>
                  <Badge variant="outline" className={color.badgeClass}>
                    {activeTrack.role}
                  </Badge>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-y-4 gap-x-2">
                  <MacroKnob
                    label="Cutoff"
                    value={macros.cutoff}
                    color={color.hex}
                    onChange={(cutoff) => updateTrackMacros(activeTrack.id, { cutoff })}
                  />
                  <MacroKnob
                    label="Punch"
                    value={macros.punch}
                    color={color.hex}
                    onChange={(punch) => updateTrackMacros(activeTrack.id, { punch })}
                  />
                  <MacroKnob
                    label="Decay"
                    value={macros.decay}
                    color={color.hex}
                    onChange={(decay) => updateTrackMacros(activeTrack.id, { decay })}
                  />
                  <MacroKnob
                    label="Drive"
                    value={macros.drive}
                    color={color.hex}
                    onChange={(drive) => updateTrackMacros(activeTrack.id, { drive })}
                  />
                  <MacroKnob
                    label="Space"
                    value={macros.space}
                    color={color.hex}
                    onChange={(space) => updateTrackMacros(activeTrack.id, { space })}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full gap-1.5 border-studio-border bg-studio-elevated text-xs"
                  onClick={() => onAskAiAboutSound(activeTrack.name)}
                >
                  <Sparkles className="size-3.5 text-[#EC4899]" />
                  Describe Sound Change
                </Button>

                <Button
                  size="sm"
                  disabled={renderingWav}
                  className="w-full gap-1.5 bg-studio-bg text-xs text-studio-fg hover:bg-studio-elevated border border-studio-border"
                  onClick={handleExportWav}
                >
                  <Download className="size-3.5 text-[#22C55E]" />
                  {renderingWav ? 'Rendering 48kHz WAV...' : 'Export Audio Stem (.wav)'}
                </Button>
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
                    className="flex flex-col gap-1.5 rounded-lg border border-studio-border bg-studio-elevated p-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Checkbox
                          checked={step.completed}
                          onCheckedChange={() => toggleGuideStep(step.id)}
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
                    <p className="text-[11px] text-[#22C55E]">Tip: {step.mixTip}</p>
                  </div>
                );
              })}
            </div>
          </ScrollArea>
        </TabsContent>
      </Tabs>
    </aside>
  );
}
