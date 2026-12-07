import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MeContext } from './App.tsx';
import { ADMIN_ROLES } from './studio.ts';
import { api } from './api.ts';
import MicButton from './MicButton.tsx';
import ChannelIcon, { CHANNELS, CHANNEL_NAME, CHANNEL_STYLE, channelOf, type Channel } from './ChannelIcon.tsx';
import { useI18n } from './i18n.tsx';
import { Empty, Notice, errText } from './ui.tsx';
import { INBOX_LABELS, INBOX_STATUSES, type InboxLabel, type InboxStatus } from '../shared/inbox.ts';

type Lang = 'th' | 'ms' | 'id' | 'en' | 'vi' | 'zh' | 'km' | 'other';
const LANGS: Lang[] = ['th', 'ms', 'id', 'en', 'vi', 'zh', 'km', 'other'];
interface Contact { id: string; display_name: string | null; lang: Lang | null; needs_staff: number; followed: number; last_message_at: string | null; last_text: string | null; status: InboxStatus; labels: InboxLabel[] }
interface Note { id: string; content: string; created_at: string; by_name: string | null }
interface Msg { id: string; role: 'user' | 'assistant'; content: string; kind: 'text' | 'audio'; lang: Lang | null; translated: string | null; created_at: string }
interface Hook { at: string; result: 'ok' | 'no_secret' | 'no_signature' | 'bad_signature' | 'processing_error'; events: number; error: string | null }
interface Chan { configured: boolean; webhook: string; last?: Hook | null }
interface Status { ai: boolean; audio: boolean; line: Chan; whatsapp: Chan }
const isWa = (id: string) => id.startsWith('wa:');

const clock = (iso: string | null) => (iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

type ToTranslator = (text: string, lang: Lang | null) => void;
type Incoming = { text: string; n: number };

function Chat({ id, onBack, onChanged, incoming, onToTranslator }: { id: string; onBack: () => void; onChanged: () => void; incoming?: Incoming; onToTranslator?: ToTranslator }) {
  const { t } = useI18n();
  const chan = channelOf(id);
  const cs = CHANNEL_STYLE[chan];
  const [contact, setContact] = useState<Contact | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [mode, setMode] = useState<'reply' | 'note'>('reply');
  const [noteText, setNoteText] = useState('');
  const [text, setText] = useState('');
  const [out, setOut] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const end = useRef<HTMLDivElement>(null);
  // a text sent over from the translator page lands in the reply box (and the reply tab opens)
  useEffect(() => { if (incoming?.n) { setMode('reply'); setOut(null); setText(incoming.text.slice(0, 2000)); } }, [incoming?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [micErr, setMicErr] = useState('');
  const [quick, setQuick] = useState<{ id: string; title: string; text_km: string }[]>([]);
  const [qTitle, setQTitle] = useState<string | null>(null);
  const loadQuick = useCallback(() => { api.get<{ rows: { id: string; title: string; text_km: string }[] }>('/api/line/quick').then((r) => setQuick(r.rows)).catch(() => setQuick([])); }, []);
  useEffect(() => { loadQuick(); }, [loadQuick]);
  const saveQuick = async () => {
    if (!qTitle?.trim() || !text.trim()) return;
    try { await api.post('/api/line/quick', { title: qTitle, text_km: text }); setQTitle(null); loadQuick(); } catch (e) { setErr(errText(e)); }
  };

  const load = useCallback(async () => {
    try {
      const r = await api.get<{ contact: Contact; messages: Msg[]; notes: Note[] }>(`/api/line/contacts/${encodeURIComponent(id)}/messages`);
      setContact(r.contact); setMsgs(r.messages); setNotes(r.notes ?? []);
    } catch (e) { setErr(errText(e)); }
  }, [id]);
  useEffect(() => { void load(); const i = setInterval(() => { if (!document.hidden) void load(); }, 15000); return () => clearInterval(i); }, [load]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs.length, notes.length]);

  const setState = async (body: { status?: InboxStatus; snooze_hours?: number; labels?: InboxLabel[] }) => {
    setErr('');
    try { await api.put(`/api/line/contacts/${encodeURIComponent(id)}/state`, body); await load(); onChanged(); } catch (e) { setErr(errText(e)); }
  };
  const toggleLabel = (l: InboxLabel) => {
    const cur = contact?.labels ?? [];
    void setState({ labels: cur.includes(l) ? cur.filter((x) => x !== l) : [...cur, l] });
  };
  const saveNote = async () => {
    if (!noteText.trim()) return;
    setBusy(true); setErr('');
    try { await api.post(`/api/line/contacts/${encodeURIComponent(id)}/note`, { text: noteText }); setNoteText(''); await load(); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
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
      {contact && (
        <div className="space-y-2 rounded-xl border border-hairline p-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {contact.status !== 'open' && <button type="button" className="btn-ghost !px-3 !py-1 text-xs" onClick={() => setState({ status: 'open' })}>↩ {t('li.act.reopen')}</button>}
            {contact.status !== 'closed' && <button type="button" className="btn-ghost !px-3 !py-1 text-xs" onClick={() => setState({ status: 'closed' })}>✔ {t('li.act.close')}</button>}
            {contact.status !== 'snoozed' && <>
              <button type="button" className="btn-ghost !px-3 !py-1 text-xs" onClick={() => setState({ status: 'snoozed', snooze_hours: 1 })}>⏰ {t('li.act.snooze1')}</button>
              <button type="button" className="btn-ghost !px-3 !py-1 text-xs" onClick={() => setState({ status: 'snoozed', snooze_hours: 24 })}>⏰ {t('li.act.snooze24')}</button>
            </>}
            <span className="ml-auto rounded-full bg-surface-high px-2 py-0.5 text-[11px] font-semibold">{t(`li.st.${contact.status}`)}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {INBOX_LABELS.map((l) => { const on = contact.labels.includes(l); return (
              <button key={l} type="button" aria-pressed={on} onClick={() => toggleLabel(l)}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${on ? 'border-gold bg-gold text-surface' : 'border-hairline text-muted'}`}>{t(`li.label.${l}`)}</button>
            ); })}
          </div>
        </div>
      )}
      <div className="max-h-[55vh] space-y-2 overflow-y-auto rounded-2xl border bg-surface-canvas p-3" style={{ borderColor: cs.accent, backgroundImage: `linear-gradient(${cs.canvas}, ${cs.canvas})` }}>
        {msgs.length === 0 && notes.length === 0 && <Empty />}
        {[...msgs.map((m) => ({ at: m.created_at, m, n: null as Note | null })), ...notes.map((n) => ({ at: n.created_at, m: null as Msg | null, n }))].sort((a, b) => a.at.localeCompare(b.at)).map(({ m, n }) => {
          if (n) return (
            <div key={n.id} className="flex justify-center">
              <div className="max-w-[90%] rounded-xl border border-dashed border-review/60 bg-review-bg px-3 py-2 text-review">
                <div className="text-[10px] font-semibold uppercase tracking-wide">📝 {t('li.noteTab')} · {n.by_name ?? '—'} · {clock(n.created_at)}</div>
                <div className="whitespace-pre-wrap break-words text-sm">{n.content}</div>
              </div>
            </div>
          );
          if (!m) return null;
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
                <div className="mt-0.5 flex items-center justify-end gap-2 text-[10px] opacity-60">
                  {!mine && onToTranslator && <button type="button" className="rounded-full border border-current/30 px-1.5" onClick={() => onToTranslator(m.content, m.lang)} aria-label={t('li.toTranslator')}>🌐 {t('li.toTranslator')}</button>}
                  <span>{clock(m.created_at)}</span>
                </div>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>

      <div role="tablist" className="grid grid-cols-2 gap-1 rounded-xl bg-surface-high p-1 text-sm">
        {(['reply', 'note'] as const).map((m) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
            className={`rounded-lg px-3 py-1.5 font-semibold ${mode === m ? 'bg-surface-card shadow' : 'text-muted'}`}>{m === 'reply' ? `💬 ${t('li.reply')}` : `📝 ${t('li.noteTab')}`}</button>
        ))}
      </div>
      {mode === 'note' ? (
        <div className="space-y-2">
          <p className="text-xs text-muted">{t('li.noteHint')}</p>
          <textarea className="input min-h-[72px]" value={noteText} maxLength={2000} placeholder={t('li.notePlaceholder')} onChange={(e) => setNoteText(e.target.value)} />
          <button type="button" className="btn-primary w-full" disabled={busy || !noteText.trim()} onClick={saveNote}>{busy ? '…' : `📝 ${t('li.noteSave')}`}</button>
          {err && <p className="text-xs text-counterfeit">{err}</p>}
        </div>
      ) : (
      <div className="space-y-2">
        {out === null && (
          <div className="flex flex-wrap gap-1.5">
            {quick.map((q) => (
              <span key={q.id} className="flex items-center rounded-full border border-hairline text-[11px]">
                <button type="button" className="px-2.5 py-1 font-semibold" onClick={() => setText((cur) => (cur.trim() ? `${cur.trim()} ${q.text_km}` : q.text_km).slice(0, 2000))}>⚡ {q.title}</button>
                <button type="button" className="px-1.5 py-1 text-muted" aria-label={t('li.quick.del')} onClick={async () => { await api.del(`/api/line/quick/${q.id}`).catch(() => {}); loadQuick(); }}>✕</button>
              </span>
            ))}
            {qTitle === null
              ? text.trim() && <button type="button" className="rounded-full border border-dashed border-hairline px-2.5 py-1 text-[11px] text-muted" onClick={() => setQTitle('')}>＋ {t('li.quick.save')}</button>
              : <span className="flex items-center gap-1"><input className="input !w-32 !py-1 text-xs" autoFocus maxLength={60} value={qTitle} placeholder={t('li.quick.title')} onChange={(e) => setQTitle(e.target.value)} />
                  <button type="button" className="btn-ghost !px-2 !py-1 text-xs" disabled={!qTitle.trim()} onClick={saveQuick}>✔</button>
                  <button type="button" className="btn-ghost !px-2 !py-1 text-xs" onClick={() => setQTitle(null)}>✕</button></span>}
          </div>
        )}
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
      )}
    </div>
  );
}

/** Whether the channel's webhook really reaches us, from the last call it made (the keys being set proves nothing about that). */
interface ConnectRes { ok: boolean; bot: { name: string | null; basicId: string | null; chatMode: string | null } | null; webhook: { endpoint: string | null; active: boolean | null } | null; test: { success: boolean; statusCode: number | null; reason: string | null } | null; error: string | null }

/** One-tap LINE connect: checks the token, sets the webhook URL, asks LINE to call it, then lists what is still manual (switches only the LINE console can flip). */
function LineConnect({ configured, onDone }: { configured: boolean; onDone: () => void }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<ConnectRes | null>(null);
  const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true); setErr(''); setR(null);
    try { setR(await api.post<ConnectRes>('/api/line/connect', {})); onDone(); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  const row = (ok: boolean | null, text: string) => <li className="flex gap-2"><span aria-hidden>{ok === null ? '○' : ok ? '✔' : '✖'}</span><span>{text}</span></li>;
  return (
    <div className="space-y-2 rounded-xl border border-hairline p-3">
      {!configured && (
        <div className="space-y-1.5 text-xs">
          <p className="font-semibold">{t('li.cn.step1')}</p>
          <code className="block whitespace-pre rounded bg-charcoal p-2 text-[11px] text-white">{'npx wrangler secret put LINE_MESSAGING_SECRET\nnpx wrangler secret put LINE_MESSAGING_TOKEN'}</code>
          <p className="text-muted">{t('li.cn.step1b')}</p>
        </div>
      )}
      <button type="button" className="btn-primary w-full" disabled={busy || !configured} onClick={go}>{busy ? '…' : `🔗 ${t('li.cn.go')}`}</button>
      {!configured && <p className="text-[11px] text-muted">{t('li.cn.needKeys')}</p>}
      {err && <p className="text-xs text-counterfeit">{err}</p>}
      {r && (
        <ul className="space-y-1 text-xs">
          {row(!!r.bot, r.error === 'bad_token' ? t('li.cn.badToken') : r.bot ? `${t('li.cn.account')}: ${r.bot.name ?? ''} ${r.bot.basicId ?? ''}` : t('li.cn.noAccount'))}
          {r.bot && row(!!r.webhook && !r.error?.startsWith('webhook_set'), r.error?.startsWith('webhook_set') ? t('li.cn.setFail') : t('li.cn.setOk'))}
          {r.test && row(r.test.success, r.test.success ? t('li.cn.testOk') : `${t('li.cn.testFail')} ${r.test.statusCode ?? ''} ${r.test.reason ?? ''}`)}
          {r.webhook && row(r.webhook.active, r.webhook.active ? t('li.cn.active') : t('li.cn.inactive'))}
          {r.bot?.chatMode === 'chat' && row(null, t('li.cn.autoReply'))}
          {r.ok && <li className="pt-1 font-semibold text-verified">✔ {t('li.cn.done')}</li>}
        </ul>
      )}
    </div>
  );
}

/** WhatsApp: a read-only check that the token reaches the business number. The webhook and the 4 keys are set in Meta / wrangler. */
function WaCheck({ configured }: { configured: boolean }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<{ ok: boolean; name: string | null; number: string | null; quality: string | null; error: string | null } | null>(null);
  const [err, setErr] = useState('');
  const go = async () => { setBusy(true); setErr(''); setR(null); try { setR(await api.post('/api/whatsapp/check', {})); } catch (e) { setErr(errText(e)); } finally { setBusy(false); } };
  return (
    <div className="space-y-2 rounded-xl border border-hairline p-3">
      <button type="button" className="btn-primary w-full" disabled={busy || !configured} onClick={go}>{busy ? '…' : `🔗 ${t('li.wa.check')}`}</button>
      {!configured && <p className="text-[11px] text-muted">{t('li.cn.needKeys')}</p>}
      {err && <p className="text-xs text-counterfeit">{err}</p>}
      {r && (r.ok
        ? <p className="text-xs font-semibold text-verified">✔ {r.name} {r.number} {r.quality ? `· ${r.quality}` : ''}</p>
        : <p className="text-xs text-counterfeit">✖ {r.error === 'bad_token' ? t('li.wa.badToken') : t('li.cn.noAccount')}</p>)}
    </div>
  );
}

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

type ChanFilter = 'all' | Channel;
type StateFilter = 'all' | 'waiting';
type Tab = InboxStatus;

/**
 * One inbox for every channel, like a team inbox: a single list (channel icon on each avatar), search, filters by channel and
 * by "waiting for a reply", and on a wide screen the list and the chat side by side. The setup and health of each channel
 * sit under the filters.
 */
export default function LineInbox({ incoming, onToTranslator, onOpenChange }: { incoming?: Incoming; onToTranslator?: ToTranslator; onOpenChange?: (open: boolean) => void } = {}) {
  const { t } = useI18n();
  const [status, setStatus] = useState<Status | null>(null);
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [chan, setChan] = useState<ChanFilter>('all');
  const [state, setState] = useState<StateFilter>('all');
  const [tab, setTab] = useState<Tab>('open');
  const [lab, setLab] = useState<InboxLabel | null>(null);
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const [acct, setAcct] = useState<Channel | null>(null);
  useEffect(() => { onOpenChange?.(open !== null); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadList = useCallback(async () => {
    try { setContacts((await api.get<{ contacts: Contact[] }>('/api/line/contacts')).contacts); } catch (e) { setErr(errText(e)); }
  }, []);
  useEffect(() => {
    api.get<Status>('/api/line/status').then(setStatus).catch((e) => setErr(errText(e)));
    void loadList();
    const i = setInterval(() => { if (!document.hidden) void loadList(); }, 20000);
    return () => clearInterval(i);
  }, [loadList]);

  const all = contacts ?? [];
  const waiting = (c: ChanFilter) => all.filter((k) => (c === 'all' || channelOf(k.id) === c) && k.needs_staff).length;
  const needle = q.trim().toLowerCase();
  const inChan = all.filter((k) => chan === 'all' || channelOf(k.id) === chan);
  const count = (st: Tab) => inChan.filter((k) => k.status === st).length;
  const list = all.filter((k) => (chan === 'all' || channelOf(k.id) === chan) && k.status === tab && (!lab || k.labels.includes(lab)) && (state === 'all' || k.needs_staff)
    && (!needle || `${k.display_name ?? ''} ${k.last_text ?? ''}`.toLowerCase().includes(needle)));
  const chanStatus = (c: Channel) => (status ? (c === 'line' ? status.line : status.whatsapp) : null);

  const chip = (on: boolean) => `flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm ${on ? 'border-gold bg-gold/15 font-semibold' : 'border-hairline'}`;

  const listPane = (
    <div className="min-w-0 space-y-3">
      <input className="input w-full" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('li.search')} aria-label={t('li.search')} />
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label={t('li.title')}>
        <button type="button" role="tab" aria-selected={chan === 'all'} className={chip(chan === 'all')} onClick={() => setChan('all')}>{t('li.all')}{waiting('all') > 0 && <b className="rounded-full bg-review-bg px-1.5 text-xs text-review">{waiting('all')}</b>}</button>
        {CHANNELS.map((c) => (
          <button key={c} type="button" role="tab" aria-selected={chan === c} className={chip(chan === c)} onClick={() => setChan(c)}>
            <ChannelIcon channel={c} size={20} />{CHANNEL_NAME[c]}{waiting(c) > 0 && <b className="rounded-full bg-review-bg px-1.5 text-xs text-review">{waiting(c)}</b>}
          </button>
        ))}
        <span className="mx-1 w-px shrink-0 bg-hairline" aria-hidden />
        <button type="button" className={chip(state === 'waiting')} aria-pressed={state === 'waiting'} onClick={() => setState(state === 'waiting' ? 'all' : 'waiting')}>⏳ {t('li.waiting')}</button>
      </div>

      <div role="tablist" className="grid grid-cols-3 gap-1 rounded-xl bg-surface-high p-1 text-sm">
        {INBOX_STATUSES.map((st) => (
          <button key={st} type="button" role="tab" aria-selected={tab === st} onClick={() => setTab(st)}
            className={`rounded-lg px-2 py-1.5 font-semibold ${tab === st ? 'bg-surface-card shadow' : 'text-muted'}`}>{t(`li.st.${st}`)} <span className="text-xs opacity-70">{count(st)}</span></button>
        ))}
      </div>
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1">
        {INBOX_LABELS.map((l) => (
          <button key={l} type="button" aria-pressed={lab === l} onClick={() => setLab(lab === l ? null : l)}
            className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${lab === l ? 'border-gold bg-gold text-surface' : 'border-hairline text-muted'}`}>{t(`li.label.${l}`)}</button>
        ))}
      </div>
      {contacts === null ? <p className="text-sm text-muted">…</p> : list.length === 0 ? <Empty /> : (
        <ul className="divide-y divide-hairline">
          {list.map((k) => {
            const kc = channelOf(k.id); const ks = CHANNEL_STYLE[kc];
            return (
              <li key={k.id}>
                <button type="button" onClick={() => setOpen(k.id)} aria-current={open === k.id} className={`flex w-full items-center gap-3 rounded-xl px-1 py-2.5 text-left ${open === k.id ? 'bg-gold/10' : ''}`}>
                  <span className="relative shrink-0">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full font-semibold uppercase" style={{ background: ks.canvas, color: ks.accent, border: `1.5px solid ${ks.accent}` }} aria-hidden>{(k.display_name || '?').slice(0, 1)}</span>
                    <span className="absolute -bottom-1 -right-1"><ChannelIcon channel={kc} size={18} /></span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2"><span className="truncate font-semibold">{k.display_name || (isWa(k.id) ? k.id.slice(3) : '—')}</span>
                      {k.lang && <span className="rounded-full bg-surface-high px-2 text-[10px]">{t(`li.lang.${k.lang}`)}</span>}
                      {k.labels.map((l) => <span key={l} className="rounded-full border border-gold/60 px-1.5 text-[10px] text-gold">{t(`li.label.${l}`)}</span>)}</span>
                    <span className="block truncate text-xs text-muted">{k.last_text}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1"><span className="text-[10px] text-muted">{clock(k.last_message_at)}</span>
                    {k.needs_staff ? <span className="rounded-full bg-review-bg px-2 text-[10px] font-semibold text-review">{t('li.waiting')}</span> : null}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );

  return (
    <div className="card space-y-3" id="chats">
      <div className="font-semibold">💬 {t('li.title')}</div>
      <p className="text-xs text-muted">{t('li.note')}</p>
      {err && <p className="text-xs text-counterfeit">{err}</p>}

      {/* connected accounts: one card per channel, like the linked-devices list of a chat app */}
      <div className="grid grid-cols-2 gap-2">
        {CHANNELS.map((c) => { const cs = chanStatus(c); const st = !cs ? 'wait' : !cs.configured ? 'off' : cs.last?.result === 'ok' ? 'on' : 'check';
          return (
            <button key={c} type="button" aria-pressed={acct === c} onClick={() => setAcct(acct === c ? null : c)}
              className={`flex items-center gap-2 rounded-xl border p-2.5 text-left ${acct === c ? 'border-gold bg-gold/10' : 'border-hairline'}`}>
              <ChannelIcon channel={c} size={34} />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{CHANNEL_NAME[c]}</span>
                <span className={`block truncate text-[11px] font-semibold ${st === 'on' ? 'text-verified' : st === 'off' ? 'text-muted' : 'text-review'}`}>{st === 'on' ? '✔' : st === 'off' ? '○' : '⚠'} {t(`li.acct.${st}`)}</span></span>
            </button>
          ); })}
      </div>
      {acct && (() => { const cs = chanStatus(acct); if (!cs) return null; return (
        <div className="space-y-2">
          {!cs.configured ? (
            <Notice tone="warn"><b>{t(acct === 'line' ? 'li.setupTitle' : 'li.waSetupTitle')}</b><p className="mt-1">{t(acct === 'line' ? 'li.setupBody' : 'li.waSetupBody')}</p>
              <p className="mt-2 text-xs">{t('li.acct.official')}</p>
              <div className="mt-2 label">{t('li.webhook')}</div><code className="block break-all rounded bg-charcoal p-2 text-[11px] text-white">{cs.webhook}</code></Notice>
          ) : <HookHealth ch={cs} name={CHANNEL_NAME[acct]} chan={acct} />}
          {acct === 'whatsapp' && <WaCheck configured={cs.configured} />}
          {acct === 'line' && <LineConnect configured={cs.configured} onDone={() => { api.get<Status>('/api/line/status').then(setStatus).catch(() => {}); }} />}
        </div>
      ); })()}
      {status && !status.ai && <Notice tone="warn">{t('li.noAi')}</Notice>}
      {status && status.ai && !status.audio && <p className="text-xs text-muted">{t('li.noAudio')}</p>}

      <div className="md:grid md:grid-cols-[minmax(280px,340px)_1fr] md:gap-4">
        <div className={open ? 'hidden md:block' : ''}>{listPane}</div>
        <div className={open ? '' : 'hidden md:block'}>
          {open ? <Chat key={open} id={open} onBack={() => { setOpen(null); void loadList(); }} onChanged={loadList} incoming={incoming} onToTranslator={onToTranslator} />
            : <div className="flex h-full min-h-[200px] items-center justify-center rounded-2xl border border-dashed border-hairline p-6 text-center text-sm text-muted">{t('li.pick')}</div>}
        </div>
      </div>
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
    <Link to="/translate#chats" className="flex items-center gap-3 rounded-2xl border border-hairline bg-surface-card p-3.5 hover:border-gold">
      <span className="relative h-11 w-11 shrink-0" aria-hidden><span className="absolute left-0 top-0"><ChannelIcon channel="line" size={30} /></span><span className="absolute bottom-0 right-0 rounded-[22%] ring-2 ring-[var(--c-card,transparent)]"><ChannelIcon channel="whatsapp" size={30} /></span></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{t('li.homeTitle')}</span>
        <span className="block text-xs text-muted">{waiting ? `${waiting} ${t('li.waiting')}` : t('li.homeSub')}</span>
      </span>
      {waiting ? <span className="rounded-full bg-review-bg px-2 py-0.5 text-xs font-semibold text-review">{waiting}</span> : <span className="text-muted" aria-hidden>›</span>}
    </Link>
  );
}
