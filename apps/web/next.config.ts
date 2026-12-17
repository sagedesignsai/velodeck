import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@velodeck/shared', '@velodeck/ui'],
};

export default nextConfig;
