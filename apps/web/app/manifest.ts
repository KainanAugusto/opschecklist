import type { MetadataRoute } from 'next';

/**
 * Web App Manifest (NFR-03) — base instalável. Ícones e precache via Service
 * Worker (Serwist) entram no sprint de offline (S5). Alvo: Chrome Android.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'OpsChecklist',
    short_name: 'OpsChecklist',
    description: 'Checklists operacionais com prova de execução. Offline-first.',
    start_url: '/',
    display: 'standalone',
    background_color: '#F3F6F5',
    theme_color: '#177245',
    lang: 'pt-BR',
    orientation: 'portrait',
  };
}
