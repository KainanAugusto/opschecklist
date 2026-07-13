import type { Config } from 'tailwindcss';
import { boxShadow, fontFamily, radius } from './src/tokens';

/**
 * Preset Tailwind do design system (doc 07 §8). As cores apontam para CSS
 * variables (src/styles/tokens.css) para trocar de tema sem recompilar.
 * Consumido por apps/web via `presets: [opsckPreset]`.
 */
const preset = {
  darkMode: ['class', '[data-theme="dark"]'],
  content: [],
  theme: {
    extend: {
      colors: {
        azulejo: 'var(--color-azulejo)',
        loza: 'var(--color-loza)',
        tinta: 'var(--color-tinta)',
        aco: 'var(--color-aco)',
        conforme: 'var(--color-conforme)',
        reprova: 'var(--color-reprova)',
        janela: 'var(--color-janela)',
        'janela-forte': 'var(--color-janela-forte)',
      },
      fontFamily: {
        display: [...fontFamily.display],
        sans: [...fontFamily.sans],
        mono: [...fontFamily.mono],
      },
      borderRadius: {
        folha: radius.folha,
      },
      boxShadow: {
        folha: boxShadow.folha,
      },
    },
  },
} satisfies Partial<Config>;

export default preset;
