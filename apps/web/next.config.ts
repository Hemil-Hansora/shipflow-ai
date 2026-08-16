import { config as loadEnv } from 'dotenv';
import type { NextConfig } from 'next';

// The monorepo keeps a single root env file; Next only reads app-local ones.
loadEnv({ path: ['../../.env.local', '../../.env'], quiet: true });

const config: NextConfig = {
  reactStrictMode: true,
  transpilePackages: [
    '@shipflow/api',
    '@shipflow/auth',
    '@shipflow/billing',
    '@shipflow/db',
    '@shipflow/env',
    '@shipflow/github',
    '@shipflow/jobs',
    '@shipflow/ui',
  ],
  typedRoutes: false,
  eslint: { ignoreDuringBuilds: false },
  experimental: { serverActions: { bodySizeLimit: '2mb' } },
};

export default config;
