'use client';

import { useEffect, useRef } from 'react';

/**
 * Мелкий снегопад на фоне сайта (холст на весь экран, клики не перехватывает).
 * Работает только пока на <html> стоит `data-newyear`, на паузе при скрытой
 * вкладке, а при «уменьшить движение» не запускается совсем.
 * Снежинки мелкие и полупрозрачные, чтобы не мешать чтению.
 */
type Flake = { x: number; y: number; r: number; v: number; a: number; ph: number; sw: number };

export function Snowfall() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let w = 0;
    let h = 0;
    let flakes: Flake[] = [];
    let raf = 0;
    let last = 0;
    const on = () => document.documentElement.hasAttribute('data-newyear');

    const make = (initial: boolean): Flake => ({
      x: Math.random() * w,
      y: initial ? Math.random() * h : -6,
      r: 0.7 + Math.random() * 1.6,
      v: 18 + Math.random() * 34,
      a: 0.25 + Math.random() * 0.5,
      ph: Math.random() * 6.28,
      sw: 6 + Math.random() * 14,
    });

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.min(110, Math.round((w * h) / (w < 640 ? 9000 : 14000)));
      flakes = Array.from({ length: n }, () => make(true));
    };

    const frame = (t: number) => {
      raf = 0;
      if (document.hidden || !on()) {
        ctx.clearRect(0, 0, w, h);
        return;
      }
      raf = requestAnimationFrame(frame);
      const dt = Math.min((t - (last || t)) / 1000, 0.05);
      last = t;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#fff';
      for (const f of flakes) {
        f.y += f.v * dt;
        const x = f.x + Math.sin(t * 0.0006 + f.ph) * f.sw;
        if (f.y > h + 6) Object.assign(f, make(false));
        ctx.globalAlpha = f.a;
        ctx.beginPath();
        ctx.arc(x, f.y, f.r, 0, 6.2832);
        ctx.fill();
      }
    };
    const wake = () => {
      if (!raf && on() && !document.hidden) {
        last = 0;
        raf = requestAnimationFrame(frame);
      }
    };

    resize();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', wake);
    const mo = new MutationObserver(wake);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-newyear'] });
    wake();
    return () => {
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', wake);
      mo.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="ny-snow"
    />
  );
}
