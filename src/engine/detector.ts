import { getCancelGuide } from './cancel-guides';
import {
  findPinnedCadenceRule,
  forcedCadenceDefaultDays,
  isMerchantIgnoredByCustomRules,
} from './custom-rules';
import { formatMoney, roundMoney } from './fx';
import { hasAnnualCue, hasSubscriptionCue, MERCHANT_DICTIONARY } from './merchants';
import type {
  Cadence,
  CategoryBreakdownItem,
  DetectionConfig,
  MerchantCategory,
  MonthlyTimelinePoint,
  NormalizedTx,
  Platform,
  PriceChangeDetail,
  SubscriptionAssassin,
  TrapFlag,
  UpcomingRenewal,
} from './types';

const DAY_MS = 86_400_000;
const KNOWN_MERCHANT_IDS = new Set(MERCHANT_DICTIONARY.map((m) => m.id));

interface StreamAnalysis {
  channelKey: string;
  platform: Platform;
  txs: NormalizedTx[];
  cadence: Cadence;
  confidence: number;
  avgIntervalDays: number;
  annualizedBase: number;
  trialTrap?: TrapFlag;
  priceHikeTrap?: TrapFlag;
  hikeMonths: string[];
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function monthKey(isoDate: string): string {
  return isoDate.slice(0, 7);
}

function addDaysIso(isoDate: string, days: number): string {
  const ms = Date.parse(`${isoDate}T12:00:00Z`) + Math.round(days) * DAY_MS;
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function cadenceMultiplier(cadence: Cadence, avgIntervalDays: number): number {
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

/** Anchor calendar cadences to the last actual charge, avoiding month-end drift. */
export function projectedBillingDate(
  lastSeen: string, cadence: Cadence, averageDays: number, onOrAfter: string = lastSeen
): string {
  const last = new Date(lastSeen + 'T12:00:00Z');
  const target = new Date(onOrAfter + 'T12:00:00Z');
  const months = cadence === 'annual' ? 12 : cadence === 'quarterly' ? 3 : cadence === 'monthly' ? 1 : 0;
  if (!months) {
    const step = cadence === 'weekly' ? 7 : Math.max(14, Math.round(averageDays || 30));
    const count = Math.max(1, Math.ceil((target.getTime() - last.getTime()) / (DAY_MS * step)));
    return addDaysIso(lastSeen, count * step);
  }
  const year = last.getUTCFullYear();
  const month = last.getUTCMonth();
  const delta = (target.getUTCFullYear() - year) * 12 + target.getUTCMonth() - month;
  const count = Math.max(1, Math.ceil(delta / months));
  const dateAt = (n: number) => {
    const m = month + months * n;
    const lastDay = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, m, Math.min(lastDay, last.getUTCDate()))).toISOString().slice(0, 10);
  };
  const next = dateAt(count);
  return next < onOrAfter ? dateAt(count + 1) : next;
}

function detectStreamCadence(
  txs: NormalizedTx[],
  isKnownSub: boolean,
  hasSubTextCue: boolean,
  config: DetectionConfig
): { cadence: Cadence; confidence: number; avgIntervalDays: number } | null {
  const sorted = [...txs].sort((a, b) => a.timestamp - b.timestamp);
  const n = sorted.length;
  if (n === 0) return null;

  // Single charge annual membership (e.g., 88VIP, JD PLUS, Amazon Prime Annual, 1Password Annual)
  if (n === 1) {
    const t = sorted[0];
    const combined = `${t.merchantRaw} ${t.description}`;
    if (isKnownSub && hasAnnualCue(combined)) {
      return { cadence: 'annual', confidence: 0.86, avgIntervalDays: 365 };
    }
    return null;
  }

  const intervals: number[] = [];
  for (let i = 1; i < n; i++) {
    const diff = (sorted[i].timestamp - sorted[i - 1].timestamp) / DAY_MS;
    if (diff >= 1) intervals.push(diff);
  }
  if (intervals.length === 0) return null;

  const med = median(intervals);
  const avg = intervals.reduce((a, b) => a + b, 0) / intervals.length;

  // Price consistency check (for unknown merchants, require repeating stable tiers so everyday groceries/coffee aren't falsely flagged!)
  const amounts = sorted.map((t) => t.amountInBase);
  const distinctMonths = new Set(sorted.map((t) => monthKey(t.date))).size;
  let stableTransitions = 0;
  for (let i = 1; i < amounts.length; i++) {
    const prev = amounts[i - 1];
    const curr = amounts[i];
    if (prev > 0 && Math.abs(curr - prev) / prev <= 0.04) {
      stableTransitions++;
    }
  }
  const stableRatio = amounts.length > 1 ? stableTransitions / (amounts.length - 1) : 0;
  const uniqueTiers = new Set(amounts.map((a) => Math.round(a * 10) / 10)).size;
  const looksTrialJump =
    amounts.length >= 2 &&
    amounts[0] > 0 &&
    amounts[1] / amounts[0] >= config.trialRatioMin &&
    (amounts.length === 2 || stableRatio >= 0.45);
  const priceConsistent = stableRatio >= 0.5 || (amounts.length >= 3 && uniqueTiers <= 2) || looksTrialJump;

  // 1. Weekly: 5..9 days, >= 3 charges
  if (n >= 3 && med >= 5 && med <= 9) {
    const inBand = intervals.filter((d) => d >= 5 && d <= 9).length / intervals.length;
    if (inBand >= 0.65 && (isKnownSub || hasSubTextCue || priceConsistent)) {
      return { cadence: 'weekly', confidence: Math.min(0.98, 0.72 + inBand * 0.25), avgIntervalDays: roundMoney(med) };
    }
  }

  // 2. Monthly: 24..36 days
  const monthlyBandRatio = intervals.filter((d) => d >= 24 && d <= 36).length / intervals.length;
  if (med >= 24 && med <= 36 && monthlyBandRatio >= 0.6) {
    // Unknown merchants without explicit subscription keywords MUST exhibit repeating subscription-like price tiers
    if (!isKnownSub && !hasSubTextCue && !priceConsistent) {
      return null;
    }
    const conf = Math.min(0.99, 0.7 + monthlyBandRatio * 0.2 + Math.min(n, 6) * 0.015);
    return { cadence: 'monthly', confidence: roundMoney(conf), avgIntervalDays: roundMoney(med) };
  }

  // 3. Quarterly: 80..102 days, >= 2 charges
  const qtrBandRatio = intervals.filter((d) => d >= 80 && d <= 102).length / intervals.length;
  if (n >= 2 && med >= 80 && med <= 102 && qtrBandRatio >= 0.65) {
    if (!isKnownSub && !hasSubTextCue && !priceConsistent) return null;
    return {
      cadence: 'quarterly',
      confidence: roundMoney(Math.min(0.96, 0.74 + qtrBandRatio * 0.2)),
      avgIntervalDays: roundMoney(med),
    };
  }

  // 4. Annual: 345..385 days, >= 2 charges
  const annBandRatio = intervals.filter((d) => d >= 345 && d <= 385).length / intervals.length;
  if (n >= 2 && med >= 345 && med <= 385 && annBandRatio >= 0.65) {
    return {
      cadence: 'annual',
      confidence: 0.95,
      avgIntervalDays: roundMoney(med),
    };
  }

  // 5. Micro-Deduction / 免密代扣 Cluster (irregular or semi-regular small silent charges)
  if (config.includeMicroClusters && n >= config.microMinCount && distinctMonths >= 2) {
    const maxAmt = Math.max(...amounts);
    if (maxAmt <= config.microMaxAmountBase && (isKnownSub || hasSubTextCue)) {
      return {
        cadence: 'micro_cluster',
        confidence: 0.82,
        avgIntervalDays: roundMoney(avg),
      };
    }
  }

  return null;
}

function detectStreamTraps(
  sorted: NormalizedTx[],
  config: DetectionConfig
): { trialTrap?: TrapFlag; priceHikeTrap?: TrapFlag; hikeMonths: string[] } {
  let trialTrap: TrapFlag | undefined;
  let priceHikeTrap: TrapFlag | undefined;
  const hikeMonths: string[] = [];

  if (sorted.length < 2) {
    return { hikeMonths };
  }

  // 1. Trial-to-Paid Trap (e.g. ¥1 → ¥28 or $0.99 → $39.99)
  const first = sorted[0];
  const afterFirst = sorted.slice(1, Math.min(sorted.length, 4));
  const postTrialBaselineBase = median(afterFirst.map((t) => t.amountInBase));
  const second = sorted[1];

  // Intro price threshold: small intro relative to base currency (<= 15 CNY equivalent)
  const introMaxBase = config.baseCurrency === 'CNY' ? 15 : config.baseCurrency === 'JPY' ? 300 : config.baseCurrency === 'HKD' ? 16 : 5;

  if (
    first.amountInBase > 0 &&
    first.amountInBase <= introMaxBase &&
    postTrialBaselineBase / first.amountInBase >= config.trialRatioMin &&
    second.amountInBase >= postTrialBaselineBase * 0.85
  ) {
    const ratio = roundMoney(second.amountInBase / first.amountInBase);
    const deltaBase = roundMoney(second.amountInBase - first.amountInBase);
    const deltaPct = roundMoney(((second.amountInBase - first.amountInBase) / first.amountInBase) * 100);
    const detail: PriceChangeDetail = {
      fromAmount: first.amount,
      toAmount: second.amount,
      fromAmountBase: first.amountInBase,
      toAmountBase: second.amountInBase,
      deltaAmountBase: deltaBase,
      deltaPct,
      fromDate: first.date,
      effectiveDate: second.date,
      currency: second.currency,
    };

    const fromStr = formatMoney(first.amount, first.currency);
    const toStr = formatMoney(second.amount, second.currency);
    trialTrap = {
      type: 'trial_to_paid',
      severity: 'critical',
      summaryEn: `Trial-to-Paid Trap: ${fromStr} → ${toStr} (${ratio}× jump on ${second.date})`,
      summaryZh: `首月低价陷阱：${fromStr} → ${toStr}（次期暴涨 ${ratio} 倍）`,
      priceChange: detail,
    };
    hikeMonths.push(monthKey(second.date));
  }

  // 2. Stealth Price Hike (mid-year silent increase >= priceHikeMinPct that persists to latest charge)
  const scanStart = trialTrap ? 1 : 0;
  const postTrialTxs = sorted.slice(scanStart);

  if (postTrialTxs.length >= 2) {
    const latest = postTrialTxs[postTrialTxs.length - 1];

    // Find the step point where the regular price stepped up and stayed >= new level
    let bestStep: { prev: NormalizedTx; next: NormalizedTx; deltaPct: number } | null = null;
    for (let i = 1; i < postTrialTxs.length; i++) {
      const prev = postTrialTxs[i - 1];
      const curr = postTrialTxs[i];
      if (prev.amountInBase <= 0) continue;

      const deltaPct = ((curr.amountInBase - prev.amountInBase) / prev.amountInBase) * 100;
      if (deltaPct >= config.priceHikeMinPct) {
        // Ensure price stayed elevated (latest is still >= 95% of stepped-up charge)
        if (latest.amountInBase >= curr.amountInBase * 0.95) {
          if (!bestStep || deltaPct > bestStep.deltaPct) {
            bestStep = { prev, next: curr, deltaPct };
          }
        }
      }
    }

    if (bestStep) {
      const pct = roundMoney(bestStep.deltaPct);
      const deltaBase = roundMoney(bestStep.next.amountInBase - bestStep.prev.amountInBase);
      const detail: PriceChangeDetail = {
        fromAmount: bestStep.prev.amount,
        toAmount: bestStep.next.amount,
        fromAmountBase: bestStep.prev.amountInBase,
        toAmountBase: bestStep.next.amountInBase,
        deltaAmountBase: deltaBase,
        deltaPct: pct,
        fromDate: bestStep.prev.date,
        effectiveDate: bestStep.next.date,
        currency: bestStep.next.currency,
      };
      const fromStr = formatMoney(bestStep.prev.amount, bestStep.prev.currency);
      const toStr = formatMoney(bestStep.next.amount, bestStep.next.currency);
      priceHikeTrap = {
        type: 'stealth_price_hike',
        severity: pct >= 25 ? 'critical' : 'high',
        summaryEn: `Stealth Price Hike: ${fromStr} → ${toStr} (+${pct.toFixed(1)}% since ${bestStep.next.date.slice(0, 7)})`,
        summaryZh: `悄然涨价刺客：${fromStr} → ${toStr}（${bestStep.next.date.slice(0, 7)} 起悄悄涨价 +${pct.toFixed(1)}%）`,
        priceChange: detail,
      };
      hikeMonths.push(monthKey(bestStep.next.date));
    }
  }

  return { trialTrap, priceHikeTrap, hikeMonths };
}

export interface DetectionOutput {
  assassins: SubscriptionAssassin[];
  annualizedDrainBase: number;
  monthlyDrainBase: number;
  totalTrapAnnualDrainBase: number;
  trapCounts: {
    trial_to_paid: number;
    stealth_price_hike: number;
    cross_platform_duplicate: number;
    micro_deduction_cluster: number;
  };
  biggestPriceHike?: {
    assassinId: string;
    merchantNameEn: string;
    merchantNameZh: string;
    detail: PriceChangeDetail;
  };
  monthlyTimeline: MonthlyTimelinePoint[];
  categoryBreakdown: CategoryBreakdownItem[];
  upcomingRenewals: UpcomingRenewal[];
}

export function detectSubscriptions(
  allTransactions: NormalizedTx[],
  config: DetectionConfig,
  allMonths: string[]
): DetectionOutput {
  const ignoredSet = new Set(config.ignoredMerchantIds);
  const activeExpenses = allTransactions.filter(
    (t) => !t.excludedReason && t.direction === 'expense' && !ignoredSet.has(t.merchantId)
  );

  // Group active expenses by canonical merchantId
  const byMerchant = new Map<string, NormalizedTx[]>();
  for (const tx of activeExpenses) {
    const arr = byMerchant.get(tx.merchantId) ?? [];
    arr.push(tx);
    byMerchant.set(tx.merchantId, arr);
  }

  const assassins: SubscriptionAssassin[] = [];

  for (const [merchantId, txs] of byMerchant.entries()) {
    if (isMerchantIgnoredByCustomRules(merchantId, txs, config.customRules)) {
      continue;
    }

    const pinnedRule = findPinnedCadenceRule(merchantId, txs, config.customRules);
    const isKnownSub = KNOWN_MERCHANT_IDS.has(merchantId);
    const hasSubTextCue = txs.some((t) => hasSubscriptionCue(`${t.merchantRaw} ${t.description}`));

    // Split into per-platform / per-channel streams so cross-platform duplicates don't corrupt interval math
    const streamsByChannel = new Map<string, NormalizedTx[]>();
    for (const tx of txs) {
      const channelKey = tx.platform;
      const arr = streamsByChannel.get(channelKey) ?? [];
      arr.push(tx);
      streamsByChannel.set(channelKey, arr);
    }

    const validStreams: StreamAnalysis[] = [];
    for (const [channelKey, streamTxs] of streamsByChannel.entries()) {
      const sorted = [...streamTxs].sort((a, b) => a.timestamp - b.timestamp);
      const detected = detectStreamCadence(sorted, isKnownSub, hasSubTextCue, config);
      const cadenceInfo = pinnedRule
        ? {
            cadence: pinnedRule.cadence as Cadence,
            confidence: 1,
            avgIntervalDays: forcedCadenceDefaultDays(pinnedRule.cadence),
          }
        : detected;
      if (!cadenceInfo) continue;

      const latest = sorted[sorted.length - 1];
      const annualizedBase = roundMoney(
        latest.amountInBase * cadenceMultiplier(cadenceInfo.cadence, cadenceInfo.avgIntervalDays)
      );
      const trapRes = detectStreamTraps(sorted, config);

      validStreams.push({
        channelKey,
        platform: sorted[0].platform,
        txs: sorted,
        cadence: cadenceInfo.cadence,
        confidence: cadenceInfo.confidence,
        avgIntervalDays: cadenceInfo.avgIntervalDays,
        annualizedBase,
        trialTrap: trapRes.trialTrap,
        priceHikeTrap: trapRes.priceHikeTrap,
        hikeMonths: trapRes.hikeMonths,
      });
    }

    // If no individual platform stream qualified, check combined stream (e.g., user switched payment card mid-year from Chase to Apple Card!)
    if (validStreams.length === 0 && streamsByChannel.size >= 2) {
      const sortedAll = [...txs].sort((a, b) => a.timestamp - b.timestamp);
      const combinedCadence = detectStreamCadence(sortedAll, isKnownSub, hasSubTextCue, config);
      if (combinedCadence) {
        const latest = sortedAll[sortedAll.length - 1];
        const annualizedBase = roundMoney(
          latest.amountInBase * cadenceMultiplier(combinedCadence.cadence, combinedCadence.avgIntervalDays)
        );
        const trapRes = detectStreamTraps(sortedAll, config);
        validStreams.push({
          channelKey: 'combined',
          platform: latest.platform,
          txs: sortedAll,
          cadence: combinedCadence.cadence,
          confidence: combinedCadence.confidence,
          avgIntervalDays: combinedCadence.avgIntervalDays,
          annualizedBase,
          trialTrap: trapRes.trialTrap,
          priceHikeTrap: trapRes.priceHikeTrap,
          hikeMonths: trapRes.hikeMonths,
        });
      }
    }

    if (validStreams.length === 0) continue;

    // Combine streams for this merchant
    const combinedTxs = validStreams
      .flatMap((s) => s.txs)
      .sort((a, b) => a.timestamp - b.timestamp);

    const primaryStream = [...validStreams].sort((a, b) => b.txs.length - a.txs.length || b.annualizedBase - a.annualizedBase)[0];
    const platforms = Array.from(new Set(combinedTxs.map((t) => t.platform)));
    const paymentMethods = Array.from(new Set(combinedTxs.map((t) => t.paymentMethod).filter(Boolean)));

    const traps: TrapFlag[] = [];
    const hikeMonthsSet = new Set<string>();

    // Collect trial & stealth hike traps (dedup if multiple streams share)
    for (const s of validStreams) {
      if (s.trialTrap && !traps.some((t) => t.type === 'trial_to_paid')) {
        traps.push(s.trialTrap);
      }
      if (s.priceHikeTrap && !traps.some((t) => t.type === 'stealth_price_hike')) {
        traps.push(s.priceHikeTrap);
      }
      for (const m of s.hikeMonths) hikeMonthsSet.add(m);
    }

    // Detect Cross-Platform Duplicate Billing: >= 2 valid streams on different platforms overlapping in >= 2 months!
    if (validStreams.length >= 2) {
      const monthSets = validStreams.map((s) => new Set(s.txs.map((t) => monthKey(t.date))));
      const overlapMonths = [...monthSets[0]].filter((m) => monthSets.slice(1).some((set) => set.has(m)));

      if (overlapMonths.length >= 2) {
        const sortedByDrain = [...validStreams].sort((a, b) => b.annualizedBase - a.annualizedBase);
        const wasteBase = roundMoney(sortedByDrain.slice(1).reduce((acc, s) => acc + s.annualizedBase, 0));
        const dupPlatforms = validStreams.map((s) => s.platform);
        traps.push({
          type: 'cross_platform_duplicate',
          severity: 'critical',
          summaryEn: `Duplicate Billing across ${dupPlatforms.map(platformNameEn).join(' + ')} (${overlapMonths.length} overlapping months, wasting ${formatMoney(wasteBase, config.baseCurrency)}/yr)`,
          summaryZh: `跨平台重复扣费：${dupPlatforms.map(platformNameZh).join(' + ')} 同时扣款 ${overlapMonths.length} 个月（每年白扔 ${formatMoney(wasteBase, config.baseCurrency)}）`,
          duplicatePlatforms: dupPlatforms,
          duplicateAnnualWasteBase: wasteBase,
        });
      }
    }

    // Detect Micro-Deduction Cluster trap (small silent recurring debits)
    const latestTx = combinedTxs[combinedTxs.length - 1];
    const firstTx = combinedTxs[0];
    const isMicroTrap =
      config.includeMicroClusters &&
      (primaryStream.cadence === 'micro_cluster' ||
        (latestTx.amountInBase <= config.microMaxAmountBase &&
          combinedTxs.length >= config.microMinCount &&
          traps.length === 0 &&
          (hasSubTextCue || isKnownSub)));

    if (isMicroTrap) {
      const totalMicroBase = roundMoney(combinedTxs.reduce((acc, t) => acc + t.amountInBase, 0));
      traps.push({
        type: 'micro_deduction_cluster',
        severity: 'medium',
        summaryEn: `Silent Micro-Debit Cluster: ${combinedTxs.length} small charges totaling ${formatMoney(totalMicroBase, config.baseCurrency)}`,
        summaryZh: `免密小额暗扣群：累计静默扣款 ${combinedTxs.length} 次，共 ${formatMoney(totalMicroBase, config.baseCurrency)}`,
      });
    }

    const totalSpentBase = roundMoney(combinedTxs.reduce((acc, t) => acc + t.amountInBase, 0));
    const annualizedDrainBase = roundMoney(validStreams.reduce((acc, s) => acc + s.annualizedBase, 0));

    // Monthly buckets for heatmap
    const monthlyBuckets: Record<string, number> = {};
    for (const tx of combinedTxs) {
      const mk = monthKey(tx.date);
      monthlyBuckets[mk] = roundMoney((monthlyBuckets[mk] ?? 0) + tx.amountInBase);
    }

    // Risk score (0..100)
    let riskScore = 24;
    for (const trap of traps) {
      if (trap.type === 'trial_to_paid') riskScore += 36;
      else if (trap.type === 'cross_platform_duplicate') riskScore += 38;
      else if (trap.type === 'stealth_price_hike') riskScore += 30;
      else if (trap.type === 'micro_deduction_cluster') riskScore += 18;
    }
    if (annualizedDrainBase >= (config.baseCurrency === 'CNY' ? 300 : 120)) riskScore += 12;
    if (combinedTxs.length >= 8) riskScore += 6;
    riskScore = Math.min(99, riskScore);

    const nextExpectedDate = projectedBillingDate(latestTx.date, primaryStream.cadence, primaryStream.avgIntervalDays);

    const amountsBase = combinedTxs.map((t) => t.amountInBase);

    assassins.push({
      id: `sub_${merchantId}_${primaryStream.cadence}`,
      merchantId,
      merchantNameEn: firstTx.merchantNameEn,
      merchantNameZh: firstTx.merchantNameZh,
      category: firstTx.merchantCategory,
      cadence: primaryStream.cadence,
      cadenceConfidence: primaryStream.confidence,
      avgIntervalDays: primaryStream.avgIntervalDays,
      latestAmount: latestTx.amount,
      latestCurrency: latestTx.currency,
      latestAmountBase: latestTx.amountInBase,
      firstAmountBase: firstTx.amountInBase,
      minAmountBase: Math.min(...amountsBase),
      maxAmountBase: Math.max(...amountsBase),
      annualizedDrainBase,
      totalSpentBase,
      chargeCount: combinedTxs.length,
      firstSeen: firstTx.date,
      lastSeen: latestTx.date,
      nextExpectedDate,
      platforms,
      paymentMethods,
      traps,
      riskScore,
      cancelGuide: getCancelGuide(merchantId, platforms),
      transactions: combinedTxs,
      monthlyBuckets,
      priceHikeMonths: Array.from(hikeMonthsSet),
      isPinnedCadence: Boolean(pinnedRule),
    });
  }

  // Sort assassins: trapped first, then highest annualized drain
  assassins.sort((a, b) => {
    const aHasHighTrap = a.traps.some((t) => t.severity === 'critical' || t.severity === 'high') ? 1 : 0;
    const bHasHighTrap = b.traps.some((t) => t.severity === 'critical' || t.severity === 'high') ? 1 : 0;
    if (bHasHighTrap !== aHasHighTrap) return bHasHighTrap - aHasHighTrap;
    return b.annualizedDrainBase - a.annualizedDrainBase;
  });

  const annualizedDrainBase = roundMoney(assassins.reduce((acc, a) => acc + a.annualizedDrainBase, 0));
  const monthlyDrainBase = roundMoney(annualizedDrainBase / 12);
  const totalTrapAnnualDrainBase = roundMoney(
    assassins.filter((a) => a.traps.length > 0).reduce((acc, a) => acc + a.annualizedDrainBase, 0)
  );

  const trapCounts = {
    trial_to_paid: 0,
    stealth_price_hike: 0,
    cross_platform_duplicate: 0,
    micro_deduction_cluster: 0,
  };

  let biggestPriceHike: DetectionOutput['biggestPriceHike'];

  for (const a of assassins) {
    for (const trap of a.traps) {
      trapCounts[trap.type]++;
      if (trap.type === 'stealth_price_hike' && trap.priceChange) {
        if (!biggestPriceHike || trap.priceChange.deltaPct > biggestPriceHike.detail.deltaPct) {
          biggestPriceHike = {
            assassinId: a.id,
            merchantNameEn: a.merchantNameEn,
            merchantNameZh: a.merchantNameZh,
            detail: trap.priceChange,
          };
        }
      }
    }
  }

  // Build monthly timeline
  const assassinTxIds = new Set<string>();
  const trapTxIds = new Set<string>();
  for (const a of assassins) {
    const isTrapped = a.traps.length > 0;
    for (const tx of a.transactions) {
      assassinTxIds.add(tx.id);
      if (isTrapped) trapTxIds.add(tx.id);
    }
  }

  const timelineMap = new Map<string, MonthlyTimelinePoint>();
  for (const m of allMonths) {
    timelineMap.set(m, {
      month: m,
      totalExpenseBase: 0,
      subscriptionSpendBase: 0,
      trapSpendBase: 0,
      chargeCount: 0,
    });
  }

  for (const tx of activeExpenses) {
    const m = monthKey(tx.date);
    let bucket = timelineMap.get(m);
    if (!bucket) {
      bucket = {
        month: m,
        totalExpenseBase: 0,
        subscriptionSpendBase: 0,
        trapSpendBase: 0,
        chargeCount: 0,
      };
      timelineMap.set(m, bucket);
    }
    bucket.totalExpenseBase = roundMoney(bucket.totalExpenseBase + tx.amountInBase);
    if (assassinTxIds.has(tx.id)) {
      bucket.subscriptionSpendBase = roundMoney(bucket.subscriptionSpendBase + tx.amountInBase);
      bucket.chargeCount++;
    }
    if (trapTxIds.has(tx.id)) {
      bucket.trapSpendBase = roundMoney(bucket.trapSpendBase + tx.amountInBase);
    }
  }

  const monthlyTimeline = Array.from(timelineMap.values()).sort((a, b) => a.month.localeCompare(b.month));

  // Category breakdown (single source of truth shared with UI chart)
  const categoryBreakdown = computeCategoryBreakdown(assassins);

  // Upcoming renewals anchored relative to latest statement date (deterministic!)
  const anchor = allTransactions.reduce((date, tx) => tx.date > date ? tx.date : date, '');
  const latestStatementMs = Date.parse(anchor + 'T12:00:00Z');
  const upcomingRenewals: UpcomingRenewal[] = assassins
    .map((a) => {
      const nextDate = projectedBillingDate(a.lastSeen, a.cadence, a.avgIntervalDays, anchor);
      const nextMs = Date.parse(nextDate + 'T12:00:00Z');
      const daysUntil = Math.max(0, Math.round((nextMs - latestStatementMs) / DAY_MS));
      return {
        assassinId: a.id,
        merchantNameEn: a.merchantNameEn,
        merchantNameZh: a.merchantNameZh,
        expectedDate: nextDate,
        daysUntil,
        expectedAmountBase: a.latestAmountBase,
        latestAmount: a.latestAmount,
        latestCurrency: a.latestCurrency,
        cadence: a.cadence,
        hasTrap: a.traps.length > 0,
        platforms: a.platforms,
      };
    })
    .sort((a, b) => a.daysUntil - b.daysUntil || b.expectedAmountBase - a.expectedAmountBase);

  return {
    assassins,
    annualizedDrainBase,
    monthlyDrainBase,
    totalTrapAnnualDrainBase,
    trapCounts,
    biggestPriceHike,
    monthlyTimeline,
    categoryBreakdown,
    upcomingRenewals,
  };
}

export function computeCategoryBreakdown(
  assassins: SubscriptionAssassin[],
  killedIds?: Set<string>
): CategoryBreakdownItem[] {
  const totalDrain = roundMoney(assassins.reduce((acc, a) => acc + a.annualizedDrainBase, 0));
  const catMap = new Map<
    MerchantCategory,
    { drain: number; count: number; trapped: number; killed: number; saved: number }
  >();

  for (const a of assassins) {
    const prev = catMap.get(a.category) ?? { drain: 0, count: 0, trapped: 0, killed: 0, saved: 0 };
    prev.drain = roundMoney(prev.drain + a.annualizedDrainBase);
    prev.count++;
    if (a.traps.length > 0) prev.trapped++;
    if (killedIds?.has(a.id)) {
      prev.killed++;
      prev.saved = roundMoney(prev.saved + a.annualizedDrainBase);
    }
    catMap.set(a.category, prev);
  }

  return Array.from(catMap.entries())
    .map(([category, v]) => ({
      category,
      annualizedDrainBase: v.drain,
      monthlyDrainBase: roundMoney(v.drain / 12),
      assassinCount: v.count,
      trappedCount: v.trapped,
      killedCount: v.killed,
      killedAnnualSavingsBase: v.saved,
      activeAnnualDrainBase: roundMoney(Math.max(0, v.drain - v.saved)),
      sharePct: totalDrain > 0 ? roundMoney((v.drain / totalDrain) * 100) : 0,
    }))
    .sort((a, b) => b.annualizedDrainBase - a.annualizedDrainBase);
}

export function platformNameEn(p: Platform): string {
  switch (p) {
    case 'wechat':
      return 'WeChat Pay';
    case 'alipay':
      return 'Alipay';
    case 'chase':
      return 'Chase';
    case 'amex':
      return 'Amex';
    case 'apple_card':
      return 'Apple Card';
    case 'revolut':
      return 'Revolut';
    case 'wise':
      return 'Wise';
    case 'monzo':
      return 'Monzo';
    case 'cmb': return 'CMB';
    case 'icbc': return 'ICBC';
    case 'paypal': return 'PayPal';
    default:
      return 'Custom CSV';
  }
}

export function platformNameZh(p: Platform): string {
  switch (p) {
    case 'wechat':
      return '微信支付';
    case 'alipay':
      return '支付宝';
    case 'chase':
      return 'Chase 信用卡';
    case 'amex':
      return 'Amex 运通';
    case 'apple_card':
      return 'Apple Card';
    case 'revolut':
      return 'Revolut';
    case 'wise':
      return 'Wise';
    case 'monzo':
      return 'Monzo';
    case 'cmb': return '招商银行';
    case 'icbc': return '工商银行';
    case 'paypal': return 'PayPal';
    default:
      return '自定义账单';
  }
}
