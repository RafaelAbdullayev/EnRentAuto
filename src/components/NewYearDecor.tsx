'use client';

import { useEffect } from 'react';
import { usePathname } from '@/i18n/navigation';
import { isNewYearActive, type NewYearMode } from '@/lib/newYear';

/**
 * Новогоднее оформление: шапка Деда Мороза на логотипе.
 * Саму шапку рисует Logo; здесь только ставится атрибут `data-newyear`
 * на <html>, по которому CSS её показывает.
 *
 * Режим берётся из админки, а в режиме «авто» дата проверяется в браузере
 * (по Баку), так что страницы пересобирать не нужно. В админке не включается.
 */
export function NewYearDecor({ mode }: { mode: NewYearMode }) {
  const pathname = usePathname();

  useEffect(() => {
    const on = isNewYearActive(mode) && !pathname.startsWith('/admin');
    if (on) document.documentElement.dataset.newyear = '1';
    else delete document.documentElement.dataset.newyear;
    return () => {
      delete document.documentElement.dataset.newyear;
    };
  }, [mode, pathname]);

  return null;
}
