'use client';

import { useState } from 'react';
import { Copy, Drum, MoreHorizontal, Music, Piano, Plus, Trash2, Waves } from 'lucide-react';
import type { TrackRole } from '@velodeck/shared';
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
import { cn } from '@velodeck/ui/lib/utils';
import { useStudioStore } from '@/stores/use-studio-store';
import { getEffectDefinition } from './effect-controls';
import {
  endSoundDrag,
  getDraggedSound,
  isSoundCompatibleWithRole,
} from './sound-drag';
import { TRACK_COLOR_MAP } from './track-colors';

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

export function TrackMixerRail({ className }: { className?: string } = {}) {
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
      className={cn(
        'flex w-[188px] shrink-0 flex-col border-r border-studio-border bg-studio-card select-none sm:w-[210px]',
        className,
      )}
    >
      <div className="flex h-7 items-center justify-between border-b border-studio-border px-2.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
        <span>Tracks</span>
        <span className="font-mono tracking-normal">
          {String(tracks.length).padStart(2, '0')} · M / S
        </span>
      </div>

      <div className="flex flex-1 flex-col divide-y divide-studio-border overflow-y-auto">
        {tracks.map((track, index) => {
          const color = TRACK_COLOR_MAP[track.role];
          const isSelected = track.id === selectedTrackId;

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
                      'relative flex h-[64px] cursor-pointer flex-col justify-between px-2.5 py-2 transition-colors',
                      isSelected ? 'bg-studio-elevated' : 'hover:bg-studio-elevated/50',
                      dragOverTrackId === track.id &&
                        'bg-primary/10 ring-1 ring-inset ring-primary/70',
                    )}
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
                        className="grid size-6 place-items-center rounded-md text-studio-muted hover:bg-studio-bg hover:text-studio-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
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
                        'rounded-md px-1.5 py-0.5 text-[10px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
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
                        'rounded-md px-1.5 py-0.5 text-[10px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
                        track.solo
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-studio-bg text-studio-muted hover:text-studio-fg',
                      )}
                    >
                      S
                    </button>
                  </div>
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

      <div className="shrink-0 border-t border-studio-border bg-studio-bg/35 p-2">
        <div className="mb-1 flex items-center justify-between text-[9px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
          <span>Returns</span>
          <span className="font-mono text-[8px] tracking-normal">A / B</span>
        </div>
        {(['a', 'b'] as const).map((busId) => {
          const bus = sendBuses[busId];
          const definition = getEffectDefinition(bus.effect.type);
          return (
            <div key={busId} className="mb-1 flex items-center gap-1.5">
              <span
                className="w-3 shrink-0 font-mono text-[9px] font-bold"
                style={{ color: bus.enabled ? 'var(--primary)' : 'var(--studio-muted)' }}
              >
                {busId.toUpperCase()}
              </span>
              <span className="w-11 shrink-0 truncate text-[9px] text-studio-muted">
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
                  'w-7 shrink-0 rounded px-1 py-0.5 font-mono text-[7px] font-bold uppercase transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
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

        <div className="mt-2 border-t border-studio-border/50 pt-1.5">
          <div className="mb-1 flex items-center justify-between gap-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-studio-muted">
            <span>Sends</span>
            <span className="min-w-0 truncate font-mono text-[8px] normal-case tracking-normal">
              {selectedTrack?.name ?? '—'}
            </span>
          </div>
          {(['a', 'b'] as const).map((busId) => {
            const bus = sendBuses[busId];
            const definition = getEffectDefinition(bus.effect.type);
            const sendValue = selectedTrack?.sends?.[busId] ?? 0;
            return (
              <div key={busId} className="mb-1 flex items-center gap-1.5">
                <span className="w-3 shrink-0 font-mono text-[9px] font-bold text-studio-muted">
                  {busId.toUpperCase()}
                </span>
                <span className="w-11 shrink-0 truncate text-[9px] text-studio-muted">
                  {definition.name}
                </span>
                <div className="min-w-0 flex-1">
                  <Slider
                    value={[Math.round(sendValue * 100)]}
                    max={100}
                    step={1}
                    disabled={!selectedTrack}
                    onPointerDown={beginEditHistory}
                    onPointerUp={endEditHistory}
                    onPointerCancel={endEditHistory}
                    onValueChange={(vals) => {
                      if (!selectedTrack) return;
                      const value = Array.isArray(vals) ? vals[0] : vals;
                      if (typeof value === 'number') {
                        setTrackSend(selectedTrack.id, busId, value / 100);
                      }
                    }}
                    aria-label={`${selectedTrackName} send to ${definition.name} (${busId.toUpperCase()})`}
                  />
                </div>
                <span className="w-6 shrink-0 text-right font-mono text-[8px] tabular-nums text-studio-muted">
                  {Math.round(sendValue * 100)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
