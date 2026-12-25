'use client';

import { useEffect, useRef } from 'react';
import { at, dQuad, hairs, quadWithSag, r1, rng, type Pt, type Quad } from '@/components/Tinsel';

/**
 * Новогодняя мишура на карточке автомобиля.
 *
 * По верхней кромке лежит гирлянда, с неё и с боков свисают отдельные нити
 * (серебро, золото, шампань). Каждая нить: цепочка из нескольких точек,
 * которые тянутся пружиной к своей «спокойной» форме, имеют инерцию и
 * затухание. Поверх цепочки рисуются ворсинки, поэтому нить выглядит
 * пушистой, а не линией.
 *
 *  - Без курсора нити лениво покачиваются от «ветерка» (у каждой своя фаза).
 *  - Курсор рядом с карточкой создаёт поток воздуха: чем ближе нить и чем
 *    быстрее движение мыши, тем сильнее отклонение. После остановки нити
 *    пружинят и возвращаются в исходное положение.
 *  - Единый цикл анимации на всю страницу: он работает только пока на
 *    экране есть видимые карточки, и засыпает при скрытой вкладке.
 *  - Все SVG-элементы создаются один раз при замере размеров, дальше
 *    меняются только атрибуты `d`/`transform` (без React-перерисовок).
 */

const NS = 'http://www.w3.org/2000/svg';
const H = 150; // высота слоя мишуры, px
const SEGMENTS = 5; // точек в нити без якоря

type Pal = { core: string; hairA: string; hairB: string };
const PALS: Pal[] = [
  { core: '#e4ebf4', hairA: '#ffffff', hairB: '#b9c6d6' }, // серебро
  { core: '#e9c862', hairA: '#fff0b8', hairB: '#c8962c' }, // золото
  { core: '#f1dcae', hairA: '#fff6df', hairB: '#d8bf86' }, // шампань
];

type P = { x: number; y: number; px: number; py: number; rx: number; ry: number };
type Orn = { g: SVGGElement; w: number };
type Strand = {
  pts: P[];
  seg: number;
  k: number;
  damp: number;
  amp: number;
  ph: number;
  core: SVGPathElement;
  hA: SVGPathElement;
  hB: SVGPathElement;
  hl: number[];
  orn?: Orn;
};
type Inst = {
  svg: SVGSVGElement;
  host: HTMLElement;
  w: number;
  strands: Strand[];
  visible: boolean;
  rect: DOMRect | null;
};

const insts = new Set<Inst>();
const ptr = { x: -1e4, y: -1e4, vx: 0, vy: 0, t: 0 };
let raf = 0;
let listening = false;
let lastRender = 0;
let acc = 0;
let lastT = 0;
const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const nyOn = () => document.documentElement.hasAttribute('data-newyear');

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  return e;
}

const STAR =
  'M0 -1 L0.29 -0.4 L0.95 -0.31 L0.47 0.15 L0.59 0.81 L0 0.5 L-0.59 0.81 L-0.47 0.15 L-0.95 -0.31 L-0.29 -0.4 Z';
const BELL =
  'M-0.95 0.78 C-0.95 0.2 -0.72 -0.25 -0.7 -0.6 C-0.68 -1 -0.4 -1.12 0 -1.12 C0.4 -1.12 0.68 -1 0.7 -0.6 C0.72 -0.25 0.95 0.2 0.95 0.78 Z';

function defs(id: string) {
  const d = el('defs');
  const g = el('linearGradient', { id: `${id}g`, x1: 0, y1: 0, x2: 1, y2: 1 });
  g.innerHTML =
    '<stop offset="0" stop-color="#fff1b8"/><stop offset=".5" stop-color="#e6c36a"/><stop offset="1" stop-color="#a67c1f"/>';
  const red = el('radialGradient', { id: `${id}r`, cx: '.35', cy: '.3', r: '.8' });
  red.innerHTML =
    '<stop offset="0" stop-color="#ff8f8f"/><stop offset=".45" stop-color="#d21f26"/><stop offset="1" stop-color="#6e0a0e"/>';
  const blue = el('radialGradient', { id: `${id}b`, cx: '.35', cy: '.3', r: '.8' });
  blue.innerHTML =
    '<stop offset="0" stop-color="#b9e0ff"/><stop offset=".45" stop-color="#2f86d6"/><stop offset="1" stop-color="#123e72"/>';
  d.append(g, red, blue);
  return d;
}

function ornament(kind: 'star' | 'bead-r' | 'bead-b' | 'bell', id: string): Orn {
  const g = el('g');
  if (kind === 'star') {
    g.append(
      el('path', {
        d: STAR,
        transform: 'translate(0 6.5) scale(6)',
        fill: '#ffe28a',
        stroke: '#8a6a1c',
        'stroke-width': 0.12,
        'stroke-linejoin': 'round',
      }),
    );
    return { g, w: 12 };
  }
  if (kind === 'bell') {
    const b = el('g', { transform: 'translate(0 8) scale(6.4)' });
    b.append(
      el('path', { d: BELL, fill: `url(#${id}g)`, stroke: '#8a6a1c', 'stroke-width': 0.1 }),
      el('path', { d: 'M-0.9 0.55 H0.9', stroke: '#8a6a1c', 'stroke-width': 0.1, fill: 'none' }),
      el('circle', { cx: 0, cy: 0.95, r: 0.24, fill: '#c99a2e' }),
      el('ellipse', { cx: -0.3, cy: -0.35, rx: 0.12, ry: 0.42, fill: '#fff', opacity: 0.55 }),
    );
    g.append(b);
    return { g, w: 13 };
  }
  const fill = kind === 'bead-r' ? `url(#${id}r)` : `url(#${id}b)`;
  g.append(
    el('rect', { x: -1.8, y: 0.2, width: 3.6, height: 2.4, rx: 0.6, fill: '#c99a2e' }),
    el('circle', { cx: 0, cy: 6.6, r: 4.6, fill }),
    el('circle', { cx: -1.5, cy: 5, r: 1.3, fill: '#fff', opacity: 0.7 }),
  );
  return { g, w: 10 };
}

function build(inst: Inst) {
  const { svg, host } = inst;
  const w = Math.round(host.clientWidth);
  inst.w = w;
  inst.strands = [];
  svg.replaceChildren();
  if (w < 140) return;

  const id = `nyc${Math.random().toString(36).slice(2, 7)}`;
  const rnd = rng(Math.round(w * 17 + host.clientHeight));
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(H));
  svg.setAttribute('viewBox', `0 0 ${w} ${H}`);
  svg.append(defs(id));

  // ── гирлянда по верхней кромке: три провиса ──
  const th = 2.3;
  const top = 3.2;
  const x1 = w / 3;
  const x2 = (2 * w) / 3;
  const xs = [-6, x1, x2, w + 6];
  const ys = [top, top + 0.6, top + 0.6, top];
  const depth = Math.min(Math.max(w * 0.035, 8), 13);
  const quads: Quad[] = [];
  for (let i = 0; i < 3; i++) {
    const d = i === 1 ? depth : depth * 0.75;
    quads.push(quadWithSag({ x: xs[i], y: ys[i] }, { x: xs[i + 1], y: ys[i + 1] }, d));
  }
  const rope = el('g');
  const dRope = quads.map(dQuad).join('');
  rope.append(
    el('path', {
      d: dRope,
      fill: 'none',
      stroke: 'rgba(0,0,0,.45)',
      'stroke-width': th * 1.5,
      'stroke-linecap': 'round',
      transform: `translate(0 ${r1(th * 0.55)})`,
    }),
    el('path', { d: dRope, fill: 'none', stroke: '#dfe7f1', 'stroke-width': th, 'stroke-linecap': 'round' }),
    el('path', {
      d: dRope,
      class: 'ny-tw',
      fill: 'none',
      stroke: '#e6c36a',
      'stroke-width': th,
      'stroke-dasharray': `${r1(th * 1.3)} ${r1(th * 1.3)}`,
    }),
  );
  const hr = hairs(quads, th, rnd);
  rope.append(
    el('path', { d: hr.silver, fill: 'none', stroke: '#f4f8fc', 'stroke-width': 0.8, 'stroke-linecap': 'round' }),
    el('path', { d: hr.gold, class: 'ny-tw', fill: 'none', stroke: '#f0cf78', 'stroke-width': 0.8, 'stroke-linecap': 'round' }),
  );
  svg.append(rope);

  // ── точки, откуда свисают нити ──
  type Anchor = { p: Pt; len: number; sideDir: number; orn?: 'star' | 'bead-r' | 'bead-b' | 'bell' };
  const anchors: Anchor[] = [];
  const badgeZone = (x: number) => (x > 12 && x < 66) || (x > w - 68 && x < w - 10);
  // по бокам: длинные
  anchors.push({ p: { x: 5, y: top + 1 }, len: 96, sideDir: -1, orn: 'bell' });
  anchors.push({ p: { x: 11, y: top + 4 }, len: 52, sideDir: -1 });
  anchors.push({ p: { x: w - 5, y: top + 1 }, len: 92, sideDir: 1, orn: 'star' });
  anchors.push({ p: { x: w - 11, y: top + 4 }, len: 48, sideDir: 1 });
  // по верху: короткие и средние, вдоль гирлянды
  const per = 8; // анкеров на провис
  quads.forEach((q, qi) => {
    for (let j = 1; j < per; j++) {
      const t = j / per;
      const p = at(q, t + (rnd() - 0.5) * 0.05);
      if (p.x < 16 || p.x > w - 16) continue;
      let len = 16 + rnd() * 34;
      if (badgeZone(p.x)) len = 6 + rnd() * 5;
      const mid = Math.abs(t - 0.5) < 0.1;
      anchors.push({
        p,
        len,
        sideDir: (p.x - w / 2) / w,
        orn: mid && qi === 1 ? (qi % 2 ? 'bead-r' : 'bead-b') : undefined,
      });
    }
  });
  // два подвеса по бокам центрального провиса: звезда и бусина
  anchors.push({ p: at(quads[0], 0.5), len: 24, sideDir: 0, orn: 'bead-b' });
  anchors.push({ p: at(quads[2], 0.5), len: 22, sideDir: 0, orn: 'bead-r' });

  // ── нити ──
  const groups = PALS.map((_, i) => {
    const g = el('g', { class: 'ny-csh', style: `--td:${-i * 1.1}s` });
    svg.append(g);
    return g;
  });
  const ornLayer = el('g');

  for (const a of anchors) {
    const pi = Math.floor(rnd() * PALS.length);
    const pal = PALS[pi];
    const seg = a.len / SEGMENTS;
    // «спокойная» форма: чуть наружу и с лёгким изгибом
    const lean = a.sideDir * (0.12 + rnd() * 0.16) + (rnd() - 0.5) * 0.12;
    const curl = (rnd() - 0.5) * 0.22;
    const pts: P[] = [];
    let x = a.p.x;
    let y = a.p.y;
    let ang = lean;
    for (let i = 0; i <= SEGMENTS; i++) {
      pts.push({ x, y, px: x, py: y, rx: x, ry: y });
      x += Math.sin(ang) * seg;
      y += Math.cos(ang) * seg;
      ang += curl;
    }
    const g = el('g');
    const core = el('path', { fill: 'none', stroke: pal.core, 'stroke-width': r1(0.9 + rnd() * 0.7), 'stroke-linecap': 'round' });
    const hA = el('path', { fill: 'none', stroke: pal.hairA, 'stroke-width': 0.75, 'stroke-linecap': 'round' });
    const hB = el('path', { fill: 'none', stroke: pal.hairB, 'stroke-width': 0.75, 'stroke-linecap': 'round' });
    g.append(hB, core, hA);
    groups[pi].append(g);

    const n = Math.max(6, Math.round(a.len / 2.3));
    const hl = Array.from({ length: 24 }, () => 1.8 + rnd() * 2.8);
    const s: Strand = {
      pts,
      seg,
      k: 0.05 + rnd() * 0.035,
      damp: 0.945 + rnd() * 0.03,
      amp: 0.09 + rnd() * 0.13,
      ph: rnd() * 6.28,
      core,
      hA,
      hB,
      hl: hl.slice(0, Math.min(24, n)),
    };
    if (a.orn) {
      s.orn = ornament(a.orn, id);
      ornLayer.append(s.orn.g);
    }
    inst.strands.push(s);
  }
  svg.append(ornLayer);

  // блёстки на гирлянде
  for (let i = 0; i < 6; i++) {
    const q = quads[i % 3];
    const p = at(q, 0.12 + rnd() * 0.76);
    const sz = 6 + rnd() * 3;
    const gl = el('path', {
      class: 'ny-tglint',
      style: `--td:${-(i * 0.6 + rnd() * 0.4)}s`,
      d: `M${r1(p.x)} ${r1(p.y - sz / 2)}L${r1(p.x + sz * 0.12)} ${r1(p.y - sz * 0.12)}L${r1(p.x + sz / 2)} ${r1(p.y)}L${r1(p.x + sz * 0.12)} ${r1(p.y + sz * 0.12)}L${r1(p.x)} ${r1(p.y + sz / 2)}L${r1(p.x - sz * 0.12)} ${r1(p.y + sz * 0.12)}L${r1(p.x - sz / 2)} ${r1(p.y)}L${r1(p.x - sz * 0.12)} ${r1(p.y - sz * 0.12)}Z`,
      fill: '#fff',
    });
    svg.append(gl);
  }
  for (const s of inst.strands) draw(s);
}

function draw(s: Strand) {
  const p = s.pts;
  const n = p.length - 1;
  // осевая линия: сглаженная кривая по цепочке
  let d = `M${p[0].x.toFixed(1)} ${p[0].y.toFixed(1)}`;
  for (let i = 1; i < n; i++) {
    const mx = (p[i].x + p[i + 1].x) / 2;
    const my = (p[i].y + p[i + 1].y) / 2;
    d += `Q${p[i].x.toFixed(1)} ${p[i].y.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  d += `L${p[n].x.toFixed(1)} ${p[n].y.toFixed(1)}`;
  s.core.setAttribute('d', d);

  // ворс: короткие чёрточки по обе стороны, чуть наклонены к кончику
  let a = '';
  let b = '';
  let h = 0;
  const per = Math.max(2, Math.round(s.seg / 2.3));
  for (let i = 0; i < n; i++) {
    const dx = p[i + 1].x - p[i].x;
    const dy = p[i + 1].y - p[i].y;
    const L = Math.hypot(dx, dy) || 1;
    const tx = dx / L;
    const ty = dy / L;
    for (let j = 0; j < per; j++) {
      const t = (j + 0.5) / per;
      const x = p[i].x + dx * t;
      const y = p[i].y + dy * t;
      const side = h % 2 ? 1 : -1;
      const len = s.hl[h % s.hl.length] * (1 - (i / n) * 0.25);
      const ex = x + (-ty * side + tx * 0.45) * len;
      const ey = y + (tx * side + ty * 0.45) * len;
      const seg = `M${x.toFixed(1)} ${y.toFixed(1)}L${ex.toFixed(1)} ${ey.toFixed(1)}`;
      if (h % 3 === 0) b += seg;
      else a += seg;
      h++;
    }
  }
  s.hA.setAttribute('d', a);
  s.hB.setAttribute('d', b);

  if (s.orn) {
    const e = p[n];
    const q = p[n - 1];
    const deg = (Math.atan2(-(e.x - q.x), e.y - q.y) * 180) / Math.PI;
    s.orn.g.setAttribute('transform', `translate(${e.x.toFixed(1)} ${e.y.toFixed(1)}) rotate(${deg.toFixed(1)})`);
  }
}

const R = 78; // радиус влияния курсора, px

function step(inst: Inst, t: number) {
  const r = inst.rect;
  if (!r) return;
  const cx = ptr.x - r.left;
  const cy = ptr.y - r.top;
  const near = cx > -R && cx < r.width + R && cy > -R && cy < H + R;
  const gust = Math.sin(t * 0.0009) * 0.6 + Math.sin(t * 0.00213 + 1.3) * 0.4;
  for (const s of inst.strands) {
    const pts = s.pts;
    const nn = pts.length - 1;
    const wave = Math.sin(t * 0.0016 + s.ph + pts[0].x * 0.018);
    for (let i = 1; i <= nn; i++) {
      const p = pts[i];
      const k = (s.k * (1.25 - (i / nn) * 0.7));
      const wnd = ((wave * 0.7 + gust * 0.5) * s.amp * i) / nn;
      let ax = (p.rx - p.x) * k + wnd;
      let ay = (p.ry - p.y) * k;
      if (near) {
        const dx = p.x - cx;
        const dy = p.y - cy;
        const dist = Math.hypot(dx, dy);
        if (dist < R) {
          const f = (1 - dist / R) ** 2;
          const sp = Math.min(Math.hypot(ptr.vx, ptr.vy), 60);
          // поток воздуха по ходу движения + мягкое «выдувание» от курсора
          ax += ptr.vx * 0.05 * f + (dx / (dist || 1)) * (0.05 + sp * 0.018) * f;
          ay += ptr.vy * 0.022 * f + (dy / (dist || 1)) * (0.02 + sp * 0.006) * f;
        }
      }
      const vx = (p.x - p.px) * s.damp;
      const vy = (p.y - p.py) * s.damp;
      p.px = p.x;
      p.py = p.y;
      p.x += vx + ax;
      p.y += vy + ay;
    }
    // нить не растягивается и не сжимается
    for (let it = 0; it < 2; it++) {
      for (let i = 1; i <= nn; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 1;
        const diff = (d - s.seg) / d;
        if (i === 1) {
          b.x -= dx * diff;
          b.y -= dy * diff;
        } else {
          a.x += dx * diff * 0.5;
          a.y += dy * diff * 0.5;
          b.x -= dx * diff * 0.5;
          b.y -= dy * diff * 0.5;
        }
      }
    }
  }
}

function tick(now: number) {
  raf = 0;
  const live = [...insts].filter((i) => i.visible);
  if (!live.length || document.hidden || !nyOn()) return;

  const moving = Math.hypot(ptr.vx, ptr.vy) > 0.4;
  raf = requestAnimationFrame(tick);
  // в покое рисуем 30 кадров в секунду, при движении мыши — каждый кадр
  if (!moving && now - lastRender < 30) return;
  lastRender = now;

  const dt = Math.min(now - (lastT || now), 64);
  lastT = now;
  acc += dt;
  let steps = 0;
  while (acc >= 16.67 && steps < 3) {
    acc -= 16.67;
    steps++;
  }
  if (acc > 33) acc = 0;
  for (const inst of live) {
    inst.rect = inst.svg.getBoundingClientRect();
    for (let i = 0; i < Math.max(steps, 1); i++) step(inst, now);
    for (const s of inst.strands) draw(s);
  }
  ptr.vx *= 0.86;
  ptr.vy *= 0.86;
}

function wake() {
  if (!raf && insts.size) {
    lastT = 0;
    raf = requestAnimationFrame(tick);
  }
}

function onMove(e: PointerEvent) {
  const dt = ptr.t ? Math.max(6, e.timeStamp - ptr.t) : 16;
  const f = 16 / dt;
  ptr.vx = ptr.vx * 0.4 + (e.clientX - (ptr.x < -9e3 ? e.clientX : ptr.x)) * f * 0.6;
  ptr.vy = ptr.vy * 0.4 + (e.clientY - (ptr.y < -9e3 ? e.clientY : ptr.y)) * f * 0.6;
  ptr.x = e.clientX;
  ptr.y = e.clientY;
  ptr.t = e.timeStamp;
  wake();
}
function onLeave() {
  ptr.x = ptr.y = -1e4;
  ptr.t = 0;
}
function onVis() {
  if (!document.hidden) wake();
}

function listen(on: boolean) {
  if (on === listening) return;
  listening = on;
  if (on) {
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('mouseleave', onLeave);
    document.addEventListener('visibilitychange', onVis);
  } else {
    window.removeEventListener('pointermove', onMove);
    document.documentElement.removeEventListener('mouseleave', onLeave);
    document.removeEventListener('visibilitychange', onVis);
  }
}

export function CardTinsel() {
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svg = ref.current;
    const host = svg?.parentElement;
    if (!svg || !host) return;
    const inst: Inst = { svg, host, w: 0, strands: [], visible: false, rect: null };
    insts.add(inst);
    const still = reduce();
    if (!still) listen(true);

    let br = 0;
    const rebuild = () => {
      br = 0;
      build(inst);
      wake();
    };
    const sched = () => {
      if (!br) br = requestAnimationFrame(rebuild);
    };
    sched();
    const ro = new ResizeObserver(() => {
      if (Math.round(host.clientWidth) !== inst.w) sched();
    });
    ro.observe(host);
    const io = new IntersectionObserver(
      (es) => {
        inst.visible = es.some((e) => e.isIntersecting) && !still;
        if (inst.visible) wake();
      },
      { rootMargin: '80px' },
    );
    io.observe(host);
    // переключатель режима «Новый год» меняет атрибут на <html>
    const mo = new MutationObserver(wake);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-newyear'] });

    return () => {
      insts.delete(inst);
      if (!insts.size) {
        listen(false);
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      }
      if (br) cancelAnimationFrame(br);
      ro.disconnect();
      io.disconnect();
      mo.disconnect();
    };
  }, []);

  return <svg ref={ref} aria-hidden="true" focusable="false" className="ny-tinsel ny-tinsel-card" />;
}
