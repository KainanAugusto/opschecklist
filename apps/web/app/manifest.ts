import type { MetadataRoute } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';

/**
 * Web App Manifest (NFR-03) — base instalável. Ícones e precache via Service
 * Worker (Serwist) entram no sprint de offline (S5). Alvo: Chrome Android.
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const t = await getTranslations('meta');
  return {
    name: 'OpsChecklist',
    short_name: 'OpsChecklist',
    description: t('manifestDescription'),
    start_url: '/',
    display: 'standalone',
    background_color: '#F3F6F5',
    theme_color: '#146B3E',
    lang: await getLocale(),
    orientation: 'portrait',
  };
}
