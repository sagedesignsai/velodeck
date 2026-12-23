import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'VeloDeck — AI Browser Music Studio',
    short_name: 'VeloDeck',
    description:
      'Make, arrange, and shape tracks in your browser. Export MIDI or WAV, with optional DAW handoff help.',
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
