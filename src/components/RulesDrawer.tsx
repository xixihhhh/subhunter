import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  EyeOff,
  GitMerge,
  Pin,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  addIgnoredRule,
  countActiveCustomRules,
  createEmptyRulesBundle,
  parseCustomRulesJson,
  removeCustomRule,
  serializeCustomRulesJson,
  upsertAliasRule,
  upsertPinnedCadenceRule,
  type CustomRulesBundle,
  type ForcedCadence,
} from '../engine/custom-rules';
import type { UiLang } from '../engine/types';

export interface RulesDrawerPrefill {
  tab?: 'alias' | 'pinned' | 'ignored';
  pattern?: string;
  targetName?: string;
  cadence?: ForcedCadence;
}

interface RulesDrawerProps {
  open: boolean;
  onClose: () => void;
  rules: CustomRulesBundle;
  lang: UiLang;
  prefill?: RulesDrawerPrefill | null;
  onChangeRules: (next: CustomRulesBundle, toastMsg?: string) => void;
}

export const RulesDrawer: React.FC<RulesDrawerProps> = ({
  open,
  onClose,
  rules,
  lang,
  prefill,
  onChangeRules,
}) => {
  const isZh = lang === 'zh';
  const [tab, setTab] = useState<'alias' | 'pinned' | 'ignored'>('alias');
  const [aliasPatterns, setAliasPatterns] = useState('');
  const [aliasTarget, setAliasTarget] = useState('');
  const [pinPattern, setPinPattern] = useState('');
  const [pinCadence, setPinCadence] = useState<ForcedCadence>('monthly');
  const [ignorePattern, setIgnorePattern] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open || !prefill) return;
    if (prefill.tab) setTab(prefill.tab);
    if (prefill.tab === 'alias' && prefill.pattern) {
      setAliasPatterns(prefill.pattern);
      setAliasTarget(prefill.targetName ?? '');
    } else if (prefill.tab === 'pinned' && prefill.pattern) {
      setPinPattern(prefill.pattern);
      if (prefill.cadence) setPinCadence(prefill.cadence);
    } else if (prefill.tab === 'ignored' && prefill.pattern) {
      setIgnorePattern(prefill.pattern);
    }
  }, [open, prefill]);

  if (!open) return null;

  const totalRules = countActiveCustomRules(rules);

  const handleAddAlias = (e: React.FormEvent) => {
    e.preventDefault();
    const parts = aliasPatterns
      .split(/[,，;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const target = aliasTarget.trim();
    if (parts.length === 0 || !target) return;
    const next = upsertAliasRule(rules, parts, target);
    onChangeRules(
      next,
      isZh ? `已添加商户合并规则 → ${target}` : `Merged ${parts.length} pattern(s) → ${target}`
    );
    setAliasPatterns('');
    setAliasTarget('');
  };

  const handleAddPin = (e: React.FormEvent) => {
    e.preventDefault();
    const pat = pinPattern.trim();
    if (!pat) return;
    const next = upsertPinnedCadenceRule(rules, pat, pinCadence, pat);
    onChangeRules(
      next,
      isZh ? `已强制标记「${pat}」为周期订阅` : `Pinned "${pat}" as ${pinCadence} recurring`
    );
    setPinPattern('');
  };

  const handleAddIgnore = (e: React.FormEvent) => {
    e.preventDefault();
    const pat = ignorePattern.trim();
    if (!pat) return;
    const next = addIgnoredRule(rules, pat, pat);
    onChangeRules(
      next,
      isZh ? `已忽略误报商户「${pat}」` : `Added ignore rule for "${pat}"`
    );
    setIgnorePattern('');
  };

  const handleExportJson = () => {
    const json = serializeCustomRulesJson(rules);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'subhunter-rules.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImportFile = async (file: File) => {
    setImportError(null);
    const text = await file.text();
    const parsed = parseCustomRulesJson(text, rules);
    if (!parsed.ok || !parsed.bundle) {
      setImportError(
        isZh
          ? `规则文件格式无效：${parsed.error ?? '请检查 JSON 结构'}`
          : `Invalid rules JSON: ${parsed.error ?? 'check file format'}`
      );
      return;
    }
    onChangeRules(
      parsed.bundle,
      isZh
        ? `已从本地导入 ${parsed.importedCount} 条自定义规则`
        : `Imported ${parsed.importedCount} local custom rule(s)`
    );
  };

  const cadenceLabel = (c: ForcedCadence) => {
    if (c === 'monthly') return isZh ? '每月 (Monthly)' : 'Monthly';
    if (c === 'quarterly') return isZh ? '每季 (Quarterly)' : 'Quarterly';
    return isZh ? '每年 (Yearly)' : 'Yearly';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]"
      onClick={onClose}
      data-testid="rules-drawer-backdrop"
    >
      <div
        className="flex h-full w-full max-w-lg flex-col border-l border-[#E2DFD7] bg-[#F7F6F2] dark:border-[#242429] dark:bg-[#09090B]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={isZh ? '本地自定义规则引擎' : 'Custom Local Rules Engine'}
        data-testid="rules-drawer"
      >
        {/* Header */}
        <div className="flex items-start justify-between border-b-2 border-[#0C0C0E] bg-white px-5 py-4 dark:border-[#3F3F46] dark:bg-[#111114]">
          <div>
            <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#DC2626] dark:text-[#F87171]">
              LOCAL RULES ENGINE · ZERO CLOUD
            </div>
            <h2 className="mt-0.5 font-serif text-[19px] font-bold text-[#0C0C0E] dark:text-[#F5F4F0]">
              {isZh ? '自定义本地规则' : 'Custom Local Rules'}
              <span className="ml-2 font-mono text-[12px] font-normal text-[#78756E]">({totalRules})</span>
            </h2>
            <p className="mt-1 text-[12px] text-[#5C5A54] dark:text-[#A1A1AA]">
              {isZh
                ? '合并别名商户、忽略房租/餐费等误报、或手动指定月/季/年周期。全部仅存于本地 localStorage。'
                : 'Merge merchant aliases, ignore false positives (e.g. lunch/rent), or pin Monthly/Quarterly/Yearly cycles — 100% local.'}
            </p>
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

        {/* 3 Rule Mode Tabs */}
        <div className="grid grid-cols-3 border-b border-[#E2DFD7] bg-white px-4 py-2.5 gap-1.5 dark:border-[#242429] dark:bg-[#111114]">
          {(
            [
              ['alias', isZh ? `商户合并 (${rules.aliases.length})` : `Merge (${rules.aliases.length})`, GitMerge],
              ['pinned', isZh ? `标周期 (${rules.pinnedCadences.length})` : `Pin Cycle (${rules.pinnedCadences.length})`, Pin],
              ['ignored', isZh ? `已忽略 (${rules.ignored.length})` : `Ignored (${rules.ignored.length})`, EyeOff],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`inline-flex items-center justify-center gap-1 border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                tab === key
                  ? 'border-[#0C0C0E] bg-[#0C0C0E] text-[#F7F6F2] dark:border-[#F5F4F0] dark:bg-[#F5F4F0] dark:text-[#09090B]'
                  : 'border-[#E2DFD7] bg-[#F7F6F2] text-[#4A4945] hover:border-[#0C0C0E] dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#A1A1AA]'
              }`}
            >
              <Icon className="h-3 w-3 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {tab === 'alias' && (
            <>
              <form
                onSubmit={handleAddAlias}
                className="space-y-3 border border-[#E2DFD7] bg-white p-4 dark:border-[#242429] dark:bg-[#111114]"
              >
                <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#78756E]">
                  {isZh ? '新建商户合并 / 别名规则' : 'ADD MERCHANT ALIAS / MERGE'}
                </div>
                <label className="block text-[11.5px]">
                  <span className="font-medium text-[#3F3E3A] dark:text-[#D4D4D8]">
                    {isZh ? '原始商户关键词（多个用逗号分隔）' : 'Raw merchant patterns (comma-separated)'}
                  </span>
                  <input
                    type="text"
                    value={aliasPatterns}
                    onChange={(e) => setAliasPatterns(e.target.value)}
                    placeholder="APPLE.COM/BILL, Apple Services"
                    className="mt-1 w-full border border-[#E2DFD7] bg-[#F7F6F2] px-2.5 py-1.5 font-mono text-[12px] focus:border-[#0C0C0E] focus:outline-none dark:border-[#2C2C33] dark:bg-[#18181C]"
                  />
                </label>
                <label className="block text-[11.5px]">
                  <span className="font-medium text-[#3F3E3A] dark:text-[#D4D4D8]">
                    {isZh ? '合并后的统一名称' : 'Unified target merchant name'}
                  </span>
                  <input
                    type="text"
                    value={aliasTarget}
                    onChange={(e) => setAliasTarget(e.target.value)}
                    placeholder="Apple Services"
                    className="mt-1 w-full border border-[#E2DFD7] bg-[#F7F6F2] px-2.5 py-1.5 text-[12px] focus:border-[#0C0C0E] focus:outline-none dark:border-[#2C2C33] dark:bg-[#18181C]"
                  />
                </label>
                <button
                  type="submit"
                  className="inline-flex w-full items-center justify-center gap-1.5 bg-[#0C0C0E] px-3 py-2 text-[12px] font-semibold text-[#F7F6F2] hover:opacity-85 dark:bg-[#F5F4F0] dark:text-[#09090B]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {isZh ? '保存合并规则并立即重算' : 'Save Alias Rule & Recalculate'}
                </button>
              </form>

              <div className="space-y-2">
                {rules.aliases.length === 0 ? (
                  <p className="border border-dashed border-[#D4D0C5] p-4 text-center text-[12px] text-[#78756E] dark:border-[#2C2C33]">
                    {isZh
                      ? '暂无合并规则。可将不同银行账单中的同一商户（如 APPLE.COM/BILL 与 Apple Services）归并计算。'
                      : 'No alias rules yet. Map messy bank names like "APPLE.COM/BILL" + "Apple Services" into one merchant.'}
                  </p>
                ) : (
                  rules.aliases.map((rule) => (
                    <div
                      key={rule.id}
                      className="flex items-start justify-between gap-2 border border-[#E2DFD7] bg-white p-3 dark:border-[#242429] dark:bg-[#111114]"
                    >
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-bold text-[#0C0C0E] dark:text-[#F5F4F0]">
                          → {rule.targetName}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {rule.patterns.map((p) => (
                            <span
                              key={p}
                              className="border border-[#E2DFD7] bg-[#F7F6F2] px-1.5 py-0.5 font-mono text-[10px] text-[#4A4945] dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#A1A1AA]"
                            >
                              {p}
                            </span>
                          ))}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onChangeRules(removeCustomRule(rules, 'alias', rule.id))}
                        aria-label="Remove alias rule"
                        className="border border-[#E2DFD7] p-1 text-[#78756E] hover:border-[#DC2626] hover:text-[#DC2626] dark:border-[#2C2C33]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {tab === 'pinned' && (
            <>
              <form
                onSubmit={handleAddPin}
                className="space-y-3 border border-[#E2DFD7] bg-white p-4 dark:border-[#242429] dark:bg-[#111114]"
              >
                <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#78756E]">
                  {isZh ? '手动指定扣费周期' : 'PIN / FORCE RECURRING CADENCE'}
                </div>
                <label className="block text-[11.5px]">
                  <span className="font-medium text-[#3F3E3A] dark:text-[#D4D4D8]">
                    {isZh ? '商户名或关键词' : 'Merchant name or pattern'}
                  </span>
                  <input
                    type="text"
                    value={pinPattern}
                    onChange={(e) => setPinPattern(e.target.value)}
                    placeholder={isZh ? '例如：Domain Renewal 或 健身年卡' : 'e.g. Cloud Server or Gym Club'}
                    className="mt-1 w-full border border-[#E2DFD7] bg-[#F7F6F2] px-2.5 py-1.5 text-[12px] focus:border-[#0C0C0E] focus:outline-none dark:border-[#2C2C33] dark:bg-[#18181C]"
                  />
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['monthly', 'quarterly', 'annual'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setPinCadence(c)}
                      className={`border py-1.5 font-mono text-[11px] font-semibold ${
                        pinCadence === c
                          ? 'border-[#0C0C0E] bg-[#0C0C0E] text-[#F7F6F2] dark:border-[#F5F4F0] dark:bg-[#F5F4F0] dark:text-[#09090B]'
                          : 'border-[#E2DFD7] bg-[#F7F6F2] text-[#4A4945] dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#A1A1AA]'
                      }`}
                    >
                      {c === 'monthly'
                        ? isZh
                          ? '每月'
                          : 'Monthly'
                        : c === 'quarterly'
                          ? isZh
                            ? '每季'
                            : 'Quarterly'
                          : isZh
                            ? '每年'
                            : 'Yearly'}
                    </button>
                  ))}
                </div>
                <button
                  type="submit"
                  className="inline-flex w-full items-center justify-center gap-1.5 bg-[#0C0C0E] px-3 py-2 text-[12px] font-semibold text-[#F7F6F2] hover:opacity-85 dark:bg-[#F5F4F0] dark:text-[#09090B]"
                >
                  <Pin className="h-3.5 w-3.5" />
                  {isZh ? '强制标为周期订阅' : 'Pin Recurring Cycle'}
                </button>
              </form>

              <div className="space-y-2">
                {rules.pinnedCadences.length === 0 ? (
                  <p className="border border-dashed border-[#D4D0C5] p-4 text-center text-[12px] text-[#78756E] dark:border-[#2C2C33]">
                    {isZh
                      ? '暂无手动周期规则。即使账单中仅出现 1 次年费或扣款日期不规律，也可在此强制纳入订阅雷达。'
                      : 'No pinned cycle rules yet. Force-mark any 1-off annual fee or irregular charge as Monthly/Quarterly/Yearly.'}
                  </p>
                ) : (
                  rules.pinnedCadences.map((rule) => (
                    <div
                      key={rule.id}
                      className="flex items-center justify-between gap-2 border border-[#E2DFD7] bg-white p-3 dark:border-[#242429] dark:bg-[#111114]"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[12.5px] font-bold text-[#0C0C0E] dark:text-[#F5F4F0]">
                          {rule.label || rule.pattern}
                        </div>
                        <div className="mt-0.5 font-mono text-[10.5px] text-[#15803D] dark:text-[#4ADE80]">
                          PINNED → {cadenceLabel(rule.cadence)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onChangeRules(removeCustomRule(rules, 'pinned', rule.id))}
                        aria-label="Remove pinned rule"
                        className="border border-[#E2DFD7] p-1 text-[#78756E] hover:border-[#DC2626] hover:text-[#DC2626] dark:border-[#2C2C33]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {tab === 'ignored' && (
            <>
              <form
                onSubmit={handleAddIgnore}
                className="space-y-3 border border-[#E2DFD7] bg-white p-4 dark:border-[#242429] dark:bg-[#111114]"
              >
                <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#78756E]">
                  {isZh ? '忽略误报商户' : 'IGNORE FALSE-POSITIVE RECURRING ITEM'}
                </div>
                <label className="block text-[11.5px]">
                  <span className="font-medium text-[#3F3E3A] dark:text-[#D4D4D8]">
                    {isZh ? '商户名或关键词（如房租、食堂午餐、水电费）' : 'Merchant name or keyword (e.g. Rent, Weekly Lunch)'}
                  </span>
                  <input
                    type="text"
                    value={ignorePattern}
                    onChange={(e) => setIgnorePattern(e.target.value)}
                    placeholder={isZh ? '例如：物业费 / 食堂午餐' : 'e.g. Apartment Rent / Office Lunch'}
                    className="mt-1 w-full border border-[#E2DFD7] bg-[#F7F6F2] px-2.5 py-1.5 text-[12px] focus:border-[#0C0C0E] focus:outline-none dark:border-[#2C2C33] dark:bg-[#18181C]"
                  />
                </label>
                <button
                  type="submit"
                  className="inline-flex w-full items-center justify-center gap-1.5 bg-[#0C0C0E] px-3 py-2 text-[12px] font-semibold text-[#F7F6F2] hover:opacity-85 dark:bg-[#F5F4F0] dark:text-[#09090B]"
                >
                  <EyeOff className="h-3.5 w-3.5" />
                  {isZh ? '添加到忽略名单' : 'Add Ignore Rule'}
                </button>
              </form>

              <div className="space-y-2">
                {rules.ignored.length === 0 ? (
                  <p className="border border-dashed border-[#D4D0C5] p-4 text-center text-[12px] text-[#78756E] dark:border-[#2C2C33]">
                    {isZh
                      ? '暂无忽略规则。点击任意刺客卡片上的「忽略」即可一键屏蔽非订阅周期消费。'
                      : 'No ignored items. Click Ignore on any subscription row to exclude false positives like rent or weekly lunch.'}
                  </p>
                ) : (
                  rules.ignored.map((rule) => (
                    <div
                      key={rule.id}
                      className="flex items-center justify-between gap-2 border border-[#E2DFD7] bg-white p-3 dark:border-[#242429] dark:bg-[#111114]"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[12.5px] font-semibold text-[#0C0C0E] dark:text-[#F5F4F0]">
                          {rule.label || rule.pattern}
                        </div>
                        <div className="font-mono text-[10px] text-[#78756E]">{rule.pattern}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onChangeRules(removeCustomRule(rules, 'ignored', rule.id))}
                        className="border border-[#E2DFD7] px-2 py-1 font-mono text-[10px] font-semibold text-[#15803D] hover:border-[#15803D] dark:border-[#2C2C33] dark:text-[#4ADE80]"
                      >
                        {isZh ? '恢复' : 'Restore'}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {importError && (
            <div className="border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[11.5px] text-[#DC2626] dark:border-[#EF4444]/35 dark:bg-[#EF4444]/15 dark:text-[#FCA5A5]">
              {importError}
            </div>
          )}
        </div>

        {/* Footer: 1-click Export / Import subhunter-rules.json */}
        <div className="border-t border-[#E2DFD7] bg-white p-4 dark:border-[#242429] dark:bg-[#111114]">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void handleImportFile(file);
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex flex-1 items-center justify-center gap-1.5 border border-[#0C0C0E] bg-[#0C0C0E] px-3 py-2 font-mono text-[11px] font-semibold text-[#F7F6F2] hover:opacity-85 dark:border-[#F5F4F0] dark:bg-[#F5F4F0] dark:text-[#09090B]"
            >
              <Download className="h-3.5 w-3.5" />
              {isZh ? '导出 rules.json' : 'Export rules.json'}
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 border border-[#E2DFD7] bg-[#F7F6F2] px-3 py-2 font-mono text-[11px] font-semibold text-[#0C0C0E] hover:border-[#0C0C0E] dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#F5F4F0]"
            >
              <Upload className="h-3.5 w-3.5" />
              {isZh ? '导入 rules.json' : 'Import rules.json'}
            </button>
            {totalRules > 0 && (
              <button
                type="button"
                onClick={() =>
                  onChangeRules(
                    createEmptyRulesBundle(),
                    isZh ? '已清空所有本地自定义规则' : 'Cleared all local custom rules'
                  )
                }
                className="border border-[#FECACA] px-2.5 py-2 font-mono text-[11px] font-semibold text-[#DC2626] hover:bg-[#FEF2F2] dark:border-[#EF4444]/35 dark:text-[#F87171]"
              >
                {isZh ? '清空' : 'Clear'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
