import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'VeloDeck — Agentic AI MIDI Studio & DAW Co-Producer',
    short_name: 'VeloDeck',
    description:
      'From vibe to DAW-ready MIDI in one flight. Built for FL Studio, FL Studio Mobile, and GarageBand.',
    start_url: '/',
    display: 'standalone',
    background_color: '#12151B',
    theme_color: '#12151B',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
