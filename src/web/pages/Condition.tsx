import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../api.ts';
import { useI18n } from '../i18n.tsx';
import { Notice, errText } from '../ui.tsx';
import { shrink } from './Verify.tsx';
import { MembershipNeeded, isMembershipError } from './Membership.tsx';
import { AREAS, type Area, type AreaRead, type ConditionResult, type Grade } from '../../shared/condition.ts';

const MAX = 6;
/** wear → icon, colour token. Always icon + word, never colour alone. */
const WEAR: Record<number, [string, string]> = { 0: ['✓', 'text-verified'], 1: ['●', 'text-gold'], 2: ['▲', 'text-review'], 3: ['✕', 'text-counterfeit'] };
const GRADE_TONE: Record<Grade, string> = { A: 'bg-verified/15 text-verified', B: 'bg-gold/15 text-gold', C: 'bg-review/15 text-review', D: 'bg-counterfeit/15 text-counterfeit' };

/** Condition of a used bag from photos: wear per area and a grade A–D computed in code. Nothing about authenticity or price. */
export default function Condition() {
  const { t } = useI18n();
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [needMember, setNeedMember] = useState(false);
  const [out, setOut] = useState<{ areas: AreaRead[]; result: ConditionResult } | null>(null);
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  const add = async (list: FileList | null) => {
    if (!list) return;
    const small = await Promise.all(Array.from(list).map((f) => shrink(f)));
    setFiles((x) => [...x, ...small].slice(0, MAX)); setOut(null);
  };
  const run = async () => {
    setBusy(true); setErr(null); setOut(null);
    try {
      const fd = new FormData(); files.forEach((f) => fd.append('files', f));
      setOut(await api.post('/api/condition', fd));
    } catch (e) {
      if (isMembershipError(e)) { setNeedMember(true); return; }
      const code = e instanceof ApiError ? e.body?.error : '';
      setErr(code === 'ai_not_configured' ? t('ck.aiOff') : code === 'too_many' ? t('ck.tooMany') : errText(e));
    } finally { setBusy(false); }
  };
  const byArea = new Map(out?.areas.map((a) => [a.area, a]) ?? []);
  const res = out?.result;

  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 pb-10 pt-5">
      <header>
        <h1 className="text-[26px] leading-tight">{t('cg.title')}</h1>
        <p className="mt-1 text-sm text-muted">{t('cg.sub')}</p>
      </header>
      {needMember && <MembershipNeeded />}

      <div className="grid grid-cols-3 gap-2">
        {urls.map((u, i) => (
          <div key={u} className="relative overflow-hidden rounded-xl border border-hairline">
            <img src={u} alt="" className="aspect-square w-full object-cover" />
            <button type="button" aria-label={t('cg.remove')} onClick={() => { setFiles((x) => x.filter((_, j) => j !== i)); setOut(null); }}
              className="absolute right-1 top-1 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white">✕</button>
          </div>
        ))}
        {files.length < MAX && (
          <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-gold/50 text-center text-xs text-gold">
            <span className="text-2xl" aria-hidden>📷</span>{t('cg.add')}
            <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { const l = e.target.files; add(l); e.target.value = ''; }} />
          </label>
        )}
      </div>
      <p className="text-xs text-muted">{t('cg.tip')}</p>
      <button type="button" className="btn-primary w-full !py-3" disabled={busy || !files.length} onClick={run}>{busy ? t('cg.working') : `${t('cg.run')} →`}</button>
      {err && <Notice tone="bad">{err}</Notice>}

      {res && (
        <section className="space-y-3 rounded-2xl border border-hairline bg-surface-card p-4" aria-live="polite">
          {res.grade ? (
            <div className={`flex items-center gap-4 rounded-2xl p-4 ${GRADE_TONE[res.grade]}`}>
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-black/10 font-serif text-4xl font-bold" aria-hidden>{res.grade}</span>
              <div className="min-w-0">
                <div className="text-lg font-semibold leading-tight">{t(`cg.g.${res.grade}`)}</div>
                <div className="text-xs opacity-80">{t('cg.score')}: {res.score}/100 · {t('cg.fromPhotos')}</div>
              </div>
            </div>
          ) : <Notice tone="warn">{t('cg.few')}</Notice>}
          {res.grade && res.heavy.length > 0 && <Notice tone="warn">{t('cg.heavyCap')}</Notice>}

          <ul className="space-y-2">
            {AREAS.map((a: Area) => {
              const r = byArea.get(a); const w = r?.wear ?? null;
              const [icon, tone] = w === null ? ['–', 'text-muted'] : WEAR[w];
              return (
                <li key={a} className="flex gap-3 rounded-xl border border-hairline p-3 text-sm">
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-current font-bold ${tone}`} aria-hidden>{icon}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2"><span className="font-semibold">{t(`cg.a.${a}`)}</span><span className={`text-[11px] font-semibold ${tone}`}>{w === null ? t('cg.w.none') : t(`cg.w.${w}`)}</span></div>
                    {r?.note && <p className="mt-0.5 leading-snug text-muted">{r.note}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
          {res.missing.length > 0 && <p className="text-xs text-muted">{t('cg.missing')}: {res.missing.map((a) => t(`cg.a.${a}`)).join(', ')}។</p>}
          <p className="text-[11px] text-muted">{t('cg.notice')}</p>
        </section>
      )}
      <Link to="/check" className="btn-ghost block text-center">{t('cg.toCheck')}</Link>
    </div>
  );
}

/** Home tile */
export function ConditionHome() {
  const { t } = useI18n();
  return (
    <Link to="/condition" className="flex items-center gap-3 rounded-2xl border border-hairline bg-surface-card p-3.5 hover:border-gold">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gold/20 text-xl" aria-hidden>🔍</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{t('cg.title')}</span>
        <span className="block text-xs text-muted">{t('cg.homeSub')}</span>
      </span>
      <span className="text-muted" aria-hidden>›</span>
    </Link>
  );
}
