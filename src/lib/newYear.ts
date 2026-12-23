/**
 * Новогоднее оформление: режимы и окно «авто». Файл без обращений к базе —
 * им пользуются и сервер, и браузер.
 */
export const NEW_YEAR_MODES = ['off', 'auto', 'on'] as const;
export type NewYearMode = (typeof NEW_YEAR_MODES)[number];

export function parseNewYearMode(value: unknown): NewYearMode {
  return NEW_YEAR_MODES.includes(value as NewYearMode) ? (value as NewYearMode) : 'auto';
}

/** Окно авторежима: с 15 декабря по 15 января включительно (месяц, день). */
export function inNewYearWindow(month: number, day: number): boolean {
  return (month === 12 && day >= 15) || (month === 1 && day <= 15);
}

/** Сегодня по Баку: на сервере и у посетителя дата считается одинаково. */
export function bakuMonthDay(now = new Date()): { month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Baku',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { month: get('month'), day: get('day') };
}

export function isNewYearActive(mode: NewYearMode, now = new Date()): boolean {
  if (mode === 'off') return false;
  if (mode === 'on') return true;
  const { month, day } = bakuMonthDay(now);
  return inNewYearWindow(month, day);
}
