'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { bakuMonthDay, isNewYearActive, type NewYearMode } from '@/lib/newYear';

/**
 * Плашка на первом экране: сколько дней до Нового года и ссылка в каталог.
 * После 1 января — поздравление. Появляется вместе с новогодним оформлением
 * (режим из админки), считает по дате в Баку и только в браузере.
 */
export function NewYearPill({ mode }: { mode: NewYearMode }) {
  const t = useTranslations('newYear');
  const [state, setState] = useState<{ days: number | null } | null>(null);

  useEffect(() => {
    if (!isNewYearActive(mode)) return setState(null);
    const { month, day } = bakuMonthDay();
    // Декабрь — считаем дни до 1 января; январь — поздравляем.
    setState({ days: month === 12 ? 32 - day : null });
  }, [mode]);

  if (!state) return null;

  return (
    <Link
      href="/cars"
      className="mb-4 inline-flex animate-fade-up items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-3.5 py-1.5 text-xs text-accent-soft backdrop-blur transition-colors hover:border-accent/60 hover:bg-accent/15 sm:text-sm"
    >
      <span aria-hidden="true">✦</span>
      <span className="font-medium">
        {state.days === null ? t('greeting') : t('countdown', { days: state.days })}
      </span>
      <span className="hidden text-zinc-400 sm:inline">· {t('cta')}</span>
    </Link>
  );
}
