import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Pacotes do monorepo são transpilados pelo Next (Just-in-Time packages).
  transpilePackages: ['@opsck/ui', '@opsck/shared'],
  // Lint roda separado (eslint .) no CI — evita fricção do flat config no build.
  eslint: { ignoreDuringBuilds: true },
};

export default withNextIntl(nextConfig);
