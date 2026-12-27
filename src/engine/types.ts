import type { CustomRulesBundle } from './custom-rules';

export type Platform =
  | 'wechat'
  | 'alipay'
  | 'chase'
  | 'amex'
  | 'apple_card'
  | 'revolut'
  | 'wise'
  | 'monzo'
  | 'cmb'
  | 'icbc'
  | 'paypal'
  | 'custom';

export type CurrencyCode = 'CNY' | 'USD' | 'EUR' | 'GBP' | 'JPY' | 'HKD';

export type TxDirection = 'expense' | 'income' | 'neutral';

export type MerchantCategory =
  | 'streaming'
  | 'cloud'
  | 'productivity'
  | 'ai_dev'
  | 'music_audio'
  | 'membership_shopping'
  | 'news_reading'
  | 'fitness_life'
  | 'telecom_utility'
  | 'finance_security'
  | 'other';

export type ExcludedReason =
  | 'internal_transfer'
  | 'credit_card_repayment'
  | 'wallet_topup'
  | 'refund_matched'
  | 'refund_credit'
  | 'closed_or_cancelled'
  | 'non_expense'
  | 'manual_ignored';

export interface NormalizedTx {
  id: string;
  date: string; // YYYY-MM-DD
  timestamp: number; // UTC ms at midnight or exact parsed timestamp
  rawDate: string;
  merchantRaw: string;
  merchantCanonical: string;
  merchantId: string;
  merchantNameEn: string;
  merchantNameZh: string;
  merchantCategory: MerchantCategory;
  description: string;
  amount: number; // Always positive magnitude
  currency: CurrencyCode;
  amountInBase: number;
  direction: TxDirection;
  platform: Platform;
  accountHint: string;
  sourceFile: string;
  rawRowIndex: number;
  paymentMethod: string;
  status: string;
  orderId?: string;
  refundReference?: string;
  excludedReason?: ExcludedReason;
  linkedTxId?: string;
}

export type Cadence = 'weekly' | 'monthly' | 'quarterly' | 'annual' | 'micro_cluster';

export type TrapType =
  | 'trial_to_paid'
  | 'stealth_price_hike'
  | 'cross_platform_duplicate'
  | 'micro_deduction_cluster';

export type TrapSeverity = 'critical' | 'high' | 'medium';

export interface PriceChangeDetail {
  fromAmount: number;
  toAmount: number;
  fromAmountBase: number;
  toAmountBase: number;
  deltaAmountBase: number;
  deltaPct: number;
  fromDate: string;
  effectiveDate: string;
  currency: CurrencyCode;
}

export interface TrapFlag {
  type: TrapType;
  severity: TrapSeverity;
  summaryEn: string;
  summaryZh: string;
  priceChange?: PriceChangeDetail;
  duplicatePlatforms?: Platform[];
  duplicateAnnualWasteBase?: number;
}

export interface CancelGuide {
  merchantId: string;
  channelTitleEn: string;
  channelTitleZh: string;
  stepsEn: string[];
  stepsZh: string[];
  cancelUrl?: string;
  difficulty: 'easy' | 'medium' | 'hard';
  tipEn?: string;
  tipZh?: string;
}

export interface SubscriptionAssassin {
  id: string;
  merchantId: string;
  merchantNameEn: string;
  merchantNameZh: string;
  category: MerchantCategory;
  cadence: Cadence;
  cadenceConfidence: number; // 0..1
  avgIntervalDays: number;
  latestAmount: number;
  latestCurrency: CurrencyCode;
  latestAmountBase: number;
  firstAmountBase: number;
  minAmountBase: number;
  maxAmountBase: number;
  annualizedDrainBase: number;
  totalSpentBase: number;
  chargeCount: number;
  firstSeen: string;
  lastSeen: string;
  nextExpectedDate: string;
  platforms: Platform[];
  paymentMethods: string[];
  traps: TrapFlag[];
  riskScore: number; // 0..100
  cancelGuide: CancelGuide;
  transactions: NormalizedTx[];
  monthlyBuckets: Record<string, number>; // YYYY-MM -> total in baseCurrency
  priceHikeMonths: string[]; // YYYY-MM where a hike or trial jump occurred
  isPinnedCadence?: boolean;
}

export interface DedupRecord {
  id: string;
  kind: 'internal_transfer' | 'credit_card_repayment' | 'wallet_topup' | 'refund_pair' | 'closed_or_cancelled';
  reasonEn: string;
  reasonZh: string;
  primaryTx: NormalizedTx;
  matchedTx?: NormalizedTx;
  excludedAmountBase: number;
}

export interface CustomColumnMapping {
  dateCol: number;
  merchantCol: number;
  descriptionCol?: number;
  amountCol: number;
  currencyCol?: number;
  directionCol?: number;
  statusCol?: number;
  paymentMethodCol?: number;
  defaultCurrency?: CurrencyCode;
  negativeIsExpense?: boolean;
  headerRowIndex?: number;
}

export interface StatementFileInput {
  id: string;
  name: string;
  content: Uint8Array | string;
  customMapping?: CustomColumnMapping;
  platformOverride?: Platform;
}

export interface ParsedStatementResult {
  fileId: string;
  fileName: string;
  platform: Platform;
  encoding: string;
  rowsParsed: number;
  transactions: NormalizedTx[];
  headers: string[];
  headerRowIndex: number;
  previewRows: string[][];
  detectedMapping?: CustomColumnMapping;
  needsManualMapping: boolean;
  warnings: string[];
}

export interface ParsedFileSummary {
  fileId: string;
  fileName: string;
  platform: Platform;
  encoding: string;
  rowsParsed: number;
  expenseCount: number;
  excludedCount: number;
  needsManualMapping: boolean;
  warnings: string[];
}

export interface DetectionConfig {
  baseCurrency: CurrencyCode;
  fxRates: Record<CurrencyCode, number>; // Value of 1 unit of currency in CNY
  priceHikeMinPct: number; // Default 10 (%)
  trialRatioMin: number; // Default 3.0 (3x jump)
  refundWindowDays: number; // Default 14
  includeMicroClusters: boolean; // Default true
  microMaxAmountBase: number; // Default 30 in CNY or equivalent
  microMinCount: number; // Default 3
  ignoredMerchantIds: string[];
  customRules?: CustomRulesBundle;
}

export interface MonthlyTimelinePoint {
  month: string; // YYYY-MM
  totalExpenseBase: number;
  subscriptionSpendBase: number;
  trapSpendBase: number;
  chargeCount: number;
}

export interface CategoryBreakdownItem {
  category: MerchantCategory;
  annualizedDrainBase: number;
  monthlyDrainBase: number;
  assassinCount: number;
  trappedCount: number;
  killedCount: number;
  killedAnnualSavingsBase: number;
  activeAnnualDrainBase: number;
  sharePct: number;
}

export interface UpcomingRenewal {
  assassinId: string;
  merchantNameEn: string;
  merchantNameZh: string;
  expectedDate: string;
  daysUntil: number;
  expectedAmountBase: number;
  latestAmount: number;
  latestCurrency: CurrencyCode;
  cadence: Cadence;
  hasTrap: boolean;
  platforms: Platform[];
}

export interface AuditReport {
  generatedAt: string;
  baseCurrency: CurrencyCode;
  dateRange: {
    start: string;
    end: string;
    monthsCovered: number;
    months: string[];
  };
  filesProcessed: ParsedFileSummary[];
  totalRawRows: number;
  allTransactions: NormalizedTx[];
  activeExpensesCount: number;
  totalNetSpendBase: number;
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
  dedupRecords: DedupRecord[];
  totalExcludedAmountBase: number;
  monthlyTimeline: MonthlyTimelinePoint[];
  categoryBreakdown: CategoryBreakdownItem[];
  upcomingRenewals: UpcomingRenewal[];
}

export type UiLang = 'zh' | 'en';
