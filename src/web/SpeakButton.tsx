import React, { useEffect, useState } from 'react';
import { useI18n } from './i18n.tsx';

const BCP: Record<string, string> = { km: 'km-KH', en: 'en-US', th: 'th-TH', ms: 'ms-MY', id: 'id-ID' };
const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

/** The phone's own voices for a language (free, no AI). Voices load late on some phones, so ask again when they change. */
function useHasVoice(lang: string): boolean {
  const [has, setHas] = useState(false);
  useEffect(() => {
    if (!canSpeak()) return;
    const check = () => setHas(window.speechSynthesis.getVoices().some((v) => v.lang.toLowerCase().replace('_', '-').startsWith(lang.toLowerCase().slice(0, 2))));
    check();
    window.speechSynthesis.addEventListener?.('voiceschanged', check);
    return () => window.speechSynthesis.removeEventListener?.('voiceschanged', check);
  }, [lang]);
  return has;
}

/**
 * Speaker for learning a language: reads the text aloud with the phone's own voice, normal or slow (tap again to stop).
 * Nothing is sent to a server. When the phone has no voice for the language it says so instead of staying silent.
 */
export default function SpeakButton({ text, lang, size = 'md' }: { text: string; lang: string; size?: 'sm' | 'md' }) {
  const { t } = useI18n();
  const [on, setOn] = useState<'normal' | 'slow' | null>(null);
  const [warn, setWarn] = useState(false);
  const has = useHasVoice(lang);
  useEffect(() => () => { if (canSpeak()) window.speechSynthesis.cancel(); }, []);
  if (!canSpeak() || !text.trim()) return null;

  const speak = (mode: 'normal' | 'slow') => {
    const synth = window.speechSynthesis;
    if (on === mode) { synth.cancel(); setOn(null); return; }
    synth.cancel(); setWarn(false);
    const u = new SpeechSynthesisUtterance(text.slice(0, 3000));
    const code = BCP[lang] ?? lang;
    u.lang = code; u.rate = mode === 'slow' ? 0.6 : 0.95;
    const v = synth.getVoices().find((x) => x.lang.toLowerCase().replace('_', '-') === code.toLowerCase()) ?? synth.getVoices().find((x) => x.lang.toLowerCase().startsWith(lang.toLowerCase().slice(0, 2)));
    if (v) u.voice = v; else if (synth.getVoices().length) setWarn(true);
    u.onend = () => setOn(null); u.onerror = () => setOn(null);
    setOn(mode); synth.speak(u);
  };
  const cls = (active: boolean) => `flex items-center justify-center rounded-full border ${size === 'sm' ? 'h-8 px-2.5 text-xs' : 'h-10 px-3 text-sm'} ${active ? 'border-gold bg-gold/20 font-semibold' : 'border-hairline'}`;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <button type="button" className={cls(on === 'normal')} onClick={() => speak('normal')} aria-label={t('tr.speak')} aria-pressed={on === 'normal'}>{on === 'normal' ? '■' : '🔊'}<span className="ml-1">{t('tr.speak')}</span></button>
      <button type="button" className={cls(on === 'slow')} onClick={() => speak('slow')} aria-label={t('tr.speakSlow')} aria-pressed={on === 'slow'}>{on === 'slow' ? '■' : '🐢'}<span className="ml-1">{t('tr.speakSlow')}</span></button>
      {(warn || !has) && <span className="basis-full text-[11px] text-muted">{t('tr.noVoice')}</span>}
    </span>
  );
}
