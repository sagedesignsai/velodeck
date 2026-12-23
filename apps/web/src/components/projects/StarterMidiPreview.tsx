import type { VibeStarter } from '@velodeck/shared';

const TRACK_ORDER = ['drums', 'bass', 'chords', 'melody'] as const;

const TRACK_COLORS: Record<(typeof TRACK_ORDER)[number], string> = {
  drums: 'var(--track-drums)',
  bass: 'var(--track-bass)',
  chords: 'var(--track-chords)',
  melody: 'var(--track-melody)',
};

const TRACK_LABELS: Record<(typeof TRACK_ORDER)[number], string> = {
  drums: 'DRM',
  bass: 'BAS',
  chords: 'CHD',
  melody: 'MEL',
};

export function StarterMidiPreview({
  starter,
  className,
}: {
  starter: VibeStarter;
  className?: string;
}) {
  const timelineX = 72;
  const timelineWidth = 552;

  return (
    <div aria-hidden="true" className={className}>
      <svg
        className="block size-full"
        viewBox="0 0 640 160"
        preserveAspectRatio="none"
        focusable="false"
      >
        {Array.from({ length: 4 }, (_, bar) => (
          <g key={bar}>
            <line
              x1={timelineX + (bar / 4) * timelineWidth}
              y1="4"
              x2={timelineX + (bar / 4) * timelineWidth}
              y2="156"
              stroke="currentColor"
              strokeOpacity={bar === 0 ? 0.18 : 0.1}
              strokeWidth={bar === 0 ? 1.5 : 1}
            />
            <text
              x={timelineX + (bar / 4) * timelineWidth + 6}
              y="11"
              fill="currentColor"
              fillOpacity="0.36"
              fontSize="7"
              fontFamily="ui-monospace, monospace"
            >
              {String(bar + 1).padStart(2, '0')}
            </text>
          </g>
        ))}

        {TRACK_ORDER.map((role, lane) => {
          const track = starter.tracks.find((candidate) => candidate.role === role);
          const laneY = 18 + lane * 36;

          return (
            <g key={role}>
              <text
                x="6"
                y={laneY + 13}
                fill="currentColor"
                fillOpacity="0.48"
                fontSize="8"
                fontFamily="ui-monospace, monospace"
              >
                {TRACK_LABELS[role]}
              </text>
              <rect
                x={timelineX}
                y={laneY}
                width={timelineWidth}
                height="26"
                rx="4"
                fill="currentColor"
                fillOpacity="0.035"
              />
              {track?.notes.map((note, index) => {
                const noteWidth = Math.max(2.5, (note.durationBeats / 16) * timelineWidth);
                const pitchOffset = ((note.pitch % 12) / 12) * 16;
                return (
                  <rect
                    key={`${note.pitch}-${note.startBeat}-${index}`}
                    x={timelineX + (note.startBeat / 16) * timelineWidth}
                    y={laneY + 4 + (16 - pitchOffset)}
                    width={noteWidth}
                    height="4.5"
                    rx="2.25"
                    fill={TRACK_COLORS[role]}
                    fillOpacity={0.38 + (note.velocity / 127) * 0.6}
                  />
                );
              })}
            </g>
          );
        })}
      </svg>
    </div>
  );
}