import React from 'react';
import { AlertTriangle, Calendar, Download, Scissors } from 'lucide-react';
import { calendarRenewals, type ReminderScope } from '../engine/renewals-ics';
import { formatMoney } from '../engine/fx';
import type { AuditReport, UiLang } from '../engine/types';
import { tCadence, tPlatform, UI_COPY } from '../i18n/dict';

interface RenewalsPanelProps {
  report: AuditReport;
  lang: UiLang;
  killedIds: Set<string>;
  onToggleKill: (id: string) => void;
  onExportIcs: (scope: ReminderScope) => void;
}

export const RenewalsPanel: React.FC<RenewalsPanelProps> = ({
  report,
  lang,
  killedIds,
  onToggleKill,
  onExportIcs,
}) => {
  const copy = UI_COPY[lang];
  const isZh = lang === 'zh';
  const cur = report.baseCurrency;

  const renewals = calendarRenewals(report, new Set());
  const activeRenewals = renewals.filter((r) => !killedIds.has(r.assassinId));
  const next30Total = activeRenewals
    .filter((r) => r.daysUntil <= 30)
    .reduce((acc, r) => acc + r.expectedAmountBase, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#E2DFD7] bg-white px-4 py-3 dark:border-[#242429] dark:bg-[#111114]">
        <div>
          <p className="text-[12.5px] text-[#4A4945] dark:text-[#A1A1AA]">{copy.renewalsHint}</p>
          <p className="mt-1 font-mono text-[12px] text-[#0C0C0E] tabular-nums dark:text-[#F5F4F0]">
            {isZh ? '未来 30 天预计自动扣款：' : 'Projected auto-debits within 30 days: '}
            <strong className="text-[#DC2626] dark:text-[#F87171]">
              {formatMoney(next30Total, cur)}
            </strong>{' '}
            ({activeRenewals.filter((r) => r.daysUntil <= 30).length} {isZh ? '笔活跃订阅' : 'active'})
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(['annual-trial', 'traps', 'all'] as const).map(scope => (
            <button key={scope} type="button" data-calendar={scope}
              disabled={calendarRenewals(report, killedIds, scope).length === 0}
              onClick={() => onExportIcs(scope)}
              className="inline-flex min-h-[34px] items-center gap-1.5 border border-current px-2 py-1.5 text-[12px] font-medium hover:opacity-80 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              {scope === 'annual-trial' ? (isZh ? '年付与试用转正 .ics' : 'Annual & trials .ics')
                : scope === 'traps' ? (isZh ? '全部风险项 .ics' : 'Flagged .ics') : copy.exportIcs}
            </button>
          ))}
        </div>
      </div>

      <div className="divide-y divide-[#E2DFD7] border border-[#E2DFD7] bg-white dark:divide-[#242429] dark:border-[#242429] dark:bg-[#111114]">
        {renewals.map((r) => {
          const isKilled = killedIds.has(r.assassinId);
          const name = isZh ? r.merchantNameZh : r.merchantNameEn;
          const urgent = !isKilled && r.daysUntil <= 7;

          return (
            <div
              key={r.assassinId}
              className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 ${
                isKilled ? 'bg-[#F0FDF4]/50 dark:bg-[#15803D]/10' : ''
              }`}
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <div
                  className={`flex w-16 flex-col items-center justify-center border py-1.5 font-mono tabular-nums ${
                    isKilled
                      ? 'border-[#15803D]/30 bg-[#F0FDF4] text-[#15803D] dark:border-[#22C55E]/35 dark:bg-[#22C55E]/15 dark:text-[#4ADE80]'
                      : urgent
                        ? 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] dark:border-[#EF4444]/40 dark:bg-[#EF4444]/15 dark:text-[#F87171]'
                        : 'border-[#E2DFD7] bg-[#F7F6F2] text-[#0C0C0E] dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#F5F4F0]'
                  }`}
                >
                  <span className="text-[10px] uppercase">{r.expectedDate.slice(5, 7)}/{r.expectedDate.slice(8, 10)}</span>
                  <span className="text-[13px] font-bold">
                    {isKilled ? '✓' : `${r.daysUntil}d`}
                  </span>
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`break-all text-[14px] font-semibold ${
                        isKilled
                          ? 'text-[#15803D] line-through dark:text-[#4ADE80]'
                          : 'text-[#0C0C0E] dark:text-[#F5F4F0]'
                      }`}
                    >
                      {name}
                    </span>
                    {r.hasTrap && !isKilled && (
                      <span className="inline-flex items-center gap-1 bg-[#FEF2F2] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#DC2626] dark:bg-[#EF4444]/15 dark:text-[#F87171]">
                        <AlertTriangle className="h-2.5 w-2.5" />
                        {isZh ? '含刺客警报' : 'TRAP'}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[#5C5A54] dark:text-[#A1A1AA]">
                    <Calendar className="h-3 w-3" />
                    <span className="font-mono tabular-nums">{r.expectedDate}</span>
                    <span>·</span>
                    <span>{tCadence(r.cadence, lang)}</span>
                    <span>·</span>
                    <span>{r.platforms.map((p) => tPlatform(p, lang)).join(' + ')}</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {!isKilled && (
                  <button type="button" data-calendar="single" aria-label={`${name} .ics`}
                    onClick={() => onExportIcs({ subscriptionId: r.assassinId })}
                    className="inline-flex min-h-[34px] items-center gap-1 text-[12px] font-medium">
                    <Calendar className="h-3.5 w-3.5" /> .ics
                  </button>
                )}
                <div className="text-right font-mono tabular-nums">
                  <div className={`text-[15px] font-bold ${isKilled ? 'text-[#15803D] line-through dark:text-[#4ADE80]' : 'text-[#0C0C0E] dark:text-[#F5F4F0]'}`}>
                    {formatMoney(r.latestAmount, r.latestCurrency)}
                  </div>
                  <div className="text-[10px] text-[#78756E]">
                    {r.latestCurrency !== cur ? `≈ ${formatMoney(r.expectedAmountBase, cur)}` : isZh ? '预计下次扣费' : 'next debit'}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onToggleKill(r.assassinId)}
                  className={`inline-flex items-center gap-1 border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    isKilled
                      ? 'border-[#15803D] bg-[#15803D] text-white dark:border-[#22C55E] dark:bg-[#22C55E] dark:text-[#09090B]'
                      : 'border-[#E2DFD7] text-[#3F3E3A] hover:border-[#15803D] hover:text-[#15803D] dark:border-[#2C2C33] dark:text-[#D4D4D8]'
                  }`}
                >
                  <Scissors className="h-3 w-3" />
                  {isKilled ? copy.killedBadge : copy.markKilled}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
