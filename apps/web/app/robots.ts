import type { MetadataRoute } from 'next';
import { WEB_ORIGIN } from '@/lib/public-api';

/** robots.txt (S09.2): indexa o conteúdo público; bloqueia as áreas logadas. */
export default function robots(): MetadataRoute.Robots {
  const base = WEB_ORIGIN.replace(/\/$/, '');
  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/checklists', '/gerador'],
      disallow: [
        '/painel',
        '/fila',
        '/equipe',
        '/registros',
        '/plano',
        '/comecar',
        '/notificacoes',
      ],
    },
    sitemap: `${base}/sitemap.xml`,
  };
}
