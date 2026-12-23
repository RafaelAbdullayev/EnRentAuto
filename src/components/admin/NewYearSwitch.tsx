'use client';

import { useState } from 'react';
import { cn } from '@/lib/format';
import type { NewYearMode } from '@/lib/newYear';

const OPTIONS: { value: NewYearMode; title: string; text: string }[] = [
  { value: 'auto', title: 'Само', text: 'Включится 15 декабря и выключится 15 января (по Баку).' },
  { value: 'on', title: 'Включено', text: 'Горит всегда, пока не выключите.' },
  { value: 'off', title: 'Выключено', text: 'Обычный вид сайта.' },
];

/** Переключатель новогоднего оформления для раздела «Оформление и тексты». */
export function NewYearSwitch({ mode: initial }: { mode: NewYearMode }) {
  const [mode, setMode] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function choose(next: NewYearMode) {
    setPending(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/newyear', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: next }),
      });
      if (!res.ok) throw new Error();
      setMode(next);
      setMsg('Сохранено. На сайте изменится при следующей загрузке страницы.');
    } catch {
      setMsg('Не удалось сохранить.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="surface p-6">
      <h2 className="text-base font-semibold text-white">🎄 Новогоднее оформление</h2>
      <p className="mt-1 max-w-2xl text-sm text-zinc-500">
        Шапка Деда Мороза на логотипе, гирлянда над шапкой сайта и лёгкий снегопад. На телефонах
        снега меньше, а тем, кто отключил анимацию в системе, он не показывается совсем.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            disabled={pending}
            onClick={() => void choose(o.value)}
            className={cn(
              'rounded-xl border p-4 text-start transition-colors',
              mode === o.value ? 'border-accent bg-accent/10' : 'border-ink-700 hover:border-ink-600',
            )}
          >
            <div className="text-sm font-medium text-white">{o.title}</div>
            <div className="mt-1 text-xs text-zinc-500">{o.text}</div>
          </button>
        ))}
      </div>
      {msg && <p className="mt-3 text-sm text-zinc-300">{msg}</p>}
    </section>
  );
}
