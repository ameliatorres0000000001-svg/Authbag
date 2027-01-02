import React, { useEffect, useMemo, useState } from 'react';
import { api } from './api.ts';
import { useI18n } from './i18n.tsx';
import { Badge, Notice } from './ui.tsx';
import { DateCodeGuide } from './DateCodeAppearance.tsx';
import { dateCodeSegments, type DateCodeRole } from '../shared/datecode.ts';
import { lookupCode, readDateCode, useDateTables } from './datecodeTables.ts';

const ROLE_STYLE: Record<DateCodeRole, string> = {
  factory: 'bg-gold-light text-ink border-gold',
  period: 'bg-telemetry-bg text-telemetry border-telemetry',
  year: 'bg-verified-bg text-verified border-verified',
  other: 'bg-surface-high text-muted border-strong',
};

/**
 * Teaching widget: type a date code, see each character coloured by meaning, decoded from the DB tables.
 * Draft tables are shown and labelled as draft; this widget never feeds an inspection outcome.
 */
export default function DateCodeDecoder({ brandId: fixedBrand, bare }: { brandId?: string; bare?: boolean } = {}) {
  const { t, locale } = useI18n();
  const tables = useDateTables();
  const [taxBrands, setTaxBrands] = useState<{ id: string; name: string }[] | null>(null);
  const [pick, setPick] = useState('');
  const [code, setCode] = useState('');

  useEffect(() => { api.get('/api/taxonomy').then((tax) => setTaxBrands(tax.brands)).catch(() => setTaxBrands([])); }, []);
  const brands = useMemo(() => (taxBrands ?? []).filter((b) => tables?.formats.some((f) => f.brandId === b.id) || tables?.lookups.some((l) => l.brand_id === b.id)), [taxBrands, tables]);
  const brandId = fixedBrand ?? (pick || brands[0]?.id || '');
  const decodable = !!tables && (tables.formats.some((f) => f.brandId === brandId) || tables.lookups.some((l) => l.brand_id === brandId));
  const example = tables?.guides.find((g) => g.brand_id === brandId)?.example;
  const windows = useMemo(() => (tables && brandId ? lookupCode(tables, brandId, code) : []), [tables, brandId, code]);

  const result = useMemo(() => {
    if (!tables || !brandId) return null;
    if (!tables.formats.some((f) => f.brandId === brandId)) return windows.length || !code.trim() ? null : [];
    const r = readDateCode(tables, brandId, code);
    return r ? r.candidates.map((c) => ({ c, segs: dateCodeSegments(r.normalized, r.formats.find((f) => f.id === c.formatId)!) })) : null;
  }, [tables, brandId, code, windows]);

  const periodName = (u: string) => (u === 'week' ? t('dc.week') : u === 'month' ? t('dc.month') : t('dc.period'));

  return (
    <div className={bare ? '' : 'card h-full'}>
      {!bare && <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-2xl">{t('dc.title')}</h2>
        {!fixedBrand && brands.length > 1 && (
          <select className="input !w-auto !py-1 text-xs" value={brandId} onChange={(e) => setPick(e.target.value)} aria-label={t('dc.brand')}>
            {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
      </div>}
      {!bare && <p className="mb-3 text-sm text-muted">{t('dc.help')}</p>}
      {tables && fixedBrand && !decodable ? <Notice>{t('dc.noYearCode')}</Notice> : tables && taxBrands && brands.length === 0 ? <Notice>{t('dc.noTables')}</Notice> : (
        <>
          <input className="input font-mono text-lg uppercase tracking-widest" value={code} maxLength={20} placeholder={example ? `${t('dc.eg')} ${example}` : t('dc.placeholder')}
            onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" spellCheck={false} />
          {result && result.length === 0 && windows.length === 0 && <p className="mt-3 text-sm text-muted">{t('dc.noMatch')}</p>}
          {windows.length > 0 && (
            <div className="mt-4 space-y-2">
              <div className="label">{t('dc.windows')}</div>
              {windows.map((w) => (
                <div key={w.id} className="flex items-center justify-between gap-3 rounded border-l-4 border-verified bg-surface-low px-3 py-2">
                  <div className="min-w-0 text-sm">{locale === 'km' ? w.label_km : w.label_en}</div>
                  <div className="shrink-0 text-right">
                    <div className="font-serif text-xl">{w.year_from === w.year_to ? w.year_from : `${w.year_from ?? '?'}–${w.year_to ?? '?'}`}</div>
                    {w.status !== 'approved' && <Badge tone="warn">{t('dc.draftShort')}</Badge>}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="mt-4 space-y-4">
            {result?.map(({ c, segs }) => {
              const periodDigits = segs?.filter((s) => s.role === 'period').map((s) => s.text) ?? [];
              const yearDigits = segs?.filter((s) => s.role === 'year').map((s) => s.text) ?? [];
              return (
                <div key={c.formatId} className={`space-y-3 rounded-2xl border border-hairline bg-surface-card p-4 ${c.yearInFormatRange ? '' : 'opacity-70'}`}>
                  {/* 1. the answer in one plain sentence */}
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted">{t('dc.sumTitle')}</div>
                    <div className="mt-1 font-serif text-2xl leading-snug">
                      {t('dc.madeOn')} {c.periodUnit === 'month' ? `${t('dc.month')} ` : ''}<b>{c.period}</b> · {t('dc.year')} <b>{c.year}</b>
                    </div>
                    <div className="mt-0.5 text-sm text-muted">{c.country ? `${t('dc.madeIn')} ${c.country}` : t('dc.unknownFactory')} ({t('dc.factory')} {c.factory})</div>
                  </div>
                  {/* 2. warnings first, in words */}
                  <div className="flex flex-wrap gap-2">
                    {c.formatStatus !== 'approved' && <Badge tone="warn">{t('dc.draft')}</Badge>}
                    {!c.yearInFormatRange && <Badge tone="warn">{t('dc.outOfRange')}</Badge>}
                    {!c.periodValid && <Badge tone="bad">{c.periodUnit === 'month' ? t('dc.badMonth') : t('dc.badWeek')}</Badge>}
                  </div>
                  {c.formatStatus !== 'approved' && <p className="rounded-xl bg-review/10 p-2.5 text-xs leading-snug text-review">⚠ {t('dc.draftWarn')}</p>}
                  {/* 3. the code, each part with its meaning written under it (word, not only colour) */}
                  {segs && (
                    <div>
                      <div className="flex flex-wrap gap-1.5">
                        {segs.map((s, i) => (
                          <span key={i} className={`rounded-lg border px-2.5 py-1.5 font-mono text-2xl font-semibold ${ROLE_STYLE[s.role]}`}>{s.text}</span>
                        ))}
                      </div>
                      <ul className="mt-2 grid gap-1 text-sm">
                        <li className="flex items-center gap-2"><span className="h-3 w-3 shrink-0 rounded-sm border border-gold bg-gold-light" aria-hidden />{t('dc.factory')}: <b className="font-mono">{c.factory}</b></li>
                        <li className="flex items-center gap-2"><span className="h-3 w-3 shrink-0 rounded-sm border border-telemetry bg-telemetry-bg" aria-hidden />{periodName(c.periodUnit)}: <b className="font-mono">{periodDigits.join(' + ')}</b> → {c.period}</li>
                        <li className="flex items-center gap-2"><span className="h-3 w-3 shrink-0 rounded-sm border border-verified bg-verified-bg" aria-hidden />{t('dc.year')}: <b className="font-mono">{yearDigits.join(' + ')}</b> → {c.year}</li>
                      </ul>
                    </div>
                  )}
                  <div className="text-[11px] text-muted">{t('dc.format')}: <span className="font-mono">{c.formatName}</span></div>
                </div>
              );
            })}
          </div>
          {result && result.length > 0 && <p className="mt-3 rounded-xl border border-hairline p-3 text-xs leading-snug text-muted">{t('dc.notProof')}</p>}
          {!bare && <p className="mt-4 text-xs text-muted">{t('dc.tip')}</p>}
          {!bare && <div className="mt-3"><DateCodeGuide /></div>}
        </>
      )}
    </div>
  );
}
