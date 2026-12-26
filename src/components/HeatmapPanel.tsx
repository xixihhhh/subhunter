import React, { useState } from 'react';
import { formatMoney } from '../engine/fx';
import type { AuditReport, SubscriptionAssassin, UiLang } from '../engine/types';
import { UI_COPY } from '../i18n/dict';

interface HeatmapPanelProps {
  report: AuditReport;
  lang: UiLang;
  theme: 'light' | 'dark';
  killedIds: Set<string>;
}

export const HeatmapPanel: React.FC<HeatmapPanelProps> = ({ report, lang, theme, killedIds }) => {
  const [hovered, setHovered] = useState<{
    assassin: SubscriptionAssassin;
    month: string;
    amount: number;
    isHike: boolean;
  } | null>(null);

  const copy = UI_COPY[lang];
  const isZh = lang === 'zh';
  const cur = report.baseCurrency;
  const months = report.dateRange.months.slice(-12);

  const maxCell = Math.max(
    1,
    ...report.assassins.flatMap((a) => months.map((m) => a.monthlyBuckets[m] ?? 0))
  );
  const maxMonthSub = Math.max(1, ...report.monthlyTimeline.map((m) => m.subscriptionSpendBase));

  const timelineByMonth = new Map(report.monthlyTimeline.map((pt) => [pt.month, pt]));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border border-[#E2DFD7] bg-white px-4 py-3 text-[12px] text-[#4A4945] dark:border-[#242429] dark:bg-[#111114] dark:text-[#A1A1AA]">
        <span>{copy.heatmapHint}</span>
        <div className="flex items-center gap-3 font-mono text-[11px]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 border border-[#E2DFD7] bg-[#0C0C0E]/80 dark:bg-[#E4E4E7]/80" />
            {isZh ? '常规续费' : 'Regular'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 border-2 border-[#DC2626] bg-[#FEF2F2] dark:border-[#EF4444] dark:bg-[#EF4444]/25" />
            {isZh ? '涨价/跳价节点' : 'Price Hike'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 bg-[#15803D]/70 dark:bg-[#22C55E]/70" />
            {isZh ? '已斩杀' : 'Killed'}
          </span>
        </div>
      </div>

      {/* Live Cell Inspector Readout */}
      <div className="flex min-h-[40px] items-center justify-between border border-[#E2DFD7] bg-[#FAF9F5] px-4 py-2 font-mono text-[12px] dark:border-[#242429] dark:bg-[#141418]">
        {hovered ? (
          <>
            <span className="font-sans font-semibold text-[#0C0C0E] dark:text-[#F5F4F0]">
              {isZh ? hovered.assassin.merchantNameZh : hovered.assassin.merchantNameEn} · {hovered.month}
            </span>
            <span className="flex items-center gap-2 tabular-nums">
              <strong className={hovered.isHike ? 'text-[#DC2626] dark:text-[#F87171]' : ''}>
                {formatMoney(hovered.amount, cur)}
              </strong>
              {hovered.isHike && (
                <span className="bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {isZh ? '▲ 涨价/跳价触发' : '▲ HIKE / TRIAL JUMP'}
                </span>
              )}
            </span>
          </>
        ) : (
          <span className="text-[#78756E]">
            {isZh ? '将光标移至下方矩阵格查看单月明细...' : 'Hover any matrix cell below to inspect exact monthly billing...'}
          </span>
        )}
      </div>

      {/* Matrix Grid */}
      <div className="overflow-x-auto border border-[#E2DFD7] bg-white dark:border-[#242429] dark:bg-[#111114]">
        <table className="w-full min-w-[680px] border-collapse text-left">
          <thead>
            <tr className="border-b-2 border-[#0C0C0E] bg-[#F7F6F2] font-mono text-[10px] uppercase tracking-wider text-[#5C5A54] dark:border-[#3F3F46] dark:bg-[#18181C] dark:text-[#A1A1AA]">
              <th className="w-[210px] px-3 py-2.5">{isZh ? '订阅商户' : 'Merchant'}</th>
              {months.map((m) => (
                <th key={m} className="px-1 py-2.5 text-center tabular-nums">
                  {m.slice(2)}
                </th>
              ))}
              <th className="px-3 py-2.5 text-right">{isZh ? '年化' : 'Annual'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFECE4] dark:divide-[#1E1E24]">
            {report.assassins.map((a) => {
              const isKilled = killedIds.has(a.id);
              const name = isZh ? a.merchantNameZh : a.merchantNameEn;
              return (
                <tr key={a.id} className="hover:bg-[#FAF9F5] dark:hover:bg-[#18181C]/50">
                  <td className="px-3 py-2">
                    <div
                      className={`max-w-[195px] truncate text-[12.5px] font-medium ${
                        isKilled
                          ? 'text-[#15803D] line-through dark:text-[#4ADE80]'
                          : 'text-[#0C0C0E] dark:text-[#F5F4F0]'
                      }`}
                      title={name}
                    >
                      {name}
                    </div>
                  </td>
                  {months.map((m) => {
                    const val = a.monthlyBuckets[m] ?? 0;
                    const isHike = a.priceHikeMonths.includes(m);
                    const intensity = val > 0 ? Math.max(0.22, Math.min(0.95, Math.sqrt(val / maxCell))) : 0;
                    const isDark = theme === 'dark';
                    const cellBg = isHike
                      ? undefined
                      : isKilled
                        ? isDark
                          ? `rgba(34, 197, 94, ${Math.max(0.32, intensity * 0.85)})`
                          : `rgba(21, 128, 61, ${intensity})`
                        : isDark
                          ? `rgba(245, 244, 240, ${Math.max(0.18, intensity * 0.85)})`
                          : `rgba(12, 12, 14, ${intensity})`;
                    const cellText = isHike
                      ? 'text-white'
                      : isKilled
                        ? isDark && intensity > 0.5
                          ? 'text-[#09090B]'
                          : 'text-white'
                        : isDark
                          ? intensity > 0.48
                            ? 'text-[#09090B]'
                            : 'text-[#F5F4F0]'
                          : intensity > 0.45
                            ? 'text-[#F7F6F2]'
                            : 'text-[#0C0C0E]';

                    return (
                      <td key={m} className="p-1 text-center">
                        {val > 0 ? (
                          <button
                            type="button"
                            onMouseEnter={() => setHovered({ assassin: a, month: m, amount: val, isHike })}
                            onFocus={() => setHovered({ assassin: a, month: m, amount: val, isHike })}
                            style={cellBg ? { backgroundColor: cellBg } : undefined}
                            className={`flex h-7 w-full items-center justify-center font-mono text-[10px] font-semibold tabular-nums transition-transform hover:scale-105 ${cellText} ${
                              isHike
                                ? 'border-2 border-[#DC2626] bg-[#DC2626] dark:border-[#EF4444] dark:bg-[#EF4444]'
                                : ''
                            }`}
                          >
                            {Math.round(val)}
                          </button>
                        ) : (
                          <div className="mx-auto h-7 w-full bg-[#F7F6F2] dark:bg-[#18181C]" />
                        )}
                      </td>
                    );
                  })}
                  <td className="px-3 py-2 text-right font-mono text-[12px] font-bold tabular-nums text-[#0C0C0E] dark:text-[#F5F4F0]">
                    {formatMoney(a.annualizedDrainBase, cur, { decimals: 0 })}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-[#0C0C0E] bg-[#F7F6F2] font-mono text-[11px] font-bold dark:border-[#3F3F46] dark:bg-[#18181C]">
              <td className="px-3 py-2.5 text-[#0C0C0E] dark:text-[#F5F4F0]">
                {isZh ? '月度订阅合计' : 'MONTHLY TOTAL'}
              </td>
              {months.map((m) => {
                const pt = timelineByMonth.get(m);
                const subAmt = pt?.subscriptionSpendBase ?? 0;
                const barPct = Math.round((subAmt / maxMonthSub) * 100);
                return (
                  <td key={m} className="px-1 py-2 text-center align-bottom tabular-nums">
                    <div className="mx-auto mb-1 flex h-6 w-4 items-end bg-[#E2DFD7]/60 dark:bg-[#27272A]">
                      <div
                        style={{ height: `${barPct}%` }}
                        className="w-full bg-[#DC2626] dark:bg-[#EF4444]"
                      />
                    </div>
                    <span className="text-[10px] text-[#0C0C0E] dark:text-[#F5F4F0]">
                      {Math.round(subAmt)}
                    </span>
                  </td>
                );
              })}
              <td className="px-3 py-2.5 text-right text-[#DC2626] tabular-nums dark:text-[#F87171]">
                {formatMoney(report.annualizedDrainBase, cur, { decimals: 0 })}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
