import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Coins,
  FileSpreadsheet,
  FileText,
  RotateCcw,
} from 'lucide-react';
import {
  buildMultiCurrencyDashboard,
  buildNext30DayForecast,
} from '../engine/currency-export';
import { DEFAULT_FX_RATES_TO_CNY, formatMoney, SUPPORTED_CURRENCIES } from '../engine/fx';
import type { AuditReport, CurrencyCode, UiLang } from '../engine/types';

interface ForecastAndFxStripProps {
  report: AuditReport;
  fxRates: Record<CurrencyCode, number>;
  killedIds: Set<string>;
  lang: UiLang;
  onUpdateFxRates: (next: Record<CurrencyCode, number>) => void;
  onResetFxRates: () => void;
  onOpenRenewalsTab: () => void;
  onExportFullCsv: () => void;
  onExportFullMarkdown: () => void;
}

export const ForecastAndFxStrip: React.FC<ForecastAndFxStripProps> = ({
  report,
  fxRates,
  killedIds,
  lang,
  onUpdateFxRates,
  onResetFxRates,
  onOpenRenewalsTab,
  onExportFullCsv,
  onExportFullMarkdown,
}) => {
  const [fxEditorOpen, setFxEditorOpen] = useState(false);
  const isZh = lang === 'zh';
  const cur = report.baseCurrency;

  const forecast = useMemo(
    () => buildNext30DayForecast(report, killedIds, 30),
    [report, killedIds]
  );

  const multiCurrency = useMemo(
    () => buildMultiCurrencyDashboard(report, fxRates, killedIds),
    [report, fxRates, killedIds]
  );

  if (report.assassins.length === 0) return null;

  return (
    <section
      className="mt-3 border border-[#E2DFD7] bg-white dark:border-[#242429] dark:bg-[#111114]"
      aria-label={isZh ? '未来 30 天续费预测与多币种汇率总览' : 'Next 30 Days Forecast & Multi-Currency FX'}
      data-testid="forecast-fx-strip"
    >
      <div className="grid grid-cols-1 divide-y divide-[#E2DFD7] lg:grid-cols-12 lg:divide-x lg:divide-y-0 dark:divide-[#242429]">
        {/* Left 7-Col: Next 30 Days Upcoming Charges Strip */}
        <div className="p-3.5 sm:px-4 sm:py-3 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-widest text-[#DC2626] dark:text-[#F87171]">
                <CalendarClock className="h-3.5 w-3.5" />
                {isZh ? '未来 30 天将扣款' : 'NEXT 30 DAYS UPCOMING CHARGES'}
              </span>
              <strong
                className="font-mono text-[16px] font-bold tabular-nums text-[#0C0C0E] dark:text-[#F5F4F0]"
                data-testid="next30-total"
              >
                {formatMoney(forecast.totalBaseAmount, cur)}
              </strong>
              <span className="font-mono text-[11px] text-[#5C5A54] tabular-nums dark:text-[#A1A1AA]">
                ({forecast.chargeCount} {isZh ? '笔活跃' : 'due'}
                {forecast.trappedChargeCount > 0
                  ? isZh
                    ? ` · ${forecast.trappedChargeCount} 笔含刺客`
                    : ` · ${forecast.trappedChargeCount} trapped`
                  : ''}
                )
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onExportFullCsv}
                className="inline-flex items-center gap-1 border border-[#E2DFD7] bg-[#F7F6F2] px-2 py-1 font-mono text-[10.5px] font-semibold text-[#0C0C0E] hover:border-[#0C0C0E] dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#F5F4F0]"
                data-testid="strip-export-csv"
              >
                <FileSpreadsheet className="h-3 w-3" />
                {isZh ? '审计 CSV' : 'Audit CSV'}
              </button>
              <button
                type="button"
                onClick={onExportFullMarkdown}
                className="inline-flex items-center gap-1 border border-[#E2DFD7] bg-[#F7F6F2] px-2 py-1 font-mono text-[10.5px] font-semibold text-[#0C0C0E] hover:border-[#0C0C0E] dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#F5F4F0]"
                data-testid="strip-export-md"
              >
                <FileText className="h-3 w-3" />
                {isZh ? 'Markdown 报告' : 'MD Report'}
              </button>
            </div>
          </div>

          {/* Upcoming charge pills */}
          {forecast.items.length === 0 ? (
            <p className="mt-2 text-[11.5px] text-[#78756E]">
              {isZh ? '未来 30 天内暂无活跃预计扣款。' : 'No active charges projected in the next 30 days.'}
            </p>
          ) : (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {forecast.items.slice(0, 5).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={onOpenRenewalsTab}
                  className={`inline-flex max-w-full items-center gap-1.5 border px-2 py-1 text-[11px] transition-colors ${
                    item.hasTrap
                      ? 'border-[#FECACA] bg-[#FEF2F2]/75 text-[#991B1B] hover:border-[#DC2626] dark:border-[#EF4444]/35 dark:bg-[#EF4444]/10 dark:text-[#FCA5A5]'
                      : 'border-[#E2DFD7] bg-[#FAF9F5] text-[#272623] hover:border-[#0C0C0E] dark:border-[#2C2C33] dark:bg-[#16161B] dark:text-[#D4D4D8]'
                  }`}
                >
                  {item.hasTrap && <AlertTriangle className="h-2.5 w-2.5 shrink-0 text-[#DC2626] dark:text-[#F87171]" />}
                  <span className="font-mono text-[10px] opacity-75 tabular-nums">
                    {item.expectedDate.slice(5)}
                  </span>
                  <span className="max-w-[110px] truncate font-semibold">
                    {isZh ? item.merchantNameZh : item.merchantNameEn}
                  </span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatMoney(item.nativeAmount, item.nativeCurrency)}
                  </span>
                  <span className="font-mono text-[10px] opacity-70">
                    {item.daysUntil === 0 ? (isZh ? '今日' : 'today') : `${item.daysUntil}d`}
                  </span>
                </button>
              ))}
              {forecast.items.length > 5 && (
                <button
                  type="button"
                  onClick={onOpenRenewalsTab}
                  className="px-1.5 py-1 font-mono text-[10.5px] font-semibold text-[#5C5A54] underline-offset-2 hover:text-[#0C0C0E] hover:underline dark:text-[#A1A1AA]"
                >
                  +{forecast.items.length - 5} {isZh ? '更多 →' : 'more →'}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right 5-Col: Multi-Currency Consolidated & Editable Offline FX */}
        <div className="p-3.5 sm:px-4 sm:py-3 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-widest text-[#5C5A54] dark:text-[#A1A1AA]">
              <Coins className="h-3.5 w-3.5 text-[#0C0C0E] dark:text-[#F5F4F0]" />
              <span>
                {isZh ? `多币种折合 (${cur})` : `MULTI-CURRENCY (${cur})`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setFxEditorOpen((v) => !v)}
              className="inline-flex items-center gap-1 border border-[#E2DFD7] bg-[#F7F6F2] px-2 py-1 font-mono text-[10px] font-semibold text-[#0C0C0E] hover:border-[#0C0C0E] dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#F5F4F0]"
              data-testid="toggle-offline-fx-btn"
            >
              {isZh ? '离线汇率' : 'Offline FX'}
              {fxEditorOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
          </div>

          {/* Native Currency Pills */}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {multiCurrency.rows.map((row) => (
              <div
                key={row.currency}
                className="inline-flex items-center gap-1.5 border border-[#E2DFD7] bg-[#FAF9F5] px-2 py-1 font-mono text-[11px] tabular-nums dark:border-[#2C2C33] dark:bg-[#16161B]"
              >
                <strong className="text-[#0C0C0E] dark:text-[#F5F4F0]">{row.currency}</strong>
                <span className="text-[#5C5A54] dark:text-[#A1A1AA]">
                  {formatMoney(row.nativeAnnualTotal, row.currency, { decimals: 0 })}/{isZh ? '年' : 'yr'}
                </span>
                {row.currency !== cur && (
                  <span className="text-[#15803D] dark:text-[#4ADE80]">
                    ≈ {formatMoney(row.baseAnnualTotal, cur, { decimals: 0 })}
                  </span>
                )}
                <span className="text-[10px] text-[#78756E]">({row.subscriptionCount})</span>
              </div>
            ))}
          </div>

          {/* Inline Transparent Offline FX Editor (zero network fetch) */}
          {fxEditorOpen && (
            <div
              className="mt-2.5 border-t border-[#E2DFD7] pt-2.5 dark:border-[#242429]"
              data-testid="inline-fx-editor"
            >
              <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] text-[#78756E]">
                <span>{isZh ? '1 外币 = ? CNY（纯离线手动可调）' : '1 unit = ? CNY (100% offline, editable)'}</span>
                <button
                  type="button"
                  onClick={onResetFxRates}
                  className="inline-flex items-center gap-1 text-[#0C0C0E] underline-offset-2 hover:underline dark:text-[#F5F4F0]"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  {isZh ? '重置' : 'Reset'}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {SUPPORTED_CURRENCIES.filter((c) => c !== 'CNY').map((code) => (
                  <label
                    key={code}
                    className="flex items-center justify-between border border-[#E2DFD7] bg-[#F7F6F2] px-2 py-1 dark:border-[#2C2C33] dark:bg-[#18181C]"
                  >
                    <span className="font-mono text-[10.5px] font-bold">{code}</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0.001"
                      aria-label={`${code} offline FX rate`}
                      value={fxRates[code] ?? DEFAULT_FX_RATES_TO_CNY[code]}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v) && v > 0) {
                          onUpdateFxRates({ ...fxRates, [code]: v });
                        }
                      }}
                      className="w-14 bg-transparent text-right font-mono text-[11px] tabular-nums focus:outline-none"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
