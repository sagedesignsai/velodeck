'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTheme } from 'next-themes';
import {
  getArrangementClipPatternNotes,
  getScalePitchClasses,
  pitchClassFromName,
  snapToNearestScaleNote,
} from '@velodeck/shared';
import {
  getCaptureTargetTrack,
  resolveTrackScale,
} from '@/lib/studio-scale';
import { subscribePlayhead, useStudioStore } from '@/stores/use-studio-store';
import { InKeyPadWorkspace } from './InKeyPadWorkspace';
import { PianoRollToolbar } from './PianoRollToolbar';
import { getThemeColor, TRACK_COLOR_MAP } from './track-colors';

type EditorTool = 'draw' | 'erase' | 'lasso';

const PIANO_KEY_WIDTH = 60;
const MIN_MIDI = 24; // C1
const MAX_MIDI = 84; // C6
const ROW_HEIGHT = 14;

const DRUM_LABELS: Record<number, string> = {
  36: 'Kick',
  38: 'Snare',
  39: 'Clap',
  42: 'Shaker',
  46: 'OpenHat',
};

interface PianoRollCanvasProps {
  onAskAiEditBars: (trackId: string, barStart: number, barEnd: number) => void;
}

export function LegacyPianoRollCanvas({ onAskAiEditBars }: PianoRollCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const velCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const [tool, setTool] = useState<EditorTool>('draw');
  const [foldScale, setFoldScale] = useState(false);
  const [lassoBars, setLassoBars] = useState<[number, number] | null>(null);
  const [containerWidth, setContainerWidth] = useState(800);
  const { resolvedTheme } = useTheme();

  const tracks = useStudioStore((s) => s.tracks);
  const selectedTrackId = useStudioStore((s) => s.selectedTrackId);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const loopBars = useStudioStore((s) => s.loopBars);
  const musicalKey = useStudioStore((s) => s.musicalKey);
  const scale = useStudioStore((s) => s.scale);
  const isScaleLocked = useStudioStore((s) => s.isScaleLocked);
  const isInKeyMode = useStudioStore((s) => s.isInKeyMode);
  const replaceTrackNotes = useStudioStore((s) => s.replaceTrackNotes);
  const replaceArrangementClipNotes = useStudioStore(
    (s) => s.replaceArrangementClipNotes,
  );
  const auditionPad = useStudioStore((s) => s.auditionPad);

  const activeTrack = tracks.find((t) => t.id === selectedTrackId) ?? tracks[0];
  const activeClip = activeTrack?.arrangementClips?.find(
    (clip) => clip.id === selectedClipId,
  );
  const activeNotes = activeTrack
    ? activeClip
      ? getArrangementClipPatternNotes(activeTrack.notes, activeClip)
      : activeTrack.notes
    : [];
  const editorLoopBars = activeClip
    ? Math.max(1, Math.ceil(activeClip.lengthBeats / 4))
    : loopBars;
  const totalBeats = editorLoopBars * 4;
  const numRows = MAX_MIDI - MIN_MIDI + 1;
  const scaleTrack = isInKeyMode
    ? getCaptureTargetTrack(tracks, selectedTrackId) ?? activeTrack
    : activeTrack;
  const resolvedScale = resolveTrackScale(scaleTrack, musicalKey, scale);
  const rootPc = pitchClassFromName(resolvedScale.musicalKey);

  const allowedSemitones = useMemo(
    () => getScalePitchClasses(rootPc, resolvedScale.scale),
    [rootPc, resolvedScale.scale],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 0) setContainerWidth(w);
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  // 60fps GPU-accelerated playhead
  useEffect(() => {
    return subscribePlayhead((beat) => {
      const el = playheadRef.current;
      if (!el) return;
      const width = Math.max(containerWidth, 640);
      const gridW = width - PIANO_KEY_WIDTH;
      const x = PIANO_KEY_WIDTH + (beat / totalBeats) * gridW;
      el.style.transform = `translate3d(${x}px, 0, 0)`;
    });
  }, [containerWidth, totalBeats]);

  // Auto-scroll vertically to center on active track's median note pitch
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !activeTrack) return;

    const pitches = activeNotes.map((n) => n.pitch);
    const targetPitch =
      pitches.length > 0
        ? Math.round(pitches.reduce((a, b) => a + b, 0) / pitches.length)
        : 48;
    const rowIdx = MAX_MIDI - Math.max(MIN_MIDI, Math.min(MAX_MIDI, targetPitch));
    container.scrollTop = Math.max(
      0,
      rowIdx * ROW_HEIGHT - container.clientHeight / 2 + ROW_HEIGHT / 2,
    );
  }, [selectedTrackId, selectedClipId]);

  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeTrack) return;

    const width = Math.max(containerWidth, 640);
    const height = numRows * ROW_HEIGHT;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    const color = activeTrack
      ? getThemeColor(canvas, TRACK_COLOR_MAP[activeTrack.role].cssVar)
      : getThemeColor(canvas, '--track-drums');
    const themeColor = (name: string) => getThemeColor(canvas, name);

    const gridW = width - PIANO_KEY_WIDTH;
    const pxPerBeat = gridW / totalBeats;

    ctx.fillStyle = themeColor('--studio-bg');
    ctx.fillRect(0, 0, width, height);

    for (let p = MAX_MIDI; p >= MIN_MIDI; p--) {
      const rowIdx = MAX_MIDI - p;
      const y = rowIdx * ROW_HEIGHT;
      const semitone = p % 12;
      const isBlack = [1, 3, 6, 8, 10].includes(semitone);
      const inScale =
        activeTrack.role === 'drums' ||
        !isScaleLocked ||
        allowedSemitones.has(semitone);

      ctx.fillStyle = !inScale
        ? themeColor('--studio-bg')
        : isBlack
          ? themeColor('--studio-elevated')
          : themeColor('--studio-card');
      ctx.fillRect(PIANO_KEY_WIDTH, y, gridW, ROW_HEIGHT - 0.5);

      const drumLabel = activeTrack.role === 'drums' ? DRUM_LABELS[p] : undefined;
      ctx.fillStyle = drumLabel ? themeColor('--studio-elevated') : themeColor('--studio-card');
      ctx.fillRect(0, y, PIANO_KEY_WIDTH - 1, ROW_HEIGHT - 0.5);

      if (drumLabel) {
        ctx.fillStyle = themeColor('--track-drums');
        ctx.font = '600 9px Inter, sans-serif';
        ctx.fillText(drumLabel, 5, y + 10);
      } else if (semitone === 0) {
        ctx.fillStyle = themeColor('--studio-muted');
        ctx.font = '600 9px ui-monospace, monospace';
        ctx.fillText(`C${Math.floor(p / 12) - 1}`, 5, y + 10);
      }
    }

    for (let step = 0; step <= totalBeats * 4; step++) {
      const beat = step / 4;
      const x = Math.round(PIANO_KEY_WIDTH + beat * pxPerBeat) + 0.5;
      ctx.strokeStyle =
        step % 16 === 0
          ? themeColor('--studio-border')
          : step % 4 === 0
            ? themeColor('--studio-grid')
            : themeColor('--studio-grid-subtle');
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    if (lassoBars) {
      const [bStart, bEnd] = lassoBars;
      const x1 = PIANO_KEY_WIDTH + (bStart - 1) * 4 * pxPerBeat;
      const x2 = PIANO_KEY_WIDTH + bEnd * 4 * pxPerBeat;
      ctx.fillStyle = themeColor('--primary');
      ctx.globalAlpha = 0.14;
      ctx.fillRect(x1, 0, x2 - x1, height);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = themeColor('--primary');
      ctx.strokeRect(x1, 0, x2 - x1, height);
    }

    for (const n of activeNotes) {
      if (n.pitch < MIN_MIDI || n.pitch > MAX_MIDI) continue;
      const rowIdx = MAX_MIDI - n.pitch;
      const x = PIANO_KEY_WIDTH + n.startBeat * pxPerBeat;
      const w = Math.max(6, n.durationBeats * pxPerBeat - 1);
      const y = rowIdx * ROW_HEIGHT + 1.5;

      ctx.globalAlpha = 0.45 + (n.velocity / 127) * 0.55;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(x, y, w, ROW_HEIGHT - 3, 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Draw Velocity Lane
    const velCanvas = velCanvasRef.current;
    if (velCanvas) {
      const velH = 40;
      velCanvas.width = width * dpr;
      velCanvas.height = velH * dpr;
      velCanvas.style.width = `${width}px`;
      velCanvas.style.height = `${velH}px`;
      const vctx = velCanvas.getContext('2d');
      if (vctx) {
        vctx.scale(dpr, dpr);
        vctx.fillStyle = themeColor('--studio-bg');
        vctx.fillRect(0, 0, width, velH);
        vctx.fillStyle = themeColor('--studio-card');
        vctx.fillRect(0, 0, PIANO_KEY_WIDTH - 1, velH);
        vctx.fillStyle = themeColor('--studio-muted');
        vctx.font = '600 9px Inter, sans-serif';
        vctx.fillText('VEL', 18, 24);

        for (const n of activeNotes) {
          const x = PIANO_KEY_WIDTH + n.startBeat * pxPerBeat;
          const barH = Math.max(4, (n.velocity / 127) * (velH - 8));
          vctx.fillStyle = color;
          vctx.fillRect(x, velH - barH - 2, 4, barH);
        }
      }
    }
  }, [
    activeTrack,
    activeNotes,
    allowedSemitones,
    containerWidth,
    isScaleLocked,
    lassoBars,
    numRows,
    totalBeats,
  ]);

  function replaceActiveNotes(notes: typeof activeNotes) {
    if (!activeTrack) return;
    if (activeClip) {
      replaceArrangementClipNotes(activeTrack.id, activeClip.id, notes);
    } else {
      replaceTrackNotes(activeTrack.id, notes);
    }
  }

  useEffect(() => {
    drawCanvas();
  }, [drawCanvas, resolvedTheme]);

  function handleCanvasClick(e: React.MouseEvent<HTMLCanvasElement>, forceErase = false) {
    if (!activeTrack || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const rawPitch = MAX_MIDI - Math.floor(y / ROW_HEIGHT);
    if (rawPitch < MIN_MIDI || rawPitch > MAX_MIDI) return;
    const pitch =
      isScaleLocked && activeTrack.role !== 'drums'
        ? Math.max(
            MIN_MIDI,
            Math.min(
              MAX_MIDI,
              snapToNearestScaleNote(rawPitch, rootPc, resolvedScale.scale),
            ),
          )
        : rawPitch;

    if (x < PIANO_KEY_WIDTH) {
      auditionPad(activeTrack.id, pitch, 100);
      return;
    }

    const gridW = rect.width - PIANO_KEY_WIDTH;
    const pxPerBeat = gridW / totalBeats;
    const rawBeat = (x - PIANO_KEY_WIDTH) / pxPerBeat;
    const snappedBeat = Math.floor(rawBeat * 4) / 4;

    if (tool === 'lasso' && !forceErase) {
      const clickedBar = Math.max(1, Math.min(editorLoopBars, Math.floor(rawBeat / 4) + 1));
      setLassoBars((prev) => {
        if (!prev) return [clickedBar, clickedBar];
        return [Math.min(prev[0], clickedBar), Math.max(prev[1], clickedBar)];
      });
      return;
    }

    if (tool === 'erase' || forceErase) {
      const filtered = activeNotes.filter(
        (n) =>
          !(
            n.pitch === pitch &&
            rawBeat >= n.startBeat &&
            rawBeat <= n.startBeat + n.durationBeats
          ),
      );
      replaceActiveNotes(filtered);
      return;
    }

    auditionPad(activeTrack.id, pitch, 105);
    const exists = activeNotes.some(
      (n) => n.pitch === pitch && Math.abs(n.startBeat - snappedBeat) < 0.05,
    );
    if (!exists) {
      replaceActiveNotes([
        ...activeNotes,
        { pitch, startBeat: snappedBeat, durationBeats: 0.5, velocity: 100 },
      ]);
    }
  }

  function handleVelocityClick(e: React.MouseEvent<HTMLCanvasElement>) {
    if (!activeTrack || !velCanvasRef.current) return;
    const rect = velCanvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (x < PIANO_KEY_WIDTH) return;

    const gridW = rect.width - PIANO_KEY_WIDTH;
    const pxPerBeat = gridW / totalBeats;
    const clickBeat = (x - PIANO_KEY_WIDTH) / pxPerBeat;
    const newVel = Math.max(15, Math.min(127, Math.round((1 - y / rect.height) * 127)));

    const updated = activeNotes.map((n) =>
      Math.abs(n.startBeat - clickBeat) < 0.25 ? { ...n, velocity: newVel } : n,
    );
    replaceActiveNotes(updated);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PianoRollToolbar
        activeTrackId={scaleTrack?.id ?? activeTrack?.id ?? ''}
        tool={tool}
        onToolChange={(nextTool) => {
          setTool(nextTool);
          if (nextTool !== 'lasso') setLassoBars(null);
        }}
        lassoBars={lassoBars}
        onAskAiEditBars={onAskAiEditBars}
        foldScale={foldScale}
        onFoldScaleChange={setFoldScale}
        supportsFold={false}
      />

      {isInKeyMode ? (
        <div className="min-h-0 flex-1">
          <InKeyPadWorkspace />
        </div>
      ) : (
        <>
      <div ref={containerRef} className="relative flex-1 overflow-auto bg-studio-bg">
        <canvas
          ref={canvasRef}
          className="block cursor-crosshair"
          onClick={(e) => handleCanvasClick(e, false)}
          onContextMenu={(e) => {
            e.preventDefault();
            handleCanvasClick(e, true);
          }}
        />
        <div
          ref={playheadRef}
          className="pointer-events-none absolute top-0 bottom-0 left-0 w-[1.5px] bg-studio-fg will-change-transform"
        />
      </div>

          <div className="h-10 shrink-0 overflow-x-auto border-t border-studio-border bg-studio-card">
            <canvas
              ref={velCanvasRef}
              className="block cursor-ns-resize"
              onClick={handleVelocityClick}
            />
          </div>
        </>
      )}
    </div>
  );
}
