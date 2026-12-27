import { projectedBillingDate } from './detector';
import { formatMoney } from './fx';
import type { AuditReport, UiLang, UpcomingRenewal } from './types';

export type ReminderScope = 'all' | 'annual-trial' | 'traps' | { subscriptionId: string };

function isoLocal(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

/** Keep historical reports reproducible while projecting the calendar from the user's current date. */
export function calendarRenewals(
  report: AuditReport, killedIds: ReadonlySet<string>, scope: ReminderScope = 'all', now = new Date()
): UpcomingRenewal[] {
  const today = isoLocal(now);
  const byId = new Map(report.assassins.map(a => [a.id, a]));
  return report.upcomingRenewals.flatMap(r => {
    const sub = byId.get(r.assassinId);
    if (killedIds.has(r.assassinId) ||
        (typeof scope === 'object' && scope.subscriptionId !== r.assassinId) ||
        (scope === 'traps' && !r.hasTrap) ||
        (scope === 'annual-trial' && r.cadence !== 'annual' && !sub?.traps.some(t => t.type === 'trial_to_paid'))) return [];
    const expectedDate = sub && r.expectedDate < today
      ? projectedBillingDate(sub.lastSeen, r.cadence, sub.avgIntervalDays, today)
      : r.expectedDate;
    const daysUntil = (Date.parse(expectedDate) - Date.parse(today)) / 86400000;
    return [{ ...r, expectedDate, daysUntil }];
  }).sort((a, b) => a.daysUntil - b.daysUntil);
}

function text(value: string) {
  return value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
    .replace(/\\/g, '\\\\').replace(/[,;]/g, '\\$&').replace(/\r\n?|\n/g, '\\n');
}

// RFC 5545 §3.1 counts UTF-8 octets, including the continuation space.
export function foldIcsLine(line: string): string {
  let bytes = 0;
  let result = '';
  for (const char of line) {
    const code = char.codePointAt(0)!;
    const length = code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4;
    if (bytes + length > 75) {
      result += '\r\n ';
      bytes = 1;
    }
    result += char;
    bytes += length;
  }
  return result;
}

export function exportRenewalsIcs(
  report: AuditReport,
  lang: UiLang = 'zh',
  killedIds: ReadonlySet<string> = new Set(),
  scope: ReminderScope = 'all',
  now = new Date()
): string {
  const zh = lang === 'zh';
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const compact = (date: string) => date.replace(/-/g, '');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SubHunter//Offline Renewal Calendar//EN',
    'CALSCALE:GREGORIAN', 'X-WR-CALNAME:' + (zh ? 'SubHunter 续费提醒' : 'SubHunter renewals'),
  ];
  const byId = new Map(report.assassins.map(a => [a.id, a]));
  for (const renewal of calendarRenewals(report, killedIds, scope, now)) {
    const guide = byId.get(renewal.assassinId)?.cancelGuide;
    const step = zh ? guide?.stepsZh[0] : guide?.stepsEn[0];
    const channel = zh ? guide?.channelTitleZh : guide?.channelTitleEn;
    const name = zh ? renewal.merchantNameZh : renewal.merchantNameEn;
    const amount = formatMoney(renewal.latestAmount, renewal.latestCurrency) + ' ' + renewal.latestCurrency;
    const summary = (zh ? '预计续费 ' : 'Expected renewal · ') + name + ' · ' + amount;
    const details = [summary, channel, step].filter(Boolean).join('\n');
    const dt = compact(renewal.expectedDate);
    const next = new Date(Date.parse(renewal.expectedDate) + 86400000).toISOString().slice(0, 10);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${encodeURIComponent(renewal.assassinId)}-${dt}@subhunter.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${dt}`,
      `DTEND;VALUE=DATE:${compact(next)}`,
      'TRANSP:TRANSPARENT',
      'SUMMARY:' + text(summary),
      'DESCRIPTION:' + text(details),
    );
    for (const days of [7, 1]) {
      lines.push('BEGIN:VALARM', `TRIGGER:-P${days}D`, 'ACTION:DISPLAY',
        'DESCRIPTION:' + text(summary), 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}
