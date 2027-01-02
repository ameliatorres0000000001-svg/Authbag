import { useMemo } from 'react';

/**
 * Home background: pure black with our own logo (the gradient A) falling like light snow. Small, faint, slow;
 * transform-only (GPU), fewer on lite phones, stopped for reduced motion (`.hz-anim` rule in Galaxy.tsx).
 */
export default function LogoSnow({ lite }: { lite: boolean }) {
  const flakes = useMemo(() => {
    let x = 2027;
    const r = () => ((x = (x * 9301 + 49297) % 233280) / 233280);
    return Array.from({ length: lite ? 8 : 18 }, () => ({
      left: Math.round(r() * 96), size: 12 + Math.round(r() * 20), dur: 18 + Math.round(r() * 20),
      delay: -Math.round(r() * 38), sway: (r() < 0.5 ? -1 : 1) * (12 + Math.round(r() * 28)), op: 0.22 + r() * 0.3, spin: r() < 0.5 ? -1 : 1, top: Math.round(r() * 92),
    }));
  }, [lite]);
  return (
    <div className="absolute inset-0 bg-black" data-snow>
      <style>{`@media (prefers-reduced-motion: reduce) { .hz-logo-snow { top: var(--top) !important } }
      @keyframes hz-logo-snow { from { transform: translate3d(0,-10vh,0) rotate(0deg) } to { transform: translate3d(var(--sw),112vh,0) rotate(calc(var(--sp) * 140deg)) } }`}</style>
      {flakes.map((f, i) => (
        <img key={i} src="/galaxy/flake.png" alt="" aria-hidden width={f.size} className="hz-anim hz-logo-snow absolute top-0"
          style={{ left: `${f.left}%`, width: f.size, opacity: f.op, willChange: 'transform', ['--sw' as string]: `${f.sway}px`, ['--sp' as string]: f.spin, ['--top' as string]: `${f.top}%`, animation: `hz-logo-snow ${f.dur}s linear ${f.delay}s infinite` }} />
      ))}
    </div>
  );
}
