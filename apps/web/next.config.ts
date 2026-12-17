import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: [
    '@velodeck/shared',
    '@velodeck/ui',
    '@velodeck/audio-engine',
    '@velodeck/ai-services',
  ],
};

export default nextConfig;
