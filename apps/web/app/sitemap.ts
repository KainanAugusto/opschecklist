import type { MetadataRoute } from 'next';
import { publicGet, WEB_ORIGIN } from '@/lib/public-api';

interface SlugRow {
  slug: string;
  segment: string;
}

/** Sitemap (S09.2, RN-K03): estáticas + uma URL por modelo público publicado. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = WEB_ORIGIN.replace(/\/$/, '');
  const staticUrls: MetadataRoute.Sitemap = [
    { url: `${base}/`, changeFrequency: 'weekly', priority: 1 },
    { url: `${base}/gerador`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${base}/checklists`, changeFrequency: 'weekly', priority: 0.9 },
  ];

  let slugs: SlugRow[] = [];
  try {
    slugs = (await publicGet<{ data: SlugRow[] }>('/public/sitemap')).data;
  } catch {
    slugs = [];
  }

  return [
    ...staticUrls,
    ...slugs.map((s) => ({
      url: `${base}/checklists/${s.slug}`,
      changeFrequency: 'monthly' as const,
      priority: 0.7,
    })),
  ];
}
