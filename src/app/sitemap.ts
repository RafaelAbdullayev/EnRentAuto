import type { MetadataRoute } from 'next';
import { prisma } from '@/lib/prisma';
import { routing } from '@/i18n/routing';
import { SITE_URL, localePath } from '@/lib/seo';

export const dynamic = 'force-dynamic';

/** Для каждой записи указываем все языковые версии — так их связывает поисковик. */
function entry(path: string, lastModified: Date, priority: number, changeFrequency: 'daily' | 'weekly' | 'monthly') {
  return routing.locales.map((locale) => ({
    url: `${SITE_URL}${localePath(locale, path)}`,
    lastModified,
    changeFrequency,
    priority,
    alternates: {
      languages: {
        ...Object.fromEntries(
          routing.locales.map((l) => [l, `${SITE_URL}${localePath(l, path)}`]),
        ),
        'x-default': `${SITE_URL}${localePath(routing.defaultLocale, path)}`,
      },
    },
  }));
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const cars = await prisma.car.findMany({
    where: { isArchived: false },
    select: { id: true, updatedAt: true },
  });

  return [
    ...entry('/', now, 1, 'daily'),
    ...entry('/cars', now, 0.9, 'daily'),
    ...entry('/about', now, 0.4, 'monthly'),
    ...cars.flatMap((car) => entry(`/cars/${car.id}`, car.updatedAt, 0.8, 'weekly')),
  ];
}
