import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/seo';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // Служебное: панель, API, кабинет брони, вход. Поиску там нечего
        // делать, а боту — тратить на это время обхода.
        disallow: ['/api/', '/admin', '/*/admin', '/login', '/*/login', '/my', '/*/my', '/*/booking/'],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
