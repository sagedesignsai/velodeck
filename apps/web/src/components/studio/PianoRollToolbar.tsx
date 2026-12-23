'use client';

import { useEffect, useRef, useState } from 'react';
import {
  BoxSelect,
  Circle,
  Eraser,
  LayoutGrid,
  Lock,
  Pencil,
  Plus,
  Settings,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { getScaleLabel } from '@velodeck/shared';
import type { StageEditorTool } from '@velodeck/studio-stage';
import { Button } from '@velodeck/ui/components/button';
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@velodeck/ui/components/popover';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@velodeck/ui/components/select';
import { Switch } from '@velodeck/ui/components/switch';
import { cn } from '@velodeck/ui/lib/utils';
import { STUDIO_MUSICAL_KEYS, STUDIO_SCALE_OPTIONS } from '@/lib/session-options';
import { resolveTrackScale } from '@/lib/studio-scale';
import { useStudioStore } from '@/stores/use-studio-store';

interface PianoRollToolbarProps {
  activeTrackId: string;
  tool: StageEditorTool;
  onToolChange: (tool: StageEditorTool) => void;
  lassoBars: [number, number] | null;
  onAskAiEditBars: (trackId: string, barStart: number, barEnd: number) => void;
  foldScale: boolean;
  onFoldScaleChange: (folded: boolean) => void;
  supportsFold?: boolean;
}

export function PianoRollToolbar({
  activeTrackId,
  tool,
  onToolChange,
  lassoBars,
  onAskAiEditBars,
  foldScale,
  onFoldScaleChange,
  supportsFold = true,
}: PianoRollToolbarProps) {
  const tracks = useStudioStore((s) => s.tracks);
  const musicalKey = useStudioStore((s) => s.musicalKey);
  const scale = useStudioStore((s) => s.scale);
  const isScaleLocked = useStudioStore((s) => s.isScaleLocked);
  const isInKeyMode = useStudioStore((s) => s.isInKeyMode);
  const isRecording = useStudioStore((s) => s.isRecording);
  const captureQuantize = useStudioStore((s) => s.captureQuantize);
  const captureNotes = useStudioStore((s) => s.captureNotes);
  const activeLiveNotes = useStudioStore((s) => s.activeLiveNotes);
  const setScaleLocked = useStudioStore((s) => s.setScaleLocked);
  const setInKeyMode = useStudioStore((s) => s.setInKeyMode);
  const setCaptureQuantize = useStudioStore((s) => s.setCaptureQuantize);
  const clearCaptureNotes = useStudioStore((s) => s.clearCaptureNotes);
  const commitCapturedNotes = useStudioStore((s) => s.commitCapturedNotes);
  const setTrackScaleOverride = useStudioStore((s) => s.setTrackScaleOverride);
  const snapActiveTrackNotesToScale = useStudioStore(
    (s) => s.snapActiveTrackNotesToScale,
  );

  const [snapNotice, setSnapNotice] = useState<string | null>(null);
  const noticeTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (noticeTimeoutRef.current != null) {
        window.clearTimeout(noticeTimeoutRef.current);
      }
    };
  }, []);

  const activeTrack = tracks.find((track) => track.id === activeTrackId);
  const resolved = resolveTrackScale(activeTrack, musicalKey, scale);
  const scaleLabel = getScaleLabel(resolved.scale);
  const pendingCaptureCount = captureNotes.filter((note) => !note.committed).length;

  function showSnapNotice(changed: number) {
    setSnapNotice(changed > 0 ? `Snapped ${changed} note${changed === 1 ? '' : 's'}` : 'Already in key');
    if (noticeTimeoutRef.current != null) {
      window.clearTimeout(noticeTimeoutRef.current);
    }
    noticeTimeoutRef.current = window.setTimeout(() => setSnapNotice(null), 1800);
  }

  function applyTrackScale(nextKey: string, nextScale: string) {
    if (nextKey === musicalKey && nextScale === scale) {
      setTrackScaleOverride(activeTrackId, null);
      return;
    }
    setTrackScaleOverride(activeTrackId, {
      musicalKey: nextKey,
      scale: nextScale,
    });
  }

  return (
    <div
      role="toolbar"
      aria-label="Piano roll tools"
      className="flex min-h-10 shrink-0 flex-nowrap items-center justify-between gap-2 overflow-x-auto border-b border-studio-border bg-studio-card px-2 py-1 sm:flex-wrap sm:overflow-visible sm:px-3"
    >
      <div className="flex min-w-max items-center gap-1.5 sm:min-w-0 sm:flex-wrap">
        {!isInKeyMode && (
          <>
            <Button
              size="xs"
              variant={tool === 'draw' ? 'secondary' : 'ghost'}
              aria-pressed={tool === 'draw'}
              title="Draw notes"
              onClick={() => onToolChange('draw')}
            >
              <Pencil className="size-3" />
              <span className="hidden sm:inline">Draw</span>
            </Button>
            <Button
              size="xs"
              variant={tool === 'erase' ? 'secondary' : 'ghost'}
              aria-pressed={tool === 'erase'}
              title="Erase notes"
              onClick={() => onToolChange('erase')}
            >
              <Eraser className="size-3" />
              <span className="hidden sm:inline">Erase</span>
            </Button>
            <Button
              size="xs"
              variant={tool === 'lasso' ? 'secondary' : 'ghost'}
              className={cn(tool === 'lasso' && 'text-primary')}
              aria-pressed={tool === 'lasso'}
              title="Select bars for AI edits"
              onClick={() => onToolChange('lasso')}
            >
              <BoxSelect className="size-3" />
              <span className="hidden md:inline">Select Bars</span>
            </Button>
          </>
        )}

        <Button
          size="xs"
          variant={isScaleLocked ? 'secondary' : 'ghost'}
          className={cn(isScaleLocked && 'text-primary')}
          aria-pressed={isScaleLocked}
          title="Toggle scale lock without changing the selected key or scale"
          onClick={() => setScaleLocked(!isScaleLocked)}
        >
          <Lock className="size-3" />
          <span>Scale Lock</span>
          <span className="hidden font-mono text-[10px] opacity-80 sm:inline">
            {resolved.musicalKey} {scaleLabel}
          </span>
        </Button>

        <Button
          size="xs"
          variant="ghost"
          title="Snap existing notes in the active clip to this scale"
          onClick={() => showSnapNotice(snapActiveTrackNotesToScale())}
        >
          <Wand2 className="size-3" />
          <span className="hidden 2xl:inline">Snap Notes</span>
        </Button>

        <Popover>
          <PopoverTrigger
            render={
              <Button
                size="xs"
                variant="ghost"
                title="Piano roll and track scale settings"
                aria-label="Piano roll settings"
              >
                <Settings className="size-3" />
                <span className="hidden 2xl:inline">Settings</span>
              </Button>
            }
          />
          <PopoverContent
            align="start"
            className="w-80 border border-studio-border bg-studio-card p-3 text-studio-fg"
          >
            <PopoverHeader>
              <PopoverTitle className="text-sm font-semibold text-studio-fg">
                Scale settings
              </PopoverTitle>
              <p className="text-[11px] text-studio-muted">
                Override the key and scale for this instrument while the rest of
                the session stays in {musicalKey} {getScaleLabel(scale)}.
              </p>
            </PopoverHeader>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
                  Key
                </span>
                <Select
                  value={resolved.musicalKey}
                  onValueChange={(value) => {
                    if (value) applyTrackScale(value, resolved.scale);
                  }}
                >
                  <SelectTrigger
                    aria-label="Track key"
                    className="h-8 w-full border-studio-border bg-studio-bg text-xs"
                  >
                    <SelectValue>{resolved.musicalKey}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {STUDIO_MUSICAL_KEYS.map((key) => (
                        <SelectItem key={key} value={key} className="text-xs">
                          {key}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
                  Scale
                </span>
                <Select
                  value={resolved.scale}
                  onValueChange={(value) => {
                    if (value) applyTrackScale(resolved.musicalKey, value);
                  }}
                >
                  <SelectTrigger
                    aria-label="Track scale"
                    className="h-8 w-full border-studio-border bg-studio-bg text-xs"
                  >
                    <SelectValue>{scaleLabel}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {STUDIO_SCALE_OPTIONS.map((option) => (
                        <SelectItem
                          key={option.value}
                          value={option.value}
                          className="text-xs"
                        >
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-studio-muted">
                {resolved.isOverride
                  ? 'Using a track-specific scale override.'
                  : 'Using the session key and scale.'}
              </span>
              {resolved.isOverride && (
                <Button
                  size="xs"
                  variant="outline"
                  className="h-6 border-studio-border px-2 text-[10px]"
                  onClick={() => setTrackScaleOverride(activeTrackId, null)}
                >
                  Use session
                </Button>
              )}
            </div>

            <div className="h-px bg-studio-border" />

            {supportsFold && (
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="block text-xs font-medium text-studio-fg">
                    Fold non-scale rows
                  </span>
                  <span className="text-[11px] text-studio-muted">
                    Collapse the piano roll to scale degrees only when Scale Lock is
                    on.
                  </span>
                </div>
                <Switch
                  checked={foldScale}
                  onCheckedChange={(checked) => onFoldScaleChange(Boolean(checked))}
                  aria-label="Fold non-scale rows"
                />
              </div>
            )}

            <Button
              size="xs"
              variant="outline"
              className="h-7 justify-center border-studio-border text-[11px]"
              onClick={() => showSnapNotice(snapActiveTrackNotesToScale())}
            >
              <Wand2 className="size-3" />
              Snap notes in active clip to scale
            </Button>
            {snapNotice && (
              <span role="status" className="text-[10px] text-primary">
                {snapNotice}
              </span>
            )}
          </PopoverContent>
        </Popover>

        <Button
          size="xs"
          variant={isInKeyMode ? 'secondary' : 'ghost'}
          className={cn(isInKeyMode && 'text-primary')}
          aria-pressed={isInKeyMode}
          title="Replace the piano roll with the dynamic In-Key pad grid"
          onClick={() => {
            if (!isInKeyMode) onToolChange('draw');
            setInKeyMode(!isInKeyMode);
          }}
        >
          <LayoutGrid className="size-3" />
          <span>
            In-Key<span className="hidden sm:inline"> Mode</span>
          </span>
        </Button>

        {isInKeyMode && (
          <div className="flex min-w-0 flex-wrap items-center gap-1 border-l border-studio-border pl-2">
            <label className="flex cursor-pointer items-center gap-1 text-[10px] text-studio-muted">
              <Switch
                size="sm"
                checked={captureQuantize}
                onCheckedChange={(checked) =>
                  setCaptureQuantize(Boolean(checked))
                }
                aria-label="Quantize captured note starts to 1/16"
              />
              <span>1/16</span>
            </label>
            {isRecording && (
              <span className="flex items-center gap-1 rounded-full border border-destructive/40 bg-destructive/10 px-1.5 py-0.5 text-[9px] font-semibold text-destructive">
                <Circle className="size-2 fill-current" />
                Armed
              </span>
            )}
            <span
              className="hidden max-w-24 truncate text-[9px] text-studio-muted md:inline"
              title={`Capture target: ${activeTrack?.name ?? 'active track'}`}
            >
              {activeTrack?.name ?? 'Active track'}
            </span>
            <Button
              size="xs"
              variant="ghost"
              className="h-6 px-1.5 text-[10px]"
              onClick={clearCaptureNotes}
              disabled={captureNotes.length === 0 && activeLiveNotes.length === 0}
              title="Clear captured notes"
            >
              <Trash2 className="size-3" />
              <span className="hidden xl:inline">Clear</span>
            </Button>
            <Button
              size="xs"
              className="h-6 px-1.5 text-[10px]"
              onClick={() => commitCapturedNotes()}
              disabled={pendingCaptureCount === 0}
              title="Add captured notes to the active clip"
            >
              <Plus className="size-3" />
              Add{pendingCaptureCount > 0 ? ` (${pendingCaptureCount})` : ''}
            </Button>
          </div>
        )}
      </div>

      {lassoBars && !isInKeyMode ? (
        <Button
          size="xs"
          className="shrink-0 font-semibold"
          onClick={() => onAskAiEditBars(activeTrackId, lassoBars[0], lassoBars[1])}
        >
          <Sparkles className="size-3" />
          Ask AI to Edit Bars {lassoBars[0]}–{lassoBars[1]}
        </Button>
      ) : snapNotice ? (
        <span
          role="status"
          className="hidden shrink-0 text-[10px] text-primary sm:inline"
        >
          {snapNotice}
        </span>
      ) : (
        <span className="hidden shrink-0 text-[10px] text-studio-muted 2xl:block">
          {isInKeyMode
            ? `Target: ${activeTrack?.name ?? 'active track'} · Play with mouse, touch, QWERTY, or MIDI`
            : 'Drag to move · edge to resize · arrows edit selected'}
        </span>
      )}
    </div>
  );
}
