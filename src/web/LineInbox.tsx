import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MeContext } from './App.tsx';
import { ADMIN_ROLES } from './studio.ts';
import { api } from './api.ts';
import MicButton from './MicButton.tsx';
import ChannelIcon, { CHANNELS, CHANNEL_NAME, CHANNEL_STYLE, channelOf, type Channel } from './ChannelIcon.tsx';
import { useI18n } from './i18n.tsx';
import { Empty, Notice, errText } from './ui.tsx';

type Lang = 'th' | 'ms' | 'id' | 'en' | 'vi' | 'zh' | 'km' | 'other';
const LANGS: Lang[] = ['th', 'ms', 'id', 'en', 'vi', 'zh', 'km', 'other'];
interface Contact { id: string; display_name: string | null; lang: Lang | null; needs_staff: number; followed: number; last_message_at: string | null; last_text: string | null }
interface Msg { id: string; role: 'user' | 'assistant'; content: string; kind: 'text' | 'audio'; lang: Lang | null; translated: string | null; created_at: string }
interface Hook { at: string; result: 'ok' | 'no_secret' | 'no_signature' | 'bad_signature' | 'processing_error'; events: number; error: string | null }
interface Chan { configured: boolean; webhook: string; last?: Hook | null }
interface Status { ai: boolean; audio: boolean; line: Chan; whatsapp: Chan }
const isWa = (id: string) => id.startsWith('wa:');

const clock = (iso: string | null) => (iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

function Chat({ id, onBack, onChanged }: { id: string; onBack: () => void; onChanged: () => void }) {
  const { t } = useI18n();
  const chan = channelOf(id);
  const cs = CHANNEL_STYLE[chan];
  const [contact, setContact] = useState<Contact | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [out, setOut] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [micErr, setMicErr] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await api.get<{ contact: Contact; messages: Msg[] }>(`/api/line/contacts/${encodeURIComponent(id)}/messages`);
      setContact(r.contact); setMsgs(r.messages);
    } catch (e) { setErr(errText(e)); }
  }, [id]);
  useEffect(() => { void load(); const i = setInterval(() => { if (!document.hidden) void load(); }, 15000); return () => clearInterval(i); }, [load]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs.length]);

  const pickLang = async (lang: Lang) => {
    setErr('');
    try { await api.put(`/api/line/contacts/${encodeURIComponent(id)}/lang`, { lang }); setContact((c) => (c ? { ...c, lang } : c)); onChanged(); } catch (e) { setErr(errText(e)); }
  };
  // The staff member's own voice (Khmer) is turned into text in the reply box; it is not stored and never sent as audio.
  const toggleMic = async () => {
    setMicErr('');
    if (rec) { rec.stop(); return; }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setMicErr(t('li.micNo')); return; }
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { setMicErr(t('li.micDenied')); return; }
    const chunks: Blob[] = [];
    const r = new MediaRecorder(stream);
    r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    r.onstop = async () => {
      stream.getTracks().forEach((x) => x.stop());
      setRec(null);
      const blob = new Blob(chunks, { type: r.mimeType || 'audio/webm' });
      if (blob.size < 1500) { setMicErr(t('li.micShort')); return; }
      setBusy(true);
      try {
        const fd = new FormData(); fd.append('audio', blob, 'voice');
        const { text: said } = await api.post<{ text: string }>('/api/line/transcribe', fd);
        setText((cur) => (cur.trim() ? `${cur.trim()} ${said}` : said).slice(0, 2000));
      } catch (e) {
        const code = (e as { body?: { error?: string } }).body?.error;
        setMicErr(code === 'audio_needs_gemini' ? t('li.micNeedsGemini') : code === 'audio_unclear' ? t('li.micUnclear') : errText(e));
      } finally { setBusy(false); }
    };
    r.start(); setRec(r);
    setTimeout(() => { if (r.state === 'recording') r.stop(); }, 60000); // one minute at most
  };
  useEffect(() => () => { rec?.state === 'recording' && rec.stop(); }, [rec]);
  const translate = async () => {
    setBusy(true); setErr('');
    try { setOut((await api.post<{ text_out: string }>(`/api/line/contacts/${encodeURIComponent(id)}/translate`, { text_km: text })).text_out); }
    catch (e) { setErr((e as { status?: number }).status === 409 ? t('li.pickLang') : errText(e)); } finally { setBusy(false); }
  };
  const send = async () => {
    if (out === null) return;
    setBusy(true); setErr('');
    try { await api.post(`/api/line/contacts/${encodeURIComponent(id)}/send`, { text_km: text, text_out: out }); setText(''); setOut(null); await load(); onChanged(); }
    catch (e) { setErr((e as { body?: { error?: string } }).body?.error === 'wa_window_closed' ? t('li.windowClosed') : errText(e)); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={onBack}>← {t('li.back')}</button>
        <ChannelIcon channel={chan} size={26} />
        <div className="min-w-0 flex-1 truncate font-semibold">{contact?.display_name || (isWa(id) ? id.slice(3) : '—')} <span className="text-[10px] font-normal text-muted">{CHANNEL_NAME[chan]}</span></div>
        <label className="flex items-center gap-1.5 text-xs text-muted">{t('li.lang')}
          <select className="input !w-auto !py-1 text-xs" value={contact?.lang ?? ''} onChange={(e) => { if (e.target.value) void pickLang(e.target.value as Lang); }}>
            <option value="" disabled>—</option>
            {LANGS.map((l) => <option key={l} value={l}>{t(`li.lang.${l}`)}</option>)}
          </select>
        </label>
      </div>
      {contact && !contact.followed && <Notice tone="warn">{t('li.notFollowed')}</Notice>}
      <div className="max-h-[55vh] space-y-2 overflow-y-auto rounded-2xl border bg-surface-canvas p-3" style={{ borderColor: cs.accent, backgroundImage: `linear-gradient(${cs.canvas}, ${cs.canvas})` }}>
        {msgs.length === 0 && <Empty />}
        {msgs.map((m) => {
          const mine = m.role === 'assistant';
          const main = mine ? m.content : (m.translated ?? m.content);
          const second = mine ? m.translated : (m.translated ? m.content : null);
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-2xl px-3 py-2 ${mine ? '' : 'border border-hairline bg-surface-card'}`} style={mine ? { background: cs.sent, color: cs.sentText } : undefined}>
                {m.kind === 'audio' && <div className="mb-0.5 text-[11px] opacity-70">🎤 {t('li.voice')}</div>}
                <div className="whitespace-pre-wrap break-words text-sm">{main}</div>
                {second && <div className="mt-1 whitespace-pre-wrap break-words border-t border-current/20 pt-1 text-xs opacity-70" lang={m.lang ?? undefined}>
                  {mine ? `${t('li.sentTo')}: ` : `${t('li.original')}${m.lang ? ` (${t(`li.lang.${m.lang}`)})` : ''}: `}{second}</div>}
                <div className="mt-0.5 text-right text-[10px] opacity-60">{clock(m.created_at)}</div>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>

      <div className="space-y-2">
        <textarea className="input min-h-[72px]" value={text} maxLength={2000} placeholder={t('li.placeholder')} disabled={busy || out !== null}
          onChange={(e) => setText(e.target.value)} />
        {out === null ? (
          <>
          <div className="flex gap-2">
            <MicButton listening={!!rec} disabled={busy && !rec} onClick={toggleMic} label={rec ? t('li.micStop') : t('li.mic')} size={44} />
            <button type="button" className="btn-primary min-w-0 flex-1" disabled={busy || !!rec || !text.trim()} onClick={translate}>{busy ? '…' : `🌐 ${t('li.translate')}`}</button>
          </div>
          {micErr && <p className="text-xs text-counterfeit">{micErr}</p>}
          </>
        ) : (
          <div className="space-y-2 rounded-2xl border border-gold/50 p-3">
            <div className="label">{t('li.preview')}</div>
            <textarea className="input min-h-[72px]" value={out} maxLength={4500} onChange={(e) => setOut(e.target.value)} />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn-ghost" disabled={busy} onClick={() => setOut(null)}>{t('li.cancel')}</button>
              <button type="button" className="btn font-semibold" style={{ background: cs.accent, color: '#06210f' }} disabled={busy || !out.trim()} onClick={send}>{busy ? '…' : `➤ ${t('li.send')}`}</button>
            </div>
          </div>
        )}
        {err && <p className="text-xs text-counterfeit">{err}</p>}
      </div>
    </div>
  );
}

/** Whether the channel's webhook really reaches us, from the last call it made (the keys being set proves nothing about that). */
function HookHealth({ ch, name, chan }: { ch: Chan; name: string; chan: Channel }) {
  const { t } = useI18n();
  const last = ch.last;
  const ok = last?.result === 'ok';
  const text = !last ? t(chan === 'line' ? 'li.hook.none.line' : 'li.hook.none.whatsapp')
    : last.result === 'ok' ? t(last.events ? 'li.hook.ok' : 'li.hook.okPing').replace('{n}', String(last.events))
    : last.result === 'bad_signature' ? t(chan === 'line' ? 'li.hook.bad.line' : 'li.hook.bad.whatsapp')
    : last.result === 'no_signature' ? t('li.hook.noSig')
    : last.result === 'no_secret' ? t('li.hook.noSecret')
    : `${t('li.hook.error')} ${last.error ?? ''}`;
  return (
    <div className={`rounded-xl border p-3 text-sm ${ok ? 'border-verified/40 bg-verified-bg' : 'border-review/40 bg-review-bg'}`} role="status">
      <div className="flex items-center gap-2 font-semibold"><span aria-hidden>{ok ? '✔' : '⚠'}</span><span>{name} — {ok ? t('li.hook.okTitle') : t('li.hook.badTitle')}</span></div>
      <p className="mt-1 whitespace-pre-line text-xs leading-relaxed">{text}</p>
      {last && <p className="mt-1 text-[11px] text-muted">{t('li.hook.last')}: {clock(last.at)}</p>}
    </div>
  );
}

export default function LineInbox() {
  const { t } = useI18n();
  const [status, setStatus] = useState<Status | null>(null);
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [chan, setChan] = useState<Channel>('line');
  const [err, setErr] = useState('');

  const loadList = useCallback(async () => {
    try { setContacts((await api.get<{ contacts: Contact[] }>('/api/line/contacts')).contacts); } catch (e) { setErr(errText(e)); }
  }, []);
  useEffect(() => {
    api.get<Status>('/api/line/status').then(setStatus).catch((e) => setErr(errText(e)));
    void loadList();
    const i = setInterval(() => { if (!document.hidden) void loadList(); }, 20000);
    return () => clearInterval(i);
  }, [loadList]);

  // one workplace per channel: its own list, its own setup, its own look
  const waiting = (c: Channel) => (contacts ?? []).filter((k) => channelOf(k.id) === c && k.needs_staff).length;
  const list = (contacts ?? []).filter((k) => channelOf(k.id) === chan);
  const cfg = status ? (chan === 'line' ? status.line : status.whatsapp) : null;
  const cs = CHANNEL_STYLE[chan];

  return (
    <div className="card space-y-3">
      <div className="font-semibold">💬 {t('li.title')}</div>
      <p className="text-xs text-muted">{t('li.note')}</p>
      {err && <p className="text-xs text-counterfeit">{err}</p>}

      <div role="tablist" aria-label={t('li.title')} className="grid grid-cols-2 gap-2">
        {CHANNELS.map((c) => {
          const on = c === chan; const n = waiting(c);
          return (
            <button key={c} type="button" role="tab" aria-selected={on} onClick={() => { setChan(c); setOpen(null); }}
              className={`flex items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-left ${on ? 'font-semibold' : 'border-hairline opacity-75'}`}
              style={on ? { borderColor: CHANNEL_STYLE[c].accent, background: CHANNEL_STYLE[c].canvas, boxShadow: `inset 0 -3px 0 ${CHANNEL_STYLE[c].accent}` } : undefined}>
              <ChannelIcon channel={c} size={34} />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm">{CHANNEL_NAME[c]}</span>
                <span className="block truncate text-[11px] font-normal text-muted">{!status ? '…' : (() => { const ch = c === 'line' ? status.line : status.whatsapp; return ch.last?.result === 'ok' ? t('li.receiving') : ch.configured ? t('li.keysSet') : t('li.notConnected'); })()}</span></span>
              {n > 0 && <span className="rounded-full bg-review-bg px-2 py-0.5 text-xs font-semibold text-review" aria-label={t('li.waiting')}>{n}</span>}
            </button>
          );
        })}
      </div>

      {cfg && !cfg.configured && (
        <Notice tone="warn"><b>{t(chan === 'line' ? 'li.setupTitle' : 'li.waSetupTitle')}</b><p className="mt-1">{t(chan === 'line' ? 'li.setupBody' : 'li.waSetupBody')}</p>
          <div className="mt-2 label">{t('li.webhook')}</div><code className="block break-all rounded bg-charcoal p-2 text-[11px] text-white">{cfg.webhook}</code></Notice>
      )}
      {cfg && cfg.configured && <HookHealth ch={cfg} name={CHANNEL_NAME[chan]} chan={chan} />}
      {status && !status.ai && <Notice tone="warn">{t('li.noAi')}</Notice>}
      {status && status.ai && !status.audio && <p className="text-xs text-muted">{t('li.noAudio')}</p>}
      {open ? <Chat id={open} onBack={() => { setOpen(null); void loadList(); }} onChanged={loadList} /> : (
        contacts === null ? <p className="text-sm text-muted">…</p> : list.length === 0 ? <Empty /> : (
          <ul className="divide-y divide-hairline">
            {list.map((k) => (
              <li key={k.id}>
                <button type="button" onClick={() => setOpen(k.id)} className="flex w-full items-center gap-3 py-2.5 text-left">
                  <span className="relative shrink-0">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full font-semibold uppercase" style={{ background: cs.canvas, color: cs.accent, border: `1.5px solid ${cs.accent}` }} aria-hidden>{(k.display_name || '?').slice(0, 1)}</span>
                    <span className="absolute -bottom-1 -right-1"><ChannelIcon channel={chan} size={16} /></span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2"><span className="truncate font-semibold">{k.display_name || (isWa(k.id) ? k.id.slice(3) : '—')}</span>
                      {k.lang && <span className="rounded-full bg-surface-high px-2 text-[10px]">{t(`li.lang.${k.lang}`)}</span>}
                      {k.needs_staff ? <span className="rounded-full bg-review-bg px-2 text-[10px] text-review">{t('li.waiting')}</span> : null}</span>
                    <span className="block truncate text-xs text-muted">{k.last_text}</span>
                  </span>
                  <span className="shrink-0 text-[10px] text-muted">{clock(k.last_message_at)}</span>
                </button>
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  );
}

/** Home shortcut for the owner / lead staff: how many people are waiting for a reply, one tap to the chat. */
export function ChatHome() {
  const { t } = useI18n();
  const me = useContext(MeContext);
  const admin = !!me && ADMIN_ROLES.includes(me.role);
  const [waiting, setWaiting] = useState<number | null>(null);
  useEffect(() => {
    if (!admin) return;
    api.get<{ contacts: Contact[] }>('/api/line/contacts').then((r) => setWaiting(r.contacts.filter((k) => k.needs_staff).length)).catch(() => setWaiting(0));
  }, [admin]);
  if (!admin) return null;
  return (
    <Link to="/admin?tab=line" className="flex items-center gap-3 rounded-2xl border border-hairline bg-surface-card p-3.5 hover:border-gold">
      <span className="relative h-11 w-11 shrink-0" aria-hidden><span className="absolute left-0 top-0"><ChannelIcon channel="line" size={30} /></span><span className="absolute bottom-0 right-0 rounded-[22%] ring-2 ring-[var(--c-card,transparent)]"><ChannelIcon channel="whatsapp" size={30} /></span></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{t('li.homeTitle')}</span>
        <span className="block text-xs text-muted">{waiting ? `${waiting} ${t('li.waiting')}` : t('li.homeSub')}</span>
      </span>
      {waiting ? <span className="rounded-full bg-review-bg px-2 py-0.5 text-xs font-semibold text-review">{waiting}</span> : <span className="text-muted" aria-hidden>›</span>}
    </Link>
  );
}
