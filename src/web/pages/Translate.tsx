import React, { useContext, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.ts';
import { useI18n } from '../i18n.tsx';
import { Page, errText } from '../ui.tsx';
import { MeContext } from '../App.tsx';
import SpeakButton from '../SpeakButton.tsx';
import MicButton from '../MicButton.tsx';
import LineInbox from '../LineInbox.tsx';
import { ADMIN_ROLES } from '../studio.ts';

type L = 'km' | 'en' | 'th' | 'ms' | 'id';
const LANGS: { k: L; name: string; sr: string }[] = [
  { k: 'km', name: 'ខ្មែរ', sr: 'km-KH' }, { k: 'en', name: 'English', sr: 'en-US' }, { k: 'th', name: 'ไทย', sr: 'th-TH' }, { k: 'ms', name: 'Bahasa Melayu', sr: 'ms-MY' }, { k: 'id', name: 'Bahasa Indonesia', sr: 'id-ID' },
];
const NAME: Record<string, string> = { km: 'ខ្មែរ', en: 'English', th: 'ไทย', ms: 'Bahasa Melayu', id: 'Bahasa Indonesia' };
const STAFF_ROLES = ['owner', 'lead_authenticator', 'appraiser'];

type SR = { lang: string; continuous: boolean; interimResults: boolean; onresult: ((e: any) => void) | null; onerror: ((e: any) => void) | null; onend: (() => void) | null; start(): void; stop(): void };
const speechCtor = (): (new () => SR) | null => { const w = window as any; return w.SpeechRecognition || w.webkitSpeechRecognition || null; };

/** Looks and works like Google Translate: two language pickers with a swap button, one big input with a microphone, the result below. Nothing is stored. */
export default function TranslatePage() {
  const { t } = useI18n();
  const [from, setFrom] = useState<L | 'auto'>('auto');
  const [to, setTo] = useState<L>('km');
  const [text, setText] = useState('');
  const [check, setCheck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState<{ from: string; text: string; back: string | null; to: L } | null>(null);
  const me = useContext(MeContext);
  const [copied, setCopied] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [draft, setDraft] = useState<{ text: string; n: number }>({ text: '', n: 0 });
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState<L | null>(null);
  // what the microphone shows while it listens: seconds, how loud the voice is, whether any voice / words arrived, and the upload step
  const [secs, setSecs] = useState(0);
  const [level, setLevel] = useState(0);
  const [voice, setVoice] = useState(false);
  const [gotWords, setGotWords] = useState(false);
  const [native, setNative] = useState(false);
  const [sending, setSending] = useState(false);
  const [waited, setWaited] = useState(0);            // seconds spent waiting for the server (voice → text, or the translation)
  const [retryable, setRetryable] = useState(false);  // the last recording is kept so it can be sent again without speaking again
  const reqId = useRef(0);                              // a newer request (or Cancel) makes older answers be ignored
  const lastAudio = useRef<Blob | null>(null);
  const typed = useRef(false);
  const meter = useRef<{ raf: number; ctx: AudioContext | null; timer: ReturnType<typeof setInterval> | null }>({ raf: 0, ctx: null, timer: null });
  const recRef = useRef<MediaRecorder | null>(null);
  const srRef = useRef<SR | null>(null);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const endMeter = () => {
    const m = meter.current;
    if (m.raf) cancelAnimationFrame(m.raf);
    if (m.timer) clearInterval(m.timer);
    try { void m.ctx?.close(); } catch { /* already closed */ }
    meter.current = { raf: 0, ctx: null, timer: null };
    setLevel(0);
  };
  useEffect(() => () => { try { srRef.current?.stop(); } catch { /* already stopped */ } if (recRef.current?.state === 'recording') recRef.current.stop(); if (stopTimer.current) clearTimeout(stopTimer.current); endMeter(); }, []);

  // how long the server has been working, shown next to the step so a slow answer never looks like a frozen screen
  useEffect(() => {
    if (!busy && !sending) { setWaited(0); return; }
    const id = setInterval(() => setWaited((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [busy, sending]);

  const translate = async (src: string, fromLang: L | 'auto' = from, toLang: L = to) => {
    if (!src.trim()) return;
    const my = ++reqId.current;
    setBusy(true); setErr(''); setRes(null); setCopied(false); setRetryable(false);
    try {
      const r = await api.post<{ from: string; text: string; back: string | null }>('/api/translate', { text: src, to: toLang, from: fromLang === 'auto' ? null : fromLang, check });
      if (my !== reqId.current) return;
      setRes({ ...r, to: toLang });
    } catch (e) { if (my === reqId.current) setErr(errText(e)); } finally { if (my === reqId.current) setBusy(false); }
  };

  // like Google Translate: while you type, the translation follows by itself a moment after you stop (voice and the button work as before)
  useEffect(() => {
    if (!typed.current || listening || sending) return;
    if (text.trim().length < 2) return;
    const id = setTimeout(() => { typed.current = false; void translate(text); }, 900);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, listening, sending]);

  // Cancel: whatever is running stops being waited for and the screen is free again at once
  const cancel = () => { reqId.current++; setBusy(false); setSending(false); setWaited(0); setErr(''); };

  // from a chat message: its text goes into the translator, into Khmer, and the page scrolls up to it
  const fromChat = (src: string, lang: string | null) => {
    const l = (['th', 'ms', 'id', 'en', 'km'] as const).find((k) => k === lang) ?? 'auto';
    setText(src.slice(0, 3000)); setFrom(l); setTo('km'); setHeard(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    void translate(src, l, 'km');
  };
  // from the translator: the Khmer text becomes the draft reply in the open chat
  const toChat = (src: string) => { setDraft((d) => ({ text: src, n: d.n + 1 })); document.getElementById('chats')?.scrollIntoView({ behavior: 'smooth' }); };

  const swap = () => {
    const f = from === 'auto' ? (res && res.from !== 'other' ? (res.from as L) : null) : from;
    if (!f) return;
    setFrom(to); setTo(f);
    if (res) { setText(res.text); setRes(null); }
  };

  const stopAll = () => {
    try { srRef.current?.stop(); } catch { /* already stopped */ }
    if (recRef.current?.state === 'recording') recRef.current.stop();
    if (stopTimer.current) { clearTimeout(stopTimer.current); stopTimer.current = null; }
    endMeter();
  };

  // Microphone. Khmer, and "Detect": the recording goes to the server (Gemini), which is far better at Khmer than a phone's own dictation;
  // while it records, the screen shows how loud your voice is, and it stops by itself after 2 seconds of quiet once you have spoken.
  // Thai / Malay / Indonesian / English picked in "From": the phone's own speech recognition (live words, free).
  const startClock = () => { setSecs(0); setVoice(false); setGotWords(false); meter.current.timer = setInterval(() => setSecs((n) => n + 1), 1000); };
  // recording → text → translation, with a 25 s limit so a busy server can never freeze the screen; the recording stays for "Try again"
  const sendVoice = async (blob: Blob) => {
    const my = ++reqId.current;
    setBusy(true); setSending(true); setErr(''); setRes(null); setRetryable(false);
    try {
      const fd = new FormData(); fd.append('audio', blob, 'voice'); if (from !== 'auto') fd.append('from', from);
      const v = await Promise.race([
        api.post<{ lang: L; text: string }>('/api/translate/voice', fd),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('slow')), 25000)),
      ]);
      if (my !== reqId.current) return;
      setHeard(v.lang); setText(v.text.slice(0, 3000)); setSending(false);
      await translate(v.text, v.lang);
    } catch (e) {
      if (my !== reqId.current) return;
      const code = (e as { body?: { error?: string } }).body?.error;
      setErr((e as Error).message === 'slow' ? t('tr.slow')
        : code === 'audio_needs_gemini' ? t(from === 'km' ? 'tr.micKmNeedsGemini' : 'tr.micNeedsGemini')
        : code === 'audio_unclear' ? t('tr.micUnclear') : errText(e));
      setRetryable(code !== 'audio_needs_gemini');
      setBusy(false);
    } finally { if (my === reqId.current) setSending(false); }
  };
  const mic = async () => {
    setErr('');
    if (listening) { stopAll(); return; }
    if (sending || busy) { cancel(); return; }
    const Ctor = speechCtor();
    if (from !== 'auto' && from !== 'km' && Ctor) {
      const sr = new Ctor();
      sr.lang = LANGS.find((l) => l.k === from)!.sr; sr.continuous = true; sr.interimResults = true;
      let finalText = text.trim() ? text.trim() + ' ' : '';
      sr.onresult = (e: any) => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) finalText += r[0].transcript; else interim += r[0].transcript; }
        setGotWords(true); setText((finalText + interim).slice(0, 3000));
      };
      sr.onerror = (e: any) => { if (e?.error === 'not-allowed' || e?.error === 'service-not-allowed') setErr(t('tr.micDenied')); else if (e?.error && e.error !== 'no-speech' && e.error !== 'aborted') { setErr(t('tr.micFallback')); } };
      sr.onend = () => { setListening(false); srRef.current = null; endMeter(); const out = finalText.trim(); if (out) { setHeard(from as L); setText(out); translate(out); } };
      srRef.current = sr; setNative(true); setListening(true); startClock();
      try { sr.start(); } catch { setListening(false); endMeter(); }
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setErr(t('tr.micNo')); return; }
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { setErr(t('tr.micDenied')); return; }
    const chunks: Blob[] = [];
    const r = new MediaRecorder(stream);
    r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    r.onstop = async () => {
      stream.getTracks().forEach((x) => x.stop());
      endMeter(); setListening(false);
      const blob = new Blob(chunks, { type: r.mimeType || 'audio/webm' });
      if (blob.size < 1500) { setErr(t('tr.micShort')); return; }
      lastAudio.current = blob;
      await sendVoice(blob);
    };
    recRef.current = r; setNative(false); setListening(true); startClock(); r.start();
    // a live loudness meter from the same microphone, and the automatic stop after the speaker has finished
    try {
      const AC: typeof AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AC();
      void ctx.resume?.();
      const an = ctx.createAnalyser(); an.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      let heardVoice = false, last = Date.now();
      const tick = () => {
        an.getByteTimeDomainData(buf);
        let sum = 0; for (const v of buf) { const d = (v - 128) / 128; sum += d * d; }
        const lv = Math.min(1, Math.sqrt(sum / buf.length) * 4);
        setLevel(lv);
        if (lv > 0.12) { last = Date.now(); if (!heardVoice) { heardVoice = true; setVoice(true); } }
        if (heardVoice && Date.now() - last > 2000 && r.state === 'recording') { r.stop(); return; }
        meter.current.raf = requestAnimationFrame(tick);
      };
      meter.current.ctx = ctx; meter.current.raf = requestAnimationFrame(tick);
    } catch { /* no meter on this browser: recording still works, stop with the button */ }
    stopTimer.current = setTimeout(() => { if (r.state === 'recording') r.stop(); }, 60000);
  };

  const copy = async () => { try { await navigator.clipboard.writeText(res?.text ?? ''); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard not allowed */ } };
  const clear = () => { stopAll(); cancel(); typed.current = false; lastAudio.current = null; setText(''); setRes(null); setErr(''); setHeard(null); };
  const sel = 'min-w-0 flex-1 rounded-full border border-hairline bg-surface-card px-3 py-2.5 text-sm font-medium';
  const srcLang = from !== 'auto' ? from : heard && heard !== ('other' as string) ? heard : null;
  const shownFrom = heard ? `🎙 ${t('tr.heardLang')}: ${NAME[heard]}${from === 'auto' ? ` (${t('tr.auto')})` : ''}` : null;

  return (
    <Page title={t('trn.title')} subtitle={t('tr.sub')}>
      <div className="mx-auto max-w-2xl space-y-3">
        <div className="flex items-center gap-2">
          <select className={sel} value={from} onChange={(e) => { setFrom(e.target.value as L | 'auto'); setHeard(null); }} aria-label={t('tr.from')}>
            <option value="auto">{t('tr.auto')}</option>
            {LANGS.map((l) => <option key={l.k} value={l.k}>{l.name}</option>)}
          </select>
          <button type="button" onClick={swap} disabled={from === 'auto' && !(res && res.from !== 'other')} aria-label={t('tr.swap')}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-hairline text-lg disabled:opacity-40">⇄</button>
          <select className={sel} value={to} onChange={(e) => { const v = e.target.value as L; setTo(v); if (text.trim()) translate(text, from, v); }} aria-label={t('tr.to')}>
            {LANGS.map((l) => <option key={l.k} value={l.k}>{l.name}</option>)}
          </select>
        </div>

        <div className="rounded-2xl border border-hairline bg-surface-card p-3">
          {shownFrom && <div className="mb-1 text-xs text-muted">{shownFrom}</div>}
          <div className="flex items-start gap-2">
            <textarea className="min-h-[7rem] w-full resize-none border-0 bg-transparent p-1 text-lg outline-none" maxLength={3000} value={text}
              onChange={(e) => { typed.current = true; setText(e.target.value); }} placeholder={listening ? t(native ? 'tr.wordsHere' : 'tr.speakNow') : t('tr.placeholder')} aria-label={t('tr.from')} />
            {text && <button type="button" onClick={clear} className="shrink-0 rounded-full p-2 text-muted" aria-label={t('tr.clear')}>✕</button>}
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <MicButton listening={listening} onClick={mic} label={listening ? t('tr.micStop') : sending || busy ? t('tr.cancel') : t('tr.mic')} size={60} />
            {listening || sending || busy ? (
              <div className="min-w-0 flex-1" role="status" aria-live="polite">
                {!native && listening && (
                  <div className="mb-1 flex h-9 items-center justify-center gap-1" aria-hidden>
                    {[0.5, 0.8, 1, 0.7, 0.9, 0.6, 1, 0.75, 0.5].map((f, i) => <span key={i} className="w-1.5 rounded-full bg-counterfeit transition-[height] duration-75" style={{ height: `${6 + level * 30 * f}px` }} />)}
                  </div>
                )}
                <p className="text-center text-sm font-medium">
                  {sending ? `⏳ ${t('tr.step2')} · ${waited}s`
                    : busy && !listening ? `🌐 ${t('tr.step3')} · ${waited}s`
                    : native ? `🎙 ${t('tr.listening')} ${secs}s`
                    : voice ? `🟢 ${t('tr.heard')} · ${secs}s`
                    : secs >= 3 ? `⚠️ ${t('tr.quiet')}` : `🎙 ${t('tr.speakNow')}`}
                </p>
                {listening && native && secs >= 6 && !gotWords && <p className="mt-0.5 text-center text-xs text-review">⚠️ {t('tr.noWords')}</p>}
                {listening && !native && <p className="mt-0.5 text-center text-[11px] text-muted">{t('tr.autoStop')}</p>}
                {!listening && (sending || busy) && <div className="mt-1 text-center"><button type="button" className="rounded-full border border-hairline px-3 py-1 text-xs" onClick={cancel}>✕ {t('tr.cancel')}</button>{waited >= 10 && <p className="mt-1 text-[11px] text-review">⚠️ {t('tr.waitLong')}</p>}</div>}
              </div>
            ) : <span className="min-w-0 flex-1 truncate text-center text-xs text-muted">{`${text.length}/3000`}</span>}
          </div>
          {!listening && srcLang && <div className="mt-2"><SpeakButton text={text} lang={srcLang} size="sm" /></div>}
        </div>

        <button type="button" className="btn bg-gold text-charcoal w-full py-3.5 text-base font-semibold" disabled={busy || listening || !text.trim()} onClick={() => { typed.current = false; void translate(text); }}>
          {busy ? `${t('tr.step3')}…` : `🌐 ${t('tr.go')}`}
        </button>

        {err && (
          <div className="space-y-2" role="alert">
            <p className="text-sm text-counterfeit">⚠️ {err}</p>
            {retryable && lastAudio.current && <button type="button" className="btn-ghost w-full" onClick={() => lastAudio.current && sendVoice(lastAudio.current)}>🔁 {t('tr.retry')}</button>}
          </div>
        )}

        {res && (
          <div className="space-y-3 rounded-2xl border border-gold/40 bg-gold/10 p-4">
            <div className="flex items-center justify-between gap-2 text-xs text-muted">
              <span>{NAME[res.to]}</span>
              <button type="button" className="rounded-full border border-hairline px-3 py-1" onClick={copy}>{copied ? `✓ ${t('tr.copied')}` : `⧉ ${t('tr.copy')}`}</button>
            </div>
            <p className="whitespace-pre-wrap break-words text-xl leading-relaxed" lang={res.to}>{res.text}</p>
            <SpeakButton text={res.text} lang={res.to} />
            {res.back && (
              <div className="border-t border-hairline pt-3">
                <div className="mb-1 text-xs text-muted">{t('tr.back')} ({NAME[res.from] ?? ''})</div>
                <p className="whitespace-pre-wrap break-words text-sm text-muted" lang={res.from}>{res.back}</p>
                {res.from && res.from !== 'other' && <div className="mt-2"><SpeakButton text={res.back} lang={res.from} size="sm" /></div>}
              </div>
            )}
          </div>
        )}

        {chatOpen && text.trim() && (res?.from === 'km' || from === 'km') && (
          <button type="button" className="btn-ghost w-full" onClick={() => toChat(text)}>💬 {t('tr.toChat')}</button>
        )}

        <label className="flex items-start gap-2 px-1 text-sm">
          <input type="checkbox" className="mt-1" checked={check} onChange={(e) => setCheck(e.target.checked)} />
          <span>{t('tr.check')}<span className="block text-xs text-muted">{t('tr.checkHint')}</span></span>
        </label>
        <p className="px-1 text-[11px] text-muted">{t('tr.note')}</p>
      </div>
      {me && ADMIN_ROLES.includes(me.role) && (
        <div className="mx-auto mt-6 max-w-5xl"><LineInbox incoming={draft} onToTranslator={fromChat} onOpenChange={setChatOpen} /></div>
      )}
    </Page>
  );
}

/** Home shortcut (staff only). */
export function TranslateHome() {
  const { t } = useI18n();
  const me = useContext(MeContext);
  if (!me || !STAFF_ROLES.includes(me.role)) return null;
  // admins already have the chat tile, which opens this same page (translator + chats), so they get only one entry
  if (ADMIN_ROLES.includes(me.role)) return null;
  return (
    <Link to="/translate" className="flex items-center gap-3 rounded-2xl border border-hairline bg-surface-card p-3.5 hover:border-gold">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gold/20 text-xl" aria-hidden>🌐</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{t('tr.homeTitle')}</span>
        <span className="block text-xs text-muted">{t('tr.homeSub')}</span>
      </span>
      <span className="text-muted" aria-hidden>›</span>
    </Link>
  );
}
