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
 * Шапка Деда Мороза на знаке. Рисуется всегда, но скрыта; показывает её
 * атрибут `data-newyear` на <html> (см. NewYearDecor и globals.css).
 *
 * Живая: в покое слегка качается, помпон болтается. Если к ней прикоснуться
 * (наведение, касание, клик), колпак трясётся и с него сыплется снег.
 * Нажатие на шапку не уводит по ссылке логотипа: это игрушка, а не кнопка.
 */
function SantaHat() {
  const [shake, setShake] = useState(0);
  const [flakes, setFlakes] = useState<{ id: number; x: number; dx: number; dur: number; r: number }[]>([]);
  const lastRef = useRef(0);
  const idRef = useRef(0);

  const poke = () => {
    const now = Date.now();
    if (now - lastRef.current < 450) return;
    lastRef.current = now;
    setShake((n) => n + 1);

    const fresh = Array.from({ length: 9 }, () => ({
      id: ++idRef.current,
      x: 8 + Math.random() * 84, // % ширины шапки
      dx: Math.round((Math.random() - 0.5) * 22),
      dur: 0.9 + Math.random() * 0.7,
      r: 1.5 + Math.random() * 1.8,
    }));
    setFlakes((f) => [...f, ...fresh]);
    window.setTimeout(() => {
      const ids = new Set(fresh.map((x) => x.id));
      setFlakes((f) => f.filter((x) => !ids.has(x.id)));
    }, 1800);
  };

  return (
    <span
      key={shake}
      aria-hidden="true"
      onPointerEnter={poke}
      onPointerDown={poke}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className={cn('ny-hat absolute z-10', shake > 0 && 'ny-hat-shake')}
      style={{
        width: 'calc(var(--logo-h) * var(--logo-scale, 1) * 0.78)',
        left: 'calc(var(--logo-h) * var(--logo-scale, 1) * 0.1)',
        top: 'calc(var(--logo-h) * var(--logo-scale, 1) * -0.33)',
      }}
    >
      <svg viewBox="0 0 80 60" className="ny-hat-sway block w-full">
        {/* колпак: основание по меховой кромке, кончик падает вправо */}
        <path
          d="M10 46 C 12 26 26 11 44 9 C 56 8 66 13 70 24 C 72 30 72 38 72 46 Z"
          fill="#d62828"
        />
        <path d="M10 46 C 12 26 26 11 44 9" fill="none" stroke="#b51d1d" strokeWidth="2" />
        {/* помпон болтается на кончике */}
        <g className="ny-pom">
          <circle cx="70" cy="22" r="7" fill="#fff" />
        </g>
        {/* меховая кромка */}
        <rect x="4" y="42" width="72" height="14" rx="7" fill="#fff" />
        <rect x="4" y="42" width="72" height="14" rx="7" fill="none" stroke="#e4e4e4" strokeWidth="1" />
      </svg>
      {flakes.map((f) => (
        <i
          key={f.id}
          className="ny-flake"
          style={
            {
              left: `${f.x}%`,
              width: f.r * 2,
              height: f.r * 2,
              '--dx': `${f.dx}px`,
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
      {size !== 'sm' && <SantaHat />}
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
