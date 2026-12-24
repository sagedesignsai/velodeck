import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: [
    '@velodeck/shared',
    '@velodeck/ui',
    '@velodeck/audio-engine',
    '@velodeck/ai-services',
    '@velodeck/studio-stage',
    '@velodeck/docs',
  ],
  devIndicators: false,
  
};

export default nextConfig;
