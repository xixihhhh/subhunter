import { applyAliasRulesToTransactions } from './custom-rules';
import { deduplicateTransactions } from './dedup';
import { detectSubscriptions } from './detector';
import { DEFAULT_FX_RATES_TO_CNY, roundMoney } from './fx';
import { parseStatementFile } from './parsers';
import type {
  AuditReport,
  CurrencyCode,
  DetectionConfig,
  NormalizedTx,
  ParsedFileSummary,
  ParsedStatementResult,
  StatementFileInput,
} from './types';

export * from './types';
export * from './fx';
export * from './encoding';
export * from './csv';
export * from './xlsx-parser';
export * from './zip-decrypt';
export * from './privacy-audit';
export * from './merchants';
export * from './cancel-guides';
export * from './parsers';
export * from './dedup';
export * from './detector';
export * from './custom-rules';
export * from './currency-export';
export * from './exporters';
export * from './samples';
export * from './webview';
export * from './clipboard-paste';

export function createDefaultConfig(baseCurrency: CurrencyCode = 'CNY'): DetectionConfig {
  const microMaxByBase: Record<CurrencyCode, number> = {
    CNY: 15,
    USD: 5,
    EUR: 5,
    GBP: 4,
    JPY: 600,
    HKD: 16,
  };

  return {
    baseCurrency,
    fxRates: { ...DEFAULT_FX_RATES_TO_CNY },
    priceHikeMinPct: 10,
    trialRatioMin: 3.0,
    refundWindowDays: 14,
    includeMicroClusters: true,
    microMaxAmountBase: microMaxByBase[baseCurrency] ?? 15,
    microMinCount: 3,
    ignoredMerchantIds: [],
  };
}

function enumerateMonths(startIso: string, endIso: string): string[] {
  if (!startIso || !endIso) return [];
  const [sy, sm] = startIso.split('-').map(Number);
  const [ey, em] = endIso.split('-').map(Number);
  if (!sy || !sm || !ey || !em) return [];

  const out: string[] = [];
  let y = sy;
  let m = sm;
  let guard = 0;
  while ((y < ey || (y === ey && m <= em)) && guard < 120) {
    out.push(`${y}-${m < 10 ? `0${m}` : m}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
    guard++;
  }
  return out;
}

export interface FullAnalysisOutput {
  report: AuditReport;
  parsedFiles: ParsedStatementResult[];
}

export function analyzeStatements(
  files: StatementFileInput[],
  partialConfig?: Partial<DetectionConfig>
): FullAnalysisOutput {
  const baseCurrency = partialConfig?.baseCurrency ?? 'CNY';
  const defaultCfg = createDefaultConfig(baseCurrency);
  const config: DetectionConfig = {
    ...defaultCfg,
    ...partialConfig,
    fxRates: {
      ...defaultCfg.fxRates,
      ...(partialConfig?.fxRates ?? {}),
    },
    ignoredMerchantIds: partialConfig?.ignoredMerchantIds ?? [],
  };

  const parsedFiles = files.map((file) => parseStatementFile(file, config.baseCurrency, config.fxRates));
  const rawTransactions: NormalizedTx[] = parsedFiles.flatMap((p) => p.transactions);

  const deduped = deduplicateTransactions(rawTransactions, config.refundWindowDays);
  const allTransactions = applyAliasRulesToTransactions(deduped.transactions, config.customRules);

  const activeExpenses = allTransactions.filter((t) => !t.excludedReason && t.direction === 'expense');
  const totalNetSpendBase = roundMoney(activeExpenses.reduce((acc, t) => acc + t.amountInBase, 0));

  const dates = allTransactions.map((t) => t.date).sort();
  const start = dates[0] ?? new Date().toISOString().slice(0, 10);
  const end = dates[dates.length - 1] ?? start;
  const months = enumerateMonths(start, end);

  const detection = detectSubscriptions(allTransactions, config, months);

  const filesProcessed: ParsedFileSummary[] = parsedFiles.map((pf) => {
    const fileTxs = allTransactions.filter((t) => t.sourceFile === pf.fileName);
    const expenseCount = fileTxs.filter((t) => !t.excludedReason && t.direction === 'expense').length;
    const excludedCount = fileTxs.filter((t) => Boolean(t.excludedReason)).length;
    return {
      fileId: pf.fileId,
      fileName: pf.fileName,
      platform: pf.platform,
      encoding: pf.encoding,
      rowsParsed: pf.rowsParsed,
      expenseCount,
      excludedCount,
      needsManualMapping: pf.needsManualMapping,
      warnings: pf.warnings,
    };
  });

  const report: AuditReport = {
    generatedAt: new Date().toISOString(),
    baseCurrency: config.baseCurrency,
    dateRange: {
      start,
      end,
      monthsCovered: Math.max(1, months.length),
      months,
    },
    filesProcessed,
    totalRawRows: rawTransactions.length,
    allTransactions,
    activeExpensesCount: activeExpenses.length,
    totalNetSpendBase,
    assassins: detection.assassins,
    annualizedDrainBase: detection.annualizedDrainBase,
    monthlyDrainBase: detection.monthlyDrainBase,
    totalTrapAnnualDrainBase: detection.totalTrapAnnualDrainBase,
    trapCounts: detection.trapCounts,
    biggestPriceHike: detection.biggestPriceHike,
    dedupRecords: deduped.dedupRecords,
    totalExcludedAmountBase: deduped.totalExcludedAmountBase,
    monthlyTimeline: detection.monthlyTimeline,
    categoryBreakdown: detection.categoryBreakdown,
    upcomingRenewals: detection.upcomingRenewals,
  };

  return { report, parsedFiles };
}
