import { useMemo } from 'react';

/**
 * 2027 theme: a true-black sky where holographic shapes fall slowly like snow. Only our own shapes (the Anajak
 * "A" seal, diamond, bag, star, flake): never another brand's logo or monogram. Motion is transform-only; lite phones get
 * fewer flakes and no hue shimmer; reduced motion stops it (`.hz-anim` rule in Galaxy.tsx).
 */
export const HOLO_SHAPES = ['seal', 'diamond', 'bag', 'star', 'flake'] as const;

export function HoloDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden focusable="false">
      <defs>
        {[['hz-h1', '#7df9ff', '#ff7ad9', '#ffe58a'], ['hz-h2', '#b69cff', '#7df9ff', '#ff9ec7'], ['hz-h3', '#ffe58a', '#9bffcf', '#a89bff']].map(([id, a, b, c]) => (
          <linearGradient key={id} id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="48" y2="48">
            <stop offset="0" stopColor={a} /><stop offset="0.5" stopColor={b} /><stop offset="1" stopColor={c} />
          </linearGradient>
        ))}
        <symbol id="hz-seal" viewBox="0 0 48 48"><circle cx="24" cy="24" r="20" fill="none" strokeWidth="2" strokeDasharray="3 3" /><path d="M24 12 L34 36 M24 12 L14 36 M18 29 H30" fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></symbol>
        <symbol id="hz-diamond" viewBox="0 0 48 48"><path d="M12 8h24l8 12-20 22L4 20z M4 20h40 M17 20l7-12 7 12-7 22z" fill="none" strokeWidth="2.2" strokeLinejoin="round" /></symbol>
        <symbol id="hz-bag" viewBox="0 0 48 48"><path d="M10 18h28l3 24H7z M17 18v-4a7 7 0 0 1 14 0v4" fill="none" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" /></symbol>
        <symbol id="hz-star" viewBox="0 0 48 48"><path d="M24 4l4 16 16 4-16 4-4 16-4-16-16-4 16-4z" fill="none" strokeWidth="2.2" strokeLinejoin="round" /></symbol>
        <symbol id="hz-flake" viewBox="0 0 48 48"><path d="M24 4v40M7 14l34 20M41 14L7 34" fill="none" strokeWidth="2.2" strokeLinecap="round" /></symbol>
      </defs>
    </svg>
  );
}

/** Home background: black, holographic flakes falling. */
export default function HoloFall({ lite }: { lite: boolean }) {
  const flakes = useMemo(() => {
    let x = 2027;
    const r = () => ((x = (x * 9301 + 49297) % 233280) / 233280);
    return Array.from({ length: lite ? 12 : 30 }, (_, i) => ({
      shape: HOLO_SHAPES[i % HOLO_SHAPES.length],
      grad: `hz-h${(i % 3) + 1}`,
      left: Math.round(r() * 100),
      size: 14 + Math.round(r() * 26),
      dur: 14 + Math.round(r() * 16),
      delay: -Math.round(r() * 30),
      sway: 10 + Math.round(r() * 30),
      op: 0.35 + r() * 0.5,
    }));
  }, [lite]);
  return (
    <div className="absolute inset-0 bg-black">
      <style>{`
        @keyframes hz-snow { from { transform: translate3d(0,-12vh,0) rotate(0deg) } to { transform: translate3d(var(--sw),112vh,0) rotate(200deg) } }
        @keyframes hz-hue { to { filter: hue-rotate(360deg) } }
        .hz-holo-layer { animation: hz-hue 24s linear infinite; }
        @media (prefers-reduced-motion: reduce) { .hz-holo-layer { animation: none } }
      `}</style>
      <HoloDefs />
      <div className={lite ? 'absolute inset-0' : 'hz-holo-layer hz-anim absolute inset-0'}>
        {flakes.map((f, i) => (
          <svg key={i} className="hz-anim absolute top-0" width={f.size} height={f.size} viewBox="0 0 48 48"
            style={{ left: `${f.left}%`, opacity: f.op, ['--sw' as string]: `${f.sway}px`, willChange: 'transform', animation: `hz-snow ${f.dur}s linear ${f.delay}s infinite` }}>
            <use href={`#hz-${f.shape}`} stroke={`url(#${f.grad})`} />
          </svg>
        ))}
      </div>
      <div className="absolute inset-0" style={{ background: 'radial-gradient(80% 50% at 50% 0%, rgba(125,249,255,0.07), transparent 70%)' }} />
    </div>
  );
}
