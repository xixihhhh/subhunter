import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Laptop,
  Lock,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { DEFAULT_FX_RATES_TO_CNY, formatMoney, SUPPORTED_CURRENCIES } from '../engine/fx';
import { parseMappedCsvRows } from '../engine/parsers';
import {
  renderShareCardToCanvas,
  type ShareCardRatio,
  type ShareCardTheme,
} from '../engine/share-card';
import type {
  AuditReport,
  CurrencyCode,
  CustomColumnMapping,
  DetectionConfig,
  ParsedStatementResult,
  UiLang,
} from '../engine/types';
import { tPlatform, UI_COPY } from '../i18n/dict';

/* ============================================================================
 * 1. Transfer-Dedup Transparency Drawer
 * ============================================================================ */
interface DedupDrawerProps {
  open: boolean;
  onClose: () => void;
  report: AuditReport;
  lang: UiLang;
}

export const DedupDrawer: React.FC<DedupDrawerProps> = ({ open, onClose, report, lang }) => {
  if (!open) return null;
  const copy = UI_COPY[lang];
  const isZh = lang === 'zh';
  const cur = report.baseCurrency;

  const kindLabel = (kind: string) => {
    const map: Record<string, { zh: string; en: string }> = {
      internal_transfer: { zh: '内部账户互转', en: 'Internal Transfer' },
      credit_card_repayment: { zh: '信用卡/花呗还款', en: 'Card Repayment' },
      wallet_topup: { zh: '零钱通/余额宝划转', en: 'Wallet / Wealth' },
      refund_pair: { zh: '±14天退款对冲', en: 'Refund Pair' },
      closed_or_cancelled: { zh: '已关闭订单', en: 'Closed Order' },
    };
    return map[kind]?.[lang] ?? kind;
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]" onClick={onClose}>
      <div
        className="flex h-full w-full max-w-2xl flex-col border-l border-[#E2DFD7] bg-[#F7F6F2] dark:border-[#242429] dark:bg-[#09090B]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b-2 border-[#0C0C0E] bg-white px-5 py-4 dark:border-[#3F3F46] dark:bg-[#111114]">
          <div>
            <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#15803D] dark:text-[#4ADE80]">
              DETERMINISTIC DEDUP ENGINE
            </div>
            <h2 className="mt-0.5 font-serif text-[20px] font-bold text-[#0C0C0E] dark:text-[#F5F4F0]">
              {copy.dedupTitle}
            </h2>
            <p className="mt-1 text-[12px] text-[#5C5A54] dark:text-[#A1A1AA]">{copy.dedupSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="border border-[#E2DFD7] p-1.5 text-[#4A4945] hover:border-[#0C0C0E] dark:border-[#2C2C33] dark:text-[#A1A1AA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center justify-between border-b border-[#E2DFD7] bg-[#FAF9F5] px-5 py-2.5 font-mono text-[12px] dark:border-[#242429] dark:bg-[#141418]">
          <span>
            {isZh ? `共剔除 ${report.dedupRecords.length} 笔干扰流水` : `${report.dedupRecords.length} non-spend movements excluded`}
          </span>
          <strong className="tabular-nums text-[#0C0C0E] dark:text-[#F5F4F0]">
            {formatMoney(report.totalExcludedAmountBase, cur)}
          </strong>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto p-5">
          {report.dedupRecords.length === 0 ? (
            <div className="border border-[#E2DFD7] bg-white p-8 text-center text-[13px] text-[#78756E] dark:border-[#242429] dark:bg-[#111114]">
              {isZh ? '当前账单中未检测到需要剔除的内部互转或退款。' : 'No internal transfers or refunds found in loaded files.'}
            </div>
          ) : (
            report.dedupRecords.map((rec) => (
              <div
                key={rec.id}
                className="border border-[#E2DFD7] bg-white p-3.5 dark:border-[#242429] dark:bg-[#111114]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="border border-[#E2DFD7] bg-[#F7F6F2] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#272623] dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#D4D4D8]">
                    {kindLabel(rec.kind)}
                  </span>
                  <span className="font-mono text-[13px] font-bold tabular-nums text-[#15803D] dark:text-[#4ADE80]">
                    -{formatMoney(rec.excludedAmountBase, cur)}
                  </span>
                </div>
                <p className="mt-1.5 text-[12px] text-[#4A4945] dark:text-[#A1A1AA]">
                  {isZh ? rec.reasonZh : rec.reasonEn}
                </p>

                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="border border-[#EFECE4] bg-[#FAF9F5] p-2 text-[11px] dark:border-[#242429] dark:bg-[#16161B]">
                    <div className="font-mono text-[10px] text-[#78756E]">
                      {rec.primaryTx.date} · {tPlatform(rec.primaryTx.platform, lang)}
                    </div>
                    <div className="mt-0.5 truncate font-semibold text-[#0C0C0E] dark:text-[#F5F4F0]">
                      {rec.primaryTx.merchantRaw}
                    </div>
                    <div className="truncate text-[#78756E]">{rec.primaryTx.description || rec.primaryTx.status}</div>
                  </div>
                  {rec.matchedTx && (
                    <div className="border border-[#BBF7D0] bg-[#F0FDF4]/60 p-2 text-[11px] dark:border-[#15803D]/35 dark:bg-[#15803D]/10">
                      <div className="flex items-center gap-1 font-mono text-[10px] text-[#15803D] dark:text-[#4ADE80]">
                        <ArrowRightLeft className="h-3 w-3" />
                        {rec.matchedTx.date} · {tPlatform(rec.matchedTx.platform, lang)}
                      </div>
                      <div className="mt-0.5 truncate font-semibold text-[#0C0C0E] dark:text-[#F5F4F0]">
                        {rec.matchedTx.merchantRaw}
                      </div>
                      <div className="truncate text-[#15803D] dark:text-[#86EFAC]">
                        +{formatMoney(rec.matchedTx.amount, rec.matchedTx.currency)} ({rec.matchedTx.status})
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. Privacy-Redacted Shareable Report Card Studio Modal
 * ============================================================================ */
interface ShareCardModalProps {
  open: boolean;
  onClose: () => void;
  report: AuditReport;
  lang: UiLang;
  theme: 'light' | 'dark';
  killedIds: Set<string>;
}

export const ShareCardModal: React.FC<ShareCardModalProps> = ({
  open,
  onClose,
  report,
  lang,
  theme,
  killedIds,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ratio, setRatio] = useState<ShareCardRatio>('4:5');
  const [cardTheme, setCardTheme] = useState<ShareCardTheme>(theme);
  const [redactApprox, setRedactApprox] = useState(false);
  const [maskNames, setMaskNames] = useState(false);

  useEffect(() => {
    setCardTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    renderShareCardToCanvas(canvasRef.current, report, {
      ratio,
      theme: cardTheme,
      lang,
      killedIds,
      redactApproximateAmounts: redactApprox,
      maskMerchantNames: maskNames,
    });
  }, [open, report, ratio, cardTheme, lang, killedIds, redactApprox, maskNames]);

  if (!open) return null;
  const copy = UI_COPY[lang];
  const isZh = lang === 'zh';

  const handleDownload = () => {
    if (!canvasRef.current) return;
    const url = canvasRef.current.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `subhunter-report-${ratio === '4:5' ? '4x5' : '16x9'}-${cardTheme}.png`;
    a.click();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[1px]" onClick={onClose}>
      <div
        className="flex max-h-[92vh] w-full max-w-4xl flex-col border border-[#E2DFD7] bg-[#F7F6F2] dark:border-[#242429] dark:bg-[#09090B]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b-2 border-[#0C0C0E] bg-white px-5 py-3.5 dark:border-[#3F3F46] dark:bg-[#111114]">
          <h2 className="font-serif text-[18px] font-bold text-[#0C0C0E] dark:text-[#F5F4F0]">
            {copy.shareModalTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="border border-[#E2DFD7] p-1 text-[#4A4945] hover:border-[#0C0C0E] dark:border-[#2C2C33] dark:text-[#A1A1AA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 lg:grid-cols-12">
          {/* Controls */}
          <div className="space-y-4 lg:col-span-5">
            <div className="border border-[#E2DFD7] bg-white p-4 dark:border-[#242429] dark:bg-[#111114]">
              <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#78756E]">
                {isZh ? '卡片比例' : 'ASPECT RATIO'}
              </div>
              <div className="mt-2 grid grid-cols-1 gap-1.5">
                {(['4:5', '16:9'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRatio(r)}
                    className={`border px-3 py-2 text-left text-[12px] font-medium ${
                      ratio === r
                        ? 'border-[#0C0C0E] bg-[#0C0C0E] text-[#F7F6F2] dark:border-[#F5F4F0] dark:bg-[#F5F4F0] dark:text-[#09090B]'
                        : 'border-[#E2DFD7] text-[#272623] dark:border-[#2C2C33] dark:text-[#D4D4D8]'
                    }`}
                  >
                    {r === '4:5' ? copy.shareRatio45 : copy.shareRatio169}
                  </button>
                ))}
              </div>

              <div className="mt-4 font-mono text-[10px] font-bold uppercase tracking-widest text-[#78756E]">
                {isZh ? '纸张配色' : 'PAPER THEME'}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                {(['light', 'dark'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setCardTheme(t)}
                    className={`border px-3 py-2 text-[12px] font-medium ${
                      cardTheme === t
                        ? 'border-[#0C0C0E] bg-[#0C0C0E] text-[#F7F6F2] dark:border-[#F5F4F0] dark:bg-[#F5F4F0] dark:text-[#09090B]'
                        : 'border-[#E2DFD7] text-[#272623] dark:border-[#2C2C33] dark:text-[#D4D4D8]'
                    }`}
                  >
                    {t === 'light' ? copy.shareThemeLight : copy.shareThemeDark}
                  </button>
                ))}
              </div>

              <div className="mt-4 font-mono text-[10px] font-bold uppercase tracking-widest text-[#78756E]">
                {isZh ? '隐私脱敏选项' : 'PRIVACY REDACTION'}
              </div>
              <div className="mt-2 space-y-2 text-[12.5px]">
                <label className="flex cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={redactApprox}
                    onChange={(e) => setRedactApprox(e.target.checked)}
                    className="h-4 w-4 accent-[#0C0C0E]"
                  />
                  <span>{copy.shareApprox}</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={maskNames}
                    onChange={(e) => setMaskNames(e.target.checked)}
                    className="h-4 w-4 accent-[#0C0C0E]"
                  />
                  <span>{copy.shareMaskName}</span>
                </label>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDownload}
              className="flex w-full items-center justify-center gap-2 bg-[#DC2626] px-4 py-3 text-[13px] font-bold text-white transition-opacity hover:opacity-90"
            >
              <Download className="h-4 w-4" />
              {copy.downloadPng} ({ratio === '4:5' ? '1080×1350' : '1200×675'})
            </button>
          </div>

          {/* Live Canvas Preview */}
          <div className="flex items-center justify-center border border-[#E2DFD7] bg-[#E8E5DC] p-4 dark:border-[#242429] dark:bg-[#141418] lg:col-span-7">
            <canvas
              ref={canvasRef}
              className={`max-h-[540px] w-auto max-w-full shadow-lg ${ratio === '4:5' ? 'aspect-[4/5]' : 'aspect-[16/9]'}`}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. Engine Calibration & Offline FX Drawer
 * ============================================================================ */
interface CalibrationDrawerProps {
  open: boolean;
  onClose: () => void;
  config: DetectionConfig;
  lang: UiLang;
  onUpdateConfig: (next: DetectionConfig) => void;
  onResetConfig: () => void;
}

export const CalibrationDrawer: React.FC<CalibrationDrawerProps> = ({
  open,
  onClose,
  config,
  lang,
  onUpdateConfig,
  onResetConfig,
}) => {
  if (!open) return null;
  const copy = UI_COPY[lang];
  const isZh = lang === 'zh';

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]" onClick={onClose}>
      <div
        className="flex h-full w-full max-w-md flex-col border-l border-[#E2DFD7] bg-[#F7F6F2] dark:border-[#242429] dark:bg-[#09090B]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b-2 border-[#0C0C0E] bg-white px-5 py-4 dark:border-[#3F3F46] dark:bg-[#111114]">
          <h2 className="font-serif text-[18px] font-bold text-[#0C0C0E] dark:text-[#F5F4F0]">
            {copy.settingsTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="border border-[#E2DFD7] p-1 text-[#4A4945] hover:border-[#0C0C0E] dark:border-[#2C2C33] dark:text-[#A1A1AA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Detection Thresholds */}
          <div className="space-y-4 border border-[#E2DFD7] bg-white p-4 dark:border-[#242429] dark:bg-[#111114]">
            <div>
              <div className="flex justify-between text-[12px] font-medium">
                <span>{copy.hikeThresholdLabel}</span>
                <span className="font-mono font-bold text-[#DC2626]">{config.priceHikeMinPct}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={50}
                step={1}
                value={config.priceHikeMinPct}
                onChange={(e) => onUpdateConfig({ ...config, priceHikeMinPct: Number(e.target.value) })}
                className="swiss-slider mt-2 w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-[12px] font-medium">
                <span>{copy.trialRatioLabel}</span>
                <span className="font-mono font-bold text-[#DC2626]">{config.trialRatioMin.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                min={2}
                max={10}
                step={0.5}
                value={config.trialRatioMin}
                onChange={(e) => onUpdateConfig({ ...config, trialRatioMin: Number(e.target.value) })}
                className="swiss-slider mt-2 w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-[12px] font-medium">
                <span>{copy.refundWindowLabel}</span>
                <span className="font-mono font-bold">±{config.refundWindowDays}d</span>
              </div>
              <input
                type="range"
                min={3}
                max={30}
                step={1}
                value={config.refundWindowDays}
                onChange={(e) => onUpdateConfig({ ...config, refundWindowDays: Number(e.target.value) })}
                className="swiss-slider mt-2 w-full"
              />
            </div>

            <div className="border-t border-[#E2DFD7] pt-3 dark:border-[#242429]">
              <label className="flex cursor-pointer items-center justify-between text-[12.5px] font-medium">
                <span>{copy.microToggleLabel}</span>
                <input
                  type="checkbox"
                  checked={config.includeMicroClusters}
                  onChange={(e) => onUpdateConfig({ ...config, includeMicroClusters: e.target.checked })}
                  className="h-4 w-4 accent-[#0C0C0E]"
                />
              </label>
              {config.includeMicroClusters && (
                <div className="mt-2.5 flex items-center justify-between text-[12px]">
                  <span className="text-[#5C5A54] dark:text-[#A1A1AA]">
                    {copy.microCeilingLabel} ({config.baseCurrency})
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={config.microMaxAmountBase}
                    onChange={(e) =>
                      onUpdateConfig({ ...config, microMaxAmountBase: Math.max(1, Number(e.target.value) || 1) })
                    }
                    className="w-20 border border-[#E2DFD7] bg-[#F7F6F2] px-2 py-1 text-right font-mono text-[12px] dark:border-[#2C2C33] dark:bg-[#18181C]"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Editable Offline FX Rates */}
          <div className="border border-[#E2DFD7] bg-white p-4 dark:border-[#242429] dark:bg-[#111114]">
            <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#78756E]">
              {copy.fxRatesTitle}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {SUPPORTED_CURRENCIES.filter((c) => c !== 'CNY').map((code) => (
                <label key={code} className="flex items-center justify-between border border-[#E2DFD7] bg-[#FAF9F5] px-2.5 py-1.5 dark:border-[#2C2C33] dark:bg-[#18181C]">
                  <span className="font-mono text-[11px] font-bold">{code}</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.001"
                    value={config.fxRates[code] ?? DEFAULT_FX_RATES_TO_CNY[code]}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v > 0) {
                        onUpdateConfig({
                          ...config,
                          fxRates: { ...config.fxRates, [code]: v },
                        });
                      }
                    }}
                    className="w-20 bg-transparent text-right font-mono text-[12px] focus:outline-none"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Ignored Merchants */}
          {config.ignoredMerchantIds.length > 0 && (
            <div className="border border-[#E2DFD7] bg-white p-4 dark:border-[#242429] dark:bg-[#111114]">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#78756E]">
                  {copy.ignoredMerchantsTitle} ({config.ignoredMerchantIds.length})
                </span>
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ ...config, ignoredMerchantIds: [] })}
                  className="text-[11px] font-semibold text-[#DC2626] underline"
                >
                  {copy.restoreAll}
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {config.ignoredMerchantIds.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() =>
                      onUpdateConfig({
                        ...config,
                        ignoredMerchantIds: config.ignoredMerchantIds.filter((x) => x !== id),
                      })
                    }
                    className="border border-[#E2DFD7] px-2 py-0.5 font-mono text-[11px] hover:border-[#0C0C0E] dark:border-[#2C2C33]"
                  >
                    {id} ×
                  </button>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={onResetConfig}
            className="flex w-full items-center justify-center gap-1.5 border border-[#E2DFD7] bg-white py-2 text-[12px] font-medium text-[#4A4945] hover:border-[#0C0C0E] hover:text-[#0C0C0E] dark:border-[#2C2C33] dark:bg-[#111114] dark:text-[#A1A1AA]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {copy.resetDefaults}
          </button>

          <p className="text-[11px] text-[#78756E]">
            {isZh
              ? '所有调参实时重新计算整份账单，并自动保存于本地浏览器 localStorage。'
              : 'All calibration updates re-run the deterministic engine instantly and persist locally.'}
          </p>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. Custom CSV Column Mapper Modal
 * ============================================================================ */
interface ColumnMapperModalProps {
  parsed: ParsedStatementResult | null;
  lang: UiLang;
  onClose: () => void;
  onApply: (fileId: string, mapping: CustomColumnMapping) => void;
}

export const ColumnMapperModal: React.FC<ColumnMapperModalProps> = ({
  parsed,
  lang,
  onClose,
  onApply,
}) => {
  const [dateCol, setDateCol] = useState(0);
  const [merchantCol, setMerchantCol] = useState(1);
  const [amountCol, setAmountCol] = useState(2);
  const [directionCol, setDirectionCol] = useState<number>(-1);
  const [descriptionCol, setDescriptionCol] = useState<number>(-1);
  const [currencyCol, setCurrencyCol] = useState<number>(-1);
  const [defaultCurrency, setDefaultCurrency] = useState<CurrencyCode>('USD');
  const [negativeIsExpense, setNegativeIsExpense] = useState(true);

  useEffect(() => {
    if (!parsed) return;
    const m = parsed.detectedMapping;
    setDateCol(m?.dateCol ?? 0);
    setMerchantCol(m?.merchantCol ?? Math.min(1, Math.max(0, parsed.headers.length - 1)));
    setAmountCol(m?.amountCol ?? Math.min(2, Math.max(0, parsed.headers.length - 1)));
    setDirectionCol(m?.directionCol ?? -1);
    setDescriptionCol(m?.descriptionCol ?? -1);
    setCurrencyCol(m?.currencyCol ?? -1);
    setDefaultCurrency(
      m?.defaultCurrency ?? (parsed.platform === 'wechat' || parsed.platform === 'alipay' ? 'CNY' : 'USD')
    );
    setNegativeIsExpense(m?.negativeIsExpense ?? true);
  }, [parsed]);

  const previewStats = useMemo(() => {
    if (!parsed) return { total: 0, expenses: 0 };
    const sampleTxs = parseMappedCsvRows(
      parsed.previewRows,
      {
        dateCol,
        merchantCol,
        amountCol,
        directionCol: directionCol >= 0 ? directionCol : undefined,
        descriptionCol: descriptionCol >= 0 ? descriptionCol : undefined,
        currencyCol: currencyCol >= 0 ? currencyCol : undefined,
        defaultCurrency,
        negativeIsExpense,
        headerRowIndex: parsed.headerRowIndex,
      },
      { id: parsed.fileId, name: parsed.fileName },
      defaultCurrency,
      DEFAULT_FX_RATES_TO_CNY
    );
    return {
      total: sampleTxs.length,
      expenses: sampleTxs.filter((t) => t.direction === 'expense').length,
    };
  }, [parsed, dateCol, merchantCol, amountCol, directionCol, descriptionCol, currencyCol, defaultCurrency, negativeIsExpense]);

  if (!parsed) return null;
  const copy = UI_COPY[lang];
  const isZh = lang === 'zh';

  const colBadge = (colIndex: number): string | null => {
    if (colIndex === dateCol) return isZh ? '日期' : 'DATE';
    if (colIndex === merchantCol) return isZh ? '商户' : 'MERCHANT';
    if (colIndex === amountCol) return isZh ? '金额' : 'AMOUNT';
    if (colIndex === directionCol) return isZh ? '收/支' : 'DIR';
    if (colIndex === currencyCol) return isZh ? '币种' : 'CUR';
    if (colIndex === descriptionCol) return isZh ? '备注' : 'DESC';
    return null;
  };

  const handleSave = () => {
    onApply(parsed.fileId, {
      dateCol,
      merchantCol,
      amountCol,
      directionCol: directionCol >= 0 ? directionCol : undefined,
      descriptionCol: descriptionCol >= 0 ? descriptionCol : undefined,
      currencyCol: currencyCol >= 0 ? currencyCol : undefined,
      defaultCurrency,
      negativeIsExpense,
      headerRowIndex: parsed.headerRowIndex,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[1px]" onClick={onClose}>
      <div
        className="flex max-h-[90vh] w-full max-w-3xl flex-col border border-[#E2DFD7] bg-[#F7F6F2] dark:border-[#242429] dark:bg-[#09090B]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b-2 border-[#0C0C0E] bg-white px-5 py-3.5 dark:border-[#3F3F46] dark:bg-[#111114]">
          <div>
            <h2 className="font-serif text-[18px] font-bold text-[#0C0C0E] dark:text-[#F5F4F0]">
              {copy.mapperTitle} — <span className="font-mono text-[13px]">{parsed.fileName}</span>
            </h2>
            <p className="text-[12px] text-[#5C5A54] dark:text-[#A1A1AA]">{copy.mapperSubtitle}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="border border-[#E2DFD7] p-1 dark:border-[#2C2C33]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              { label: isZh ? '日期列 *' : 'Date Column *', val: dateCol, set: setDateCol, optional: false },
              { label: isZh ? '商户列 *' : 'Merchant Column *', val: merchantCol, set: setMerchantCol, optional: false },
              { label: isZh ? '金额列 *' : 'Amount Column *', val: amountCol, set: setAmountCol, optional: false },
              { label: isZh ? '收支方向列（可选）' : 'Direction Column (optional)', val: directionCol, set: setDirectionCol, optional: true },
              { label: isZh ? '币种列（可选）' : 'Currency Column (optional)', val: currencyCol, set: setCurrencyCol, optional: true },
              { label: isZh ? '说明/备注列（可选）' : 'Description Column (optional)', val: descriptionCol, set: setDescriptionCol, optional: true },
            ].map((field) => (
              <label key={field.label} className="block text-[11.5px] font-medium">
                <span className="text-[#5C5A54] dark:text-[#A1A1AA]">{field.label}</span>
                <select
                  value={field.val}
                  onChange={(e) => field.set(Number(e.target.value))}
                  className="mt-1 w-full border border-[#E2DFD7] bg-white px-2 py-1.5 text-[12px] dark:border-[#2C2C33] dark:bg-[#111114]"
                >
                  {field.optional && <option value={-1}>{isZh ? '— 不使用 —' : '— None —'}</option>}
                  {parsed.headers.map((h, idx) => (
                    <option key={idx} value={idx}>
                      #{idx + 1} {h || `Col ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border border-[#E2DFD7] bg-white p-3 dark:border-[#242429] dark:bg-[#111114]">
            <label className="flex cursor-pointer items-center gap-2 text-[12px]">
              <input
                type="checkbox"
                checked={negativeIsExpense}
                onChange={(e) => setNegativeIsExpense(e.target.checked)}
                className="h-4 w-4 accent-[#0C0C0E]"
              />
              <span>
                {isZh
                  ? '负数为支出（Chase/Revolut；取消勾选则正数为支出，如 Amex）'
                  : 'Negative = expense (Chase/Revolut; uncheck if positive = charge like Amex)'}
              </span>
            </label>

            <label className="flex items-center gap-2 text-[11.5px] font-medium">
              <span className="text-[#5C5A54] dark:text-[#A1A1AA]">{isZh ? '默认币种' : 'Default Currency'}</span>
              <select
                value={defaultCurrency}
                onChange={(e) => setDefaultCurrency(e.target.value as CurrencyCode)}
                className="border border-[#E2DFD7] bg-[#F7F6F2] px-2 py-1 font-mono text-[12px] dark:border-[#2C2C33] dark:bg-[#18181C]"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Live Preview Count Strip */}
          <div className="flex items-center justify-between font-mono text-[11px]">
            <span className="text-[#5C5A54] dark:text-[#A1A1AA]">
              {isZh ? '前 5 行样本实时映射预览' : 'LIVE PREVIEW OF FIRST 5 ROWS'}
            </span>
            <span
              className={`font-bold ${
                previewStats.total > 0 ? 'text-[#15803D] dark:text-[#4ADE80]' : 'text-[#DC2626] dark:text-[#F87171]'
              }`}
            >
              {isZh
                ? `样本可解析 ${previewStats.total} 行（其中支出 ${previewStats.expenses} 笔）`
                : `Parsed ${previewStats.total} sample rows (${previewStats.expenses} expenses)`}
            </span>
          </div>

          {/* Preview Rows */}
          <div className="overflow-x-auto border border-[#E2DFD7] bg-white dark:border-[#242429] dark:bg-[#111114]">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="border-b border-[#E2DFD7] bg-[#F7F6F2] dark:border-[#242429] dark:bg-[#18181C]">
                <tr>
                  {parsed.headers.map((h, i) => {
                    const badge = colBadge(i);
                    return (
                      <th key={i} className="whitespace-nowrap px-2.5 py-2">
                        <div className="flex items-center gap-1.5">
                          <span>#{i + 1} {h}</span>
                          {badge && (
                            <span className="bg-[#0C0C0E] px-1 py-0.5 text-[9px] font-bold text-[#F7F6F2] dark:bg-[#F5F4F0] dark:text-[#09090B]">
                              {badge}
                            </span>
                          )}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4] dark:divide-[#1E1E24]">
                {parsed.previewRows.slice(0, 5).map((row, ri) => (
                  <tr key={ri}>
                    {parsed.headers.map((_, ci) => {
                      const mapped = colBadge(ci) !== null;
                      return (
                        <td
                          key={ci}
                          className={`max-w-[160px] truncate whitespace-nowrap px-2.5 py-1.5 ${
                            mapped ? 'bg-[#FAF9F5] font-semibold text-[#0C0C0E] dark:bg-[#18181C] dark:text-[#F5F4F0]' : 'text-[#78756E]'
                          }`}
                        >
                          {row[ci] ?? ''}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="border border-[#E2DFD7] px-4 py-2 text-[12px] font-medium dark:border-[#2C2C33]"
            >
              {isZh ? '取消' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="bg-[#0C0C0E] px-4 py-2 text-[12px] font-semibold text-[#F7F6F2] dark:bg-[#F5F4F0] dark:text-[#09090B]"
            >
              {copy.applyMapping}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 5. Keyboard Shortcuts Modal (?)
 * ============================================================================ */
interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
  lang: UiLang;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose, lang }) => {
  if (!open) return null;
  const copy = UI_COPY[lang];
  const isZh = lang === 'zh';

  const items: Array<[string, string]> = [
    ['1 / 2 / 3 / 4 / 5', isZh ? '切换 刺客清单 / 品类分布 / 热力图 / 续费雷达 / 全量账单' : 'Switch Ledger / Categories / Heatmap / Renewals / Transactions'],
    ['/', isZh ? '聚焦搜索框' : 'Focus merchant search box'],
    ['T', isZh ? '切换浅色报刊 / 深色曜石主题' : 'Toggle Alabaster Light / Obsidian Dark theme'],
    ['L', isZh ? '切换 简体中文 / English 界面' : 'Toggle 简体中文 / English language'],
    ['D', isZh ? '打开内部互转与退款剔除透明台账' : 'Open Transfer & Refund Dedup Drawer'],
    ['R', isZh ? '打开本地自定义规则抽屉（合并/忽略/标周期）' : 'Open Custom Local Rules Drawer (Merge/Ignore/Pin)'],
    ['S', isZh ? '打开隐私脱敏战报卡片工坊 (PNG)' : 'Open Redacted Share Card Studio (PNG)'],
    ['G', isZh ? '打开引擎校准与离线汇率面板' : 'Open Engine Calibration & Offline FX Drawer'],
    ['?', isZh ? '显示/隐藏快捷键面板' : 'Show / hide this shortcuts modal'],
    ['Esc', isZh ? '关闭当前抽屉或弹窗' : 'Close active drawer or modal'],
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]" onClick={onClose}>
      <div
        className="w-full max-w-md border border-[#E2DFD7] bg-white dark:border-[#242429] dark:bg-[#111114]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b-2 border-[#0C0C0E] px-5 py-3.5 dark:border-[#3F3F46]">
          <h2 className="font-serif text-[17px] font-bold">{copy.shortcutsTitle}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="border border-[#E2DFD7] p-1 dark:border-[#2C2C33]">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="divide-y divide-[#EFECE4] px-5 py-2 dark:divide-[#1E1E24]">
          {items.map(([key, desc]) => (
            <div key={key} className="flex items-center justify-between gap-3 py-2.5 text-[12.5px]">
              <span className="text-[#4A4945] dark:text-[#A1A1AA]">{desc}</span>
              <kbd className="shrink-0 border border-[#D4D0C5] bg-[#F7F6F2] px-2 py-0.5 font-mono text-[11px] font-bold text-[#0C0C0E] dark:border-[#32323A] dark:bg-[#18181C] dark:text-[#F5F4F0]">
                {key}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 6. Offline PWA Install Guide Modal
 * ============================================================================ */
interface PwaInstallModalProps {
  open: boolean;
  onClose: () => void;
  lang: UiLang;
  isStandalone: boolean;
  canNativePrompt: boolean;
  onTriggerNativeInstall: () => void;
}

export const PwaInstallModal: React.FC<PwaInstallModalProps> = ({
  open,
  onClose,
  lang,
  isStandalone,
  canNativePrompt,
  onTriggerNativeInstall,
}) => {
  if (!open) return null;
  const copy = UI_COPY[lang];
  const isZh = lang === 'zh';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]" onClick={onClose}>
      <div
        className="w-full max-w-lg border border-[#E2DFD7] bg-[#F7F6F2] dark:border-[#242429] dark:bg-[#09090B]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b-2 border-[#0C0C0E] bg-white px-5 py-4 dark:border-[#3F3F46] dark:bg-[#111114]">
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-widest text-[#15803D] dark:text-[#4ADE80]">
              <ShieldCheck className="h-3.5 w-3.5" />
              {isZh ? 'OFFLINE PWA · 断网可用' : 'TRUE OFFLINE PWA · ZERO UPLOAD'}
            </div>
            <h2 className="mt-0.5 font-serif text-[19px] font-bold text-[#0C0C0E] dark:text-[#F5F4F0]">
              {copy.installModalTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="border border-[#E2DFD7] p-1 text-[#4A4945] hover:border-[#0C0C0E] dark:border-[#2C2C33] dark:text-[#A1A1AA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {isStandalone ? (
            <div className="flex items-center gap-2.5 border border-[#BBF7D0] bg-[#F0FDF4] p-3.5 text-[12.5px] font-medium text-[#15803D] dark:border-[#22C55E]/35 dark:bg-[#22C55E]/10 dark:text-[#4ADE80]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                {isZh
                  ? '你正在以独立离线桌面应用模式运行 SubHunter，所有资源已缓存至本地，完全支持断网审计账单。'
                  : 'SubHunter is already running in standalone offline app mode. All assets are cached locally for airplane-mode audits.'}
              </span>
            </div>
          ) : (
            <>
              <p className="text-[12.5px] leading-relaxed text-[#4A4945] dark:text-[#A1A1AA]">
                {copy.installModalSubtitle}
              </p>

              {canNativePrompt && (
                <button
                  type="button"
                  onClick={onTriggerNativeInstall}
                  className="flex w-full items-center justify-center gap-2 bg-[#0C0C0E] px-4 py-2.5 text-[12.5px] font-semibold text-[#F7F6F2] transition-opacity hover:opacity-85 dark:bg-[#F5F4F0] dark:text-[#09090B]"
                >
                  <Download className="h-4 w-4" />
                  {copy.installNowBtn}
                </button>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="border border-[#E2DFD7] bg-white p-3.5 dark:border-[#242429] dark:bg-[#111114]">
                  <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#0C0C0E] dark:text-[#F5F4F0]">
                    <Laptop className="h-3.5 w-3.5" />
                    Chrome / Edge
                  </div>
                  <ol className="mt-2 space-y-1.5 text-[12px] leading-snug text-[#4A4945] dark:text-[#A1A1AA]">
                    <li>
                      1.{' '}
                      {isZh
                        ? '点击浏览器地址栏右侧的「安装 SubHunter」图标（或右上角菜单 → 安装应用）。'
                        : 'Click the Install icon in the right side of the address bar (or Menu → Install SubHunter).'}
                    </li>
                    <li>
                      2.{' '}
                      {isZh
                        ? '确认安装后即可从桌面/应用启动台直接打开，拔掉网线也能完整运行。'
                        : 'Confirm to launch SubHunter as a standalone offline desktop window anytime.'}
                    </li>
                  </ol>
                </div>

                <div className="border border-[#E2DFD7] bg-white p-3.5 dark:border-[#242429] dark:bg-[#111114]">
                  <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#0C0C0E] dark:text-[#F5F4F0]">
                    <Smartphone className="h-3.5 w-3.5" />
                    Safari (macOS / iOS)
                  </div>
                  <ol className="mt-2 space-y-1.5 text-[12px] leading-snug text-[#4A4945] dark:text-[#A1A1AA]">
                    <li>
                      1.{' '}
                      {isZh
                        ? 'macOS Safari：点击菜单栏「文件 → 添加到程序坞 (Add to Dock)」。'
                        : 'macOS Safari: Click File → Add to Dock from the top menu bar.'}
                    </li>
                    <li>
                      2.{' '}
                      {isZh
                        ? 'iPhone / iPad：点击底部「分享」按钮 → 选择「添加到主屏幕」。'
                        : 'iOS / iPadOS: Tap the Share button → Add to Home Screen.'}
                    </li>
                  </ol>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 7. Password-Protected .ZIP Direct Local Unpacker Modal
 * ============================================================================ */
interface ZipPasswordModalProps {
  fileName: string | null;
  entryNames?: string[];
  queueRemaining?: number;
  lang: UiLang;
  error: string | null;
  busy: boolean;
  onSubmit: (password: string) => void;
  onClose: () => void;
}

export const ZipPasswordModal: React.FC<ZipPasswordModalProps> = ({
  fileName,
  entryNames = [],
  queueRemaining = 0,
  lang,
  error,
  busy,
  onSubmit,
  onClose,
}) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (fileName) {
      setPassword('');
      setShowPassword(false);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [fileName]);

  if (!fileName) return null;

  const copy = UI_COPY[lang];
  const isZh = lang === 'zh';

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim() || busy) return;
    onSubmit(password.trim());
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[1px]"
      onClick={busy ? undefined : onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={copy.zipModalTitle}
        data-testid="zip-password-modal"
        className="w-full max-w-md border border-[#0C0C0E] bg-[#F7F6F2] dark:border-[#3F3F46] dark:bg-[#09090B]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 border-b-2 border-[#0C0C0E] bg-white px-4 py-3.5 sm:px-5 dark:border-[#3F3F46] dark:bg-[#111114]">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-widest text-[#15803D] dark:text-[#4ADE80]">
              <Lock className="h-3 w-3 shrink-0" />
              <span>{isZh ? '本地内存解密 · 零上传' : 'LOCAL RAM DECRYPTION · ZERO UPLOAD'}</span>
            </div>
            <h2 className="mt-0.5 font-serif text-[18px] font-bold text-[#0C0C0E] dark:text-[#F5F4F0]">
              {copy.zipModalTitle}
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close"
            className="border border-[#E2DFD7] p-1 text-[#4A4945] hover:border-[#0C0C0E] disabled:opacity-40 dark:border-[#2C2C33] dark:text-[#A1A1AA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="space-y-4 p-4 sm:p-5">
          {/* File Metadata Strip */}
          <div className="border border-[#E2DFD7] bg-white px-3 py-2.5 dark:border-[#242429] dark:bg-[#111114]">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-mono text-[11.5px] font-bold text-[#0C0C0E] dark:text-[#F5F4F0]" title={fileName}>
                {fileName}
              </span>
              {queueRemaining > 0 && (
                <span className="shrink-0 border border-[#E2DFD7] bg-[#F7F6F2] px-1.5 py-0.5 font-mono text-[10px] text-[#5C5A54] dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#A1A1AA]">
                  +{queueRemaining} {isZh ? '待解密' : 'more'}
                </span>
              )}
            </div>
            {entryNames.length > 0 && (
              <div className="mt-1 truncate font-mono text-[10.5px] text-[#78756E]" title={entryNames.join(', ')}>
                {isZh ? '内含账单：' : 'Contains: '}
                {entryNames.join(', ')}
              </div>
            )}
          </div>

          <p className="text-[12px] leading-relaxed text-[#4A4945] dark:text-[#A1A1AA]">
            {copy.zipModalSubtitle}
          </p>

          <div>
            <label htmlFor="subhunter-zip-password" className="block text-[12px] font-semibold text-[#0C0C0E] dark:text-[#F5F4F0]">
              {copy.zipPasswordLabel}
            </label>
            <div className="relative mt-1.5">
              <KeyRound className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#78756E]" />
              <input
                ref={inputRef}
                id="subhunter-zip-password"
                type={showPassword ? 'text' : 'password'}
                inputMode="text"
                autoComplete="off"
                spellCheck={false}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={copy.zipPasswordPlaceholder}
                disabled={busy}
                className="h-11 w-full border border-[#0C0C0E]/35 bg-white pl-9 pr-10 font-mono text-[15px] tracking-widest text-[#0C0C0E] placeholder:tracking-normal placeholder:text-[#A8A49B] focus:border-[#0C0C0E] focus:outline-none dark:border-[#3F3F46] dark:bg-[#111114] dark:text-[#F5F4F0] dark:focus:border-[#F5F4F0]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center text-[#5C5A54] hover:text-[#0C0C0E] dark:text-[#A1A1AA] dark:hover:text-[#F5F4F0]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="mt-1.5 font-mono text-[10.5px] text-[#78756E]">
              {isZh
                ? '提示：打开微信「微信支付」聊天记录或支付宝消息通知即可复制 6 位数字密码。'
                : 'Tip: Check the WeChat Pay chat message or Alipay notification for the 6-digit password.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[12px] font-medium text-[#DC2626] dark:border-[#EF4444]/40 dark:bg-[#EF4444]/15 dark:text-[#FCA5A5]"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-[#E2DFD7] pt-3 dark:border-[#242429]">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="min-h-[40px] border border-[#E2DFD7] bg-white px-4 py-2 text-[12px] font-medium text-[#4A4945] hover:border-[#0C0C0E] disabled:opacity-40 dark:border-[#2C2C33] dark:bg-[#111114] dark:text-[#A1A1AA]"
            >
              {isZh ? '取消' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={busy || password.trim().length === 0}
              className="min-h-[40px] bg-[#0C0C0E] px-4 py-2 text-[12.5px] font-semibold text-[#F7F6F2] transition-opacity hover:opacity-85 disabled:opacity-40 dark:bg-[#F5F4F0] dark:text-[#09090B]"
            >
              {busy ? copy.zipUnlockingBtn : copy.zipUnlockBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
