import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api.ts';
import { useI18n } from './i18n.tsx';
import { Badge, Empty, Field, Notice, errText } from './ui.tsx';
import { ASI_SKILLS } from '../shared/asi.ts';

interface Row { id: string; brand: string; model_name: string; size: string | null; material: string | null; era: string | null; variation: string | null; specs_json: string; source_url: string | null; source_reliability: string; verification_status: 'draft' | 'verified' | 'retired'; version: number }
const RELIABILITY = ['official', 'authorized_dealer', 'expert', 'community', 'unknown'] as const;
const blank = () => ({ brand_id: '', model_name: '', size: '', material: '', era: '', variation: '', source_url: '', source_reliability: 'unknown' as (typeof RELIABILITY)[number], verification_status: 'draft' as 'draft' | 'verified', specs: {} as Record<string, string> });

/**
 * ASI reference records (Brand → Model → size → material → era → variation) with verified construction facts per skill.
 * Starts empty: nothing here is invented. Only `verified` records reach the AI; saving again adds a new version and retires the old one.
 */
export default function AsiReferences() {
  const { t } = useI18n();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const [f, setF] = useState(blank());
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(() => { api.get<{ rows: Row[] }>('/api/admin/asi/references').then((r) => setRows(r.rows)).catch((e) => setErr(errText(e))); }, []);
  useEffect(() => { load(); api.get<{ brands: { id: string; name: string; slug: string }[] }>('/api/taxonomy').then((r) => setBrands(r.brands.filter((b) => b.slug !== 'other'))).catch(() => {}); }, [load]);

  const edit = (r: Row) => {
    let specs: Record<string, string> = {}; try { specs = JSON.parse(r.specs_json); } catch { /* keep empty */ }
    setF({ brand_id: brands.find((b) => b.name === r.brand)?.id ?? '', model_name: r.model_name, size: r.size ?? '', material: r.material ?? '', era: r.era ?? '', variation: r.variation ?? '', source_url: r.source_url ?? '', source_reliability: r.source_reliability as (typeof RELIABILITY)[number], verification_status: r.verification_status === 'verified' ? 'verified' : 'draft', specs });
    setOpen(true); window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const save = async () => {
    setBusy(true); setErr('');
    const specs = Object.fromEntries(Object.entries(f.specs).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
    try {
      await api.post('/api/admin/asi/references', {
        brand_id: f.brand_id, model_name: f.model_name, size: f.size.trim() || null, material: f.material.trim() || null, era: f.era.trim() || null, variation: f.variation.trim() || null,
        specs, source_url: f.source_url.trim() || null, source_reliability: f.source_reliability, verification_status: f.verification_status,
      });
      setF(blank()); setOpen(false); load();
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  const retire = async (id: string) => { try { await api.put(`/api/admin/asi/references/${id}/retire`, {}); load(); } catch (e) { setErr(errText(e)); } };

  const tone = (s: string) => (s === 'verified' ? 'ok' : s === 'draft' ? 'warn' : 'muted') as 'ok' | 'warn' | 'muted';
  const valid = f.brand_id && f.model_name.trim() && Object.values(f.specs).some((v) => v.trim());

  return (
    <div className="card space-y-3">
      <div className="flex items-center gap-2"><h2 className="mr-auto text-lg">🧬 {t('asi.ref.title')}</h2>
        <button type="button" className="btn-ghost !px-3 !py-1.5 text-sm" onClick={() => setOpen(!open)}>{open ? '✕' : `＋ ${t('asi.ref.add')}`}</button></div>
      <p className="text-xs text-muted">{t('asi.ref.hint')}</p>
      {err && <Notice tone="bad">{err}</Notice>}
      {open && (
        <div className="space-y-2 rounded-xl border border-hairline p-3">
          <Field label={t('asi.ref.brandLbl')}>
            <select className="input" value={f.brand_id} onChange={(e) => setF({ ...f, brand_id: e.target.value })}><option value="">—</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          </Field>
          <Field label={t('asi.ref.model')}><input className="input" maxLength={120} value={f.model_name} onChange={(e) => setF({ ...f, model_name: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-2">
            {(['size', 'material', 'era', 'variation'] as const).map((k) => <Field key={k} label={t(`asi.ref.${k}`)}><input className="input" maxLength={120} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>)}
          </div>
          <div className="label">{t('asi.ref.specs')}</div>
          {ASI_SKILLS.map((k) => (
            <Field key={k} label={t(`asi.skill.${k}`)}><textarea className="input min-h-[52px]" maxLength={1200} value={f.specs[k] ?? ''} onChange={(e) => setF({ ...f, specs: { ...f.specs, [k]: e.target.value } })} /></Field>
          ))}
          <Field label={t('asi.ref.source')}><input className="input" type="url" maxLength={500} placeholder="https://" value={f.source_url} onChange={(e) => setF({ ...f, source_url: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('asi.ref.reliability')}><select className="input" value={f.source_reliability} onChange={(e) => setF({ ...f, source_reliability: e.target.value as (typeof RELIABILITY)[number] })}>{RELIABILITY.map((r) => <option key={r} value={r}>{t(`asi.rel.${r}`)}</option>)}</select></Field>
            <Field label={t('asi.ref.status')}><select className="input" value={f.verification_status} onChange={(e) => setF({ ...f, verification_status: e.target.value as 'draft' | 'verified' })}><option value="draft">{t('asi.st.draft')}</option><option value="verified">{t('asi.st.verified')}</option></select></Field>
          </div>
          <p className="text-[11px] text-muted">{t('asi.ref.verifiedHint')}</p>
          <button type="button" className="btn-primary w-full" disabled={busy || !valid} onClick={save}>{busy ? '…' : t('asi.ref.save')}</button>
        </div>
      )}
      {rows === null ? <p className="text-sm text-muted">…</p> : rows.length === 0 ? <Empty /> : (
        <ul className="divide-y divide-hairline">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-2 py-2">
              <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{r.brand} · {r.model_name}</div>
                <div className="truncate text-[11px] text-muted">{[r.size, r.material, r.era, r.variation].filter(Boolean).join(' · ')} · v{r.version}</div></div>
              <Badge tone={tone(r.verification_status)}>{t(`asi.st.${r.verification_status}`)}</Badge>
              {r.verification_status !== 'retired' && <>
                <button type="button" className="btn-ghost !px-2 !py-1 text-xs" onClick={() => edit(r)}>✎</button>
                <button type="button" className="btn-ghost !px-2 !py-1 text-xs" onClick={() => retire(r.id)} aria-label={t('asi.ref.retire')}>🗄</button>
              </>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
