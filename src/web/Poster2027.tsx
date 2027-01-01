import { useI18n } from './i18n.tsx';
import HoloFall from './HoloFall.tsx';

/** New-year poster banner (2027): black, holographic "2027", our own shapes only. Tapping does nothing: it is a poster. */
export default function Poster2027() {
  const { t } = useI18n();
  return (
    <section aria-label="2027" className="hz-rise-in relative overflow-hidden rounded-3xl border border-white/15 bg-black p-5 text-center shadow-[0_18px_50px_-26px_rgb(var(--c-gold)/0.45)]">
      <div className="opacity-80"><HoloFall lite /></div>
      <style>{`
        @keyframes hz-foil { from { background-position: 0% 50% } to { background-position: 200% 50% } }
        .hz-foil { background: linear-gradient(100deg,#7df9ff,#ff7ad9,#ffe58a,#9bffcf,#b69cff,#7df9ff); background-size: 200% 100%; -webkit-background-clip: text; background-clip: text; color: transparent; animation: hz-foil 8s linear infinite }
        @media (prefers-reduced-motion: reduce) { .hz-foil { animation: none } }
      `}</style>
      <div className="relative">
        <div className="font-mono text-[10px] uppercase tracking-[0.35em] text-white/70">Anajak Bag</div>
        <div className="hz-foil font-serif text-[72px] font-bold leading-none tracking-wider">2027</div>
        <div className="mt-1 text-sm font-semibold text-white">{t('poster.title')}</div>
        <p className="mx-auto mt-1 max-w-[18rem] text-xs leading-snug text-white/70">{t('poster.sub')}</p>
      </div>
    </section>
  );
}
