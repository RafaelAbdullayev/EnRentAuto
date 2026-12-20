import { routing } from '@/i18n/routing';

/** Боевой адрес сайта. Можно переопределить переменной окружения. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://enrentauto.az').replace(
  /\/$/,
  '',
);

/** Адрес страницы на языке: русский живёт без префикса, остальные — с ним. */
export function localePath(locale: string, path = ''): string {
  const clean = path === '/' ? '' : path;
  if (locale === routing.defaultLocale) return clean || '/';
  return `/${locale}${clean}`;
}

/**
 * canonical + hreflang для страницы. Без этого поисковик считает шесть
 * языковых версий дублями друг друга и показывает не ту, что нужна.
 * x-default — куда отправлять тех, чей язык мы не знаем.
 */
export function pageAlternates(locale: string, path = '') {
  return {
    canonical: localePath(locale, path),
    languages: {
      ...Object.fromEntries(routing.locales.map((l) => [l, localePath(l, path)])),
      'x-default': localePath(routing.defaultLocale, path),
    },
  };
}

/** Язык разметки Open Graph: ru_RU, en_GB, … */
export const OG_LOCALE: Record<string, string> = {
  ru: 'ru_RU',
  en: 'en_GB',
  az: 'az_AZ',
  tr: 'tr_TR',
  ar: 'ar_AE',
  zh: 'zh_CN',
};

/** Закрыть страницу от индексации (кабинет, вход, служебные). */
export const NO_INDEX = { index: false, follow: false } as const;
