'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Новогодняя мишура на надписях логотипа.
 *
 * Слой рисуется поверх текста и ничего в нём не заменяет: надпись остаётся
 * обычным текстом, меняется только то, что поверх неё лежит прозрачный SVG.
 *
 * Мишура «висит» на буквах по-настоящему. Шрифт зависит от устройства
 * (Inter, SF, Segoe, Roboto), поэтому положение букв не задано числами, а
 * измеряется в браузере: у каждого знака берётся его место и верхняя кромка
 * глифа. Нитка ложится на верхушки заглавных букв и провисает между ними,
 * причём провис всегда считается так, чтобы нитка не заходила на строчные
 * буквы и не мешала чтению.
 *
 * Анимация только на прозрачности и повороте нескольких элементов; ни
 * таймеров, ни requestAnimationFrame-циклов. При «уменьшить движение»
 * всё стоит на месте (см. globals.css).
 */

export type Pt = { x: number; y: number };
type Glyph = { ch: string; x: number; w: number; top: number; space: boolean };
export type Quad = { p0: Pt; c: Pt; p1: Pt };

type Pendant = {
  kind: 'star' | 'bell' | 'bead';
  x: number;
  y: number;
  s: number;
  len: number;
  color: string;
  delay: number;
};

type Model = {
  w: number;
  h: number;
  th: number;
  shadow: string;
  core: string;
  gold: string[];
  hairsSilver: string;
  hairsGold: string;
  glints: { x: number; y: number; s: number; delay: number }[];
  pendants: Pendant[];
};

/** Небольшой детерминированный генератор: одна и та же мишура при каждой отрисовке. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const r1 = (n: number) => Math.round(n * 10) / 10;

export function at(q: Quad, t: number): Pt {
  const m = 1 - t;
  return {
    x: m * m * q.p0.x + 2 * m * t * q.c.x + t * t * q.p1.x,
    y: m * m * q.p0.y + 2 * m * t * q.c.y + t * t * q.p1.y,
  };
}

export const dQuad = (q: Quad) =>
  `M${r1(q.p0.x)} ${r1(q.p0.y)}Q${r1(q.c.x)} ${r1(q.c.y)} ${r1(q.p1.x)} ${r1(q.p1.y)}`;

/** Провис между двумя точками нитки: максимальный, при котором нитка не задевает буквы под ней. */
function sagFor(p0: Pt, p1: Pt, below: Glyph[], maxDepth: number, margin: number): number {
  const dx = p1.x - p0.x;
  if (dx <= 0) return 0;
  const my = (p0.y + p1.y) / 2;
  for (let d = maxDepth; d > 0.2; d -= 0.25) {
    const cy = my + 2 * d;
    let ok = true;
    for (const g of below) {
      for (const k of [0, 0.5, 1]) {
        const gx = g.x + g.w * k;
        const t = Math.min(1, Math.max(0, (gx - p0.x) / dx));
        const m = 1 - t;
        const y = m * m * p0.y + 2 * m * t * cy + t * t * p1.y;
        if (y > g.top - margin) ok = false;
      }
    }
    if (ok) return d;
  }
  return 0;
}

export function quadWithSag(p0: Pt, p1: Pt, depth: number): Quad {
  return { p0, p1, c: { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 + 2 * depth } };
}

/** Ворсинки мишуры вдоль всех отрезков: короткие чёрточки в разные стороны. */
export function hairs(quads: Quad[], th: number, rnd: () => number) {
  let silver = '';
  let gold = '';
  const step = Math.max(th * 1.15, 1.6);
  let n = 0;
  for (const q of quads) {
    // длина дуги по ломаной
    const N = 24;
    const pts: Pt[] = [];
    for (let i = 0; i <= N; i++) pts.push(at(q, i / N));
    let carry = step * rnd();
    for (let i = 1; i <= N; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const seg = Math.hypot(b.x - a.x, b.y - a.y);
      if (seg === 0) continue;
      const tx = (b.x - a.x) / seg;
      const ty = (b.y - a.y) / seg;
      let pos = carry;
      while (pos <= seg) {
        const px = a.x + tx * pos;
        const py = a.y + ty * pos;
        // нормаль плюс случайный разворот: ворс торчит в обе стороны
        const side = rnd() < 0.5 ? -1 : 1;
        const ang = (rnd() - 0.5) * 1.9;
        const nx = -ty * side;
        const ny = tx * side;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const dx = nx * ca - ny * sa;
        let dy = nx * sa + ny * ca;
        let len = Math.max(th * 0.95, 1.1) * (0.75 + rnd() * 0.9);
        if (dy > 0) len *= 0.55; // вниз короче, чтобы не лезть на буквы
        dy = dy;
        const seg2 = `M${r1(px)} ${r1(py)}l${r1(dx * len)} ${r1(dy * len)}`;
        if (n++ % 5 < 3) silver += seg2;
        else gold += seg2;
        pos += step * (0.7 + rnd() * 0.6);
      }
      carry = pos - seg;
    }
  }
  return { silver, gold };
}

function pointOn(quads: Quad[], rnd: () => number): Pt {
  const q = quads[Math.floor(rnd() * quads.length)];
  return at(q, 0.15 + rnd() * 0.7);
}

type Measured = {
  glyphs: Glyph[];
  u: number;
  capTop: number; // верх заглавной буквы относительно блока
  w: number;
  h: number;
};

/** Замеряет каждый знак надписи: левый край, ширину и верх самого глифа. */
function measure(el: HTMLElement): Measured | null {
  const box = el.getBoundingClientRect();
  if (box.width < 8 || box.height < 4) return null;
  const cs = getComputedStyle(el);
  const fs = parseFloat(cs.fontSize);
  if (!fs) return null;
  const upper = cs.textTransform === 'uppercase';

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${fs}px ${cs.fontFamily}`;

  const ref = ctx.measureText('H');
  const capH = ref.actualBoundingBoxAscent || fs * 0.72;

  const glyphs: Glyph[] = [];
  let capTop = Infinity;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const text = node.textContent ?? '';
    for (let i = 0; i < text.length; i++) {
      const raw = text[i];
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const rc = range.getBoundingClientRect();
      if (rc.width === 0 && rc.height === 0) continue;
      const space = /\s/.test(raw);
      const ch = upper ? raw.toUpperCase() : raw;
      const m = ctx.measureText(ch);
      const asc =
        typeof m.fontBoundingBoxAscent === 'number' ? m.fontBoundingBoxAscent : rc.height * 0.8;
      const glyphAsc = m.actualBoundingBoxAscent || capH;
      const top = rc.top - box.top + asc - glyphAsc;
      const x = rc.left - box.left;
      glyphs.push({ ch, x, w: rc.width, top, space });
      if (!space) {
        const refAsc =
          typeof ref.fontBoundingBoxAscent === 'number' ? ref.fontBoundingBoxAscent : rc.height * 0.8;
        capTop = Math.min(capTop, rc.top - box.top + refAsc - capH);
      }
    }
  }
  if (glyphs.filter((g) => !g.space).length === 0 || !isFinite(capTop)) return null;
  return { glyphs, u: fs, capTop, w: box.width, h: box.height };
}

const isUpperLetter = (c: string) => c !== c.toLowerCase() && c === c.toUpperCase();

/**
 * Мишура на «EnRentAuto»: нитка лежит на верхушках заглавных E, R, A и
 * провисает над строчными. Концы свисают: слева коротко, справа за «o»
 * длиннее, с колокольчиком.
 */
function buildWord(m: Measured, seedKey: number): Model {
  const { glyphs, u } = m;
  const rnd = rng(seedKey);
  const th = Math.max(u * 0.075, 1.2);
  const letters = glyphs.filter((g) => !g.space);
  const first = letters[0];
  const last = letters[letters.length - 1];

  // Опоры: верхушки заглавных. «A» — по острию, остальные — у левой стойки.
  const anchors = letters
    .map((g, i) => ({ g, i }))
    .filter(({ g }) => isUpperLetter(g.ch))
    .map(({ g, i }) => ({
      i,
      p: { x: g.x + g.w * (g.ch === 'A' ? 0.5 : 0.3), y: g.top - th * 0.45 },
    }));
  if (anchors.length === 0) {
    anchors.push({ i: 0, p: { x: first.x + first.w * 0.3, y: first.top - th * 0.45 } });
  }

  const quads: Quad[] = [];
  const margin = Math.max(u * 0.06, 1.1);

  // Левый конец: свободно свисает слева от первой буквы и поднимается на «E».
  const a0 = anchors[0].p;
  const startPt = { x: a0.x - u * 0.34, y: a0.y + u * 0.2 };
  quads.push({
    p0: startPt,
    p1: a0,
    c: { x: a0.x - u * 0.16, y: a0.y + u * 0.2 },
  });

  // Между опорами нитка провисает ровно настолько, насколько позволяют строчные.
  const dips: { q: Quad; depth: number }[] = [];
  for (let k = 0; k < anchors.length - 1; k++) {
    const p0 = anchors[k].p;
    const p1 = anchors[k + 1].p;
    const below = letters.filter((_, i) => i > anchors[k].i && i < anchors[k + 1].i);
    const depth = sagFor(p0, p1, below, u * 0.3, margin);
    const q = quadWithSag(p0, p1, depth);
    quads.push(q);
    dips.push({ q, depth });
  }

  // От последней опоры (острие «A») к «o» и дальше свисающий хвост.
  const lastA = anchors[anchors.length - 1];
  const tailBelow = letters.filter((_, i) => i > lastA.i);
  const endTop = { x: last.x + last.w * 0.62, y: last.top - th * 0.45 };
  const depthEnd = sagFor(lastA.p, endTop, tailBelow.slice(0, -1), u * 0.3, margin);
  const qEnd = quadWithSag(lastA.p, endTop, depthEnd);
  quads.push(qEnd);
  dips.push({ q: qEnd, depth: depthEnd });

  const right = last.x + last.w;
  const tailEnd = { x: right + u * 0.3, y: last.top + u * 0.62 };
  quads.push({
    p0: endTop,
    p1: tailEnd,
    c: { x: right + u * 0.34, y: last.top - th * 1.2 },
  });

  const hr = hairs(quads, th, rnd);

  const pendants: Pendant[] = [];
  // Колокольчик на правом хвосте.
  pendants.push({
    kind: 'bell',
    x: tailEnd.x,
    y: tailEnd.y,
    s: u * 0.34,
    len: u * 0.1,
    color: '#e6c36a',
    delay: -0.4,
  });
  // Бусина на левом хвосте.
  pendants.push({
    kind: 'bead',
    x: startPt.x,
    y: startPt.y,
    s: u * 0.17,
    len: u * 0.08,
    color: '#c4161c',
    delay: -1.7,
  });
  // На провисах: подвеска ровно такого размера, чтобы не дойти до букв.
  const kinds: Pendant['kind'][] = ['star', 'bead', 'star'];
  const colors = ['#ffe28a', '#7cc4ff', '#ffe28a'];
  dips.forEach((d, i) => {
    if (d.depth < u * 0.09) return;
    const mid = at(d.q, 0.5);
    const free = d.depth * 0.9;
    const s = Math.min(u * 0.2, free * 1.6);
    if (s < Math.max(u * 0.1, 2.4)) return;
    pendants.push({
      kind: kinds[i % kinds.length],
      x: mid.x,
      y: mid.y + th * 0.2,
      s,
      len: Math.min(free * 0.35, u * 0.05),
      color: colors[i % colors.length],
      delay: -(1 + i * 1.3),
    });
  });

  const glints = Array.from({ length: 6 }, (_, i) => {
    const p = pointOn(quads, rnd);
    return { x: p.x, y: p.y, s: Math.max(u * 0.2, 3.4), delay: -(i * 0.55 + rnd() * 0.3) };
  });

  return {
    w: m.w,
    h: m.h,
    th,
    shadow: quads.map(dQuad).join(''),
    core: quads.map(dQuad).join(''),
    gold: quads.map(dQuad),
    hairsSilver: hr.silver,
    hairsGold: hr.gold,
    glints,
    pendants,
  };
}

/**
 * Мишура на подписи «RENT A CAR»: все буквы одной высоты, поэтому нитка
 * ложится вдоль верхушек и провисает в промежутках между словами.
 */
function buildTag(m: Measured, seedKey: number): Model {
  const { glyphs, u } = m;
  const rnd = rng(seedKey + 77);
  const th = Math.max(u * 0.11, 1);
  const y = m.capTop - th * 0.6;
  const letters = glyphs.filter((g) => !g.space);
  const first = letters[0];
  const last = letters[letters.length - 1];

  const quads: Quad[] = [];
  let cur: Pt = { x: first.x - u * 0.34, y: y + u * 0.32 };
  const startPt = cur;
  const firstTop: Pt = { x: first.x + first.w * 0.15, y };
  quads.push({ p0: cur, p1: firstTop, c: { x: first.x - u * 0.05, y: y + u * 0.25 } });
  cur = firstTop;

  const gaps: Quad[] = [];
  for (let i = 0; i < glyphs.length; i++) {
    const g = glyphs[i];
    if (!g.space) continue;
    const prev = glyphs.slice(0, i).reverse().find((x) => !x.space);
    const next = glyphs.slice(i + 1).find((x) => !x.space);
    if (!prev || !next) continue;
    const from: Pt = { x: prev.x + prev.w * 0.85, y };
    const to: Pt = { x: next.x + next.w * 0.15, y };
    if (to.x - from.x < u * 0.3) continue;
    // по верхушкам до края слова, затем провис через пробел
    quads.push({ p0: cur, p1: from, c: { x: (cur.x + from.x) / 2, y: y - th * 0.15 } });
    const depth = Math.min(u * 0.5, (to.x - from.x) * 0.55);
    const q = quadWithSag(from, to, depth);
    quads.push(q);
    gaps.push(q);
    cur = to;
  }

  const end: Pt = { x: last.x + last.w * 0.85, y };
  quads.push({ p0: cur, p1: end, c: { x: (cur.x + end.x) / 2, y: y - th * 0.15 } });
  const right = last.x + last.w;
  const tailEnd = { x: right + u * 0.28, y: y + u * 0.78 };
  quads.push({ p0: end, p1: tailEnd, c: { x: right + u * 0.3, y: y - th * 0.6 } });

  const hr = hairs(quads, th, rnd);

  const pendants: Pendant[] = [
    { kind: 'star', x: tailEnd.x, y: tailEnd.y, s: Math.max(u * 0.46, 4.4), len: u * 0.05, color: '#ffe28a', delay: -0.9 },
  ];
  gaps.forEach((q, i) => {
    const mid = at(q, 0.5);
    pendants.push({
      kind: 'bead',
      x: mid.x,
      y: mid.y,
      s: Math.max(u * 0.24, 2.6),
      len: u * 0.04,
      color: i % 2 ? '#7cc4ff' : '#c4161c',
      delay: -(0.6 + i * 1.4),
    });
  });

  const glints = Array.from({ length: 3 }, (_, i) => {
    const p = pointOn(quads, rnd);
    return { x: p.x, y: p.y, s: Math.max(u * 0.4, 3.2), delay: -(i * 0.9 + rnd() * 0.4) };
  });

  void startPt;
  return {
    w: m.w,
    h: m.h,
    th,
    shadow: quads.map(dQuad).join(''),
    core: quads.map(dQuad).join(''),
    gold: quads.map(dQuad),
    hairsSilver: hr.silver,
    hairsGold: hr.gold,
    glints,
    pendants,
  };
}

const STAR = 'M0 -1 L0.29 -0.4 L0.95 -0.31 L0.47 0.15 L0.59 0.81 L0 0.5 L-0.59 0.81 L-0.47 0.15 L-0.95 -0.31 L-0.29 -0.4 Z';
const BELL =
  'M-0.95 0.78 C-0.95 0.2 -0.72 -0.25 -0.7 -0.6 C-0.68 -1 -0.4 -1.12 0 -1.12 C0.4 -1.12 0.68 -1 0.7 -0.6 C0.72 -0.25 0.95 0.2 0.95 0.78 Z';

function PendantView({ p, gold }: { p: Pendant; gold: string }) {
  const s = p.s / 2;
  const top = p.y;
  const bodyY = top + p.len + s;
  return (
    <g data-wind="pend" data-g={r1(0.8 + (Math.abs(p.delay) % 1) * 0.6)} style={{ transformOrigin: `${r1(p.x)}px ${r1(top)}px` }}>
    <g className="ny-pend" style={{ '--td': `${p.delay}s`, transformOrigin: `${r1(p.x)}px ${r1(top)}px` } as React.CSSProperties}>
      <line x1={p.x} y1={top} x2={p.x} y2={top + p.len + s * 0.15} stroke="#d9d9d9" strokeWidth="0.7" />
      {p.kind === 'star' && (
        <path
          d={STAR}
          transform={`translate(${r1(p.x)} ${r1(bodyY)}) scale(${r1(s)})`}
          fill={p.color}
          stroke="#8a6a1c"
          strokeWidth={0.12}
          strokeLinejoin="round"
        />
      )}
      {p.kind === 'bead' && (
        <>
          <circle cx={p.x} cy={bodyY} r={s} fill={p.color} />
          <circle cx={p.x - s * 0.32} cy={bodyY - s * 0.34} r={s * 0.28} fill="#fff" opacity="0.65" />
        </>
      )}
      {p.kind === 'bell' && (
        <g transform={`translate(${r1(p.x)} ${r1(bodyY + s * 0.2)}) scale(${r1(s)})`}>
          <path d={BELL} fill={`url(#${gold})`} stroke="#8a6a1c" strokeWidth={0.1} />
          <path d="M-0.9 0.55 H0.9" stroke="#8a6a1c" strokeWidth="0.1" />
          <circle cx="0" cy="0.95" r="0.24" fill="#c99a2e" />
          <ellipse cx="-0.3" cy="-0.35" rx="0.12" ry="0.42" fill="#fff" opacity="0.55" />
        </g>
      )}
    </g>
    </g>
  );
}

/** Общая отрисовка мишуры по готовой модели. */
function TinselSvg({
  model,
  gid,
  svgRef,
  className = 'ny-tinsel',
}: {
  model: Model | null;
  gid: string;
  svgRef?: React.Ref<SVGSVGElement>;
  className?: string;
}) {
  const goldId = `${gid}g`;
  return (
    <svg
      ref={svgRef}
      aria-hidden="true"
      focusable="false"
      className={className}
      width={model?.w ?? 0}
      height={model?.h ?? 0}
      viewBox={model ? `0 0 ${r1(model.w)} ${r1(model.h)}` : '0 0 0 0'}
    >
      {model && (
        <g>
          <defs>
            <linearGradient id={goldId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#fff1b8" />
              <stop offset="0.5" stopColor="#e6c36a" />
              <stop offset="1" stopColor="#a67c1f" />
            </linearGradient>
          </defs>
          <g data-wind="body" style={{ transformOrigin: '0px 0px' }}>
          {/* Тень под ниткой — отделяет её от текста и придаёт объём. */}
          <path
            d={model.shadow}
            fill="none"
            stroke="rgba(0,0,0,0.45)"
            strokeWidth={model.th * 1.5}
            strokeLinecap="round"
            transform={`translate(0 ${r1(model.th * 0.5)})`}
          />
          {/* Серебряная основа. */}
          <path d={model.core} fill="none" stroke="#dfe7f1" strokeWidth={model.th} strokeLinecap="round" />
          {/* Золотая «скрутка»: пунктир по основе. Каждый отрезок мерцает в свой момент. */}
          {model.gold.map((d, i) => (
            <path
              key={i}
              d={d}
              className="ny-tw"
              style={{ '--td': `${-i * 0.7}s` } as React.CSSProperties}
              fill="none"
              stroke="#e6c36a"
              strokeWidth={model.th}
              strokeDasharray={`${r1(model.th * 1.3)} ${r1(model.th * 1.3)}`}
            />
          ))}
          {/* Ворс. */}
          <path d={model.hairsSilver} fill="none" stroke="#f2f6fb" strokeWidth="0.7" strokeLinecap="round" opacity="0.9" />
          <path
            d={model.hairsGold}
            className="ny-tw"
            style={{ '--td': '-1.2s' } as React.CSSProperties}
            fill="none"
            stroke="#f0cf78"
            strokeWidth="0.7"
            strokeLinecap="round"
          />
          {model.pendants.map((p, i) => (
            <PendantView key={i} p={p} gold={goldId} />
          ))}
          {/* Блёстки: четырёхлучевые звёздочки вспыхивают по очереди. */}
          {model.glints.map((g, i) => (
            <path
              key={i}
              className="ny-tglint"
              style={{ '--td': `${g.delay}s` } as React.CSSProperties}
              d={`M${r1(g.x)} ${r1(g.y - g.s / 2)}L${r1(g.x + g.s * 0.12)} ${r1(g.y - g.s * 0.12)}L${r1(g.x + g.s / 2)} ${r1(g.y)}L${r1(g.x + g.s * 0.12)} ${r1(g.y + g.s * 0.12)}L${r1(g.x)} ${r1(g.y + g.s / 2)}L${r1(g.x - g.s * 0.12)} ${r1(g.y + g.s * 0.12)}L${r1(g.x - g.s / 2)} ${r1(g.y)}L${r1(g.x - g.s * 0.12)} ${r1(g.y - g.s * 0.12)}Z`}
              fill="#fff"
            />
          ))}
          </g>
        </g>
      )}
    </svg>
  );
}


/**
 * Ветер от курсора. Когда курсор движется над логотипом или карточкой,
 * подвески и свисающие нитки получают толчок по направлению движения и
 * раскачиваются на пружинах, а вся гирлянда чуть «играет» наклоном.
 *
 * Это крошечная физика без библиотек: у каждого элемента угол и скорость,
 * цикл requestAnimationFrame живёт только пока что-то качается, потом
 * останавливается. Углы пишутся прямо в style.transform внешних слоёв, а
 * мерцание и покой остаются на CSS во внутренних, поэтому они не мешают.
 */
type Spring = { th: number; v: number };
const SPRING = {
  pend: { k: 30, c: 2.6, max: 34 },
  tail: { k: 16, c: 2.0, max: 22 },
  body: { k: 40, c: 5.5, max: 2.2 },
} as const;

function useWind(
  svgRef: React.RefObject<SVGSVGElement | null>,
  hostOf: (svg: SVGSVGElement) => HTMLElement | null,
  dep: unknown,
) {
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const host = hostOf(svg);
    if (!host) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const springs = new WeakMap<Element, Spring>();
    let raf = 0;
    let lastT = 0;
    let lastX = NaN;

    const items = () => Array.from(svg.querySelectorAll<SVGGElement>('[data-wind]'));
    const kindOf = (el: Element) => (el.getAttribute('data-wind') ?? 'pend') as keyof typeof SPRING;

    const frame = (t: number) => {
      const dt = Math.min((t - lastT) / 1000 || 0.016, 0.04);
      lastT = t;
      let alive = false;
      for (const el of items()) {
        const st = springs.get(el);
        if (!st) continue;
        const kind = kindOf(el);
        const { k, c, max } = SPRING[kind];
        // сопротивление растёт с углом: нитка не крутится кругами
        const a = -k * st.th - c * st.v;
        st.v += a * dt;
        st.th += st.v * dt;
        st.th = Math.max(-max, Math.min(max, st.th));
        if (Math.abs(st.th) < 0.03 && Math.abs(st.v) < 0.25) {
          st.th = 0;
          st.v = 0;
          el.style.transform = '';
        } else {
          alive = true;
          el.style.transform =
            kind === 'body' ? `skewX(${st.th.toFixed(2)}deg)` : `rotate(${st.th.toFixed(2)}deg)`;
        }
      }
      raf = alive ? requestAnimationFrame(frame) : 0;
    };

    const push = (dx: number) => {
      // ветер дует по ходу курсора: слева направо — нитки отклоняются влево
      // от инерции, поэтому знак отрицательный
      const impulse = -Math.max(-60, Math.min(60, dx));
      for (const el of items()) {
        const kind = kindOf(el);
        const gain = parseFloat(el.getAttribute('data-g') ?? '1') || 1;
        const base = kind === 'body' ? 0.35 : kind === 'tail' ? 2.1 : 3.2;
        let st = springs.get(el);
        if (!st) {
          st = { th: 0, v: 0 };
          springs.set(el, st);
        }
        st.v += impulse * base * gain;
      }
      if (!raf) {
        lastT = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' && e.buttons === 0) return;
      const dx = Number.isFinite(lastX) ? e.clientX - lastX : 0;
      lastX = e.clientX;
      if (Math.abs(dx) < 1) return;
      push(dx);
    };
    const onLeave = () => {
      lastX = NaN;
    };

    host.addEventListener('pointermove', onMove, { passive: true });
    host.addEventListener('pointerleave', onLeave, { passive: true });
    return () => {
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
      if (raf) cancelAnimationFrame(raf);
      for (const el of items()) el.style.transform = '';
    };
    // dep: модель пересобрана — элементы в SVG новые, слушатели те же
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dep]);
}

export function Tinsel({ variant }: { variant: 'word' | 'tag' }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [model, setModel] = useState<Model | null>(null);
  const [gid] = useState(() => `nyg${Math.random().toString(36).slice(2, 8)}`);

  useEffect(() => {
    const el = svgRef.current?.parentElement;
    if (!el) return;
    let raf = 0;
    const build = () => {
      raf = 0;
      const m = measure(el);
      if (!m) {
        setModel(null);
        return;
      }
      const seed = Math.round(m.w * 7 + m.u * 31);
      setModel(variant === 'word' ? buildWord(m, seed) : buildTag(m, seed));
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(build);
    };
    schedule();
    const ro = new ResizeObserver(schedule);
    ro.observe(el);
    // Шрифт мог догрузиться после первого замера — буквы сдвинутся.
    document.fonts?.ready.then(schedule).catch(() => {});
    return () => {
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [variant]);

  // Ветер: слушаем курсор над всей ссылкой логотипа.
  useWind(svgRef, (svg) => svg.parentElement?.closest('a') ?? svg.parentElement, !!model);

  return <TinselSvg model={model} gid={gid} svgRef={svgRef} />;
}
