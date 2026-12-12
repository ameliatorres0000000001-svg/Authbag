import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.ts';
import { useI18n } from './i18n.tsx';
import { Empty, Notice, errText } from './ui.tsx';
import { prepareImage } from './image.ts';
import { checkCaption, nextSlot } from '../shared/fbPost.ts';

interface Post {
  id: string; caption: string; tip: string | null; status: 'draft' | 'scheduled' | 'posted' | 'failed'; scheduled_for: string | null;
  target_kh: number; fb_post_id: string | null; error: string | null; created_at: string; sent_at: string | null; photo_ids: string[];
}
const dt = (iso: string) => { try { return new Date(iso).toLocaleString(); } catch { return iso; } };

/**
 * Facebook Page posts (admin). Photos + a short note → the AI drafts a Khmer caption → staff read and edit → staff approve and send now
 * or at a time. The AI never posts by itself, a caption that calls a bag genuine is refused, and nobody can promise views.
 * The Page id and Page token are Cloudflare secrets (FB_PAGE_ID, FB_PAGE_TOKEN); they are never typed here.
 */
export default function FbPosts() {
  const { t } = useI18n();
  const [status, setStatus] = useState<{ configured: boolean; aiConfigured: boolean } | null>(null);
  const [page, setPage] = useState<{ ok: boolean; name?: string; followers?: number | null; error?: string } | null>(null);
  const [rows, setRows] = useState<Post[] | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const pick = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    api.get<{ rows: Post[] }>('/api/fb/posts').then((r) => setRows(r.rows)).catch((e) => { setRows([]); setErr(errText(e)); });
  }, []);
  useEffect(() => { api.get<{ configured: boolean; aiConfigured: boolean }>('/api/fb/status').then(setStatus).catch(() => setStatus({ configured: false, aiConfigured: false })); load(); }, [load]);

  const check = async () => { setBusy('check'); setErr(''); try { setPage(await api.post('/api/fb/check')); } catch (e) { setErr(errText(e)); } finally { setBusy(''); } };

  const make = async () => {
    if (!files.length) return;
    setBusy('make'); setErr(''); setMsg('');
    try {
      const fd = new FormData();
      for (const f of files.slice(0, 6)) { const p = await prepareImage(f); fd.append('photos', p.blob, 'photo.jpg'); }
      fd.append('note', note.trim());
      await api.post('/api/fb/posts', fd);
      setFiles([]); setNote(''); if (pick.current) pick.current.value = '';
      load();
    } catch (e) { setErr(errText(e)); } finally { setBusy(''); }
  };

  return (
    <section className="card space-y-3" aria-labelledby="fb-h">
      <div>
        <h2 id="fb-h" className="text-base font-semibold">📣 {t('fb.title')}</h2>
        <p className="text-xs text-muted">{t('fb.sub')}</p>
      </div>

      {status && !status.configured && (
        <Notice tone="warn">
          <p className="font-medium">{t('fb.notConfigured')}</p>
          <p className="mt-1 text-xs">{t('fb.setup')}</p>
          <pre className="mt-2 overflow-x-auto rounded bg-surface-low p-2 text-xs">{'FB_PAGE_ID\nFB_PAGE_TOKEN'}</pre>
        </Notice>
      )}
      {status?.configured && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button type="button" className="btn-ghost" disabled={busy === 'check'} onClick={check}>{busy === 'check' ? '…' : `🔌 ${t('fb.check')}`}</button>
          {page?.ok && <span className="text-verified">✓ {page.name}{typeof page.followers === 'number' ? ` · ${page.followers}` : ''}</span>}
          {page && !page.ok && <span className="break-words text-counterfeit">✕ {page.error}</span>}
        </div>
      )}

      <div className="space-y-2 rounded-2xl border border-hairline p-3">
        <label className="label" htmlFor="fb-photos">{t('fb.photos')}</label>
        <input ref={pick} id="fb-photos" type="file" accept="image/*" multiple className="block w-full text-sm"
          onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 6))} />
        {files.length > 0 && <p className="text-xs text-muted">{files.length}/6 {t('fb.photosN')}</p>}
        <label className="label" htmlFor="fb-note">{t('fb.note')}</label>
        <textarea id="fb-note" className="input min-h-[4rem]" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('fb.notePh')} />
        <button type="button" className="btn bg-gold text-charcoal w-full py-3 font-semibold" disabled={!files.length || busy === 'make' || (status ? !status.aiConfigured : false)} onClick={make}>
          {busy === 'make' ? '…' : `✨ ${t('fb.make')}`}
        </button>
        {status && !status.aiConfigured && <p className="text-xs text-muted">{t('fb.noAi')}</p>}
      </div>

      {err && <p className="break-words text-sm text-counterfeit" role="alert">{err}</p>}
      {msg && <p className="text-sm text-verified" role="status">✓ {msg}</p>}

      {rows && rows.length === 0 && <Empty>{t('fb.empty')}</Empty>}
      <div className="space-y-3">
        {rows?.map((p) => <PostCard key={p.id} p={p} canSend={!!status?.configured} onChange={load} onMsg={setMsg} onErr={setErr} />)}
      </div>
      <p className="text-[11px] text-muted">{t('fb.views')}</p>
    </section>
  );
}

function PostCard({ p, canSend, onChange, onMsg, onErr }: { p: Post; canSend: boolean; onChange: () => void; onMsg: (s: string) => void; onErr: (s: string) => void }) {
  const { t } = useI18n();
  const [caption, setCaption] = useState(p.caption);
  const [kh, setKh] = useState(!!p.target_kh);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const editable = p.status === 'draft' || p.status === 'failed';
  const chk = checkCaption(caption);

  const saveIfChanged = async () => { if (caption !== p.caption || kh !== !!p.target_kh) await api.put(`/api/fb/posts/${p.id}`, { caption, target_kh: kh }); };
  const send = async (when: Date | null) => {
    if (chk.blocked.length) return;
    if (!window.confirm(t(when ? 'fb.confirmLater' : 'fb.confirmNow'))) return;
    setBusy(true); onErr(''); onMsg('');
    try {
      await saveIfChanged();
      await api.post(`/api/fb/posts/${p.id}/send`, { scheduleAt: when ? when.toISOString() : null });
      onMsg(t(when ? 'fb.scheduled' : 'fb.posted'));
      onChange();
    } catch (e) {
      const body = (e as { body?: { error?: string; words?: string[] } }).body;
      onErr(body?.error === 'claim_words' ? `${t('fb.claim')}: ${(body.words ?? []).join(', ')}` : body?.error?.startsWith('schedule_') ? t('fb.scheduleBad') : errText(e));
      onChange();
    } finally { setBusy(false); }
  };
  const remove = async () => { if (!window.confirm(t('fb.confirmDelete'))) return; await api.del(`/api/fb/posts/${p.id}`).catch((e) => onErr(errText(e))); onChange(); };

  const badge = { draft: `✏️ ${t('fb.st.draft')}`, scheduled: `🕒 ${t('fb.st.scheduled')}`, posted: `✅ ${t('fb.st.posted')}`, failed: `⚠️ ${t('fb.st.failed')}` }[p.status];
  const now = new Date();
  const noon = nextSlot(now, 12, 0), evening = nextSlot(now, 19, 30);

  return (
    <article className="space-y-2 rounded-2xl border border-hairline bg-surface-card p-3">
      <div className="flex items-center justify-between gap-2 text-xs text-muted">
        <span className="font-medium text-ink">{badge}</span>
        <span>{p.sent_at ? dt(p.sent_at) : dt(p.created_at)}</span>
      </div>
      {p.photo_ids.length > 0 && (
        <div className="flex gap-2 overflow-x-auto">
          {p.photo_ids.map((id) => <img key={id} src={`/api/fb/posts/${p.id}/photo/${id}`} alt="" className="h-24 w-24 shrink-0 rounded-lg object-cover" loading="lazy" />)}
        </div>
      )}
      {editable ? (
        <textarea className="input min-h-[10rem] text-base leading-relaxed" lang="km" maxLength={3000} value={caption} onChange={(e) => setCaption(e.target.value)} aria-label={t('fb.caption')} />
      ) : <p className="whitespace-pre-wrap break-words text-sm" lang="km">{p.caption}</p>}
      {p.status === 'scheduled' && p.scheduled_for && <p className="text-xs text-muted">🕒 {dt(p.scheduled_for)}{p.target_kh ? ' · 🇰🇭' : ''}</p>}
      {p.status === 'failed' && p.error && <p className="break-words text-xs text-counterfeit">⚠️ {p.error}</p>}
      {editable && p.tip && <p className="text-xs text-muted">💡 {p.tip}</p>}
      {editable && chk.blocked.length > 0 && <Notice tone="bad">⛔ {t('fb.claim')}: {chk.blocked.join(', ')}</Notice>}
      {editable && chk.priceWarning && <Notice tone="warn">⚠️ {t('fb.price')}</Notice>}
      {editable && (
        <>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={kh} onChange={(e) => setKh(e.target.checked)} /><span>🇰🇭 {t('fb.kh')}<span className="block text-xs text-muted">{t('fb.khHint')}</span></span></label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button type="button" className="btn bg-gold text-charcoal py-3 font-semibold" disabled={busy || !canSend || chk.blocked.length > 0 || !caption.trim()} onClick={() => send(null)}>{busy ? '…' : `🚀 ${t('fb.sendNow')}`}</button>
            <button type="button" className="btn-ghost py-3" disabled={busy || !canSend || chk.blocked.length > 0} onClick={() => send(noon)}>🕛 {t('fb.at')} 12:00</button>
            <button type="button" className="btn-ghost py-3" disabled={busy || !canSend || chk.blocked.length > 0} onClick={() => send(evening)}>🌙 {t('fb.at')} 19:30</button>
          </div>
          <div className="flex items-center gap-2">
            <input type="datetime-local" className="input min-w-0 flex-1" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label={t('fb.custom')} />
            <button type="button" className="btn-ghost" disabled={busy || !canSend || !custom || chk.blocked.length > 0} onClick={() => send(new Date(custom))}>🕒 {t('fb.schedule')}</button>
          </div>
        </>
      )}
      <div className="flex justify-end"><button type="button" className="text-xs text-muted underline" onClick={remove}>{t('fb.delete')}</button></div>
    </article>
  );
}
