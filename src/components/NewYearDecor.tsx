'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from '@/i18n/navigation';
import { isNewYearActive, type NewYearMode } from '@/lib/newYear';

const COLORS = ['#ff4d4d', '#ffd24d', '#4dd2ff', '#7dff7d', '#ff7ad9'];
const BULBS = 24;

/**
 * Новогоднее оформление витрины: гирлянда над шапкой и снегопад.
 * Шапка на логотипе рисуется самим Logo и включается атрибутом
 * `data-newyear` на <html> — его ставит этот компонент.
 *
 * Оформление временное: режим берётся из админки, а в режиме «авто» дата
 * проверяется в браузере (по Баку), так что страницы не нужно пересобирать.
 * В админке ничего не рисуется. Снег стоит на паузе, когда вкладка скрыта,
 * и вовсе не включается при «уменьшить анимацию» в системе.
 */
export function NewYearDecor({ mode }: { mode: NewYearMode }) {
  const pathname = usePathname();
  const [active, setActive] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const on = isNewYearActive(mode) && !pathname.startsWith('/admin');
    setActive(on);
    if (on) document.documentElement.dataset.newyear = '1';
    else delete document.documentElement.dataset.newyear;
    return () => {
      delete document.documentElement.dataset.newyear;
    };
  }, [mode, pathname]);

  useEffect(() => {
    if (!active) return;
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let w = 0;
    let h = 0;
    let raf = 0;
    let flakes: { x: number; y: number; r: number; v: number; d: number; p: number }[] = [];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      el.width = w * dpr;
      el.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Меньше хлопьев на узких экранах и слабых устройствах.
      const count = w < 640 ? 28 : 60;
      flakes = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 1 + Math.random() * 2.4,
        v: 0.35 + Math.random() * 0.9,
        d: Math.random() * Math.PI * 2,
        p: 0.4 + Math.random() * 0.5,
      }));
    };

    const frame = () => {
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += f.v;
        f.d += 0.012;
        f.x += Math.sin(f.d) * 0.35;
        if (f.y > h + 4) {
          f.y = -4;
          f.x = Math.random() * w;
        }
        ctx.beginPath();
        ctx.fillStyle = `rgba(255,255,255,${f.p})`;
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    };

    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(frame);
    };

    resize();
    raf = requestAnimationFrame(frame);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [active]);

  if (!active) return null;

  return (
    <div aria-hidden="true">
      {/* Снег поверх страницы, но под шапкой и не мешает кликам. */}
      <canvas ref={canvas} className="pointer-events-none fixed inset-0 z-40 h-full w-full" />

      {/* Гирлянда по верхнему краю экрана. */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-6 overflow-hidden">
        <svg className="absolute inset-x-0 top-0 h-6 w-full" preserveAspectRatio="none" viewBox="0 0 1000 24">
          <path d="M0 2 Q 20.8 14 41.6 2 T 83.3 2 T 125 2 T 166.6 2 T 208.3 2 T 250 2 T 291.6 2 T 333.3 2 T 375 2 T 416.6 2 T 458.3 2 T 500 2 T 541.6 2 T 583.3 2 T 625 2 T 666.6 2 T 708.3 2 T 750 2 T 791.6 2 T 833.3 2 T 875 2 T 916.6 2 T 958.3 2 T 1000 2" fill="none" stroke="#1f3d2b" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="ny-bulbs absolute inset-x-0 top-0 flex h-6 justify-between">
          {Array.from({ length: BULBS }, (_, i) => (
            <span
              key={i}
              className="ny-bulb"
              style={{
                background: COLORS[i % COLORS.length],
                color: COLORS[i % COLORS.length],
                animationDelay: `${(i % 6) * 0.35}s`,
                marginTop: i % 2 === 0 ? 5 : 1,
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
