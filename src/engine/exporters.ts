import { platformNameEn, platformNameZh } from './detector';
import { formatMoney } from './fx';
import type { AuditReport, UiLang } from './types';

function csvEscape(value: string | number): string {
  const s = String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportAuditJson(report: AuditReport, killedIds: Set<string> = new Set()): string {
  const payload = {
    tool: 'SubHunter',
    version: '0.1.0',
    generatedAt: report.generatedAt,
    baseCurrency: report.baseCurrency,
    dateRange: report.dateRange,
    summary: {
      totalRawRows: report.totalRawRows,
      activeExpensesCount: report.activeExpensesCount,
      totalNetSpendBase: report.totalNetSpendBase,
      assassinsFound: report.assassins.length,
      annualizedDrainBase: report.annualizedDrainBase,
      monthlyDrainBase: report.monthlyDrainBase,
      killedCount: report.assassins.filter((a) => killedIds.has(a.id)).length,
      savedAnnualBase: report.assassins
        .filter((a) => killedIds.has(a.id))
        .reduce((acc, a) => acc + a.annualizedDrainBase, 0),
      trapCounts: report.trapCounts,
      dedupExcludedCount: report.dedupRecords.length,
      dedupExcludedAmountBase: report.totalExcludedAmountBase,
    },
    assassins: report.assassins.map((a) => ({
      id: a.id,
      merchantId: a.merchantId,
      merchantNameEn: a.merchantNameEn,
      merchantNameZh: a.merchantNameZh,
      category: a.category,
      cadence: a.cadence,
      latestAmount: a.latestAmount,
      latestCurrency: a.latestCurrency,
      latestAmountBase: a.latestAmountBase,
      annualizedDrainBase: a.annualizedDrainBase,
      totalSpentBase: a.totalSpentBase,
      chargeCount: a.chargeCount,
      firstSeen: a.firstSeen,
      lastSeen: a.lastSeen,
      nextExpectedDate: a.nextExpectedDate,
      platforms: a.platforms,
      riskScore: a.riskScore,
      killed: killedIds.has(a.id),
      traps: a.traps,
      cancelUrl: a.cancelGuide.cancelUrl,
    })),
    dedupRecords: report.dedupRecords.map((d) => ({
      kind: d.kind,
      reasonEn: d.reasonEn,
      reasonZh: d.reasonZh,
      date: d.primaryTx.date,
      merchant: d.primaryTx.merchantRaw,
      amountBase: d.excludedAmountBase,
      platform: d.primaryTx.platform,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function exportAssassinsCsv(
  report: AuditReport,
  lang: UiLang = 'zh',
  killedIds: Set<string> = new Set()
): string {
  const headers =
    lang === 'zh'
      ? [
          '商户名称',
          '分类',
          '扣费周期',
          '最近单次金额',
          `年化暗扣(${report.baseCurrency})`,
          '扣费次数',
          '扣费渠道',
          '刺客陷阱',
          '下次预计续费',
          '已斩杀',
          '退订入口',
        ]
      : [
          'Merchant',
          'Category',
          'Cadence',
          'Latest Charge',
          `Annualized Drain (${report.baseCurrency})`,
          'Charges',
          'Platforms',
          'Traps Flagged',
          'Next Expected',
          'Killed',
          'Cancel Link',
        ];

  const rows = report.assassins.map((a) => [
    lang === 'zh' ? a.merchantNameZh : a.merchantNameEn,
    a.category,
    a.cadence,
    formatMoney(a.latestAmount, a.latestCurrency),
    a.annualizedDrainBase.toFixed(2),
    a.chargeCount,
    a.platforms.map((p) => (lang === 'zh' ? platformNameZh(p) : platformNameEn(p))).join(' + '),
    a.traps.map((t) => (lang === 'zh' ? t.summaryZh : t.summaryEn)).join(' | ') || '-',
    a.nextExpectedDate,
    killedIds.has(a.id) ? (lang === 'zh' ? '是' : 'YES') : lang === 'zh' ? '否' : 'NO',
    a.cancelGuide.cancelUrl ?? (lang === 'zh' ? a.cancelGuide.channelTitleZh : a.cancelGuide.channelTitleEn),
  ]);

  // UTF-8 BOM for clean Chinese display in Microsoft Excel
  return '\uFEFF' + [headers, ...rows].map((r) => r.map(csvEscape).join(',')).join('\n');
}

export function exportAuditMarkdown(
  report: AuditReport,
  lang: UiLang = 'zh',
  killedIds: Set<string> = new Set()
): string {
  const isZh = lang === 'zh';
  const cur = report.baseCurrency;
  const savedAnnual = report.assassins
    .filter((a) => killedIds.has(a.id))
    .reduce((acc, a) => acc + a.annualizedDrainBase, 0);

  const lines: string[] = [];
  lines.push(isZh ? `# SubHunter 刺客猎手 · 订阅审计报告` : `# SubHunter · Offline Subscription Audit Report`);
  lines.push('');
  lines.push(
    isZh
      ? `> 审计区间：**${report.dateRange.start} 至 ${report.dateRange.end}**（共 ${report.dateRange.monthsCovered} 个月） · 100% 本地离线运算，零云端上传`
      : `> Audit Period: **${report.dateRange.start} to ${report.dateRange.end}** (${report.dateRange.monthsCovered} months) · 100% Local Offline Audit`
  );
  lines.push('');
  lines.push(isZh ? `## 核心摘要` : `## Executive Summary`);
  lines.push('');
  lines.push(
    `- **${isZh ? '年化隐形暗扣总额' : 'Annualized Hidden Drain'}**: ${formatMoney(report.annualizedDrainBase, cur)} (${formatMoney(report.monthlyDrainBase, cur)}/${isZh ? '月' : 'mo'})`
  );
  lines.push(
    `- **${isZh ? '检出订阅刺客' : 'Subscription Assassins Found'}**: ${report.assassins.length} (${isZh ? '首月陷阱' : 'Trial Traps'}: ${report.trapCounts.trial_to_paid}, ${isZh ? '悄然涨价' : 'Stealth Hikes'}: ${report.trapCounts.stealth_price_hike}, ${isZh ? '跨端重复' : 'Duplicates'}: ${report.trapCounts.cross_platform_duplicate}, ${isZh ? '免密小额' : 'Micro Clusters'}: ${report.trapCounts.micro_deduction_cluster})`
  );
  lines.push(
    `- **${isZh ? '已斩杀年省金额' : 'Saved This Year (Killed)'}**: ${formatMoney(savedAnnual, cur)}`
  );
  lines.push(
    `- **${isZh ? '已自动剔除内部互转与退款' : 'Internal Transfers & Refunds Excluded'}**: ${report.dedupRecords.length} ${isZh ? '笔' : 'items'} (${formatMoney(report.totalExcludedAmountBase, cur)})`
  );
  lines.push('');
  lines.push(isZh ? `## 刺客明细清单` : `## Detected Subscription Assassins`);
  lines.push('');
  lines.push(
    isZh
      ? `| 状态 | 商户 | 周期 | 最新扣费 | 年化暗扣 | 渠道 | 警报与陷阱 |`
      : `| Status | Merchant | Cadence | Latest | Annual Drain | Channels | Traps Flagged |`
  );
  lines.push(`| --- | --- | --- | ---: | ---: | --- | --- |`);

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
  lines.push(isZh ? `## 退订行动指南` : `## Cancellation Playbooks`);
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

/**
 * Generates an RFC 5545 .ics calendar file reminding users 3 days before each active subscription renewal.
 */
export function exportRenewalsIcs(
  report: AuditReport,
  lang: UiLang = 'zh',
  killedIds: Set<string> = new Set()
): string {
  const isZh = lang === 'zh';
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SubHunter//Offline Subscription Renewal Radar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${isZh ? 'SubHunter 订阅续费提醒' : 'SubHunter Renewal Reminders'}`,
  ];

  for (const r of report.upcomingRenewals) {
    if (killedIds.has(r.assassinId)) continue;
    const dt = r.expectedDate.replace(/-/g, '');
    const name = isZh ? r.merchantNameZh : r.merchantNameEn;
    const amt = formatMoney(r.latestAmount, r.latestCurrency);
    const summary = isZh
      ? `[SubHunter] ${name} 预计自动续费 ${amt}`
      : `[SubHunter] ${name} expected renewal ${amt}`;
    const desc = isZh
      ? `预计扣费金额：${amt}（周期：${r.cadence}）。如不再使用请提前在支付渠道解约。`
      : `Expected charge: ${amt} (cadence: ${r.cadence}). Cancel via payment channel before renewal if unused.`;

    lines.push(
      'BEGIN:VEVENT',
      `UID:${r.assassinId}-${dt}@subhunter.local`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART;VALUE=DATE:${dt}`,
      `SUMMARY:${icsEscape(summary)}`,
      `DESCRIPTION:${icsEscape(desc)}`,
      'BEGIN:VALARM',
      'TRIGGER:-P3D',
      'ACTION:DISPLAY',
      `DESCRIPTION:${icsEscape(summary)}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

function icsEscape(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}
