import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, Filter, Scissors, X } from 'lucide-react';
import { computeCategoryBreakdown } from '../engine/detector';
import { formatMoney } from '../engine/fx';
import type { AuditReport, MerchantCategory, UiLang } from '../engine/types';
import { tCat, tPlatform, UI_COPY } from '../i18n/dict';

interface CategoryBreakdownChartProps {
  report: AuditReport;
  lang: UiLang;
  killedIds: Set<string>;
  selectedCategory: MerchantCategory | null;
  onSelectCategory: (category: MerchantCategory | null) => void;
  onToggleKill: (id: string) => void;
  onJumpToLedgerCategory: (category: MerchantCategory) => void;
}

const CATEGORY_SWATCH: Record<MerchantCategory, { light: string; dark: string }> = {
  streaming: { light: '#DC2626', dark: '#EF4444' },
  ai_dev: { light: '#0C0C0E', dark: '#F5F4F0' },
  productivity: { light: '#2563EB', dark: '#60A5FA' },
  cloud: { light: '#0F766E', dark: '#2DD4BF' },
  music_audio: { light: '#B45309', dark: '#F59E0B' },
  membership_shopping: { light: '#4F46E5', dark: '#818CF8' },
  news_reading: { light: '#7C2D12', dark: '#FB923C' },
  fitness_life: { light: '#15803D', dark: '#4ADE80' },
  telecom_utility: { light: '#475569', dark: '#94A3B8' },
  finance_security: { light: '#6D28D9', dark: '#A78BFA' },
  other: { light: '#78756E', dark: '#71717A' },
};

export function getCategorySwatch(category: MerchantCategory): { light: string; dark: string } {
  return CATEGORY_SWATCH[category] ?? CATEGORY_SWATCH.other;
}

export const CategoryBreakdownChart: React.FC<CategoryBreakdownChartProps> = ({
  report,
  lang,
  killedIds,
  selectedCategory,
  onSelectCategory,
  onToggleKill,
  onJumpToLedgerCategory,
}) => {
  const [period, setPeriod] = useState<'annual' | 'monthly'>('annual');
  const [hoveredCat, setHoveredCat] = useState<MerchantCategory | null>(null);

  const isZh = lang === 'zh';
  const copy = UI_COPY[lang];
  const cur = report.baseCurrency;

  const breakdown = useMemo(
    () => computeCategoryBreakdown(report.assassins, killedIds),
    [report.assassins, killedIds]
  );

  const totalAnnual = breakdown.reduce((acc, item) => acc + item.annualizedDrainBase, 0);
  const totalSavedAnnual = breakdown.reduce((acc, item) => acc + item.killedAnnualSavingsBase, 0);
  const totalActiveAnnual = Math.max(0, totalAnnual - totalSavedAnnual);
  const maxCategoryDrain = Math.max(...breakdown.map((b) => b.annualizedDrainBase), 1);

  const divisor = period === 'monthly' ? 12 : 1;
  const unitSuffix = period === 'monthly' ? (isZh ? '/月' : '/mo') : isZh ? '/年' : '/yr';

  const activeCategoryAssassins = useMemo(() => {
    if (!selectedCategory) return [];
    return report.assassins.filter((a) => a.category === selectedCategory);
  }, [report.assassins, selectedCategory]);

  if (breakdown.length === 0) {
    return (
      <div className="border border-[#E2DFD7] bg-white p-8 text-center text-[13px] text-[#78756E] dark:border-[#242429] dark:bg-[#111114]">
        {copy.noResults}
      </div>
    );
  }

  return (
    <section className="space-y-4">
      <div className="border border-[#E2DFD7] bg-white p-4 sm:p-5 dark:border-[#242429] dark:bg-[#111114]">
        {/* Header & Period Switch */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2DFD7] pb-3.5 dark:border-[#242429]">
          <div>
            <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#78756E]">
              {isZh ? 'SWISS EDITORIAL SPEND ALLOCATION' : 'ANNUAL CATEGORY BREAKDOWN'}
            </div>
            <h2 className="mt-0.5 font-serif text-[20px] font-bold tracking-tight text-[#0C0C0E] dark:text-[#F5F4F0]">
              {copy.categoryChartTitle}
            </h2>
            <p className="mt-1 text-[12px] text-[#5C5A54] dark:text-[#A1A1AA]">
              {copy.categoryChartHint}
            </p>
          </div>

          <div className="flex items-center gap-1 border border-[#E2DFD7] bg-[#F7F6F2] p-0.5 dark:border-[#2C2C33] dark:bg-[#18181C]">
            <button
              type="button"
              onClick={() => setPeriod('annual')}
              className={`px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                period === 'annual'
                  ? 'bg-[#0C0C0E] text-[#F7F6F2] dark:bg-[#F5F4F0] dark:text-[#09090B]'
                  : 'text-[#5C5A54] hover:text-[#0C0C0E] dark:text-[#A1A1AA]'
              }`}
            >
              {isZh ? '年化口径' : 'ANNUAL'}
            </button>
            <button
              type="button"
              onClick={() => setPeriod('monthly')}
              className={`px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                period === 'monthly'
                  ? 'bg-[#0C0C0E] text-[#F7F6F2] dark:bg-[#F5F4F0] dark:text-[#09090B]'
                  : 'text-[#5C5A54] hover:text-[#0C0C0E] dark:text-[#A1A1AA]'
              }`}
            >
              {isZh ? '月均口径' : 'MONTHLY'}
            </button>
          </div>
        </div>

        {/* Summary Split Strip */}
        <div className="mt-4 grid grid-cols-1 divide-y divide-[#E2DFD7] border border-[#E2DFD7] bg-[#FAF9F5] sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-[#242429] dark:border-[#242429] dark:bg-[#16161B]">
          <div className="px-3 py-2.5">
            <div className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-[#78756E]">
              {isZh ? '全部暗扣' : 'TOTAL DETECTED'}
            </div>
            <div className="mt-1 font-mono text-[18px] font-bold tabular-nums text-[#0C0C0E] dark:text-[#F5F4F0]">
              {formatMoney(totalAnnual / divisor, cur, { decimals: 0 })}
              <span className="text-[11px] font-normal text-[#78756E]">{unitSuffix}</span>
            </div>
          </div>
          <div className="px-3 py-2.5">
            <div className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-[#DC2626] dark:text-[#F87171]">
              {isZh ? '仍在持续扣费' : 'STILL ACTIVE'}
            </div>
            <div className="mt-1 font-mono text-[18px] font-bold tabular-nums text-[#DC2626] dark:text-[#EF4444]">
              {formatMoney(totalActiveAnnual / divisor, cur, { decimals: 0 })}
              <span className="text-[11px] font-normal text-[#78756E]">{unitSuffix}</span>
            </div>
          </div>
          <div className="px-3 py-2.5">
            <div className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-[#15803D] dark:text-[#4ADE80]">
              {isZh ? '已斩杀省回' : 'KILLED SAVINGS'}
            </div>
            <div className="mt-1 font-mono text-[18px] font-bold tabular-nums text-[#15803D] dark:text-[#22C55E]">
              {formatMoney(totalSavedAnnual / divisor, cur, { decimals: 0 })}
              <span className="text-[11px] font-normal text-[#78756E]">{unitSuffix}</span>
            </div>
          </div>
        </div>

        {/* 100% Architectural Segmented Proportion Ribbon */}
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#78756E]">
            <span>{isZh ? '全品类占比分配带（点击色块筛选）' : 'SHARE ALLOCATION RIBBON (CLICK TO FILTER)'}</span>
            <span className="tabular-nums">
              {breakdown.length} {isZh ? '个品类' : 'CATEGORIES'} · {report.assassins.length} {isZh ? '项订阅' : 'SUBS'}
            </span>
          </div>
          <div className="flex h-5 w-full overflow-hidden border border-[#0C0C0E]/20 bg-[#EFECE4] dark:border-[#3F3F46] dark:bg-[#1E1E24]">
            {breakdown.map((item) => {
              const swatch = getCategorySwatch(item.category);
              const isSelected = selectedCategory === item.category;
              const isDimmed =
                (hoveredCat && hoveredCat !== item.category) ||
                (selectedCategory && selectedCategory !== item.category);
              return (
                <button
                  key={item.category}
                  type="button"
                  title={`${tCat(item.category, lang)}: ${formatMoney(item.annualizedDrainBase / divisor, cur, { decimals: 0 })}${unitSuffix} (${item.sharePct.toFixed(1)}%)`}
                  onMouseEnter={() => setHoveredCat(item.category)}
                  onMouseLeave={() => setHoveredCat(null)}
                  onClick={() => onSelectCategory(isSelected ? null : item.category)}
                  style={{
                    width: `${Math.max(2, item.sharePct)}%`,
                    backgroundColor: swatch.light,
                  }}
                  className={`h-full border-r border-[#F7F6F2] transition-opacity last:border-r-0 dark:border-[#09090B] ${
                    isDimmed ? 'opacity-35' : 'opacity-100'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Interactive Horizontal Category Breakdown Bars */}
        <div className="mt-4 divide-y divide-[#EFECE4] border-t border-[#E2DFD7] dark:divide-[#1E1E24] dark:border-[#242429]">
          {breakdown.map((item, idx) => {
            const swatch = getCategorySwatch(item.category);
            const isSelected = selectedCategory === item.category;
            const isHovered = hoveredCat === item.category;
            const totalBarPct = Math.max(4, (item.annualizedDrainBase / maxCategoryDrain) * 100);
            const activeRatio =
              item.annualizedDrainBase > 0 ? item.activeAnnualDrainBase / item.annualizedDrainBase : 1;
            const savedRatio = 1 - activeRatio;

            return (
              <button
                key={item.category}
                type="button"
                onMouseEnter={() => setHoveredCat(item.category)}
                onMouseLeave={() => setHoveredCat(null)}
                onClick={() => onSelectCategory(isSelected ? null : item.category)}
                className={`block w-full px-2.5 py-3 text-left transition-colors ${
                  isSelected
                    ? 'bg-[#F0EEE7] dark:bg-[#1A1A20]'
                    : isHovered
                      ? 'bg-[#FAF9F5] dark:bg-[#16161B]'
                      : 'bg-transparent'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-bold text-[#78756E] tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0"
                      style={{ backgroundColor: swatch.light }}
                    />
                    <span className="text-[13.5px] font-semibold text-[#0C0C0E] dark:text-[#F5F4F0]">
                      {tCat(item.category, lang)}
                    </span>
                    <span className="border border-[#E2DFD7] bg-[#F7F6F2] px-1.5 py-0.5 font-mono text-[10px] text-[#5C5A54] tabular-nums dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#A1A1AA]">
                      {item.assassinCount} {isZh ? '项' : item.assassinCount === 1 ? 'sub' : 'subs'}
                    </span>
                    {item.trappedCount > 0 && (
                      <span className="inline-flex items-center gap-0.5 border border-[#FECACA] bg-[#FEF2F2] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#DC2626] dark:border-[#EF4444]/35 dark:bg-[#EF4444]/15 dark:text-[#F87171]">
                        <AlertTriangle className="h-2.5 w-2.5" />
                        {item.trappedCount} {isZh ? '陷阱' : item.trappedCount === 1 ? 'trap' : 'traps'}
                      </span>
                    )}
                    {item.killedCount > 0 && (
                      <span className="inline-flex items-center gap-0.5 border border-[#BBF7D0] bg-[#F0FDF4] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#15803D] dark:border-[#22C55E]/35 dark:bg-[#22C55E]/15 dark:text-[#4ADE80]">
                        <Scissors className="h-2.5 w-2.5" />
                        {isZh
                          ? `已省 ${formatMoney(item.killedAnnualSavingsBase / divisor, cur, { decimals: 0 })}`
                          : `Saved ${formatMoney(item.killedAnnualSavingsBase / divisor, cur, { decimals: 0 })}`}
                      </span>
                    )}
                  </div>

                  <div className="flex items-baseline gap-2.5 font-mono tabular-nums">
                    <span className="text-[14px] font-bold text-[#0C0C0E] dark:text-[#F5F4F0]">
                      {formatMoney(item.annualizedDrainBase / divisor, cur, { decimals: 0 })}
                      <span className="text-[10.5px] font-normal text-[#78756E]">{unitSuffix}</span>
                    </span>
                    <span className="w-12 text-right text-[12px] font-bold text-[#5C5A54] dark:text-[#A1A1AA]">
                      {item.sharePct.toFixed(1)}%
                    </span>
                  </div>
                </div>

                {/* Architectural Dual-Segment Bar (Active Drain vs Killed Forest Green) */}
                <div className="mt-2 flex h-2.5 w-full items-center bg-[#EFECE4] dark:bg-[#1E1E24]">
                  <div
                    style={{ width: `${totalBarPct}%` }}
                    className="flex h-full overflow-hidden transition-all duration-300"
                  >
                    {activeRatio > 0 && (
                      <div
                        style={{
                          width: `${activeRatio * 100}%`,
                          backgroundColor: swatch.light,
                        }}
                        className="h-full"
                      />
                    )}
                    {savedRatio > 0 && (
                      <div
                        style={{ width: `${savedRatio * 100}%` }}
                        className="h-full bg-[#15803D] dark:bg-[#22C55E]"
                        title={isZh ? '已斩杀省回部分' : 'Killed savings portion'}
                      />
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Legend Footer */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2DFD7] pt-2.5 font-mono text-[10.5px] text-[#78756E] dark:border-[#242429]">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 bg-[#0C0C0E] dark:bg-[#F5F4F0]" />
              {isZh ? '仍在扣费占比' : 'Active Spend'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 bg-[#15803D] dark:bg-[#22C55E]" />
              {isZh ? '已斩杀省回占比' : 'Killed Savings'}
            </span>
          </div>
          {selectedCategory && (
            <button
              type="button"
              onClick={() => onSelectCategory(null)}
              className="inline-flex items-center gap-1 font-semibold text-[#0C0C0E] hover:underline dark:text-[#F5F4F0]"
            >
              <X className="h-3 w-3" />
              {isZh ? '清除品类筛选' : 'Clear category filter'}
            </button>
          )}
        </div>
      </div>

      {/* Category Drilldown List when a Category is Clicked */}
      {selectedCategory && activeCategoryAssassins.length > 0 && (
        <div className="border border-[#0C0C0E] bg-white p-4 dark:border-[#3F3F46] dark:bg-[#111114]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DFD7] pb-2.5 dark:border-[#242429]">
            <div className="flex items-center gap-2">
              <span
                className="inline-block h-3 w-3"
                style={{ backgroundColor: getCategorySwatch(selectedCategory).light }}
              />
              <h3 className="font-serif text-[16px] font-bold text-[#0C0C0E] dark:text-[#F5F4F0]">
                {tCat(selectedCategory, lang)}
              </h3>
              <span className="font-mono text-[11px] text-[#78756E]">
                ({activeCategoryAssassins.length})
              </span>
            </div>
            <button
              type="button"
              onClick={() => onJumpToLedgerCategory(selectedCategory)}
              className="inline-flex items-center gap-1.5 bg-[#0C0C0E] px-2.5 py-1 text-[11px] font-semibold text-[#F7F6F2] hover:opacity-85 dark:bg-[#F5F4F0] dark:text-[#09090B]"
            >
              <Filter className="h-3 w-3" />
              {isZh ? '在刺客清单中查看详情' : 'Filter in Assassins Ledger'}
            </button>
          </div>

          <div className="mt-2 divide-y divide-[#EFECE4] dark:divide-[#1E1E24]">
            {activeCategoryAssassins.map((a) => {
              const isKilled = killedIds.has(a.id);
              return (
                <div key={a.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onToggleKill(a.id)}
                      aria-label={isKilled ? copy.killedBadge : copy.markKilled}
                      className={`flex h-4 w-4 shrink-0 items-center justify-center border ${
                        isKilled
                          ? 'border-[#15803D] bg-[#15803D] text-white dark:border-[#22C55E] dark:bg-[#22C55E] dark:text-[#09090B]'
                          : 'border-[#0C0C0E]/35 hover:border-[#15803D] dark:border-[#71717A]'
                      }`}
                    >
                      {isKilled && <Check className="h-3 w-3 stroke-[2.5]" />}
                    </button>
                    <div className="min-w-0">
                      <div
                        className={`truncate text-[13px] font-semibold ${
                          isKilled
                            ? 'text-[#15803D] line-through dark:text-[#4ADE80]'
                            : 'text-[#0C0C0E] dark:text-[#F5F4F0]'
                        }`}
                      >
                        {isZh ? a.merchantNameZh : a.merchantNameEn}
                      </div>
                      <div className="font-mono text-[10.5px] text-[#78756E]">
                        {a.platforms.map((p) => tPlatform(p, lang)).join(' + ')} · {a.chargeCount}x
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono tabular-nums">
                    <div
                      className={`text-[13px] font-bold ${
                        isKilled
                          ? 'text-[#15803D] dark:text-[#4ADE80]'
                          : a.traps.length > 0
                            ? 'text-[#DC2626] dark:text-[#F87171]'
                            : 'text-[#0C0C0E] dark:text-[#F5F4F0]'
                      }`}
                    >
                      {formatMoney(a.annualizedDrainBase / divisor, cur, { decimals: 0 })}
                      <span className="text-[10px] font-normal text-[#78756E]">{unitSuffix}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
