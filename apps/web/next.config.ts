import { join } from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  turbopack: {
    root: join(import.meta.dirname, '../..'),
  },
  agentRules: false,
};

export default nextConfig;
