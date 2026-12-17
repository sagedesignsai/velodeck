'use client';

import { useEffect, useRef, useState } from 'react';
import { useStudioStore } from '@/stores/use-studio-store';
import { TRACK_COLOR_MAP } from './track-colors';

const ROW_HEIGHT = 64;
const HEADER_HEIGHT = 28;

export function PlaylistCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 800, height: 300 });

  const tracks = useStudioStore((s) => s.tracks);
  const loopBars = useStudioStore((s) => s.loopBars);
  const selectedTrackId = useStudioStore((s) => s.selectedTrackId);
  const currentBeat = useStudioStore((s) => s.currentBeat);
  const selectTrack = useStudioStore((s) => s.selectTrack);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0) {
        setSize({ width: rect.width, height: rect.height });
      }
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const width = Math.max(size.width, 320);
    const height = Math.max(size.height, HEADER_HEIGHT + tracks.length * ROW_HEIGHT);
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    // Background
    ctx.fillStyle = '#12151B';
    ctx.fillRect(0, 0, width, height);

    // Bar ruler header
    ctx.fillStyle = '#1A1E26';
    ctx.fillRect(0, 0, width, HEADER_HEIGHT);
    ctx.strokeStyle = '#2E3442';
    ctx.beginPath();
    ctx.moveTo(0, HEADER_HEIGHT);
    ctx.lineTo(width, HEADER_HEIGHT);
    ctx.stroke();

    const totalBeats = loopBars * 4;
    const pxPerBeat = width / totalBeats;

    // Bar & beat vertical grid lines
    for (let beat = 0; beat <= totalBeats; beat++) {
      const x = Math.round(beat * pxPerBeat) + 0.5;
      const isBar = beat % 4 === 0;
      ctx.strokeStyle = isBar ? '#2E3442' : '#1E232D';
      ctx.beginPath();
      ctx.moveTo(x, isBar ? 0 : HEADER_HEIGHT);
      ctx.lineTo(x, height);
      ctx.stroke();

      if (isBar && beat < totalBeats) {
        ctx.fillStyle = '#94A3B8';
        ctx.font = '600 10px ui-monospace, monospace';
        ctx.fillText(`${beat / 4 + 1}`, x + 6, 17);
      }
    }

    // Track lanes & pattern clips with mini note silhouettes
    tracks.forEach((track, idx) => {
      const y = HEADER_HEIGHT + idx * ROW_HEIGHT;
      const color = TRACK_COLOR_MAP[track.role].hex;
      const isSelected = track.id === selectedTrackId;

      if (isSelected) {
        ctx.fillStyle = 'rgba(255,255,255,0.03)';
        ctx.fillRect(0, y, width, ROW_HEIGHT);
      }

      ctx.strokeStyle = '#2E3442';
      ctx.beginPath();
      ctx.moveTo(0, y + ROW_HEIGHT);
      ctx.lineTo(width, y + ROW_HEIGHT);
      ctx.stroke();

      // Clip rectangle spanning track bars
      const clipWidth = Math.min(width - 4, track.bars * 4 * pxPerBeat - 4);
      const clipY = y + 6;
      const clipH = ROW_HEIGHT - 12;

      ctx.fillStyle = track.muted ? 'rgba(100,116,139,0.2)' : `${color}26`;
      ctx.strokeStyle = isSelected ? '#F8FAFC' : `${color}AA`;
      ctx.lineWidth = isSelected ? 1.5 : 1;
      ctx.beginPath();
      ctx.roundRect(2, clipY, clipWidth, clipH, 6);
      ctx.fill();
      ctx.stroke();

      // Clip label
      ctx.fillStyle = track.muted ? '#94A3B8' : color;
      ctx.font = '600 10px Inter, sans-serif';
      ctx.fillText(track.name, 10, clipY + 13);

      // Miniature note silhouettes
      if (track.notes.length > 0) {
        const pitches = track.notes.map((n) => n.pitch);
        const minP = Math.min(...pitches);
        const maxP = Math.max(...pitches, minP + 1);
        const noteAreaTop = clipY + 18;
        const noteAreaH = clipH - 22;

        ctx.fillStyle = track.muted ? '#64748B' : color;
        for (const n of track.notes) {
          const nx = 2 + n.startBeat * pxPerBeat;
          const nw = Math.max(2, n.durationBeats * pxPerBeat - 1);
          const normY = 1 - (n.pitch - minP) / (maxP - minP);
          const ny = noteAreaTop + normY * Math.max(4, noteAreaH - 3);
          ctx.fillRect(nx, ny, nw, 2.5);
        }
      }
    });

    // Playhead cursor
    const playheadX = currentBeat * pxPerBeat;
    ctx.strokeStyle = '#F8FAFC';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(playheadX, 0);
    ctx.lineTo(playheadX, height);
    ctx.stroke();
  }, [tracks, loopBars, selectedTrackId, currentBeat, size]);

  return (
    <div
      ref={containerRef}
      className="relative flex-1 overflow-auto bg-studio-bg"
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const relY = e.clientY - rect.top - HEADER_HEIGHT;
        const idx = Math.floor(relY / ROW_HEIGHT);
        const clickedTrack = tracks[idx];
        if (clickedTrack) selectTrack(clickedTrack.id);
      }}
    >
      <canvas ref={canvasRef} className="block" />
    </div>
  );
}
