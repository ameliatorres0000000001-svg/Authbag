/** Shared-inbox state of a customer chat (LINE / WhatsApp). Pure helpers, tested in test/inbox.test.ts. */
export const INBOX_STATUSES = ['open', 'snoozed', 'closed'] as const;
export type InboxStatus = (typeof INBOX_STATUSES)[number];
export const INBOX_LABELS = ['lead', 'order', 'support', 'vip'] as const;
export type InboxLabel = (typeof INBOX_LABELS)[number];

/** A snooze that has run out is open again; anything unknown is open (never hide a customer by accident). */
export function effectiveStatus(status: string | null | undefined, snoozedUntil: string | null | undefined, nowMs: number = Date.now()): InboxStatus {
  if (status === 'closed') return 'closed';
  if (status === 'snoozed') {
    const until = snoozedUntil ? Date.parse(snoozedUntil) : NaN;
    return Number.isFinite(until) && until > nowMs ? 'snoozed' : 'open';
  }
  return 'open';
}

/** Labels as stored (JSON array text): only the known ones, no duplicates. */
export function parseLabels(raw: string | null | undefined): InboxLabel[] {
  try {
    const v = JSON.parse(raw ?? '[]');
    return Array.isArray(v) ? INBOX_LABELS.filter((l) => v.includes(l)) : [];
  } catch { return []; }
}

/** When a snooze ends: the given number of hours from now (1 hour .. 7 days). */
export const snoozeUntil = (hours: number, nowMs: number = Date.now()): string =>
  new Date(nowMs + Math.min(168, Math.max(1, Math.round(hours))) * 3_600_000).toISOString();
