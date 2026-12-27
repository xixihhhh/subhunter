import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  EyeOff,
  GitMerge,
  Pin,
  Scissors,
  TrendingUp,
} from 'lucide-react';
import { cadenceToForcedCadence, type ForcedCadence } from '../engine/custom-rules';
import { formatMoney } from '../engine/fx';
import type { CurrencyCode, SubscriptionAssassin, UiLang } from '../engine/types';
import { tCadence, tCat, tPlatform, tTrap, UI_COPY } from '../i18n/dict';

interface AssassinCardProps {
  assassin: SubscriptionAssassin;
  baseCurrency: CurrencyCode;
  lang: UiLang;
  isKilled: boolean;
  onToggleKill: (id: string) => void;
  onExportReminder: () => void;
  onIgnoreMerchant: (assassin: SubscriptionAssassin) => void;
  onMergeMerchant?: (assassin: SubscriptionAssassin) => void;
  onPinCadence?: (assassin: SubscriptionAssassin, cadence: ForcedCadence) => void;
  defaultExpanded?: boolean;
}

export const AssassinCard: React.FC<AssassinCardProps> = ({
  assassin,
  baseCurrency,
  lang,
  isKilled,
  onToggleKill,
  onExportReminder,
  onIgnoreMerchant,
  onMergeMerchant,
  onPinCadence,
  defaultExpanded = false,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [copied, setCopied] = useState(false);

  const copy = UI_COPY[lang];
  const isZh = lang === 'zh';
  const name = isZh ? assassin.merchantNameZh : assassin.merchantNameEn;
  const steps = isZh ? assassin.cancelGuide.stepsZh : assassin.cancelGuide.stepsEn;
  const channelTitle = isZh ? assassin.cancelGuide.channelTitleZh : assassin.cancelGuide.channelTitleEn;
  const tip = isZh ? assassin.cancelGuide.tipZh : assassin.cancelGuide.tipEn;

  const hasHighTrap = assassin.traps.some((t) => t.severity === 'critical' || t.severity === 'high');
  const maxTxAmt = Math.max(...assassin.transactions.map((t) => t.amountInBase), 1);

  const handleCopySteps = () => {
    const text = [
      `${name} — ${channelTitle}`,
      ...steps.map((s, i) => `${i + 1}. ${s}`),
      assassin.cancelGuide.cancelUrl ? `URL: ${assassin.cancelGuide.cancelUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <article
      className={`border transition-colors ${
        isKilled
          ? 'border-[#BBF7D0] bg-[#F0FDF4]/55 dark:border-[#15803D]/40 dark:bg-[#15803D]/10'
          : hasHighTrap
            ? 'border-[#E2DFD7] border-l-[3px] border-l-[#DC2626] bg-white dark:border-[#242429] dark:border-l-[#EF4444] dark:bg-[#111114]'
            : 'border-[#E2DFD7] bg-white dark:border-[#242429] dark:bg-[#111114]'
      }`}
    >
      {/* Main Row */}
      <div className="p-3.5 sm:p-4 sm:px-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-3.5">
          {/* Left + Middle: Checkbox + Identity & Meta */}
          <div className="flex min-w-0 flex-1 items-start gap-3">
            {/* Interactive Kill Checkbox */}
            <button
              type="button"
              onClick={() => onToggleKill(assassin.id)}
              title={isKilled ? copy.killedBadge : copy.markKilled}
              aria-label={`${isKilled ? copy.killedBadge : copy.markKilled}: ${name}`}
              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center border transition-colors ${
                isKilled
                  ? 'border-[#15803D] bg-[#15803D] text-white dark:border-[#22C55E] dark:bg-[#22C55E] dark:text-[#09090B]'
                  : 'border-[#0C0C0E]/35 bg-transparent hover:border-[#15803D] dark:border-[#71717A] dark:hover:border-[#22C55E]'
              }`}
            >
              {isKilled && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
            </button>

            {/* Identity & Meta */}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h3
                  className={`text-[15px] font-semibold tracking-tight ${
                    isKilled
                      ? 'text-[#15803D] line-through dark:text-[#4ADE80]'
                      : 'text-[#0C0C0E] dark:text-[#F5F4F0]'
                  }`}
                >
                  {name}
                </h3>

                {isKilled ? (
                  <span className="inline-flex items-center gap-1 border border-[#15803D]/30 bg-[#F0FDF4] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#15803D] dark:border-[#22C55E]/35 dark:bg-[#22C55E]/15 dark:text-[#4ADE80]">
                    <Scissors className="h-2.5 w-2.5" />
                    {copy.killedBadge}
                  </span>
                ) : (
                  assassin.traps.map((trap) => (
                    <span
                      key={trap.type}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                        trap.severity === 'medium'
                          ? 'border border-[#D4D0C5] bg-[#F0EEE7] text-[#4A4945] dark:border-[#32323A] dark:bg-[#1E1E24] dark:text-[#B4B2AA]'
                          : 'border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] dark:border-[#EF4444]/35 dark:bg-[#EF4444]/15 dark:text-[#F87171]'
                      }`}
                    >
                      {trap.type === 'stealth_price_hike' ? (
                        <TrendingUp className="h-2.5 w-2.5" />
                      ) : (
                        <AlertTriangle className="h-2.5 w-2.5" />
                      )}
                      {tTrap(trap.type, lang, true)}
                    </span>
                  ))
                )}
              </div>

              {/* Metadata hairline chips */}
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#5C5A54] sm:gap-x-2.5 dark:text-[#A1A1AA]">
                <span className="font-mono text-[11px] uppercase tracking-wide text-[#0C0C0E] dark:text-[#E4E4E7]">
                  {tCadence(assassin.cadence, lang)}
                </span>
                {assassin.isPinnedCadence && (
                  <span className="inline-flex items-center gap-0.5 border border-[#15803D]/35 bg-[#F0FDF4] px-1 py-0 font-mono text-[9.5px] font-bold uppercase text-[#15803D] dark:border-[#22C55E]/35 dark:bg-[#22C55E]/10 dark:text-[#4ADE80]">
                    <Pin className="h-2.5 w-2.5" />
                    {isZh ? '已固定周期' : 'PINNED'}
                  </span>
                )}
                <span className="text-[#C8C4B8] dark:text-[#3F3F46]">·</span>
                <span>{tCat(assassin.category, lang)}</span>
                <span className="text-[#C8C4B8] dark:text-[#3F3F46]">·</span>
                <span className="inline-flex flex-wrap gap-1">
                  {assassin.platforms.map((p) => (
                    <span
                      key={p}
                      className="border border-[#E2DFD7] bg-[#F7F6F2] px-1.5 py-0 text-[11px] text-[#3F3E3A] dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#D4D4D8]"
                    >
                      {tPlatform(p, lang)}
                    </span>
                  ))}
                </span>
                <span className="text-[#C8C4B8] dark:text-[#3F3F46]">·</span>
                <span className="tabular-nums">
                  {isZh ? `已扣 ${assassin.chargeCount} 次` : `${assassin.chargeCount} charges`}
                </span>
              </div>

              {/* Prominent Trap Alert Callouts */}
              {assassin.traps.length > 0 && (
                <div className="mt-2.5 space-y-1.5">
                  {assassin.traps.map((trap) => {
                    const isPriceDelta = Boolean(trap.priceChange);
                    return (
                      <div
                        key={`${trap.type}-callout`}
                        className={`flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 text-[12px] ${
                          isKilled
                            ? 'bg-[#DCFCE7]/50 text-[#15803D] dark:bg-[#15803D]/15 dark:text-[#86EFAC]'
                            : trap.severity === 'medium'
                              ? 'bg-[#F0EEE7] text-[#3F3E3A] dark:bg-[#18181C] dark:text-[#D4D4D8]'
                              : 'bg-[#FEF2F2] text-[#B91C1C] dark:bg-[#EF4444]/12 dark:text-[#FCA5A5]'
                        }`}
                      >
                        <span className="font-medium leading-snug">
                          {isZh ? trap.summaryZh : trap.summaryEn}
                        </span>
                        {isPriceDelta && trap.priceChange && (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold tabular-nums text-[#DC2626] dark:text-[#F87171]">
                            {formatMoney(trap.priceChange.fromAmount, trap.priceChange.currency)}
                            <ArrowUpRight className="h-3.5 w-3.5" />
                            {formatMoney(trap.priceChange.toAmount, trap.priceChange.currency)}
                            <span className="ml-0.5">
                              (+{trap.priceChange.deltaPct >= 100 ? Math.round(trap.priceChange.deltaPct) : trap.priceChange.deltaPct.toFixed(1)}%)
                            </span>
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {/* Compact Custom Local Rule Quick Actions on Each Row */}
              {(onMergeMerchant || onPinCadence) && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {onMergeMerchant && (
                    <button
                      type="button"
                      onClick={() => onMergeMerchant(assassin)}
                      className="inline-flex items-center gap-1 border border-[#E2DFD7] bg-[#FAF9F5] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#4A4945] hover:border-[#0C0C0E] hover:text-[#0C0C0E] dark:border-[#2C2C33] dark:bg-[#16161B] dark:text-[#A1A1AA] dark:hover:border-[#F5F4F0] dark:hover:text-[#F5F4F0]"
                    >
                      <GitMerge className="h-2.5 w-2.5" />
                      {isZh ? '合并别名' : 'Merge'}
                    </button>
                  )}
                  {onPinCadence && (
                    <label className="inline-flex items-center gap-1 border border-[#E2DFD7] bg-[#FAF9F5] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#4A4945] dark:border-[#2C2C33] dark:bg-[#16161B] dark:text-[#A1A1AA]">
                      <Pin className="h-2.5 w-2.5" />
                      <select
                        aria-label={isZh ? '手动标周期' : 'Pin cycle'}
                        value={cadenceToForcedCadence(assassin.cadence)}
                        onChange={(e) => onPinCadence(assassin, e.target.value as ForcedCadence)}
                        className="bg-transparent font-mono text-[10px] font-semibold focus:outline-none"
                      >
                        <option value="monthly">{isZh ? '月付' : 'Monthly'}</option>
                        <option value="quarterly">{isZh ? '季付' : 'Quarterly'}</option>
                        <option value="annual">{isZh ? '年付' : 'Yearly'}</option>
                      </select>
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() => onIgnoreMerchant(assassin)}
                    className="inline-flex items-center gap-1 border border-[#E2DFD7] bg-[#FAF9F5] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#5C5A54] hover:border-[#DC2626] hover:text-[#DC2626] dark:border-[#2C2C33] dark:bg-[#16161B] dark:text-[#A1A1AA] dark:hover:border-[#EF4444] dark:hover:text-[#F87171]"
                  >
                    <EyeOff className="h-2.5 w-2.5" />
                    {isZh ? '忽略' : 'Ignore'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right Financial Numerals (Horizontal footer bar on 390px mobile, right column on sm+) */}
          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[#EFECE4] pt-2.5 sm:block sm:border-t-0 sm:pt-0 sm:text-right dark:border-[#1E1E24]">
            <div>
              <div
                className={`font-mono text-[19px] font-bold leading-none tabular-nums ${
                  isKilled
                    ? 'text-[#15803D] dark:text-[#4ADE80]'
                    : hasHighTrap
                      ? 'text-[#DC2626] dark:text-[#F87171]'
                      : 'text-[#0C0C0E] dark:text-[#F5F4F0]'
                }`}
              >
                {formatMoney(assassin.annualizedDrainBase, baseCurrency, { decimals: 0 })}
                <span className="text-[11px] font-normal text-[#78756E] dark:text-[#71717A]">
                  {copy.annualDrainUnit}
                </span>
              </div>
              <div className="mt-1 font-mono text-[12px] text-[#5C5A54] tabular-nums dark:text-[#A1A1AA]">
                {formatMoney(assassin.latestAmount, assassin.latestCurrency)}
                <span className="text-[11px] text-[#78756E]">
                  {' '}
                  / {assassin.cadence === 'annual' ? (isZh ? '年' : 'yr') : assassin.cadence === 'quarterly' ? (isZh ? '季' : 'qtr') : assassin.cadence === 'weekly' ? (isZh ? '周' : 'wk') : isZh ? '月' : 'mo'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1 border border-[#E2DFD7] bg-[#F7F6F2] px-2.5 py-1.5 text-[11px] font-medium text-[#272623] transition-colors hover:border-[#0C0C0E] hover:bg-[#0C0C0E] hover:text-[#F7F6F2] sm:mt-2 sm:min-h-0 sm:px-2 sm:py-1 dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#D4D4D8] dark:hover:border-[#F5F4F0] dark:hover:bg-[#F5F4F0] dark:hover:text-[#09090B]"
            >
              {expanded ? copy.collapseTrail : copy.expandTrail}
              {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
          </div>
        </div>
      </div>

      {/* Expanded Details: Sparkline + Cancel Playbook + Raw Audit Trail */}
      {expanded && (
        <div className="border-t border-[#E2DFD7] bg-[#FAF9F5] px-4 py-4 sm:px-5 dark:border-[#242429] dark:bg-[#0D0D10]">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left: Charge Step History Chart + Raw Trail */}
            <div className="lg:col-span-7">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#78756E]">
                  {copy.chargeHistoryTitle}
                </span>
                <span className="font-mono text-[11px] text-[#5C5A54] tabular-nums dark:text-[#A1A1AA]">
                  {assassin.firstSeen} → {assassin.lastSeen}
                </span>
              </div>

              {/* Architectural Step Bar Chart */}
              <div className="border border-[#E2DFD7] bg-white p-3 dark:border-[#242429] dark:bg-[#111114]">
                <div className="flex items-end gap-1.5">
                  {assassin.transactions.slice(-12).map((tx, idx, arr) => {
                    const barPx = Math.max(8, Math.round((tx.amountInBase / maxTxAmt) * 52));
                    const isHikeNode = assassin.priceHikeMonths.includes(tx.date.slice(0, 7));
                    const prevTx = idx > 0 ? arr[idx - 1] : null;
                    const jumpedHere =
                      isHikeNode && prevTx && tx.amountInBase > prevTx.amountInBase * 1.09;
                    return (
                      <div key={tx.id} className="group flex flex-1 flex-col items-center">
                        <div className="mb-1 hidden font-mono text-[9px] tabular-nums text-[#5C5A54] sm:block dark:text-[#A1A1AA]">
                          {tx.amount.toFixed(tx.amount % 1 === 0 ? 0 : 1)}
                        </div>
                        <div className="flex h-[56px] w-full items-end">
                          <div
                            title={`${tx.date} · ${formatMoney(tx.amount, tx.currency)} (${tPlatform(tx.platform, lang)})`}
                            style={{ height: `${barPx}px` }}
                            className={`w-full min-w-[8px] ${
                              jumpedHere
                                ? 'bg-[#DC2626] dark:bg-[#EF4444]'
                                : isKilled
                                  ? 'bg-[#15803D]/80 dark:bg-[#22C55E]/80'
                                  : 'bg-[#0C0C0E]/85 dark:bg-[#E4E4E7]/85'
                            }`}
                          />
                        </div>
                        <div className="mt-1 font-mono text-[9px] text-[#78756E] tabular-nums">
                          {tx.date.slice(5, 7)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Raw Transaction Proof Table */}
              <div className="mt-3">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#78756E]">
                    {copy.rawTrailTitle} ({assassin.transactions.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => onIgnoreMerchant(assassin)}
                    className="inline-flex items-center gap-1 text-[11px] text-[#78756E] underline-offset-2 hover:text-[#DC2626] hover:underline"
                  >
                    <EyeOff className="h-3 w-3" />
                    {copy.ignoreMerchant}
                  </button>
                </div>
                <div className="max-h-44 overflow-auto border border-[#E2DFD7] bg-white dark:border-[#242429] dark:bg-[#111114]">
                  <table className="w-full min-w-[420px] text-left text-[11px]">
                    <thead className="sticky top-0 border-b border-[#E2DFD7] bg-[#F7F6F2] font-mono text-[10px] uppercase text-[#78756E] dark:border-[#242429] dark:bg-[#18181C]">
                      <tr>
                        <th className="px-2.5 py-1.5">{isZh ? '日期' : 'Date'}</th>
                        <th className="px-2.5 py-1.5">{isZh ? '渠道' : 'Platform'}</th>
                        <th className="px-2.5 py-1.5">{isZh ? '原始商户 / 商品' : 'Raw Statement Entry'}</th>
                        <th className="px-2.5 py-1.5 text-right">{isZh ? '金额' : 'Amount'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFECE4] dark:divide-[#1E1E24]">
                      {[...assassin.transactions].reverse().map((tx) => (
                        <tr key={tx.id} className="hover:bg-[#FAF9F5] dark:hover:bg-[#18181C]/60">
                          <td className="whitespace-nowrap px-2.5 py-1.5 font-mono tabular-nums text-[#4A4945] dark:text-[#A1A1AA]">
                            {tx.date}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-1.5 text-[#5C5A54] dark:text-[#A1A1AA]">
                            {tPlatform(tx.platform, lang)}
                          </td>
                          <td className="max-w-[220px] truncate px-2.5 py-1.5 text-[#0C0C0E] dark:text-[#E4E4E7]" title={`${tx.merchantRaw} · ${tx.description}`}>
                            {tx.merchantRaw}
                            {tx.description ? <span className="text-[#78756E]"> · {tx.description}</span> : null}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-1.5 text-right font-mono font-semibold tabular-nums text-[#0C0C0E] dark:text-[#F5F4F0]">
                            {formatMoney(tx.amount, tx.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Right: 1-Click Cancellation Playbook */}
            <div className="lg:col-span-5">
              <div className="flex h-full flex-col justify-between border border-[#E2DFD7] bg-white p-3.5 dark:border-[#242429] dark:bg-[#111114]">
                <div>
                  <div className="flex items-center justify-between gap-2 border-b border-[#E2DFD7] pb-2 dark:border-[#242429]">
                    <div>
                      <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#DC2626] dark:text-[#F87171]">
                        {copy.cancelPlaybookTitle}
                      </div>
                      <div className="mt-0.5 text-[12px] font-semibold text-[#0C0C0E] dark:text-[#F5F4F0]">
                        {channelTitle}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopySteps}
                      className="inline-flex items-center gap-1 border border-[#E2DFD7] px-2 py-1 font-mono text-[10px] font-semibold text-[#3F3E3A] hover:border-[#0C0C0E] dark:border-[#2C2C33] dark:text-[#D4D4D8] dark:hover:border-[#F5F4F0]"
                    >
                      {copied ? <Check className="h-3 w-3 text-[#15803D]" /> : <Copy className="h-3 w-3" />}
                      {copied ? copy.copied : copy.copySteps}
                    </button>
                  </div>

                  {!isKilled && (
                    <button type="button" onClick={onExportReminder} className="mt-2 min-h-[32px] border border-current px-2 text-[12px]">
                      {isZh ? '导出续费提醒 .ics' : 'Export renewal reminder .ics'}
                    </button>
                  )}

                  <ol className="mt-3 space-y-2 text-[12.5px] leading-relaxed text-[#272623] dark:text-[#D4D4D8]">
                    {steps.map((step, idx) => (
                      <li key={idx} className="flex gap-2.5">
                        <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center bg-[#0C0C0E] font-mono text-[10px] font-bold text-[#F7F6F2] dark:bg-[#F5F4F0] dark:text-[#09090B]">
                          {idx + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>

                  {tip && (
                    <div className="mt-3 border-l-2 border-[#0C0C0E] bg-[#F7F6F2] px-2.5 py-1.5 text-[11.5px] text-[#4A4945] dark:border-[#71717A] dark:bg-[#18181C] dark:text-[#A1A1AA]">
                      {tip}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#E2DFD7] pt-3 dark:border-[#242429]">
                  {assassin.cancelGuide.cancelUrl && (
                    <a
                      href={assassin.cancelGuide.cancelUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 bg-[#0C0C0E] px-3 py-1.5 text-[12px] font-medium text-[#F7F6F2] transition-opacity hover:opacity-85 dark:bg-[#F5F4F0] dark:text-[#09090B]"
                    >
                      {copy.directPortal}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => onToggleKill(assassin.id)}
                    className={`inline-flex items-center gap-1.5 border px-3 py-1.5 text-[12px] font-semibold ${
                      isKilled
                        ? 'border-[#15803D] bg-[#15803D] text-white dark:border-[#22C55E] dark:bg-[#22C55E] dark:text-[#09090B]'
                        : 'border-[#15803D] bg-[#F0FDF4] text-[#15803D] hover:bg-[#15803D] hover:text-white dark:border-[#22C55E] dark:bg-[#15803D]/20 dark:text-[#4ADE80] dark:hover:bg-[#22C55E] dark:hover:text-[#09090B]'
                    }`}
                  >
                    <Scissors className="h-3.5 w-3.5 shrink-0" />
                    <span className="whitespace-normal text-left sm:whitespace-nowrap">
                      {isKilled
                        ? isZh
                          ? '已斩杀 ✓（点击撤销）'
                          : 'Killed ✓ (Undo)'
                        : isZh
                          ? `已退订 · 计入年省 ${formatMoney(assassin.annualizedDrainBase, baseCurrency, { decimals: 0 })}`
                          : `Mark Killed (+${formatMoney(assassin.annualizedDrainBase, baseCurrency, { decimals: 0 })}/yr)`}
                    </span>
                  </button>
                </div>
              </div>
              {/* Compact Custom Local Rule Quick Actions on Each Row */}
              {(onMergeMerchant || onPinCadence) && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {onMergeMerchant && (
                    <button
                      type="button"
                      onClick={() => onMergeMerchant(assassin)}
                      className="inline-flex items-center gap-1 border border-[#E2DFD7] bg-[#FAF9F5] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#4A4945] hover:border-[#0C0C0E] hover:text-[#0C0C0E] dark:border-[#2C2C33] dark:bg-[#16161B] dark:text-[#A1A1AA] dark:hover:border-[#F5F4F0] dark:hover:text-[#F5F4F0]"
                    >
                      <GitMerge className="h-2.5 w-2.5" />
                      {isZh ? '合并别名' : 'Merge'}
                    </button>
                  )}
                  {onPinCadence && (
                    <label className="inline-flex items-center gap-1 border border-[#E2DFD7] bg-[#FAF9F5] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#4A4945] dark:border-[#2C2C33] dark:bg-[#16161B] dark:text-[#A1A1AA]">
                      <Pin className="h-2.5 w-2.5" />
                      <select
                        aria-label={isZh ? '手动标周期' : 'Pin cycle'}
                        value={cadenceToForcedCadence(assassin.cadence)}
                        onChange={(e) => onPinCadence(assassin, e.target.value as ForcedCadence)}
                        className="bg-transparent font-mono text-[10px] font-semibold focus:outline-none"
                      >
                        <option value="monthly">{isZh ? '月付' : 'Monthly'}</option>
                        <option value="quarterly">{isZh ? '季付' : 'Quarterly'}</option>
                        <option value="annual">{isZh ? '年付' : 'Yearly'}</option>
                      </select>
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() => onIgnoreMerchant(assassin)}
                    className="inline-flex items-center gap-1 border border-[#E2DFD7] bg-[#FAF9F5] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#5C5A54] hover:border-[#DC2626] hover:text-[#DC2626] dark:border-[#2C2C33] dark:bg-[#16161B] dark:text-[#A1A1AA] dark:hover:border-[#EF4444] dark:hover:text-[#F87171]"
                  >
                    <EyeOff className="h-2.5 w-2.5" />
                    {isZh ? '忽略' : 'Ignore'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </article>
  );
};
