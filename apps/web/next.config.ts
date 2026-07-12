import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import withSerwistInit from '@serwist/next';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// Service Worker (S04.2 / doc 10 §3): precache do shell + runtime caching para
// o app abrir e rodar sem rede no Chrome/Android. Desligado em dev (fricção HMR).
const withSerwist = withSerwistInit({
  swSrc: 'app/sw.ts',
  swDest: 'public/sw.js',
  disable: process.env.NODE_ENV === 'development',
  reloadOnOnline: true,
});

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Pacotes do monorepo são transpilados pelo Next (Just-in-Time packages).
  transpilePackages: ['@opsck/ui', '@opsck/shared'],
  // Lint roda separado (eslint .) no CI — evita fricção do flat config no build.
  eslint: { ignoreDuringBuilds: true },
};

export default withSerwist(withNextIntl(nextConfig));
