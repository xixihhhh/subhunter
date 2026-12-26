import React, { useRef, useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  Columns,
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { computeCategoryBreakdown } from '../engine/detector';
import { formatMoney } from '../engine/fx';
import type { AuditReport, MerchantCategory, ParsedStatementResult, UiLang } from '../engine/types';
import { tCat, tPlatform, UI_COPY } from '../i18n/dict';
import { getCategorySwatch } from './CategoryBreakdownChart';

interface IntakeRailProps {
  report: AuditReport;
  parsedFiles: ParsedStatementResult[];
  lang: UiLang;
  isDemoMode: boolean;
  killedIds: Set<string>;
  selectedCategory: MerchantCategory | null;
  onSelectCategory: (category: MerchantCategory | null) => void;
  onOpenCategoriesTab: () => void;
  onAddFiles: (files: FileList | File[]) => void;
  onRemoveFile: (fileId: string) => void;
  onOpenMapper: (parsed: ParsedStatementResult) => void;
  onLoadCnDemo: () => void;
  onLoadGlobalDemo: () => void;
  onOpenShareCard: () => void;
  onExportMarkdown: () => void;
  onExportCsv: () => void;
  onExportJson: () => void;
  onExportIcs: () => void;
}

export const IntakeRail: React.FC<IntakeRailProps> = ({
  report,
  parsedFiles,
  lang,
  isDemoMode,
  killedIds,
  selectedCategory,
  onSelectCategory,
  onOpenCategoriesTab,
  onAddFiles,
  onRemoveFile,
  onOpenMapper,
  onLoadCnDemo,
  onLoadGlobalDemo,
  onOpenShareCard,
  onExportMarkdown,
  onExportCsv,
  onExportJson,
  onExportIcs,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const copy = UI_COPY[lang];
  const isZh = lang === 'zh';
  const cur = report.baseCurrency;
  const liveCategoryBreakdown = computeCategoryBreakdown(report.assassins, killedIds);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddFiles(e.dataTransfer.files);
    }
  };

  return (
    <aside className="space-y-4">
      {/* Statement Intake Dropzone & Batch Queue */}
      <section className="border border-[#E2DFD7] bg-white p-4 dark:border-[#242429] dark:bg-[#111114]">
        <div className="flex items-center justify-between border-b border-[#E2DFD7] pb-2.5 dark:border-[#242429]">
          <h2 className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#0C0C0E] dark:text-[#F5F4F0]">
            {copy.intakeTitle}
          </h2>
          <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-[#15803D] dark:text-[#4ADE80]">
            <ShieldCheck className="h-3 w-3" />
            {isZh ? '仅内存解析' : 'RAM ONLY'}
          </span>
        </div>

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`mt-3 border border-dashed p-3.5 text-center ${
            dragging
              ? 'border-[#DC2626] bg-[#FEF2F2]/60 dark:border-[#EF4444] dark:bg-[#201214]'
              : 'border-[#C8C4B8] bg-[#F7F6F2] dark:border-[#32323A] dark:bg-[#18181C]'
          }`}
        >
          <Upload className="mx-auto h-4 w-4 text-[#5C5A54] dark:text-[#A1A1AA]" />
          <p className="mt-1.5 text-[12px] font-medium leading-snug text-[#0C0C0E] dark:text-[#F5F4F0]">
            {copy.intakeDropHint}
          </p>
          <p className="mt-1 text-[11px] text-[#78756E]">{copy.intakeSubHint}</p>

          <input
            ref={inputRef}
            type="file"
            accept=".csv,.txt,.xlsx,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onAddFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="mt-2.5 inline-flex items-center gap-1.5 bg-[#0C0C0E] px-3 py-1.5 text-[11.5px] font-medium text-[#F7F6F2] transition-opacity hover:opacity-85 dark:bg-[#F5F4F0] dark:text-[#09090B]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            {copy.browseFiles}
          </button>
        </div>

        {/* Loaded File Batch List */}
        {parsedFiles.length > 0 && (
          <div className="mt-3 space-y-1.5">
            {parsedFiles.map((pf) => (
              <div
                key={pf.fileId}
                className="flex items-center justify-between gap-2 border border-[#E2DFD7] bg-[#FAF9F5] px-2.5 py-2 text-[11.5px] dark:border-[#242429] dark:bg-[#16161B]"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-mono text-[11px] font-semibold text-[#0C0C0E] dark:text-[#F5F4F0]" title={pf.fileName}>
                    {pf.fileName}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-[#78756E]">
                    <span className="border border-[#E2DFD7] bg-white px-1 text-[#272623] dark:border-[#2C2C33] dark:bg-[#111114] dark:text-[#D4D4D8]">
                      {tPlatform(pf.platform, lang)}
                    </span>
                    <span className="uppercase">{pf.encoding}</span>
                    <span>·</span>
                    <span className="tabular-nums">{pf.rowsParsed} {isZh ? '条' : 'rows'}</span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onOpenMapper(pf)}
                    title={copy.mapColsBtn}
                    className={`inline-flex items-center gap-1 border px-1.5 py-1 font-mono text-[10px] font-semibold transition-colors ${
                      pf.needsManualMapping
                        ? 'border-[#DC2626] bg-[#FEF2F2] text-[#DC2626]'
                        : 'border-[#E2DFD7] text-[#5C5A54] hover:border-[#0C0C0E] hover:text-[#0C0C0E] dark:border-[#2C2C33] dark:text-[#A1A1AA]'
                    }`}
                  >
                    <Columns className="h-3 w-3" />
                    <span className="hidden sm:inline">{copy.mapColsBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveFile(pf.fileId)}
                    title={isZh ? '移除文件' : 'Remove file'}
                    className="border border-[#E2DFD7] p-1 text-[#5C5A54] hover:border-[#DC2626] hover:text-[#DC2626] dark:border-[#2C2C33] dark:text-[#A1A1AA]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 1-Click Demo Loaders */}
        <div className="mt-3 grid grid-cols-2 gap-1.5 border-t border-[#E2DFD7] pt-3 dark:border-[#242429]">
          <button
            type="button"
            onClick={onLoadCnDemo}
            className="border border-[#E2DFD7] bg-[#F7F6F2] px-2 py-1.5 text-[11px] font-medium text-[#272623] hover:border-[#0C0C0E] hover:bg-[#0C0C0E] hover:text-[#F7F6F2] dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#D4D4D8] dark:hover:bg-[#F5F4F0] dark:hover:text-[#09090B]"
          >
            {isZh ? '🇨🇳 微信+支付宝演示' : 'CN Demo (12m)'}
          </button>
          <button
            type="button"
            onClick={onLoadGlobalDemo}
            className="border border-[#E2DFD7] bg-[#F7F6F2] px-2 py-1.5 text-[11px] font-medium text-[#272623] hover:border-[#0C0C0E] hover:bg-[#0C0C0E] hover:text-[#F7F6F2] dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#D4D4D8] dark:hover:bg-[#F5F4F0] dark:hover:text-[#09090B]"
          >
            {isZh ? '🌍 Chase+Apple演示' : 'Global Demo (12m)'}
          </button>
        </div>

        {isDemoMode && (
          <p className="mt-2 font-mono text-[10px] text-[#78756E]">
            {isZh
              ? '演示账单同样通过真实 CSV 解析器实时运算生成。'
              : 'Demo statements are genuine CSVs parsed live in browser RAM.'}
          </p>
        )}
      </section>

      {/* Biggest Stealth Hike Spotlight */}
      {report.biggestPriceHike && (
        <section className="border border-[#FECACA] border-l-[3px] border-l-[#DC2626] bg-[#FEF2F2]/75 p-4 dark:border-[#EF4444]/35 dark:border-l-[#EF4444] dark:bg-[#1C1113]">
          <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#DC2626] dark:text-[#F87171]">
            {copy.biggestHikeTitle}
          </div>
          <div className="mt-1.5 text-[14px] font-bold text-[#0C0C0E] dark:text-[#F5F4F0]">
            {isZh ? report.biggestPriceHike.merchantNameZh : report.biggestPriceHike.merchantNameEn}
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5 font-mono tabular-nums">
            <span className="text-[13px] text-[#5C5A54] line-through dark:text-[#A1A1AA]">
              {formatMoney(report.biggestPriceHike.detail.fromAmount, report.biggestPriceHike.detail.currency)}
            </span>
            <ArrowUpRight className="h-4 w-4 text-[#DC2626] dark:text-[#F87171]" />
            <span className="text-[20px] font-bold text-[#DC2626] dark:text-[#F87171]">
              {formatMoney(report.biggestPriceHike.detail.toAmount, report.biggestPriceHike.detail.currency)}
            </span>
            <span className="ml-auto bg-[#DC2626] px-1.5 py-0.5 text-[11px] font-bold text-white">
              +{report.biggestPriceHike.detail.deltaPct.toFixed(1)}%
            </span>
          </div>
          <div className="mt-1 font-mono text-[10.5px] text-[#5C5A54] dark:text-[#A1A1AA]">
            {isZh
              ? `涨价生效节点：${report.biggestPriceHike.detail.effectiveDate}`
              : `Hike took effect: ${report.biggestPriceHike.detail.effectiveDate}`}
          </div>
        </section>
      )}

      {/* Interactive Category Drain Ledger */}
      {liveCategoryBreakdown.length > 0 && (
        <section className="border border-[#E2DFD7] bg-white p-4 dark:border-[#242429] dark:bg-[#111114]">
          <div className="flex items-center justify-between border-b border-[#E2DFD7] pb-2 dark:border-[#242429]">
            <h2 className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#0C0C0E] dark:text-[#F5F4F0]">
              {copy.categoryTitle}
            </h2>
            <button
              type="button"
              onClick={onOpenCategoriesTab}
              className="font-mono text-[10px] font-semibold text-[#5C5A54] underline-offset-2 hover:text-[#0C0C0E] hover:underline dark:text-[#A1A1AA] dark:hover:text-[#F5F4F0]"
            >
              {isZh ? '展开图表 →' : 'Full Chart →'}
            </button>
          </div>

          {/* Mini Segmented Proportion Ribbon */}
          <div className="mt-2.5 flex h-2 w-full overflow-hidden bg-[#EFECE4] dark:bg-[#1E1E24]">
            {liveCategoryBreakdown.map((item) => (
              <div
                key={item.category}
                style={{
                  width: `${Math.max(3, item.sharePct)}%`,
                  backgroundColor: getCategorySwatch(item.category).light,
                }}
                className="h-full border-r border-white last:border-r-0 dark:border-[#111114]"
              />
            ))}
          </div>

          <div className="mt-3 space-y-2">
            {liveCategoryBreakdown.map((item) => {
              const isSelected = selectedCategory === item.category;
              const swatch = getCategorySwatch(item.category);
              const activeRatio =
                item.annualizedDrainBase > 0 ? item.activeAnnualDrainBase / item.annualizedDrainBase : 1;
              return (
                <button
                  key={item.category}
                  type="button"
                  onClick={() => onSelectCategory(isSelected ? null : item.category)}
                  className={`block w-full px-1.5 py-1 text-left transition-colors ${
                    isSelected ? 'bg-[#F0EEE7] dark:bg-[#1C1C22]' : 'hover:bg-[#FAF9F5] dark:hover:bg-[#16161B]'
                  }`}
                >
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#272623] dark:text-[#E4E4E7]">
                      <span className="inline-block h-2 w-2 shrink-0" style={{ backgroundColor: swatch.light }} />
                      {tCat(item.category, lang)}
                      <span className="font-mono text-[10px] text-[#78756E]">({item.assassinCount})</span>
                    </span>
                    <span className="font-mono text-[12px] font-semibold tabular-nums text-[#0C0C0E] dark:text-[#F5F4F0]">
                      {formatMoney(item.annualizedDrainBase, cur, { decimals: 0 })}
                      <span className="ml-1 text-[10px] text-[#78756E]">{item.sharePct.toFixed(0)}%</span>
                    </span>
                  </div>
                  <div className="mt-1 flex h-1.5 w-full overflow-hidden bg-[#EFECE4] dark:bg-[#1E1E24]">
                    <div
                      style={{ width: `${Math.max(4, item.sharePct)}%` }}
                      className="flex h-full overflow-hidden"
                    >
                      {activeRatio > 0 && (
                        <div
                          style={{ width: `${activeRatio * 100}%`, backgroundColor: swatch.light }}
                          className="h-full"
                        />
                      )}
                      {activeRatio < 1 && (
                        <div
                          style={{ width: `${(1 - activeRatio) * 100}%` }}
                          className="h-full bg-[#15803D] dark:bg-[#22C55E]"
                        />
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Offline Export & Share Suite */}
      <section className="border border-[#E2DFD7] bg-white p-4 dark:border-[#242429] dark:bg-[#111114]">
        <h2 className="border-b border-[#E2DFD7] pb-2 font-mono text-[11px] font-bold uppercase tracking-widest text-[#0C0C0E] dark:border-[#242429] dark:text-[#F5F4F0]">
          {copy.exportTitle}
        </h2>
        <div className="mt-3 space-y-1.5">
          <button
            type="button"
            onClick={onOpenShareCard}
            className="flex w-full items-center justify-between bg-[#0C0C0E] px-3 py-2 text-[12px] font-semibold text-[#F7F6F2] transition-opacity hover:opacity-85 dark:bg-[#F5F4F0] dark:text-[#09090B]"
          >
            <span className="inline-flex items-center gap-2">
              <ImageIcon className="h-3.5 w-3.5" />
              {copy.exportPng}
            </span>
            <span className="font-mono text-[10px] opacity-75">4:5 · 16:9</span>
          </button>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onExportMarkdown}
              className="flex items-center gap-1.5 border border-[#E2DFD7] bg-[#F7F6F2] px-2.5 py-1.5 text-[11.5px] font-medium text-[#272623] hover:border-[#0C0C0E] dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#D4D4D8]"
            >
              <FileText className="h-3.5 w-3.5" />
              Markdown
            </button>
            <button
              type="button"
              onClick={onExportCsv}
              className="flex items-center gap-1.5 border border-[#E2DFD7] bg-[#F7F6F2] px-2.5 py-1.5 text-[11.5px] font-medium text-[#272623] hover:border-[#0C0C0E] dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#D4D4D8]"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Excel CSV
            </button>
            <button
              type="button"
              onClick={onExportJson}
              className="flex items-center gap-1.5 border border-[#E2DFD7] bg-[#F7F6F2] px-2.5 py-1.5 text-[11.5px] font-medium text-[#272623] hover:border-[#0C0C0E] dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#D4D4D8]"
            >
              <Download className="h-3.5 w-3.5" />
              Audit JSON
            </button>
            <button
              type="button"
              onClick={onExportIcs}
              className="flex items-center gap-1.5 border border-[#E2DFD7] bg-[#F7F6F2] px-2.5 py-1.5 text-[11.5px] font-medium text-[#272623] hover:border-[#0C0C0E] dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#D4D4D8]"
            >
              <Calendar className="h-3.5 w-3.5" />
              Calendar .ICS
            </button>
          </div>
        </div>
      </section>
    </aside>
  );
};
