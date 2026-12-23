'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/format';
import { brandUrl } from '@/lib/brand.client';

/**
 * Размеры логотипа. Первое значение — телефон, второе — экран пошире:
 * на телефоне знак должен читаться, но не съедать половину шапки.
 *
 * Высота задаётся переменными `--logo-h` и `--logo-w`, а итоговый размер
 * умножается на `--logo-scale` — её ставит страница по настройке из админки
 * («Оформление и тексты» → «Размер логотипа»). Так один ползунок меняет
 * логотип во всей витрине, не трогая вёрстку.
 */
const SIZES = {
  sm: {
    box: '[--logo-h:36px] [--logo-w:150px]',
    mark: 'text-xs',
    text: 'text-[15px]',
    tag: 'text-[8px] tracking-[0.28em]',
    nameWrap: 'flex',
  },
  md: {
    box: '[--logo-h:52px] [--logo-w:170px] sm:[--logo-h:64px] sm:[--logo-w:260px]',
    mark: 'text-sm sm:text-base',
    text: 'text-[18px] sm:text-[22px]',
    tag: 'text-[9px] tracking-[0.3em] sm:text-[10px] sm:tracking-[0.34em]',
    // На совсем узких экранах (до 360 px) название прячем: знак крупный и
    // читается сам, а иначе он налезал бы на переключатель языка.
    nameWrap: 'hidden min-[360px]:flex',
  },
  lg: {
    box: '[--logo-h:80px] [--logo-w:260px] sm:[--logo-h:96px] sm:[--logo-w:340px]',
    mark: 'text-lg sm:text-2xl',
    text: 'text-2xl sm:text-3xl',
    tag: 'text-[10px] tracking-[0.34em] sm:text-xs sm:tracking-[0.38em]',
    nameWrap: 'flex',
  },
} as const;

/**
 * Светящееся LED-кольцо вокруг знака. Рисуется всегда, но скрыто; показывает
 * его атрибут `data-newyear` на <html> (см. NewYearDecor и globals.css).
 *
 * В покое по кольцу медленно бежит тёплый огонёк, оно «дышит». От наведения
 * или касания огонёк разгоняется, кольцо вспыхивает, и от него разлетаются
 * искры. Ссылка логотипа при этом работает как обычно.
 */
function NewYearRing({ children }: { children: React.ReactNode }) {
  const [burst, setBurst] = useState(0);
  const [sparks, setSparks] = useState<
    { id: number; x: number; y: number; dx: number; dy: number; dur: number; r: number }[]
  >([]);
  const lastRef = useRef(0);
  const idRef = useRef(0);

  const poke = () => {
    const now = Date.now();
    if (now - lastRef.current < 500) return;
    lastRef.current = now;
    setBurst((n) => n + 1);

    const fresh = Array.from({ length: 12 }, () => {
      const a = Math.random() * Math.PI * 2;
      return {
        id: ++idRef.current,
        x: 50 + 50 * Math.cos(a), // старт на кромке, % размера знака
        y: 50 + 50 * Math.sin(a),
        dx: Math.round(Math.cos(a) * (14 + Math.random() * 14)),
        dy: Math.round(Math.sin(a) * (14 + Math.random() * 14)),
        dur: 0.6 + Math.random() * 0.6,
        r: 1.2 + Math.random() * 1.6,
      };
    });
    setSparks((f) => [...f, ...fresh]);
    window.setTimeout(() => {
      const ids = new Set(fresh.map((x) => x.id));
      setSparks((f) => f.filter((x) => !ids.has(x.id)));
    }, 1400);
  };

  return (
    <span
      className="relative inline-flex shrink-0"
      onPointerEnter={poke}
      onPointerDown={poke}
    >
      {children}
      <span
        key={burst}
        aria-hidden="true"
        className={cn('ny-ring', burst > 0 && 'ny-ring-burst')}
      />
      <span aria-hidden="true" className="ny-ring-glow" />
      {sparks.map((f) => (
        <i
          key={f.id}
          aria-hidden="true"
          className="ny-spark"
          style={
            {
              left: `${f.x}%`,
              top: `${f.y}%`,
              width: f.r * 2,
              height: f.r * 2,
              '--dx': `${f.dx}px`,
              '--dy': `${f.dy}px`,
              animationDuration: `${f.dur}s`,
            } as React.CSSProperties
          }
        />
      ))}
    </span>
  );
}

/** Высота и ширина знака с учётом настроенного масштаба. */
const SCALED: React.CSSProperties = {
  height: 'calc(var(--logo-h) * var(--logo-scale, 1))',
  maxWidth: 'calc(var(--logo-w) * var(--logo-scale, 1))',
};

/** Квадратный запасной знак «ER» — ширина равна высоте. */
const SCALED_MARK: React.CSSProperties = {
  height: 'calc(var(--logo-h) * var(--logo-scale, 1))',
  width: 'calc(var(--logo-h) * var(--logo-scale, 1))',
};

/**
 * Логотип сайта: загруженная картинка плюс название рядом.
 *
 * Картинка администратора (раздел «Оформление» → «Логотип») обычно эмблема,
 * и надпись внутри неё в шапке не читается. Поэтому рядом ставится название
 * текстом — так бренд виден и на телефоне, и на большом экране.
 * Картинки нет или файл недоступен — остаётся фирменный знак «ER» с тем же
 * названием, поэтому шапка никогда не выглядит пустой.
 */
export function Logo({
  size = 'md',
  className,
  hover = false,
  withName = true,
}: {
  size?: keyof typeof SIZES;
  className?: string;
  /** Лёгкое увеличение при наведении — для кликабельной шапки. */
  hover?: boolean;
  /** Показывать название рядом со знаком. */
  withName?: boolean;
}) {
  const t = useTranslations('nav');
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  const s = SIZES[size];

  // Разметка приходит с сервера, и картинка успевает не загрузиться до
  // гидрации — тогда onError уже некому поймать. Поэтому после монтирования
  // дополнительно проверяем результат загрузки вручную.
  useEffect(() => {
    const el = ref.current;
    if (el && el.complete && el.naturalWidth === 0) setFailed(true);
  }, []);

  return (
    <span className={cn('relative flex items-center gap-2.5 sm:gap-3.5', s.box, className)}>
      <NewYearRing>
      {failed ? (
        <span
          style={SCALED_MARK}
          className={cn(
            'grid shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-accent-soft to-accent-deep font-bold text-ink-950',
            s.mark,
            hover && 'transition-transform duration-300 group-hover:scale-105',
          )}
        >
          ER
        </span>
      ) : (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          ref={ref}
          src={brandUrl('logo')}
          alt="EnRentAuto"
          onError={() => setFailed(true)}
          style={SCALED}
          className={cn(
            // Тень отделяет тёмную эмблему от тёмной шапки.
            'w-auto shrink-0 object-contain drop-shadow-[0_2px_12px_rgba(0,0,0,0.55)]',
            hover && 'transition-transform duration-300 group-hover:scale-105',
          )}
        />
      )}
      </NewYearRing>

      {withName && (
        <span className={cn('flex-col justify-center gap-1', s.nameWrap)}>
          <span
            className={cn(
              'whitespace-nowrap font-semibold leading-none tracking-tight text-white',
              s.text,
            )}
          >
            EnRent<span className="text-accent">Auto</span>
          </span>
          {/* Подпись под названием: «RENT A CAR». Меняется в админке,
              раздел «Тексты сайта» → ключ nav.tagline, для каждого языка свой. */}
          <span
            className={cn(
              'whitespace-nowrap font-medium uppercase leading-none text-accent/70',
              s.tag,
            )}
          >
            {t('tagline')}
          </span>
        </span>
      )}
    </span>
  );
}
