import React, { useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api.ts';
import { useI18n } from './i18n.tsx';
import { Notice, errText } from './ui.tsx';
import { MeContext } from './App.tsx';
import { STAFF_ROLES } from './studio.ts';

type Skill = 'structure' | 'material' | 'stitching' | 'hardware' | 'logo' | 'identifier' | 'interior' | 'era';
type Evidence = 'consistent' | 'inconsistent' | 'not_visible' | 'insufficient_evidence' | 'not_applicable';
interface Component { skill: Skill; feature: string; status: Evidence; confidence: number; observed: string; expected: string; result: string; reasoning: string; reference_source: string | null; next_inspection: string | null; repair_suspected: boolean }
interface Decision { assessment: 'authentic' | 'not_authentic' | 'inconclusive'; strength: number; reasons: string[]; skills: { skill: Skill; status: Evidence; confidence: number }[]; coverage: number; contradictions: { skill: Skill; feature: string; confidence: number }[]; needed: { skill: Skill; feature: string; next: string }[] }
interface Analysis { id: string; lang: string; model: string | null; reference_kind: string | null; reference: { photos: { step: string; label: string; status: string }[]; record: { id: string; version: number; label: string; reliability: string; source: string | null } | null } | null; components: Component[]; summary: string | null; assessment: string | null; strength: number | null; decision: Decision | null; error: string | null; created_at: string }
interface Payload { analysis: Analysis | null; allowed: boolean; history?: { id: string; assessment: string | null; strength: number | null; error: string | null; created_at: string }[]; aiConfigured?: boolean }

const SKILLS: Skill[] = ['structure', 'material', 'stitching', 'hardware', 'logo', 'identifier', 'interior', 'era'];
const BADGE: Record<Evidence, [string, string]> = {
  consistent: ['✓', 'bg-verified-bg text-verified'],
  inconsistent: ['!', 'bg-counterfeit-bg text-counterfeit'],
  not_visible: ['◌', 'bg-surface-high text-muted'],
  insufficient_evidence: ['?', 'bg-review-bg text-review'],
  not_applicable: ['–', 'bg-surface-high text-muted'],
};
const TONE: Record<string, string> = {
  authentic: 'bg-verified-bg text-verified border-verified/40',
  not_authentic: 'bg-counterfeit-bg text-counterfeit border-counterfeit/40',
  inconclusive: 'bg-review-bg text-review border-review/40',
};
const ICON: Record<string, string> = { authentic: '✓', not_authentic: '✕', inconclusive: '?' };

const sourceText = (t: (k: string) => string, s: string | null, rec: Analysis['reference']) => {
  if (!s) return t('asi.src.none');
  if (s === 'brand_standard') return t('asi.src.brand');
  if (s.startsWith('ref_photo:')) return `${t('asi.src.photo')} · ${s.slice(10)}`;
  if (s.startsWith('record:')) return `${t('asi.src.record')}${rec?.record ? ` v${rec.record.version} · ${rec.record.label}` : ''}`;
  return s;
};

/** One feature: observed vs expected, the comparison, the evidence status, why, the source and the next check. */
function ComponentRow({ c, rec }: { c: Component; rec: Analysis['reference'] }) {
  const { t } = useI18n();
  const [icon, tone] = BADGE[c.status];
  return (
    <details className="rounded-xl border border-hairline bg-surface-low">
      <summary className="flex cursor-pointer list-none items-center gap-2 p-3">
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${tone}`} aria-hidden>{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold leading-snug">{c.feature}</span>
          <span className="block text-xs text-muted">{t(`asi.st.${c.status}`)}{c.status === 'consistent' || c.status === 'inconsistent' ? ` · ${Math.round(c.confidence * 100)}%` : ''}</span>
        </span>
        <span className="text-muted" aria-hidden>▾</span>
      </summary>
      <dl className="space-y-2 border-t border-hairline p-3 text-sm">
        {([['asi.f.observed', c.observed], ['asi.f.expected', c.expected], ['asi.f.result', c.result], ['asi.f.reasoning', c.reasoning]] as const).map(([k, v]) => v ? (
          <div key={k}><dt className="text-[11px] uppercase tracking-wide text-muted">{t(k)}</dt><dd className="leading-relaxed">{v}</dd></div>
        ) : null)}
        {c.repair_suspected && <p className="rounded-lg bg-review-bg px-2 py-1 text-xs text-review">{t('asi.repair')}</p>}
        <div><dt className="text-[11px] uppercase tracking-wide text-muted">{t('asi.f.source')}</dt><dd>{sourceText(t, c.reference_source, rec)}</dd></div>
        {c.next_inspection && <div><dt className="text-[11px] uppercase tracking-wide text-muted">{t('asi.f.next')}</dt><dd>{c.next_inspection}</dd></div>}
      </dl>
    </details>
  );
}

/**
 * Authenticity Structure Intelligence: eight skills, an evidence status for every feature, and one assessment computed from the evidence
 * (never an average). An AI result from photos: never an expert outcome and never a certificate.
 */
export default function AsiCard({ id }: { id: string }) {
  const { t, locale } = useI18n();
  const me = useContext(MeContext)!;
  const staff = STAFF_ROLES.includes(me.role);
  const [data, setData] = useState<Payload | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(() => api.get<Payload>(`/api/verify/${id}/asi`).then(setData).catch((e) => setErr(errText(e))), [id]);
  useEffect(() => { load(); }, [load]);

  const run = async () => {
    setBusy(true); setErr('');
    try { await api.post(`/api/verify/${id}/asi`, { lang: locale === 'km' ? 'km' : 'en' }); await load(); }
    catch (e) {
      const code = (e as { body?: { error?: string } })?.body?.error;
      setErr(code === 'precheck_limit' ? t('pc.limit') : code === 'membership_required' ? t('mb.neededBody') : code === 'ai_not_configured' ? t('pc.aiOff') : code === 'no_photos' ? t('asi.noPhotos') : t('asi.failed'));
      await load();
    } finally { setBusy(false); }
  };

  if (!data || !data.allowed) return null;
  const a = data.analysis;
  const ok = a && a.assessment && a.decision;
  const byStatus = (s: Skill) => a?.decision?.skills.find((x) => x.skill === s);

  return (
    <section className="space-y-4 rounded-2xl border border-hairline bg-surface-card p-4" aria-live="polite">
      <div className="flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-charcoal text-lg" aria-hidden>🧬</span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg leading-tight">{t('asi.title')}</h2>
          <p className="text-xs text-muted">{t('asi.sub')}</p>
        </div>
      </div>

      {!a && <p className="text-sm text-muted">{t('asi.intro')}</p>}
      {busy && <div className="flex items-center gap-3 rounded-xl bg-surface-low p-3 text-sm"><span className="h-3 w-3 animate-pulse rounded-full bg-gold" />{t('asi.working')}</div>}
      {err && <Notice tone="warn">{err}</Notice>}
      {a?.error && !busy && <Notice tone="warn">{t('asi.failed')}</Notice>}

      {ok && a.decision && (
        <>
          {/* Evidence comparison: the overall assessment, the strength of the evidence, why */}
          <div className={`space-y-3 rounded-2xl border p-4 ${TONE[a.assessment as string] ?? TONE.inconclusive}`}>
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-black/10 text-2xl font-bold" aria-hidden>{ICON[a.assessment as string]}</span>
              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-wide opacity-80">{t('asi.aiLabel')}</div>
                <div className="text-xl font-semibold leading-tight">{t(`asi.v.${a.assessment}`)}</div>
              </div>
            </div>
            <p className="text-sm leading-relaxed">{t(`asi.vd.${a.assessment}`)}</p>
            <div>
              <div className="mb-1 flex justify-between text-xs"><span>{t('asi.strength')}</span><span className="font-mono">{a.decision.strength}/100</span></div>
              <div className="h-2 overflow-hidden rounded-full bg-black/10"><div className="h-full rounded-full bg-current" style={{ width: `${a.decision.strength}%` }} /></div>
              <p className="mt-1 text-[11px] opacity-80">{t('asi.strengthNote')}</p>
            </div>
          </div>

          {a.summary && <p className="text-sm leading-relaxed">{a.summary}</p>}

          <div className="space-y-2">
            <h3 className="text-sm font-semibold">{t('asi.compare')}</h3>
            <p className="text-xs text-muted">
              {a.reference_kind === 'exact_model'
                ? `${t('asi.ref.exact')}${a.reference?.photos.length ? ` · ${a.reference.photos.length} ${t('asi.ref.photos')}` : ''}${a.reference?.record ? ` · ${t('asi.src.record')} v${a.reference.record.version}` : ''}`
                : t('asi.ref.brand')}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {SKILLS.map((s) => {
                const sk = byStatus(s);
                const [icon, tone] = BADGE[sk?.status ?? 'not_applicable'];
                return (
                  <div key={s} className="flex items-center gap-2 rounded-xl border border-hairline bg-surface-low p-2">
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${tone}`} aria-hidden>{icon}</span>
                    <span className="min-w-0 text-xs leading-tight"><span className="block font-semibold">{t(`asi.sk.${s}`)}</span><span className="text-muted">{t(`asi.st.${sk?.status ?? 'not_applicable'}`)}</span></span>
                  </div>
                );
              })}
            </div>
            {!!a.decision.contradictions.length && (
              <div className="rounded-xl bg-counterfeit-bg p-3 text-sm text-counterfeit">
                <div className="mb-1 text-xs font-semibold uppercase">{t('asi.contra')}</div>
                <ul className="list-disc pl-5">{a.decision.contradictions.map((x, i) => <li key={i}>{t(`asi.sk.${x.skill}`)} — {x.feature}</li>)}</ul>
              </div>
            )}
            {!!a.decision.needed.length && (
              <div className="rounded-xl bg-review-bg p-3 text-sm text-review">
                <div className="mb-1 text-xs font-semibold uppercase">{t('asi.needed')}</div>
                <ul className="list-disc pl-5">{a.decision.needed.map((x, i) => <li key={i}>{t(`asi.sk.${x.skill}`)} — {x.next}</li>)}</ul>
              </div>
            )}
          </div>

          {/* One card per skill, every feature explained */}
          {SKILLS.map((s) => {
            const cs = a.components.filter((c) => c.skill === s);
            if (!cs.length) return null;
            const sk = byStatus(s);
            const [icon, tone] = BADGE[sk?.status ?? 'not_applicable'];
            return (
              <div key={s} className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold ${tone}`} aria-hidden>{icon}</span>
                  <h3 className="flex-1 text-sm font-semibold">{t(`asi.sk.${s}`)}</h3>
                  <span className="text-xs text-muted">{t(`asi.st.${sk?.status ?? 'not_applicable'}`)}</span>
                </div>
                {cs.map((c, i) => <ComponentRow key={i} c={c} rec={a.reference} />)}
              </div>
            );
          })}
        </>
      )}

      <Notice tone="info">{t('asi.notice')}</Notice>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={a ? 'btn-ghost' : 'btn-primary'} disabled={busy || data.aiConfigured === false} onClick={run}>{busy ? '…' : a ? t('asi.rerun') : t('asi.run')}</button>
        {a && <span className="text-[11px] text-muted">{new Date(a.created_at).toLocaleString()}</span>}
      </div>

      {staff && !!data.history?.length && (
        <details className="text-xs text-muted">
          <summary className="cursor-pointer">{t('asi.history')} ({data.history.length})</summary>
          <ul className="mt-1 space-y-0.5">{data.history.map((h) => <li key={h.id}>{new Date(h.created_at).toLocaleString()} — {h.error ? t('asi.failed') : `${t(`asi.v.${h.assessment}`)} · ${h.strength}/100`}</li>)}</ul>
        </details>
      )}
    </section>
  );
}
