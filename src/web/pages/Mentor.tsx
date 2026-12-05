import React from 'react';
import { Link } from 'react-router-dom';
import AiWorkspace from '../AiWorkspace.tsx';
import { useI18n } from '../i18n.tsx';
import { Notice, Page } from '../ui.tsx';

/** Forensic-style teacher: explains what to inspect and why. It teaches and describes the photo; it never gives a genuine / counterfeit verdict. */
export default function MentorPage() {
  const { t } = useI18n();
  return (
    <Page title={t('mentor.title')} subtitle={t('mentor.sub')}>
      <div className="mx-auto max-w-2xl space-y-3">
        <Notice>{t('mentor.notice')}</Notice>
        <AiWorkspace skill="mentor" full chips={['mentor.q1', 'mentor.q2', 'mentor.q3', 'mentor.q4'].map((k) => t(k))} />
        <Link to="/check" className="btn-ghost block w-full text-center">{t('mentor.toCheck')}</Link>
      </div>
    </Page>
  );
}

/** Home shortcut. */
export function MentorHome() {
  const { t } = useI18n();
  return (
    <Link to="/mentor" className="flex items-center gap-3 rounded-2xl border border-hairline bg-surface-card p-3.5 hover:border-gold">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gold/20 text-xl" aria-hidden>🎓</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{t('mentor.title')}</span>
        <span className="block text-xs text-muted">{t('mentor.homeSub')}</span>
      </span>
      <span className="text-muted" aria-hidden>›</span>
    </Link>
  );
}
