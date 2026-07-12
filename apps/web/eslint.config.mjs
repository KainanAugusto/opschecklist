import base from '@opsck/config/eslint/base';

export default [
  ...base,
  {
    // .next e o Service Worker gerado (Serwist) são artefatos de build.
    ignores: ['.next/**', 'next-env.d.ts', 'public/sw.js', 'public/swe-worker-*.js'],
  },
];
