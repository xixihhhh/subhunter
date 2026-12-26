import type { CustomRulesBundle } from './custom-rules';
import { platformNameEn, platformNameZh } from './detector';
import {
  convertCurrency,
  DEFAULT_FX_RATES_TO_CNY,
  formatMoney,
  roundMoney,
  SUPPORTED_CURRENCIES,
} from './fx';
import type {
  AuditReport,
  Cadence,
  CurrencyCode,
  Platform,
  UiLang,
} from './types';

const DAY_MS = 86_400_000;

export interface CurrencyBreakdownRow {
  currency: CurrencyCode;
  subscriptionCount: number;
  activeCount: number;
  nativeMonthlyTotal: number;
  nativeAnnualTotal: number;
  baseMonthlyTotal: number;
  baseAnnualTotal: number;
  fxRateToBase: number;
  sharePct: number;
}

export interface FxRateRow {
  currency: CurrencyCode;
  rateToCny: number;
  rateToBase: number;
}

export interface MultiCurrencyDashboard {
  baseCurrency: CurrencyCode;
  isMultiCurrency: boolean;
  currenciesPresent: CurrencyCode[];
  rows: CurrencyBreakdownRow[];
  totalBaseAnnual: number;
  totalBaseMonthly: number;
  activeBaseAnnual: number;
  fxTable: FxRateRow[];
}

export interface ForecastChargeItem {
  id: string;
  assassinId: string;
  merchantId: string;
  merchantNameEn: string;
  merchantNameZh: string;
  expectedDate: string;
  daysUntil: number;
  nativeAmount: number;
  nativeCurrency: CurrencyCode;
  baseAmount: number;
  baseCurrency: CurrencyCode;
  cadence: Cadence;
  hasTrap: boolean;
  platforms: Platform[];
}

export interface Next30DayForecast {
  windowDays: number;
  anchorDate: string;
  endDate: string;
  baseCurrency: CurrencyCode;
  totalBaseAmount: number;
  chargeCount: number;
  trappedChargeCount: number;
  items: ForecastChargeItem[];
  byCurrency: Array<{
    currency: CurrencyCode;
    nativeTotal: number;
    baseTotal: number;
    count: number;
  }>;
}

export interface FullAuditExportOptions {
  killedIds?: Set<string>;
  fxRates?: Record<CurrencyCode, number>;
  customRules?: CustomRulesBundle;
  windowDays?: number;
}

function addDaysIso(isoDate: string, days: number): string {
  const ms = Date.parse(`${isoDate}T12:00:00Z`) + Math.round(days) * DAY_MS;
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function cadenceAnnualMultiplier(cadence: Cadence, avgIntervalDays: number): number {
  switch (cadence) {
    case 'weekly':
      return 52;
    case 'monthly':
      return 12;
    case 'quarterly':
      return 4;
    case 'annual':
      return 1;
    case 'micro_cluster': {
      const effectiveDays = Math.max(7, Math.min(60, avgIntervalDays || 30));
      return Math.min(24, Math.max(4, Math.round(365 / effectiveDays)));
    }
  }
}

function cadenceStepDays(cadence: Cadence, avgIntervalDays: number): number {
  switch (cadence) {
    case 'weekly':
      return 7;
    case 'monthly':
      return 30;
    case 'quarterly':
      return 91;
    case 'annual':
      return 365;
    case 'micro_cluster':
      return Math.max(14, Math.round(avgIntervalDays || 30));
  }
}

function csvEscape(value: string | number): string {
  const s = String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Computes the exact FX rate converting 1 unit of `from` into `baseCurrency`
 * using the user's transparent offline FX rate table (zero network fetch).
 */
export function getFxRateToBase(
  from: CurrencyCode,
  baseCurrency: CurrencyCode,
  fxRates: Record<CurrencyCode, number> = DEFAULT_FX_RATES_TO_CNY
): number {
  if (from === baseCurrency) return 1;
  const fromCny = fxRates[from] ?? DEFAULT_FX_RATES_TO_CNY[from] ?? 1;
  const baseCny = fxRates[baseCurrency] ?? DEFAULT_FX_RATES_TO_CNY[baseCurrency] ?? 1;
  if (baseCny <= 0) return 1;
  return Number((fromCny / baseCny).toFixed(4));
}

/**
 * Normalizes multi-currency subscriptions (CNY, USD, EUR, HKD, JPY, GBP) into
 * the user's chosen base currency with transparent offline FX rates.
 */
export function buildMultiCurrencyDashboard(
  report: AuditReport,
  fxRates: Record<CurrencyCode, number> = DEFAULT_FX_RATES_TO_CNY,
  killedIds: Set<string> = new Set()
): MultiCurrencyDashboard {
  const baseCurrency = report.baseCurrency;
  const buckets = new Map<
    CurrencyCode,
    {
      subscriptionCount: number;
      activeCount: number;
      nativeAnnualTotal: number;
      baseAnnualTotal: number;
    }
  >();

  let activeBaseAnnual = 0;

  for (const a of report.assassins) {
    const cur = a.latestCurrency;
    const isKilled = killedIds.has(a.id);
    const mult = cadenceAnnualMultiplier(a.cadence, a.avgIntervalDays);
    // Estimate native annual total from latestAmount * stream count approximation when duplicate platforms exist
    const nativeAnnual = roundMoney(a.latestAmount * mult * Math.max(1, a.traps.some((t) => t.type === 'cross_platform_duplicate') ? a.platforms.length : 1));
    const baseAnnual = a.annualizedDrainBase;

    const existing = buckets.get(cur) ?? {
      subscriptionCount: 0,
      activeCount: 0,
      nativeAnnualTotal: 0,
      baseAnnualTotal: 0,
    };
    existing.subscriptionCount++;
    if (!isKilled) {
      existing.activeCount++;
      activeBaseAnnual = roundMoney(activeBaseAnnual + baseAnnual);
    }
    existing.nativeAnnualTotal = roundMoney(existing.nativeAnnualTotal + nativeAnnual);
    existing.baseAnnualTotal = roundMoney(existing.baseAnnualTotal + baseAnnual);
    buckets.set(cur, existing);
  }

  const totalBaseAnnual = roundMoney(
    Array.from(buckets.values()).reduce((acc, row) => acc + row.baseAnnualTotal, 0)
  );
  const totalBaseMonthly = roundMoney(totalBaseAnnual / 12);

  const rows: CurrencyBreakdownRow[] = Array.from(buckets.entries())
    .map(([currency, v]) => ({
      currency,
      subscriptionCount: v.subscriptionCount,
      activeCount: v.activeCount,
      nativeAnnualTotal: v.nativeAnnualTotal,
      nativeMonthlyTotal: roundMoney(v.nativeAnnualTotal / 12),
      baseAnnualTotal: v.baseAnnualTotal,
      baseMonthlyTotal: roundMoney(v.baseAnnualTotal / 12),
      fxRateToBase: getFxRateToBase(currency, baseCurrency, fxRates),
      sharePct: totalBaseAnnual > 0 ? roundMoney((v.baseAnnualTotal / totalBaseAnnual) * 100) : 0,
    }))
    .sort((a, b) => b.baseAnnualTotal - a.baseAnnualTotal);

  const currenciesPresent = rows.map((r) => r.currency);
  const isMultiCurrency =
    currenciesPresent.length > 1 ||
    (currenciesPresent.length === 1 && currenciesPresent[0] !== baseCurrency);

  const fxTable: FxRateRow[] = SUPPORTED_CURRENCIES.map((currency) => ({
    currency,
    rateToCny: fxRates[currency] ?? DEFAULT_FX_RATES_TO_CNY[currency],
    rateToBase: getFxRateToBase(currency, baseCurrency, fxRates),
  }));

  return {
    baseCurrency,
    isMultiCurrency,
    currenciesPresent,
    rows,
    totalBaseAnnual,
    totalBaseMonthly,
    activeBaseAnnual,
    fxTable,
  };
}

/**
 * Builds a deterministic Next-30-Day Renewal Forecast anchored to the statement period end,
 * excluding killed subscriptions and expanding multi-occurrence cadences (e.g. weekly) inside the window.
 */
export function buildNext30DayForecast(
  report: AuditReport,
  killedIds: Set<string> = new Set(),
  windowDays = 30
): Next30DayForecast {
  const anchorDate = report.dateRange.end;
  const endDate = addDaysIso(anchorDate, windowDays);
  const baseCurrency = report.baseCurrency;
  const assassinById = new Map(report.assassins.map((a) => [a.id, a]));

  const items: ForecastChargeItem[] = [];

  for (const r of report.upcomingRenewals) {
    if (killedIds.has(r.assassinId)) continue;
    if (r.daysUntil > windowDays) continue;

    const assassin = assassinById.get(r.assassinId);
    const stepDays = cadenceStepDays(r.cadence, assassin?.avgIntervalDays ?? 30);

    let occurrenceDay = r.daysUntil;
    let occurrenceDate = r.expectedDate;
    let occIdx = 0;

    while (occurrenceDay <= windowDays && occIdx < 6) {
      items.push({
        id: `${r.assassinId}_d${occurrenceDay}_${occIdx}`,
        assassinId: r.assassinId,
        merchantId: assassin?.merchantId ?? r.assassinId,
        merchantNameEn: r.merchantNameEn,
        merchantNameZh: r.merchantNameZh,
        expectedDate: occurrenceDate,
        daysUntil: occurrenceDay,
        nativeAmount: r.latestAmount,
        nativeCurrency: r.latestCurrency,
        baseAmount: r.expectedAmountBase,
        baseCurrency,
        cadence: r.cadence,
        hasTrap: r.hasTrap,
        platforms: r.platforms,
      });

      if (r.cadence !== 'weekly') break;
      occurrenceDay += stepDays;
      occurrenceDate = addDaysIso(occurrenceDate, stepDays);
      occIdx++;
    }
  }

  items.sort(
    (a, b) =>
      a.daysUntil - b.daysUntil ||
      b.baseAmount - a.baseAmount ||
      a.merchantNameEn.localeCompare(b.merchantNameEn)
  );

  const totalBaseAmount = roundMoney(items.reduce((acc, item) => acc + item.baseAmount, 0));
  const trappedChargeCount = items.filter((i) => i.hasTrap).length;

  const curMap = new Map<CurrencyCode, { nativeTotal: number; baseTotal: number; count: number }>();
  for (const item of items) {
    const prev = curMap.get(item.nativeCurrency) ?? { nativeTotal: 0, baseTotal: 0, count: 0 };
    prev.nativeTotal = roundMoney(prev.nativeTotal + item.nativeAmount);
    prev.baseTotal = roundMoney(prev.baseTotal + item.baseAmount);
    prev.count++;
    curMap.set(item.nativeCurrency, prev);
  }

  const byCurrency = Array.from(curMap.entries())
    .map(([currency, v]) => ({ currency, ...v }))
    .sort((a, b) => b.baseTotal - a.baseTotal);

  return {
    windowDays,
    anchorDate,
    endDate,
    baseCurrency,
    totalBaseAmount,
    chargeCount: items.length,
    trappedChargeCount,
    items,
    byCurrency,
  };
}

/**
 * Exports a comprehensive Full Audit CSV with UTF-8 BOM for clean Excel display,
 * including native currency, offline FX rate, normalized base amounts, renewal days, and rule status.
 */
export function exportFullAuditCsv(
  report: AuditReport,
  lang: UiLang = 'zh',
  options?: FullAuditExportOptions
): string {
  const killedIds = options?.killedIds ?? new Set<string>();
  const fxRates = options?.fxRates ?? DEFAULT_FX_RATES_TO_CNY;
  const renewalMap = new Map(report.upcomingRenewals.map((r) => [r.assassinId, r]));
  const cur = report.baseCurrency;

  const headers =
    lang === 'zh'
      ? [
          '商户名称',
          '商户ID',
          '分类',
          '扣费周期',
          '原币种金额',
          '原币种',
          `离线汇率(1原币=${cur})`,
          `单次折合(${cur})`,
          `月均暗扣(${cur})`,
          `年化暗扣(${cur})`,
          '累计扣费次数',
          '扣费渠道',
          '刺客警报',
          '下次预计扣费',
          '距下次扣费(天)',
          '30天内将扣',
          '已斩杀',
          '退订入口',
        ]
      : [
          'Merchant',
          'Merchant ID',
          'Category',
          'Cadence',
          'Native Amount',
          'Native Currency',
          `Offline FX Rate (to ${cur})`,
          `Latest Charge (${cur})`,
          `Monthly Drain (${cur})`,
          `Annualized Drain (${cur})`,
          'Charges',
          'Platforms',
          'Traps Flagged',
          'Next Renewal Date',
          'Days Until Renewal',
          'Due Within 30d',
          'Killed',
          'Cancel Link',
        ];

  const rows = report.assassins.map((a) => {
    const ren = renewalMap.get(a.id);
    const daysUntil = ren ? ren.daysUntil : '';
    const dueWithin30 = ren && ren.daysUntil <= 30 && !killedIds.has(a.id);
    const fxRate = getFxRateToBase(a.latestCurrency, cur, fxRates);
    const convertedLatest = convertCurrency(a.latestAmount, a.latestCurrency, cur, fxRates);
    const monthlyBase = roundMoney(a.annualizedDrainBase / 12);

    return [
      lang === 'zh' ? a.merchantNameZh : a.merchantNameEn,
      a.merchantId,
      a.category,
      a.cadence,
      a.latestAmount.toFixed(a.latestCurrency === 'JPY' ? 0 : 2),
      a.latestCurrency,
      fxRate.toFixed(4),
      convertedLatest.toFixed(2),
      monthlyBase.toFixed(2),
      a.annualizedDrainBase.toFixed(2),
      a.chargeCount,
      a.platforms.map((p) => (lang === 'zh' ? platformNameZh(p) : platformNameEn(p))).join(' + '),
      a.traps.map((t) => (lang === 'zh' ? t.summaryZh : t.summaryEn)).join(' | ') || '-',
      ren?.expectedDate ?? a.nextExpectedDate,
      daysUntil,
      dueWithin30 ? (lang === 'zh' ? '是' : 'YES') : lang === 'zh' ? '否' : 'NO',
      killedIds.has(a.id) ? (lang === 'zh' ? '是' : 'YES') : lang === 'zh' ? '否' : 'NO',
      a.cancelGuide.cancelUrl ?? (lang === 'zh' ? a.cancelGuide.channelTitleZh : a.cancelGuide.channelTitleEn),
    ];
  });

  // UTF-8 BOM (\uFEFF) ensures zero mojibake in Microsoft Excel
  return '\uFEFF' + [headers, ...rows].map((row) => row.map(csvEscape).join(',')).join('\r\n') + '\r\n';
}

/**
 * Exports a complete Markdown Audit Report including Multi-Currency FX normalization,
 * Next-30-Day Renewal Forecast, Subscription Assassins ledger, Custom Rules summary, and Cancel Playbooks.
 */
export function exportFullAuditMarkdown(
  report: AuditReport,
  lang: UiLang = 'zh',
  options?: FullAuditExportOptions
): string {
  const isZh = lang === 'zh';
  const killedIds = options?.killedIds ?? new Set<string>();
  const fxRates = options?.fxRates ?? DEFAULT_FX_RATES_TO_CNY;
  const windowDays = options?.windowDays ?? 30;
  const cur = report.baseCurrency;

  const multiCurrency = buildMultiCurrencyDashboard(report, fxRates, killedIds);
  const forecast = buildNext30DayForecast(report, killedIds, windowDays);
  const savedAnnual = roundMoney(
    report.assassins
      .filter((a) => killedIds.has(a.id))
      .reduce((acc, a) => acc + a.annualizedDrainBase, 0)
  );

  const lines: string[] = [];
  lines.push(isZh ? '# SubHunter 刺客猎手 · 完整订阅审计报告' : '# SubHunter · Full Offline Subscription Audit Report');
  lines.push('');
  lines.push(
    isZh
      ? `> 审计区间：**${report.dateRange.start} 至 ${report.dateRange.end}**（共 ${report.dateRange.monthsCovered} 个月） · 基准币种：**${cur}** · 100% 本地离线运算，零云端上传`
      : `> Audit Period: **${report.dateRange.start} to ${report.dateRange.end}** (${report.dateRange.monthsCovered} months) · Base Currency: **${cur}** · 100% Local Offline Audit`
  );
  lines.push('');

  // 1. Executive Summary
  lines.push(isZh ? '## 1. 核心摘要' : '## 1. Executive Summary');
  lines.push('');
  lines.push(
    `- **${isZh ? '年化隐形暗扣总额' : 'Annualized Hidden Drain'}**: ${formatMoney(report.annualizedDrainBase, cur)} (${formatMoney(report.monthlyDrainBase, cur)}/${isZh ? '月' : 'mo'})`
  );
  lines.push(
    `- **${isZh ? `未来 ${windowDays} 天预计扣款` : `Next ${windowDays} Days Upcoming Charges`}**: ${formatMoney(forecast.totalBaseAmount, cur)} (${forecast.chargeCount} ${isZh ? '笔活跃续费' : 'upcoming charges'})`
  );
  lines.push(
    `- **${isZh ? '检出订阅刺客' : 'Subscription Assassins Found'}**: ${report.assassins.length} (${isZh ? '首月陷阱' : 'Trial Traps'}: ${report.trapCounts.trial_to_paid}, ${isZh ? '悄然涨价' : 'Stealth Hikes'}: ${report.trapCounts.stealth_price_hike}, ${isZh ? '跨端重复' : 'Duplicates'}: ${report.trapCounts.cross_platform_duplicate}, ${isZh ? '免密小额' : 'Micro Clusters'}: ${report.trapCounts.micro_deduction_cluster})`
  );
  lines.push(
    `- **${isZh ? '已斩杀年省金额' : 'Saved This Year (Killed)'}**: ${formatMoney(savedAnnual, cur)}`
  );
  lines.push(
    `- **${isZh ? '已自动剔除互转与退款' : 'Internal Transfers & Refunds Excluded'}**: ${report.dedupRecords.length} ${isZh ? '笔' : 'items'} (${formatMoney(report.totalExcludedAmountBase, cur)})`
  );
  lines.push('');

  // 2. Multi-Currency Consolidation Table
  lines.push(isZh ? '## 2. 多币种折算总览（离线可调汇率）' : '## 2. Multi-Currency Consolidation (Offline FX)');
  lines.push('');
  lines.push(
    isZh
      ? `| 原币种 | 订阅项数 | 离线汇率 (1原币 → ${cur}) | 原币年化估算 | 折合基准年化 (${cur}) | 占比 |`
      : `| Currency | Subscriptions | Offline FX (1 → ${cur}) | Native Annual Est. | Normalized Annual (${cur}) | Share |`
  );
  lines.push('| --- | ---: | ---: | ---: | ---: | ---: |');
  for (const row of multiCurrency.rows) {
    lines.push(
      `| **${row.currency}** | ${row.subscriptionCount} | ${row.fxRateToBase.toFixed(4)} | ${formatMoney(row.nativeAnnualTotal, row.currency)} | ${formatMoney(row.baseAnnualTotal, cur)} | ${row.sharePct.toFixed(1)}% |`
    );
  }
  lines.push('');

  // 3. Next 30 Days Forecast Table
  lines.push(
    isZh
      ? `## 3. 未来 ${windowDays} 天将扣款预测 (${forecast.anchorDate} ~ ${forecast.endDate})`
      : `## 3. Next ${windowDays} Days Upcoming Charges (${forecast.anchorDate} ~ ${forecast.endDate})`
  );
  lines.push('');
  if (forecast.items.length === 0) {
    lines.push(isZh ? '_未来 30 天内暂无活跃预计扣款。_' : '_No active renewals projected within the next 30 days._');
  } else {
    lines.push(
      isZh
        ? `| 预计扣款日 | 倒计时 | 商户 | 原币金额 | 折合 (${cur}) | 渠道 | 警报 |`
        : `| Expected Date | In | Merchant | Native Charge | Normalized (${cur}) | Channels | Alert |`
    );
    lines.push('| --- | ---: | --- | ---: | ---: | --- | --- |');
    for (const item of forecast.items) {
      const name = isZh ? item.merchantNameZh : item.merchantNameEn;
      const plats = item.platforms.map((p) => (isZh ? platformNameZh(p) : platformNameEn(p))).join(' + ');
      const alert = item.hasTrap ? (isZh ? '高危刺客' : 'TRAP') : '—';
      lines.push(
        `| ${item.expectedDate} | ${item.daysUntil}d | **${name}** | ${formatMoney(item.nativeAmount, item.nativeCurrency)} | ${formatMoney(item.baseAmount, cur)} | ${plats} | ${alert} |`
      );
    }
  }
  lines.push('');

  // 4. Full Subscription Assassins Table
  lines.push(isZh ? '## 4. 订阅刺客明细清单' : '## 4. Detected Subscription Assassins');
  lines.push('');
  lines.push(
    isZh
      ? `| 状态 | 商户 | 周期 | 最新扣费 | 年化暗扣 (${cur}) | 渠道 | 警报与陷阱 |`
      : `| Status | Merchant | Cadence | Latest | Annual Drain (${cur}) | Channels | Traps Flagged |`
  );
  lines.push('| --- | --- | --- | ---: | ---: | --- | --- |');
  for (const a of report.assassins) {
    const status = killedIds.has(a.id) ? (isZh ? '已斩杀' : 'KILLED') : isZh ? '活跃' : 'ACTIVE';
    const name = isZh ? a.merchantNameZh : a.merchantNameEn;
    const plats = a.platforms.map((p) => (isZh ? platformNameZh(p) : platformNameEn(p))).join(' + ');
    const traps = a.traps.map((t) => (isZh ? t.summaryZh : t.summaryEn)).join('; ') || '—';
    lines.push(
      `| ${status} | **${name}** | ${a.cadence} | ${formatMoney(a.latestAmount, a.latestCurrency)} | ${formatMoney(a.annualizedDrainBase, cur)} | ${plats} | ${traps} |`
    );
  }
  lines.push('');

  // 5. Active Local Custom Rules (if configured)
  const rules = options?.customRules;
  if (rules && (rules.aliases.length > 0 || rules.ignored.length > 0 || rules.pinnedCadences.length > 0)) {
    lines.push(isZh ? '## 5. 本地自定义规则' : '## 5. Active Local Custom Rules');
    lines.push('');
    for (const alias of rules.aliases) {
      lines.push(
        `- **${isZh ? '商户合并' : 'Alias Merge'}**: ${alias.patterns.join(' + ')} → **${alias.targetName}**`
      );
    }
    for (const pin of rules.pinnedCadences) {
      lines.push(
        `- **${isZh ? '手动标周期' : 'Pinned Cadence'}**: ${pin.label || pin.pattern} → \`${pin.cadence}\``
      );
    }
    for (const ig of rules.ignored) {
      lines.push(
        `- **${isZh ? '已忽略误报' : 'Ignored Item'}**: ${ig.label || ig.pattern}`
      );
    }
    lines.push('');
  }

  // 6. Cancellation Playbooks
  lines.push(isZh ? '## 退订行动指南' : '## Cancellation Playbooks');
  lines.push('');
  for (const a of report.assassins) {
    const name = isZh ? a.merchantNameZh : a.merchantNameEn;
    const steps = isZh ? a.cancelGuide.stepsZh : a.cancelGuide.stepsEn;
    lines.push(`### ${name} (${formatMoney(a.annualizedDrainBase, cur)}/${isZh ? '年' : 'yr'})`);
    steps.forEach((step, idx) => lines.push(`${idx + 1}. ${step}`));
    if (a.cancelGuide.cancelUrl) {
      lines.push(`- ${isZh ? '直达链接' : 'Direct URL'}: ${a.cancelGuide.cancelUrl}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
