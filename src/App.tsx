import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  BarChart3,
  CalendarClock,
  Download,
  Grid,
  Image as ImageIcon,
  Keyboard,
  Languages,
  ListChecks,
  Moon,
  RotateCcw,
  Scissors,
  Search,
  SlidersHorizontal,
  Sun,
  Table2,
  X,
} from 'lucide-react';
import { AssassinCard } from './components/AssassinCard';
import { BrandMark } from './components/BrandMark';
import { CategoryBreakdownChart } from './components/CategoryBreakdownChart';
import { HeatmapPanel } from './components/HeatmapPanel';
import { IntakeRail } from './components/IntakeRail';
import {
  CalibrationDrawer,
  ColumnMapperModal,
  DedupDrawer,
  PwaInstallModal,
  ShareCardModal,
  ShortcutsModal,
} from './components/ModalsAndDrawers';
import { RenewalsPanel } from './components/RenewalsPanel';
import { TransactionsLedger } from './components/TransactionsLedger';
import {
  analyzeStatements,
  buildCnDemoFiles,
  buildGlobalDemoFiles,
  createDefaultConfig,
  exportAssassinsCsv,
  exportAuditJson,
  exportAuditMarkdown,
  exportRenewalsIcs,
  formatMoney,
  SUPPORTED_CURRENCIES,
  type CurrencyCode,
  type CustomColumnMapping,
  type DetectionConfig,
  type MerchantCategory,
  type ParsedStatementResult,
  type StatementFileInput,
  type TrapType,
  type UiLang,
} from './engine/index';
import { tCat, tTrap, UI_COPY } from './i18n/dict';

type ActiveTab = 'assassins' | 'categories' | 'heatmap' | 'renewals' | 'ledger';
type AssassinFilter = 'all' | 'trapped' | 'killed' | TrapType;
type SortMode = 'drain' | 'risk' | 'hike' | 'next';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const STORAGE_KILLED = 'subhunter_killed_ids_v1';
const STORAGE_CONFIG = 'subhunter_config_v1';
const STORAGE_PREFS = 'subhunter_prefs_v1';

function readInitialQueryParams(): URLSearchParams {
  if (typeof window === 'undefined') return new URLSearchParams();
  return new URLSearchParams(window.location.search);
}

function downloadBlob(content: string, fileName: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function App() {
  const params = useMemo(() => readInitialQueryParams(), []);

  // Persisted preferences (overridable by URL query params for sharing / deterministic testing)
  const [lang, setLang] = useState<UiLang>(() => {
    const q = params.get('lang');
    if (q === 'en' || q === 'zh') return q;
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_PREFS) || '{}');
      if (saved.lang === 'en' || saved.lang === 'zh') return saved.lang;
    } catch {}
    return 'zh';
  });

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const q = params.get('theme');
    if (q === 'dark' || q === 'light') return q;
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_PREFS) || '{}');
      if (saved.theme === 'dark' || saved.theme === 'light') return saved.theme;
    } catch {}
    return 'light';
  });

  const initialDemo = params.get('demo') === 'global' ? 'global' : 'cn';

  const [demoSource, setDemoSource] = useState<'cn' | 'global' | null>(
    params.get('demo') === 'empty' ? null : initialDemo
  );

  const [files, setFiles] = useState<StatementFileInput[]>(() => {
    if (params.get('demo') === 'empty') return [];
    return initialDemo === 'global' ? buildGlobalDemoFiles() : buildCnDemoFiles();
  });

  const [config, setConfig] = useState<DetectionConfig>(() => {
    const baseCur: CurrencyCode = initialDemo === 'global' ? 'USD' : 'CNY';
    const def = createDefaultConfig(baseCur);
    if (params.get('demo')) return def;
    try {
      const raw = localStorage.getItem(STORAGE_CONFIG);
      if (raw) {
        const parsed = JSON.parse(raw);
        return { ...def, ...parsed, fxRates: { ...def.fxRates, ...(parsed.fxRates ?? {}) } };
      }
    } catch {}
    return def;
  });

  const [killedIds, setKilledIds] = useState<Set<string>>(() => {
    const qKilled = params.get('killed');
    if (qKilled) return new Set(qKilled.split(',').filter(Boolean));
    try {
      const raw = localStorage.getItem(STORAGE_KILLED);
      if (raw) return new Set(JSON.parse(raw));
    } catch {}
    return new Set();
  });

  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    const qTab = params.get('tab');
    if (qTab === 'categories' || qTab === 'heatmap' || qTab === 'renewals' || qTab === 'ledger') return qTab;
    return 'assassins';
  });

  const [filter, setFilter] = useState<AssassinFilter>('all');
  const [selectedCategory, setSelectedCategory] = useState<MerchantCategory | null>(null);
  const [sortMode, setSortMode] = useState<SortMode>('drain');
  const [search, setSearch] = useState('');

  // Drawers & Modals
  const [dedupOpen, setDedupOpen] = useState(params.get('modal') === 'dedup');
  const [shareOpen, setShareOpen] = useState(params.get('modal') === 'share');
  const [calibrationOpen, setCalibrationOpen] = useState(params.get('modal') === 'settings');
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(params.get('modal') === 'install');
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia?.('(display-mode: standalone)').matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
    );
  });
  const [mapperTarget, setMapperTarget] = useState<ParsedStatementResult | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  // Apply dark mode class synchronously before paint on <html>
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [theme]);

  // Persist prefs, config, killedIds locally
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PREFS, JSON.stringify({ lang, theme }));
    } catch {}
  }, [lang, theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CONFIG, JSON.stringify(config));
    } catch {}
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KILLED, JSON.stringify(Array.from(killedIds)));
    } catch {}
  }, [killedIds]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2600);
  }, []);

  // Run deterministic offline financial analytics engine
  const { report, parsedFiles } = useMemo(() => analyzeStatements(files, config), [files, config]);

  // Capture PWA beforeinstallprompt & appinstalled lifecycle events
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setDeferredInstallPrompt(null);
      setIsStandalone(true);
      setInstallModalOpen(false);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      if (e.key === 'Escape') {
        setDedupOpen(false);
        setShareOpen(false);
        setCalibrationOpen(false);
        setShortcutsOpen(false);
        setInstallModalOpen(false);
        setMapperTarget(null);
        return;
      }

      if (inInput) return;

      if (e.key === '/') {
        e.preventDefault();
        setActiveTab('assassins');
        setTimeout(() => searchInputRef.current?.focus(), 0);
      } else if (e.key === '1') setActiveTab('assassins');
      else if (e.key === '2') setActiveTab('categories');
      else if (e.key === '3') setActiveTab('heatmap');
      else if (e.key === '4') setActiveTab('renewals');
      else if (e.key === '5') setActiveTab('ledger');
      else if (e.key === 't' || e.key === 'T') setTheme((v) => (v === 'light' ? 'dark' : 'light'));
      else if (e.key === 'l' || e.key === 'L') setLang((v) => (v === 'zh' ? 'en' : 'zh'));
      else if (e.key === 'd' || e.key === 'D') setDedupOpen((v) => !v);
      else if (e.key === 's' || e.key === 'S') setShareOpen((v) => !v);
      else if (e.key === 'g' || e.key === 'G') setCalibrationOpen((v) => !v);
      else if (e.key === '?') setShortcutsOpen((v) => !v);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const copy = UI_COPY[lang];
  const isZh = lang === 'zh';
  const cur = report.baseCurrency;

  // Derived KPI metrics
  const killedCount = report.assassins.filter((a) => killedIds.has(a.id)).length;
  const savedThisYearBase = report.assassins
    .filter((a) => killedIds.has(a.id))
    .reduce((acc, a) => acc + a.annualizedDrainBase, 0);
  const totalTraps =
    report.trapCounts.trial_to_paid +
    report.trapCounts.stealth_price_hike +
    report.trapCounts.cross_platform_duplicate +
    report.trapCounts.micro_deduction_cluster;

  const filteredAssassins = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = report.assassins.filter((a) => {
      if (selectedCategory && a.category !== selectedCategory) return false;
      if (filter === 'trapped' && a.traps.length === 0) return false;
      if (filter === 'killed' && !killedIds.has(a.id)) return false;
      if (
        (filter === 'trial_to_paid' ||
          filter === 'stealth_price_hike' ||
          filter === 'cross_platform_duplicate' ||
          filter === 'micro_deduction_cluster') &&
        !a.traps.some((t) => t.type === filter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        a.merchantNameEn.toLowerCase().includes(q) ||
        a.merchantNameZh.toLowerCase().includes(q) ||
        a.platforms.some((p) => p.includes(q)) ||
        a.transactions.some((tx) => tx.merchantRaw.toLowerCase().includes(q) || tx.description.toLowerCase().includes(q))
      );
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortMode === 'drain') return b.annualizedDrainBase - a.annualizedDrainBase;
      if (sortMode === 'risk') return b.riskScore - a.riskScore || b.annualizedDrainBase - a.annualizedDrainBase;
      if (sortMode === 'hike') {
        const aHike = Math.max(0, ...a.traps.map((t) => t.priceChange?.deltaPct ?? 0));
        const bHike = Math.max(0, ...b.traps.map((t) => t.priceChange?.deltaPct ?? 0));
        return bHike - aHike || b.annualizedDrainBase - a.annualizedDrainBase;
      }
      return a.nextExpectedDate.localeCompare(b.nextExpectedDate);
    });
    return sorted;
  }, [report.assassins, filter, selectedCategory, sortMode, search, killedIds]);

  const handleToggleKill = (id: string) => {
    setKilledIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleKillAllTraps = () => {
    const trapIds = report.assassins.filter((a) => a.traps.length > 0).map((a) => a.id);
    setKilledIds((prev) => new Set([...prev, ...trapIds]));
    showToast(isZh ? `已标记 ${trapIds.length} 个高危刺客为已斩杀` : `Marked ${trapIds.length} trapped assassins as killed`);
  };

  const handleIgnoreMerchant = (merchantId: string) => {
    setConfig((prev) => ({
      ...prev,
      ignoredMerchantIds: Array.from(new Set([...prev.ignoredMerchantIds, merchantId])),
    }));
    showToast(isZh ? '已将该商户移出订阅雷达（可在参数设置中恢复）' : 'Merchant ignored (restorable in Calibration)');
  };

  const handleAddFiles = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;

    const loaded: StatementFileInput[] = await Promise.all(
      arr.map(async (f, i) => ({
        id: `usr_${Date.now()}_${i}_${f.name}`,
        name: f.name,
        content: new Uint8Array(await f.arrayBuffer()),
      }))
    );

    // If currently in demo mode, replace demo files cleanly with the user's real files
    setFiles((prev) => (demoSource ? loaded : [...prev, ...loaded]));
    setDemoSource(null);

    // Check if any newly added file needs manual column mapping
    const previewAnalysis = analyzeStatements(loaded, config);
    const needsMap = previewAnalysis.parsedFiles.find((p) => p.needsManualMapping);
    if (needsMap) {
      setMapperTarget(needsMap);
    }

    showToast(
      isZh
        ? `已离线解析 ${loaded.length} 份本地账单（零网络上传）`
        : `Parsed ${loaded.length} local statement(s) in RAM (zero upload)`
    );
  };

  const handleApplyMapping = (fileId: string, mapping: CustomColumnMapping) => {
    setFiles((prev) =>
      prev.map((f) => (f.id === fileId ? { ...f, customMapping: mapping, platformOverride: 'custom' } : f))
    );
    showToast(isZh ? '已应用自定义列映射并重新审计' : 'Custom CSV column mapping applied');
  };

  const handleRemoveFile = (fileId: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== fileId));
    if (files.length <= 1) setDemoSource(null);
  };

  const handleTriggerNativeInstall = async () => {
    if (!deferredInstallPrompt) {
      setInstallModalOpen(true);
      return;
    }
    try {
      await deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredInstallPrompt(null);
        setInstallModalOpen(false);
        showToast(isZh ? '已开始安装 SubHunter 离线桌面版' : 'Installing SubHunter Offline App');
      }
    } catch {
      setInstallModalOpen(true);
    }
  };

  const handleInstallButtonClick = () => {
    if (deferredInstallPrompt) {
      void handleTriggerNativeInstall();
    } else {
      setInstallModalOpen(true);
    }
  };

  const handleLoadCnDemo = () => {
    setFiles(buildCnDemoFiles());
    setDemoSource('cn');
    setConfig((prev) => ({ ...prev, baseCurrency: 'CNY', microMaxAmountBase: 15 }));
    setFilter('all');
    setSelectedCategory(null);
    showToast(isZh ? '已加载 12 个月微信+支付宝真实感账单' : 'Loaded 12-month CN Demo (WeChat + Alipay)');
  };

  const handleLoadGlobalDemo = () => {
    setFiles(buildGlobalDemoFiles());
    setDemoSource('global');
    setConfig((prev) => ({ ...prev, baseCurrency: 'USD', microMaxAmountBase: 5 }));
    setFilter('all');
    setSelectedCategory(null);
    showToast(isZh ? '已加载 12 个月 Chase+Apple Card 账单' : 'Loaded 12-month Global Demo (Chase + Apple Card)');
  };

  const handleCurrencyChange = (nextCur: CurrencyCode) => {
    const defaultMicro: Record<CurrencyCode, number> = {
      CNY: 15,
      USD: 5,
      EUR: 5,
      GBP: 4,
      JPY: 600,
      HKD: 16,
    };
    setConfig((prev) => ({
      ...prev,
      baseCurrency: nextCur,
      microMaxAmountBase: defaultMicro[nextCur] ?? 15,
    }));
  };

  const handleExportMd = () => {
    downloadBlob(exportAuditMarkdown(report, lang, killedIds), 'subhunter-audit-report.md', 'text/markdown;charset=utf-8');
    showToast(isZh ? '已导出 Markdown 审计报告' : 'Exported Markdown audit report');
  };
  const handleExportCsv = () => {
    downloadBlob(exportAssassinsCsv(report, lang, killedIds), 'subhunter-assassins.csv', 'text/csv;charset=utf-8');
    showToast(isZh ? '已导出 Excel CSV 清单' : 'Exported Excel CSV');
  };
  const handleExportJson = () => {
    downloadBlob(exportAuditJson(report, killedIds), 'subhunter-audit.json', 'application/json;charset=utf-8');
    showToast(isZh ? '已导出结构化 JSON 数据' : 'Exported Audit JSON');
  };
  const handleExportIcs = () => {
    downloadBlob(exportRenewalsIcs(report, lang, killedIds), 'subhunter-renewals.ics', 'text/calendar;charset=utf-8');
    showToast(isZh ? '已导出 .ICS 续费提醒日历（提前3天提醒）' : 'Exported .ICS renewal reminder calendar');
  };

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#0C0C0E] dark:bg-[#09090B] dark:text-[#F5F4F0]">
      {/* ================= BROADSHEET MASTHEAD HEADER ================= */}
      <header className="sticky top-0 z-30 border-b-2 border-[#0C0C0E] bg-[#F7F6F2]/95 backdrop-blur-sm dark:border-[#3F3F46] dark:bg-[#09090B]/95">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
          {/* Left: Bespoke Brand Mark + Masthead Title */}
          <div className="flex items-center gap-3">
            <BrandMark size={28} className="shrink-0 text-[#0C0C0E] dark:text-[#F5F4F0]" />
            <div className="leading-none">
              <div className="flex items-baseline gap-2">
                <span className="font-serif text-[19px] font-bold tracking-tight">SUBHUNTER</span>
                <span className="text-[12px] font-semibold text-[#5C5A54] dark:text-[#A1A1AA]">
                  {copy.brandSub}
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-wider text-[#15803D] dark:text-[#4ADE80]">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#15803D] dark:bg-[#22C55E]" />
                {copy.offlineBadge}
              </div>
            </div>
          </div>

          {/* Center: Quick Dataset Pill (Desktop) */}
          <div className="hidden items-center gap-1 border border-[#E2DFD7] bg-white p-0.5 lg:flex dark:border-[#242429] dark:bg-[#111114]">
            <button
              type="button"
              onClick={handleLoadCnDemo}
              className={`px-2.5 py-1 text-[11px] font-medium transition-colors ${
                demoSource === 'cn'
                  ? 'bg-[#0C0C0E] text-[#F7F6F2] dark:bg-[#F5F4F0] dark:text-[#09090B]'
                  : 'text-[#5C5A54] hover:text-[#0C0C0E] dark:text-[#A1A1AA]'
              }`}
            >
              {copy.demoCnBtn}
            </button>
            <button
              type="button"
              onClick={handleLoadGlobalDemo}
              className={`px-2.5 py-1 text-[11px] font-medium transition-colors ${
                demoSource === 'global'
                  ? 'bg-[#0C0C0E] text-[#F7F6F2] dark:bg-[#F5F4F0] dark:text-[#09090B]'
                  : 'text-[#5C5A54] hover:text-[#0C0C0E] dark:text-[#A1A1AA]'
              }`}
            >
              {copy.demoGlobalBtn}
            </button>
          </div>

          {/* Right: Currency, Lang, Theme, Calibration, Shortcuts, Share CTA */}
          <div className="flex items-center gap-1.5">
            <select
              aria-label="Base Currency"
              value={config.baseCurrency}
              onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
              className="h-8 border border-[#E2DFD7] bg-white px-2 font-mono text-[11px] font-bold text-[#0C0C0E] focus:border-[#0C0C0E] focus:outline-none dark:border-[#242429] dark:bg-[#111114] dark:text-[#F5F4F0]"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setLang((v) => (v === 'zh' ? 'en' : 'zh'))}
              title="Toggle 简体中文 / English (L)"
              className="inline-flex h-8 items-center gap-1 border border-[#E2DFD7] bg-white px-2 font-mono text-[11px] font-semibold text-[#0C0C0E] hover:border-[#0C0C0E] dark:border-[#242429] dark:bg-[#111114] dark:text-[#F5F4F0]"
            >
              <Languages className="h-3.5 w-3.5" />
              {lang === 'zh' ? 'EN' : '中文'}
            </button>

            <button
              type="button"
              onClick={() => setTheme((v) => (v === 'light' ? 'dark' : 'light'))}
              title="Toggle Light / Dark Theme (T)"
              aria-label="Toggle theme"
              className="flex h-8 w-8 items-center justify-center border border-[#E2DFD7] bg-white text-[#0C0C0E] hover:border-[#0C0C0E] dark:border-[#242429] dark:bg-[#111114] dark:text-[#F5F4F0]"
            >
              {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => setCalibrationOpen(true)}
              title="Engine Calibration & Offline FX (G)"
              aria-label="Engine Settings"
              className="flex h-8 w-8 items-center justify-center border border-[#E2DFD7] bg-white text-[#0C0C0E] hover:border-[#0C0C0E] dark:border-[#242429] dark:bg-[#111114] dark:text-[#F5F4F0]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              title="Keyboard Shortcuts (?)"
              aria-label="Shortcuts"
              className="hidden h-8 w-8 items-center justify-center border border-[#E2DFD7] bg-white text-[#0C0C0E] hover:border-[#0C0C0E] sm:flex dark:border-[#242429] dark:bg-[#111114] dark:text-[#F5F4F0]"
            >
              <Keyboard className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={handleInstallButtonClick}
              title={isStandalone ? copy.installedAppBtn : copy.installAppBtn}
              className={`hidden h-8 items-center gap-1.5 border px-2.5 text-[11px] font-semibold transition-colors md:inline-flex ${
                isStandalone
                  ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] dark:border-[#22C55E]/35 dark:bg-[#22C55E]/10 dark:text-[#4ADE80]'
                  : 'border-[#E2DFD7] bg-white text-[#0C0C0E] hover:border-[#0C0C0E] dark:border-[#242429] dark:bg-[#111114] dark:text-[#F5F4F0]'
              }`}
            >
              <Download className="h-3.5 w-3.5" />
              <span>{isStandalone ? copy.installedAppBtn : copy.installAppBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => setShareOpen(true)}
              disabled={report.assassins.length === 0}
              className="inline-flex h-8 items-center gap-1.5 bg-[#0C0C0E] px-3 text-[11.5px] font-semibold text-[#F7F6F2] transition-opacity hover:opacity-85 disabled:opacity-40 dark:bg-[#F5F4F0] dark:text-[#09090B]"
            >
              <ImageIcon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{copy.shareCardBtn}</span>
            </button>
          </div>
        </div>
      </header>

      {/* ================= MAIN BROADSHEET CONTAINER ================= */}
      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6">
        {/* Subtle Editorial Demo Context Bar */}
        {demoSource && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border border-[#E2DFD7] bg-[#F0EEE7] px-3.5 py-2 text-[12px] text-[#3F3E3A] dark:border-[#242429] dark:bg-[#141418] dark:text-[#B4B2AA]">
            <span>{demoSource === 'cn' ? copy.demoBannerCn : copy.demoBannerGlobal}</span>
            <button
              type="button"
              onClick={() => {
                setFiles([]);
                setDemoSource(null);
              }}
              className="inline-flex shrink-0 items-center gap-1 border border-[#0C0C0E] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#0C0C0E] hover:bg-[#0C0C0E] hover:text-[#F7F6F2] dark:border-[#71717A] dark:text-[#F5F4F0]"
            >
              <X className="h-3 w-3" />
              {copy.clearAndUpload}
            </button>
          </div>
        )}

        {/* ================= 4-COLUMN ARCHITECTURAL KPI LEDGER STRIP ================= */}
        <section className="grid grid-cols-1 divide-y divide-[#E2DFD7] border border-[#E2DFD7] bg-white sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x dark:divide-[#242429] dark:border-[#242429] dark:bg-[#111114]">
          {/* Col 1: Annual Hidden Drain (Signal Vermilion) */}
          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#78756E]">
                {copy.kpiDrainLabel}
              </span>
              <span className="font-mono text-[10px] text-[#78756E] tabular-nums">
                {report.dateRange.start.slice(0, 7)}–{report.dateRange.end.slice(0, 7)}
              </span>
            </div>
            <div className="mt-2 font-mono text-[34px] font-bold leading-none tracking-tight tabular-nums text-[#DC2626] dark:text-[#EF4444]">
              {formatMoney(report.annualizedDrainBase, cur, { decimals: 0 })}
            </div>
            <p className="mt-2 text-[12px] text-[#5C5A54] tabular-nums dark:text-[#A1A1AA]">
              {copy.kpiDrainSub(formatMoney(report.monthlyDrainBase, cur, { decimals: 0 }), report.assassins.length)}
            </p>
          </div>

          {/* Col 2: Traps Caught */}
          <div className="border-t border-[#E2DFD7] p-4 sm:border-l sm:border-t-0 sm:p-5 lg:border-l-0 dark:border-[#242429]">
            <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#78756E]">
              {copy.kpiTrapsLabel}
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono text-[34px] font-bold leading-none tabular-nums text-[#0C0C0E] dark:text-[#F5F4F0]">
                {totalTraps}
              </span>
              <span className="font-mono text-[11px] font-semibold text-[#DC2626] dark:text-[#F87171]">
                {isZh ? '项高危警报' : 'ALERTS'}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {totalTraps === 0 ? (
                <span className="text-[12px] text-[#78756E]">{copy.kpiTrapsEmpty}</span>
              ) : (
                <>
                  {report.trapCounts.trial_to_paid > 0 && (
                    <span className="border border-[#FECACA] bg-[#FEF2F2] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#DC2626] dark:border-[#EF4444]/35 dark:bg-[#EF4444]/15 dark:text-[#F87171]">
                      {tTrap('trial_to_paid', lang, true)} ×{report.trapCounts.trial_to_paid}
                    </span>
                  )}
                  {report.trapCounts.stealth_price_hike > 0 && (
                    <span className="border border-[#FECACA] bg-[#FEF2F2] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#DC2626] dark:border-[#EF4444]/35 dark:bg-[#EF4444]/15 dark:text-[#F87171]">
                      {tTrap('stealth_price_hike', lang, true)} ×{report.trapCounts.stealth_price_hike}
                    </span>
                  )}
                  {report.trapCounts.cross_platform_duplicate > 0 && (
                    <span className="border border-[#FECACA] bg-[#FEF2F2] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#DC2626] dark:border-[#EF4444]/35 dark:bg-[#EF4444]/15 dark:text-[#F87171]">
                      {tTrap('cross_platform_duplicate', lang, true)} ×{report.trapCounts.cross_platform_duplicate}
                    </span>
                  )}
                  {report.trapCounts.micro_deduction_cluster > 0 && (
                    <span className="border border-[#D4D0C5] bg-[#F0EEE7] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#4A4945] dark:border-[#32323A] dark:bg-[#1E1E24] dark:text-[#B4B2AA]">
                      {tTrap('micro_deduction_cluster', lang, true)} ×{report.trapCounts.micro_deduction_cluster}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Col 3: Saved This Year (Cleared Forest) */}
          <div className="border-t border-[#E2DFD7] p-4 sm:p-5 lg:border-t-0 dark:border-[#242429]">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#15803D] dark:text-[#4ADE80]">
                {copy.kpiSavedLabel}
              </span>
              <Scissors className="h-3.5 w-3.5 text-[#15803D] dark:text-[#4ADE80]" />
            </div>
            <div className="mt-2 font-mono text-[34px] font-bold leading-none tracking-tight tabular-nums text-[#15803D] dark:text-[#22C55E]">
              {formatMoney(savedThisYearBase, cur, { decimals: 0 })}
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 text-[12px] text-[#5C5A54] dark:text-[#A1A1AA]">
              <span className="tabular-nums">{copy.kpiSavedSub(killedCount, report.assassins.length)}</span>
              {report.assassins.length > 0 && (
                <div className="h-1.5 w-16 bg-[#EFECE4] dark:bg-[#1E1E24]">
                  <div
                    style={{ width: `${Math.round((killedCount / report.assassins.length) * 100)}%` }}
                    className="h-full bg-[#15803D] transition-all dark:bg-[#22C55E]"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Col 4: Dedup Transparency (Clickable to open Drawer) */}
          <button
            type="button"
            onClick={() => setDedupOpen(true)}
            className="group border-t border-[#E2DFD7] p-4 text-left transition-colors hover:bg-[#FAF9F5] sm:border-l sm:p-5 lg:border-l-0 lg:border-t-0 dark:border-[#242429] dark:hover:bg-[#16161B]"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#78756E]">
                {copy.kpiDedupLabel}
              </span>
              <ArrowRightLeft className="h-3.5 w-3.5 text-[#78756E] transition-transform group-hover:translate-x-0.5" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono text-[34px] font-bold leading-none tabular-nums text-[#0C0C0E] dark:text-[#F5F4F0]">
                {report.dedupRecords.length}
              </span>
              <span className="font-mono text-[11px] text-[#5C5A54] dark:text-[#A1A1AA]">
                {isZh ? '笔已对冲' : 'CLEARED'}
              </span>
            </div>
            <p className="mt-2 text-[12px] text-[#5C5A54] underline-offset-2 group-hover:underline tabular-nums dark:text-[#A1A1AA]">
              {copy.kpiDedupSub(formatMoney(report.totalExcludedAmountBase, cur, { decimals: 0 }))}
            </p>
          </button>
        </section>

        <div className="broadsheet-double-rule my-4" />

        {/* ================= PRIMARY WORKSPACE: 8-COL AUDIT LEDGER + 4-COL TACTICAL RAIL ================= */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left 8-Col Main Audit Area */}
          <div className="space-y-4 lg:col-span-8">
            {/* Workspace Navigation Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DFD7] pb-2 dark:border-[#242429]">
              <nav className="flex flex-wrap gap-1" aria-label="Workspace Sections">
                {(
                  [
                    ['assassins', copy.tabAssassins, ListChecks, report.assassins.length],
                    ['categories', copy.tabCategories, BarChart3, report.categoryBreakdown.length],
                    ['heatmap', copy.tabHeatmap, Grid, report.dateRange.months.slice(-12).length],
                    ['renewals', copy.tabRenewals, CalendarClock, report.upcomingRenewals.length],
                    ['ledger', copy.tabLedger, Table2, report.totalRawRows],
                  ] as const
                ).map(([key, label, Icon, count]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveTab(key)}
                    className={`inline-flex items-center gap-1.5 border px-3 py-1.5 text-[12px] font-semibold ${
                      activeTab === key
                        ? 'border-[#0C0C0E] bg-[#0C0C0E] text-[#F7F6F2] dark:border-[#F5F4F0] dark:bg-[#F5F4F0] dark:text-[#09090B]'
                        : 'border-[#E2DFD7] bg-white text-[#4A4945] hover:border-[#0C0C0E] hover:text-[#0C0C0E] dark:border-[#242429] dark:bg-[#111114] dark:text-[#A1A1AA]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                    <span className="font-mono text-[10px] opacity-75 tabular-nums">{count}</span>
                  </button>
                ))}
              </nav>

              {activeTab === 'assassins' && report.assassins.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleKillAllTraps}
                    className="inline-flex items-center gap-1 border border-[#15803D] px-2.5 py-1 text-[11px] font-semibold text-[#15803D] transition-colors hover:bg-[#15803D] hover:text-white dark:border-[#22C55E] dark:text-[#4ADE80]"
                  >
                    <Scissors className="h-3 w-3" />
                    {copy.killAllTraps}
                  </button>
                  {killedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setKilledIds(new Set())}
                      title={copy.resetKilled}
                      className="border border-[#E2DFD7] p-1 text-[#5C5A54] hover:border-[#0C0C0E] dark:border-[#2C2C33] dark:text-[#A1A1AA]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Empty State when no files are loaded */}
            {files.length === 0 ? (
              <div className="border border-[#E2DFD7] bg-white px-6 py-14 text-center dark:border-[#242429] dark:bg-[#111114]">
                <BrandMark size={42} className="mx-auto text-[#0C0C0E] dark:text-[#F5F4F0]" />
                <h2 className="mt-4 font-serif text-[22px] font-bold">{copy.emptyTitle}</h2>
                <p className="mx-auto mt-2 max-w-lg text-[13px] leading-relaxed text-[#5C5A54] dark:text-[#A1A1AA]">
                  {copy.emptyDesc}
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleLoadCnDemo}
                    className="bg-[#0C0C0E] px-4 py-2 text-[12.5px] font-semibold text-[#F7F6F2] dark:bg-[#F5F4F0] dark:text-[#09090B]"
                  >
                    {copy.demoCnBtn}
                  </button>
                  <button
                    type="button"
                    onClick={handleLoadGlobalDemo}
                    className="border border-[#0C0C0E] px-4 py-2 text-[12.5px] font-semibold text-[#0C0C0E] dark:border-[#F5F4F0] dark:text-[#F5F4F0]"
                  >
                    {copy.demoGlobalBtn}
                  </button>
                </div>
              </div>
            ) : activeTab === 'assassins' ? (
              <>
                {/* Search, Trap Filter & Sort Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border border-[#E2DFD7] bg-white p-3 dark:border-[#242429] dark:bg-[#111114]">
                  <div className="flex flex-wrap gap-1">
                    {(
                      [
                        ['all', copy.filterAll],
                        ['trapped', copy.filterTrapped],
                        ['trial_to_paid', tTrap('trial_to_paid', lang, true)],
                        ['stealth_price_hike', tTrap('stealth_price_hike', lang, true)],
                        ['cross_platform_duplicate', tTrap('cross_platform_duplicate', lang, true)],
                        ['killed', copy.filterKilled],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setFilter(key)}
                        className={`border px-2 py-1 text-[11px] font-semibold transition-colors ${
                          filter === key
                            ? 'border-[#0C0C0E] bg-[#0C0C0E] text-[#F7F6F2] dark:border-[#F5F4F0] dark:bg-[#F5F4F0] dark:text-[#09090B]'
                            : 'border-[#E2DFD7] text-[#4A4945] hover:border-[#0C0C0E] dark:border-[#2C2C33] dark:text-[#A1A1AA]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                    {selectedCategory && (
                      <button
                        type="button"
                        onClick={() => setSelectedCategory(null)}
                        className="inline-flex items-center gap-1 border border-[#DC2626] bg-[#FEF2F2] px-2 py-1 text-[11px] font-semibold text-[#DC2626] dark:border-[#EF4444]/40 dark:bg-[#EF4444]/15 dark:text-[#F87171]"
                      >
                        {tCat(selectedCategory, lang)}
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-1 items-center justify-end gap-2 sm:flex-initial">
                    <div className="relative min-w-[170px] flex-1 sm:w-[210px]">
                      <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#78756E]" />
                      <input
                        ref={searchInputRef}
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder={copy.searchPlaceholder}
                        className="w-full border border-[#E2DFD7] bg-[#F7F6F2] py-1.5 pl-8 pr-2 text-[11.5px] text-[#0C0C0E] placeholder-[#78756E] focus:border-[#0C0C0E] focus:outline-none dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#F5F4F0]"
                      />
                    </div>
                    <select
                      aria-label="Sort assassins"
                      value={sortMode}
                      onChange={(e) => setSortMode(e.target.value as SortMode)}
                      className="border border-[#E2DFD7] bg-[#F7F6F2] px-2 py-1.5 text-[11.5px] font-medium text-[#0C0C0E] focus:outline-none dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#F5F4F0]"
                    >
                      <option value="drain">{copy.sortDrain}</option>
                      <option value="risk">{copy.sortRisk}</option>
                      <option value="hike">{copy.sortHike}</option>
                      <option value="next">{copy.sortNext}</option>
                    </select>
                  </div>
                </div>

                {/* Assassin Cards Stack */}
                {filteredAssassins.length === 0 ? (
                  <div className="border border-[#E2DFD7] bg-white p-8 text-center text-[13px] text-[#78756E] dark:border-[#242429] dark:bg-[#111114]">
                    {copy.noResults}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {filteredAssassins.map((assassin, idx) => (
                      <AssassinCard
                        key={assassin.id}
                        assassin={assassin}
                        baseCurrency={cur}
                        lang={lang}
                        isKilled={killedIds.has(assassin.id)}
                        onToggleKill={handleToggleKill}
                        onIgnoreMerchant={handleIgnoreMerchant}
                        defaultExpanded={idx === 0 && params.get('expand') === 'first'}
                      />
                    ))}
                    {selectedCategory && (
                      <button
                        type="button"
                        onClick={() => setSelectedCategory(null)}
                        className="inline-flex items-center gap-1 border border-[#DC2626] bg-[#FEF2F2] px-2 py-1 text-[11px] font-semibold text-[#DC2626] dark:border-[#EF4444]/40 dark:bg-[#EF4444]/15 dark:text-[#F87171]"
                      >
                        {tCat(selectedCategory, lang)}
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                )}
              </>
            ) : activeTab === 'categories' ? (
              <CategoryBreakdownChart
                report={report}
                lang={lang}
                killedIds={killedIds}
                selectedCategory={selectedCategory}
                onSelectCategory={setSelectedCategory}
                onToggleKill={handleToggleKill}
                onJumpToLedgerCategory={(cat) => {
                  setSelectedCategory(cat);
                  setActiveTab('assassins');
                }}
              />
            ) : activeTab === 'heatmap' ? (
              <HeatmapPanel report={report} lang={lang} theme={theme} killedIds={killedIds} />
            ) : activeTab === 'renewals' ? (
              <RenewalsPanel
                report={report}
                lang={lang}
                killedIds={killedIds}
                onToggleKill={handleToggleKill}
                onExportIcs={handleExportIcs}
              />
            ) : (
              <TransactionsLedger report={report} lang={lang} />
            )}
          </div>

          {/* Right 4-Col Tactical Rail */}
          <div className="lg:col-span-4">
            <IntakeRail
              report={report}
              parsedFiles={parsedFiles}
              lang={lang}
              isDemoMode={Boolean(demoSource)}
              killedIds={killedIds}
              selectedCategory={selectedCategory}
              onSelectCategory={(cat) => {
                setSelectedCategory(cat);
                if (cat && activeTab !== 'assassins' && activeTab !== 'categories') {
                  setActiveTab('assassins');
                }
              }}
              onOpenCategoriesTab={() => setActiveTab('categories')}
              onAddFiles={handleAddFiles}
              onRemoveFile={handleRemoveFile}
              onOpenMapper={setMapperTarget}
              onLoadCnDemo={handleLoadCnDemo}
              onLoadGlobalDemo={handleLoadGlobalDemo}
              onOpenShareCard={() => setShareOpen(true)}
              onExportMarkdown={handleExportMd}
              onExportCsv={handleExportCsv}
              onExportJson={handleExportJson}
              onExportIcs={handleExportIcs}
            />
          </div>
        </div>

        {/* Broadsheet Colophon Footer */}
        <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2DFD7] pt-4 font-mono text-[11px] text-[#78756E] dark:border-[#242429]">
          <span>
            SUBHUNTER v0.2.0 · MIT OPEN SOURCE ·{' '}
            {isZh ? '纯确定性时间序列金融引擎，支持离线 PWA 与微信 .xlsx，零数据上传' : 'Pure Deterministic TypeScript Engine · Offline PWA · Native WeChat .xlsx · Zero Cloud'}
          </span>
          <div className="flex items-center gap-3">
            <a
              href="https://github.com/xixihhhh/subhunter"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#0C0C0E] hover:underline dark:hover:text-[#F5F4F0]"
            >
              GitHub
            </a>
            <span>·</span>
            <span>npx subhunter scan ./bills/</span>
          </div>
        </footer>
      </main>

      {/* ================= INTERACTIVE DRAWERS & MODALS ================= */}
      <DedupDrawer open={dedupOpen} onClose={() => setDedupOpen(false)} report={report} lang={lang} />

      <ShareCardModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        report={report}
        lang={lang}
        theme={theme}
        killedIds={killedIds}
      />

      <CalibrationDrawer
        open={calibrationOpen}
        onClose={() => setCalibrationOpen(false)}
        config={config}
        lang={lang}
        onUpdateConfig={setConfig}
        onResetConfig={() => setConfig(createDefaultConfig(config.baseCurrency))}
      />

      <ColumnMapperModal
        parsed={mapperTarget}
        lang={lang}
        onClose={() => setMapperTarget(null)}
        onApply={handleApplyMapping}
      />

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} lang={lang} />

      <PwaInstallModal
        open={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
        lang={lang}
        isStandalone={isStandalone}
        canNativePrompt={Boolean(deferredInstallPrompt)}
        onTriggerNativeInstall={() => void handleTriggerNativeInstall()}
      />

      {/* Subtle Toast */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 border border-[#0C0C0E] bg-[#0C0C0E] px-4 py-2 font-mono text-[12px] text-[#F7F6F2] shadow-lg dark:border-[#F5F4F0] dark:bg-[#F5F4F0] dark:text-[#09090B]">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
