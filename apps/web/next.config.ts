import { join } from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  turbopack: {
    root: join(import.meta.dirname, '../..'),
  },
  agentRules: false,
  // The three screens are static. This switch builds them as plain files for a
  // static host. CI and `npm run dev` do not set it, so they are unchanged.
  ...(process.env.NEXT_STATIC_EXPORT ? { output: 'export' as const, trailingSlash: true } : {}),
};

export default nextConfig;
