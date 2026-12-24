'use client';

import { useState } from 'react';
import {
  Copy,
  Drum,
  MoreHorizontal,
  Music,
  Piano,
  Plus,
  SlidersHorizontal,
  Trash2,
  Waves,
  X,
} from 'lucide-react';
import {
  getSoundEngine,
  isSoundCompatibleWithRole,
  resolveTrackSound,
  type TrackRole,
} from '@velodeck/shared';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@velodeck/ui/components/context-menu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@velodeck/ui/components/dropdown-menu';
import { Slider } from '@velodeck/ui/components/slider';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@velodeck/ui/components/popover';
import { cn } from '@velodeck/ui/lib/utils';
import { useStudioStore } from '@/stores/use-studio-store';
import {
  ARRANGE_RULER_HEIGHT,
  ARRANGE_TRACK_ROW_HEIGHT,
  getEffectDefinition,
  TRACK_COLOR_MAP,
} from '@velodeck/studio-stage';
import { endSoundDrag, getDraggedSound } from './sound-drag';

const ADDABLE_TRACK_ROLES: TrackRole[] = ['drums', 'bass', 'chords', 'melody'];

function TrackRoleIcon({ role }: { role: TrackRole }) {
  switch (role) {
    case 'drums':
      return <Drum className="size-3.5" />;
    case 'bass':
      return <Waves className="size-3.5" />;
    case 'chords':
      return <Piano className="size-3.5" />;
    default:
      return <Music className="size-3.5" />;
  }
}

export function TrackMixerRail({
  className,
  touch = false,
  onClose,
}: {
  className?: string;
  touch?: boolean;
  onClose?: () => void;
} = {}) {
  const tracks = useStudioStore((s) => s.tracks);
  const selectedTrackId = useStudioStore((s) => s.selectedTrackId);
  const addTrack = useStudioStore((s) => s.addTrack);
  const duplicateTrack = useStudioStore((s) => s.duplicateTrack);
  const deleteTrack = useStudioStore((s) => s.deleteTrack);
  const duplicateClip = useStudioStore((s) => s.duplicateClip);
  const deleteClip = useStudioStore((s) => s.deleteClip);
  const addArrangementClip = useStudioStore((s) => s.addArrangementClip);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const selectTrack = useStudioStore((s) => s.selectTrack);
  const toggleMute = useStudioStore((s) => s.toggleMute);
  const toggleSolo = useStudioStore((s) => s.toggleSolo);
  const setTrackVolume = useStudioStore((s) => s.setTrackVolume);
  const setTrackSend = useStudioStore((s) => s.setTrackSend);
  const sendBuses = useStudioStore((s) => s.sendBuses);
  const updateSendBus = useStudioStore((s) => s.updateSendBus);
  const applySoundPreset = useStudioStore((s) => s.applySoundPreset);
  const beginEditHistory = useStudioStore((s) => s.beginEditHistory);
  const endEditHistory = useStudioStore((s) => s.endEditHistory);
  const [dragOverTrackId, setDragOverTrackId] = useState<string | null>(null);
  const selectedTrack = tracks.find((track) => track.id === selectedTrackId);
  const selectedTrackName = selectedTrack?.name ?? 'selected track';
  const selectedClip = selectedTrack?.arrangementClips?.find(
    (clip) => clip.id === selectedClipId,
  );

  return (
    <aside
      aria-label="Track mixer"
      data-touch-sheet={touch ? 'true' : undefined}
      className={cn(
        'flex w-[188px] shrink-0 flex-col border-r border-studio-border bg-studio-card select-none sm:w-[210px]',
        className,
      )}
    >
      <div
        className={cn(
          'flex shrink-0 items-center justify-between border-b border-studio-border text-[10px] font-semibold uppercase tracking-[0.12em] text-studio-muted',
          touch ? 'h-12 gap-2 px-3' : 'gap-2 px-2.5',
        )}
        style={touch ? undefined : { height: ARRANGE_RULER_HEIGHT }}
      >
        <span>Tracks</span>
        <div className="flex items-center gap-1.5">
          <span className="font-mono tracking-normal">
            {String(tracks.length).padStart(2, '0')} · M / S
          </span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close track mixer"
              title="Close track mixer"
              className="grid size-11 place-items-center rounded-md border border-studio-border bg-studio-bg text-studio-muted transition-colors hover:text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col divide-y divide-studio-border overflow-y-auto">
        {tracks.map((track, index) => {
          const color = TRACK_COLOR_MAP[track.role];
          const isSelected = track.id === selectedTrackId;
          const sound = resolveTrackSound(track);
          const engine = getSoundEngine(sound.engineId);
          const effects = track.effects ?? [];
          const effectCount = effects.length;
          const enabledEffectCount = effects.filter((effect) => effect.enabled).length;
          const sendA = track.sends?.a ?? 0;
          const sendB = track.sends?.b ?? 0;

          return (
            <ContextMenu key={track.id}>
              <ContextMenuTrigger
                render={
                  <div
                    onClick={() => selectTrack(track.id)}
                    onDragOver={(event) => {
                      const sound = getDraggedSound();
                      if (!sound || !isSoundCompatibleWithRole(track.role, sound)) return;
                      event.preventDefault();
                      event.dataTransfer.dropEffect = 'copy';
                      if (dragOverTrackId !== track.id) setDragOverTrackId(track.id);
                    }}
                    onDragLeave={(event) => {
                      if (
                        event.relatedTarget instanceof Node &&
                        event.currentTarget.contains(event.relatedTarget)
                      ) {
                        return;
                      }
                      if (dragOverTrackId === track.id) setDragOverTrackId(null);
                    }}
                    onDrop={(event) => {
                      const sound = getDraggedSound();
                      endSoundDrag();
                      setDragOverTrackId(null);
                      if (!sound || !isSoundCompatibleWithRole(track.role, sound)) {
                        return;
                      }
                      event.preventDefault();
                      selectTrack(track.id);
                      applySoundPreset(track.id, sound);
                    }}
                    className={cn(
                      'relative flex shrink-0 cursor-pointer flex-col justify-between transition-colors',
                      touch ? 'min-h-[88px] px-2.5 py-2' : 'px-2.5 py-1.5',
                      isSelected ? 'bg-studio-elevated' : 'hover:bg-studio-elevated/50',
                      dragOverTrackId === track.id &&
                        'bg-primary/10 ring-1 ring-inset ring-primary/70',
                    )}
                    style={touch ? undefined : { height: ARRANGE_TRACK_ROW_HEIGHT }}
                  />
                }
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 left-0 w-1"
                  style={{ backgroundColor: `var(${color.cssVar})` }}
                />

                <div className="flex items-center justify-between gap-1.5 pl-1">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      selectTrack(track.id);
                    }}
                    aria-pressed={isSelected}
                    className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
                  >
                    <span className="font-mono text-[9px] tabular-nums text-studio-muted/70">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className={color.textClass}>
                      <TrackRoleIcon role={track.role} />
                    </span>
                    <span className="truncate text-xs font-medium text-studio-fg">
                      {track.name}
                    </span>
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        aria-label={`Actions for ${track.name}`}
                        className={cn(
                          'grid shrink-0 place-items-center rounded-md text-studio-muted hover:bg-studio-bg hover:text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                          touch ? 'size-9' : 'size-6',
                        )}
                        onClick={(event) => event.stopPropagation()}
                      >
                        <MoreHorizontal className="size-3.5" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        side="right"
                        align="start"
                        className="w-40 border border-studio-border bg-studio-card p-1 text-studio-fg shadow-xl"
                      >
                        <DropdownMenuItem onClick={() => toggleMute(track.id)}>
                          {track.muted ? 'Unmute track' : 'Mute track'}
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => toggleSolo(track.id)}>
                          {track.solo ? 'Unsolo track' : 'Solo track'}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator className="my-1 bg-studio-border" />
                        <DropdownMenuItem onClick={() => duplicateTrack(track.id)}>
                          <Copy className="size-3.5" />
                          Duplicate track
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={tracks.length <= 1}
                          onClick={() => deleteTrack(track.id)}
                          className="text-destructive focus:text-destructive"
                        >
                          <Trash2 className="size-3.5" />
                          Delete track
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                    <button
                      type="button"
                      aria-label={`Mute ${track.name}`}
                      aria-pressed={track.muted}
                      title={track.muted ? `Unmute ${track.name}` : `Mute ${track.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleMute(track.id);
                      }}
                      className={cn(
                        'rounded-md font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                        touch
                          ? 'min-h-9 min-w-9 px-2 text-[11px]'
                          : 'px-1.5 py-0.5 text-[10px]',
                        track.muted
                          ? 'bg-muted text-muted-foreground'
                          : 'bg-studio-bg text-studio-muted hover:text-studio-fg',
                      )}
                    >
                      M
                    </button>
                    <button
                      type="button"
                      aria-label={`Solo ${track.name}`}
                      aria-pressed={track.solo}
                      title={track.solo ? `Unsolo ${track.name}` : `Solo ${track.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSolo(track.id);
                      }}
                      className={cn(
                        'rounded-md font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                        touch
                          ? 'min-h-9 min-w-9 px-2 text-[11px]'
                          : 'px-1.5 py-0.5 text-[10px]',
                        track.solo
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-studio-bg text-studio-muted hover:text-studio-fg',
                      )}
                    >
                      S
                    </button>
                  </div>
                </div>

                <div className="flex min-w-0 items-center gap-1 pl-1 text-[8px] leading-none">
                  <span
                    className={cn(
                      'shrink-0 rounded-sm border border-studio-border/70 bg-studio-bg/55 px-1 py-[1px] font-mono text-[7px] font-semibold uppercase tracking-[0.06em]',
                      engine?.accentClass ?? 'text-studio-muted',
                    )}
                    title={sound.engineName}
                  >
                    {engine?.shortName ?? sound.engineId}
                  </span>
                  <span
                    className="min-w-0 flex-1 truncate text-studio-muted"
                    title={`${sound.presetName}${sound.isCustom ? ' (Custom)' : ''}`}
                  >
                    {sound.presetName}
                  </span>
                  {(sendA > 0.001 || sendB > 0.001) && (
                    <span
                      className="flex shrink-0 items-center gap-0.5 font-mono text-[7px] text-studio-muted"
                      title={`Sends: A ${Math.round(sendA * 100)}% · B ${Math.round(sendB * 100)}%`}
                    >
                      {sendA > 0.001 && <span>A</span>}
                      {sendB > 0.001 && <span>B</span>}
                    </span>
                  )}
                  <span
                    className={cn(
                      'shrink-0 font-mono text-[7px] tabular-nums',
                      effectCount > 0 ? 'text-studio-fg/70' : 'text-studio-muted/55',
                    )}
                    title={`${enabledEffectCount} of ${effectCount} insert effects active`}
                  >
                    {effectCount > 0 ? `${enabledEffectCount}/${effectCount} FX` : 'FX'}
                  </span>
                </div>

                <div
                  className="flex items-center gap-2 pl-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="min-w-0 flex-1">
                    <Slider
                      value={[Math.round(track.volume * 100)]}
                      max={100}
                      step={1}
                      onPointerDown={beginEditHistory}
                      onPointerUp={endEditHistory}
                      onPointerCancel={endEditHistory}
                      onValueChange={(vals) => {
                        const v = Array.isArray(vals) ? vals[0] : vals;
                        if (typeof v === 'number') setTrackVolume(track.id, v / 100);
                      }}
                      aria-label={`${track.name} volume`}
                    />
                  </div>
                  <span className="w-7 shrink-0 text-right font-mono text-[10px] tabular-nums text-studio-muted">
                    {Math.round(track.volume * 100)}
                  </span>
                  <Popover>
                    <PopoverTrigger
                      aria-label={`Returns and sends for ${track.name}`}
                      title="Returns & sends"
                      className={cn(
                        'grid shrink-0 place-items-center rounded-md border border-studio-border bg-studio-bg transition-colors hover:text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                        touch ? 'size-9' : 'size-6',
                        sendA > 0.001 || sendB > 0.001
                          ? 'text-primary'
                          : 'text-studio-muted',
                      )}
                    >
                      <SlidersHorizontal className="size-3" aria-hidden="true" />
                    </PopoverTrigger>
                    <PopoverContent
                      side="right"
                      align="start"
                      sideOffset={8}
                      className="w-64 border border-studio-border bg-studio-card p-2.5 text-studio-fg shadow-xl"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2 border-b border-studio-border pb-2">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span
                            aria-hidden="true"
                            className="size-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: `var(${color.cssVar})` }}
                          />
                          <span className="truncate text-[11px] font-medium">
                            {track.name}
                          </span>
                        </span>
                        <span className="shrink-0 font-mono text-[8px] uppercase tracking-[0.08em] text-studio-muted">
                          Returns / Sends
                        </span>
                      </div>

                      <div className="mb-1 flex items-center justify-between text-[9px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
                        <span>Returns</span>
                        <span className="font-mono text-[8px] tracking-normal">A / B</span>
                      </div>
                      {(['a', 'b'] as const).map((busId) => {
                        const bus = sendBuses[busId];
                        const definition = getEffectDefinition(bus.effect.type);
                        return (
                          <div key={busId} className="mb-1 flex items-center gap-1.5 last:mb-0">
                            <span
                              className="w-3 shrink-0 font-mono text-[9px] font-bold"
                              style={{
                                color: bus.enabled ? 'var(--primary)' : 'var(--studio-muted)',
                              }}
                            >
                              {busId.toUpperCase()}
                            </span>
                            <span
                              className={cn(
                                'shrink-0 truncate text-[9px] text-studio-muted',
                                touch ? 'w-12' : 'w-11',
                              )}
                            >
                              {definition.name}
                            </span>
                            <div className="min-w-0 flex-1">
                              <Slider
                                value={[Math.round(bus.level * 100)]}
                                max={150}
                                step={1}
                                onPointerDown={beginEditHistory}
                                onPointerUp={endEditHistory}
                                onPointerCancel={endEditHistory}
                                onValueChange={(vals) => {
                                  const value = Array.isArray(vals) ? vals[0] : vals;
                                  if (typeof value === 'number') {
                                    updateSendBus(busId, { level: value / 100 });
                                  }
                                }}
                                aria-label={`${definition.name} return level`}
                              />
                            </div>
                            <span className="w-6 shrink-0 text-right font-mono text-[8px] tabular-nums text-studio-muted">
                              {Math.round(bus.level * 100)}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateSendBus(busId, { enabled: !bus.enabled })}
                              aria-pressed={bus.enabled}
                              aria-label={`${bus.enabled ? 'Bypass' : 'Enable'} ${definition.name} return`}
                              title={`${bus.enabled ? 'Bypass' : 'Enable'} ${definition.name} return`}
                              className={cn(
                                'shrink-0 rounded px-1 py-0.5 font-mono font-bold uppercase transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                                touch ? 'min-h-9 min-w-10 text-[8px]' : 'w-7 text-[7px]',
                                bus.enabled
                                  ? 'bg-primary/15 text-primary'
                                  : 'bg-studio-bg text-studio-muted hover:text-studio-fg',
                              )}
                            >
                              {bus.enabled ? 'On' : 'Off'}
                            </button>
                          </div>
                        );
                      })}

                      <div className="mt-2 border-t border-studio-border/70 pt-2">
                        <div className="mb-1 flex items-center justify-between gap-2 text-[9px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
                          <span>Sends</span>
                          <span className="min-w-0 truncate font-mono text-[8px] normal-case tracking-normal">
                            {track.name}
                          </span>
                        </div>
                        {(['a', 'b'] as const).map((busId) => {
                          const bus = sendBuses[busId];
                          const definition = getEffectDefinition(bus.effect.type);
                          const sendValue = track.sends?.[busId] ?? 0;
                          return (
                            <div key={busId} className="mb-1 flex items-center gap-1.5 last:mb-0">
                              <span className="w-3 shrink-0 font-mono text-[9px] font-bold text-studio-muted">
                                {busId.toUpperCase()}
                              </span>
                              <span
                                className={cn(
                                  'shrink-0 truncate text-[9px] text-studio-muted',
                                  touch ? 'w-12' : 'w-11',
                                )}
                              >
                                {definition.name}
                              </span>
                              <div className="min-w-0 flex-1">
                                <Slider
                                  value={[Math.round(sendValue * 100)]}
                                  max={100}
                                  step={1}
                                  onPointerDown={beginEditHistory}
                                  onPointerUp={endEditHistory}
                                  onPointerCancel={endEditHistory}
                                  onValueChange={(vals) => {
                                    const value = Array.isArray(vals) ? vals[0] : vals;
                                    if (typeof value === 'number') {
                                      setTrackSend(track.id, busId, value / 100);
                                    }
                                  }}
                                  aria-label={`${track.name} send to ${definition.name} (${busId.toUpperCase()})`}
                                />
                              </div>
                              <span className="w-6 shrink-0 text-right font-mono text-[8px] tabular-nums text-studio-muted">
                                {Math.round(sendValue * 100)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
              </ContextMenuTrigger>
              <ContextMenuContent className="w-44 border border-studio-border bg-studio-card p-1 text-studio-fg shadow-xl">
                <ContextMenuItem onClick={() => toggleMute(track.id)}>
                  {track.muted ? 'Unmute track' : 'Mute track'}
                </ContextMenuItem>
                <ContextMenuItem onClick={() => toggleSolo(track.id)}>
                  {track.solo ? 'Unsolo track' : 'Solo track'}
                </ContextMenuItem>
                <ContextMenuSeparator className="my-1 bg-studio-border" />
                <ContextMenuItem onClick={() => duplicateTrack(track.id)}>
                  <Copy className="size-3.5" />
                  Duplicate track
                </ContextMenuItem>
                <ContextMenuItem
                  variant="destructive"
                  disabled={tracks.length <= 1}
                  onClick={() => deleteTrack(track.id)}
                >
                  <Trash2 className="size-3.5" />
                  Delete track
                </ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
          );
        })}

        <DropdownMenu>
          <DropdownMenuTrigger
            className="flex h-10 shrink-0 items-center gap-1.5 px-3 text-xs font-medium text-studio-muted transition-colors hover:bg-studio-elevated/50 hover:text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/70"
            aria-label="Add track or clip"
          >
            <Plus className="size-3.5" />
            <span>Add track or clip</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="top"
            align="start"
            className="w-56 rounded-md border border-studio-border bg-studio-card p-1 text-studio-fg shadow-xl"
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-studio-muted">
                To {selectedTrackName}
              </DropdownMenuLabel>
              <DropdownMenuItem
                onClick={() => addArrangementClip(selectedTrackId)}
                className="gap-2 rounded-md px-2 py-2 text-xs"
              >
                <Plus className="size-3.5 text-primary" />
                Add arrangement clip
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!selectedClip}
                onClick={() =>
                  selectedClip && duplicateClip(selectedTrackId, selectedClip.id)
                }
                className="gap-2 rounded-md px-2 py-2 text-xs"
              >
                <Copy className="size-3.5" />
                Duplicate selected clip
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!selectedClip}
                onClick={() =>
                  selectedClip && deleteClip(selectedTrackId, selectedClip.id)
                }
                className="gap-2 rounded-md px-2 py-2 text-xs text-destructive focus:text-destructive"
              >
                <Trash2 className="size-3.5" />
                Delete selected clip
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator className="my-1 bg-studio-border" />
            <DropdownMenuGroup>
              <DropdownMenuLabel className="px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-studio-muted">
                New playable track
              </DropdownMenuLabel>
              {ADDABLE_TRACK_ROLES.map((role) => (
                <DropdownMenuItem
                  key={role}
                  onClick={() => addTrack(role)}
                  className="gap-2 rounded-md px-2 py-2 text-xs"
                >
                  <span className={TRACK_COLOR_MAP[role].textClass}>
                    <TrackRoleIcon role={role} />
                  </span>
                  {role === 'drums'
                    ? 'Drum kit'
                    : `${role[0]!.toUpperCase()}${role.slice(1)} synth`}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </aside>
  );
}
