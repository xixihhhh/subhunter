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
  SlidersVertical,
  Sun,
  Table2,
  X,
} from 'lucide-react';
import { AssassinCard } from './components/AssassinCard';
import { BrandMark } from './components/BrandMark';
import { CategoryBreakdownChart } from './components/CategoryBreakdownChart';
import { ForecastAndFxStrip } from './components/ForecastAndFxStrip';
import { HeatmapPanel } from './components/HeatmapPanel';
import { IntakeRail } from './components/IntakeRail';
import {
  CalibrationDrawer,
  ColumnMapperModal,
  DedupDrawer,
  PwaInstallModal,
  ShareCardModal,
  ShortcutsModal,
  ZipPasswordModal,
} from './components/ModalsAndDrawers';
import { PrivacyAuditPopover } from './components/PrivacyAuditPopover';
import { RenewalsPanel } from './components/RenewalsPanel';
import { RulesDrawer, type RulesDrawerPrefill } from './components/RulesDrawer';
import { TransactionsLedger } from './components/TransactionsLedger';
import { WebViewGuardBanner } from './components/WebViewGuardBanner';
import {
  addIgnoredRule,
  analyzeStatements,
  buildCnDemoFiles,
  buildGlobalDemoFiles,
  countActiveCustomRules,
  createDefaultConfig,
  DEFAULT_FX_RATES_TO_CNY,
  exportAuditJson,
  exportFullAuditCsv,
  exportFullAuditMarkdown,
  exportRenewalsIcs,
  calendarRenewals,
  type ReminderScope,
  extractStatementFilesFromClipboard,
  extractStatementsFromZip,
  formatMoney,
  inspectZipArchive,
  isEditableEventTarget,
  isZipArchiveFile,
  loadCustomRulesFromStorage,
  parsePastedTabularText,
  registerLaunchQueueConsumer,
  saveCustomRulesToStorage,
  SUPPORTED_CURRENCIES,
  upsertPinnedCadenceRule,
  ZipDecryptError,
  type CurrencyCode,
  type CustomColumnMapping,
  type CustomRulesBundle,
  type DetectionConfig,
  type ForcedCadence,
  type MerchantCategory,
  type NormalizedTx,
  type ParsedStatementResult,
  type StatementFileInput,
  type SubscriptionAssassin,
  type TrapType,
  type UiLang,
} from './engine/index';
import { detectInitialLang, tCat, tTrap, UI_COPY } from './i18n/dict';

interface PendingEncryptedZip {
  id: string;
  fileName: string;
  bytes: Uint8Array;
  entryNames: string[];
}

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

  // Persisted preferences (URL ?lang=zh|en -> localStorage -> navigator.language)
  const [lang, setLang] = useState<UiLang>(() => detectInitialLang());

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
  const [rulesOpen, setRulesOpen] = useState(params.get('modal') === 'rules');
  const [rulesPrefill, setRulesPrefill] = useState<RulesDrawerPrefill | null>(null);
  const [customRules, setCustomRules] = useState<CustomRulesBundle>(() => loadCustomRulesFromStorage());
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
  const [pendingZips, setPendingZips] = useState<PendingEncryptedZip[]>([]);
  const [zipPasswordError, setZipPasswordError] = useState<string | null>(null);
  const [zipDecryptBusy, setZipDecryptBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  // Apply dark mode class synchronously before paint on <html>
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [theme]);

  // Persist prefs, config, killedIds locally and keep <html lang> synced
  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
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

  useEffect(() => {
    saveCustomRulesToStorage(customRules);
  }, [customRules]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2600);
  }, []);

  // Run deterministic offline financial analytics engine (with Custom Local Rules)
  const { report, parsedFiles } = useMemo(
    () => analyzeStatements(files, { ...config, customRules }),
    [files, config, customRules]
  );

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
        setRulesOpen(false);
        setShortcutsOpen(false);
        setInstallModalOpen(false);
        setMapperTarget(null);
        setPendingZips((cur) => (zipDecryptBusy ? cur : []));
        setZipPasswordError(null);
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
      else if (e.key === 'r' || e.key === 'R') setRulesOpen((v) => !v);
      else if (e.key === '?') setShortcutsOpen((v) => !v);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zipDecryptBusy]);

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

  const handleIgnoreMerchant = (assassin: SubscriptionAssassin) => {
    const label = isZh ? assassin.merchantNameZh : assassin.merchantNameEn;
    setCustomRules((prev) => addIgnoredRule(prev, assassin.merchantId, label));
    showToast(
      isZh
        ? `已将「${label}」加入忽略规则（可在规则抽屉中恢复）`
        : `Ignored "${label}" (restorable in Local Rules)`
    );
  };

  const handleOpenMergeForAssassin = (assassin: SubscriptionAssassin) => {
    const rawNames = Array.from(
      new Set(assassin.transactions.map((tx) => tx.merchantRaw).filter(Boolean))
    );
    const label = isZh ? assassin.merchantNameZh : assassin.merchantNameEn;
    setRulesPrefill({
      tab: 'alias',
      pattern: rawNames.slice(0, 2).join(', ') || label,
      targetName: label,
    });
    setRulesOpen(true);
  };

  const handlePinAssassinCadence = (assassin: SubscriptionAssassin, cadence: ForcedCadence) => {
    const label = isZh ? assassin.merchantNameZh : assassin.merchantNameEn;
    setCustomRules((prev) => upsertPinnedCadenceRule(prev, assassin.merchantId, cadence, label));
    showToast(
      isZh
        ? `已将「${label}」固定为${cadence === 'monthly' ? '每月' : cadence === 'quarterly' ? '每季' : '每年'}扣费`
        : `Pinned "${label}" as ${cadence}`
    );
  };

  const handlePinTransactionMerchant = (tx: NormalizedTx, cadence: ForcedCadence) => {
    const label = isZh ? tx.merchantNameZh : tx.merchantNameEn;
    setCustomRules((prev) => upsertPinnedCadenceRule(prev, tx.merchantId, cadence, label));
    showToast(
      isZh
        ? `已强制标记「${label}」为周期订阅（可在刺客清单与规则抽屉管理）`
        : `Pinned "${label}" as ${cadence} subscription`
    );
  };

  const handleUpdateCustomRules = (next: CustomRulesBundle, toastMsg?: string) => {
    setCustomRules(next);
    if (toastMsg) showToast(toastMsg);
  };

  const commitLoadedStatements = useCallback(
    (loaded: StatementFileInput[], customToast?: string) => {
      if (loaded.length === 0) return;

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
        customToast ??
          (isZh
            ? `已离线解析 ${loaded.length} 份本地账单（零网络上传）`
            : `Parsed ${loaded.length} local statement(s) in RAM (zero upload)`)
      );
    },
    [config, demoSource, isZh, showToast]
  );

  const handleAddFiles = useCallback(async (fileList: FileList | File[], customToast?: string) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;

    const readyStatements: StatementFileInput[] = [];
    const encryptedQueue: PendingEncryptedZip[] = [];
    let zipErrorToast: string | null = null;

    for (let i = 0; i < arr.length; i++) {
      const f = arr[i];
      const bytes = new Uint8Array(await f.arrayBuffer());

      if (isZipArchiveFile(f.name, bytes)) {
        try {
          const info = await inspectZipArchive(bytes);
          if (info.isEncrypted) {
            encryptedQueue.push({
              id: `zip_${Date.now()}_${i}_${f.name}`,
              fileName: f.name,
              bytes,
              entryNames: info.statementEntryNames,
            });
          } else {
            const extracted = await extractStatementsFromZip(bytes);
            extracted.forEach((entry, idx) => {
              readyStatements.push({
                id: `usr_zip_${Date.now()}_${i}_${idx}_${entry.fileName}`,
                name: entry.fileName,
                content: entry.content,
              });
            });
          }
        } catch (err) {
          if (err instanceof ZipDecryptError && err.code === 'NO_STATEMENTS') {
            zipErrorToast = copy.zipNoStatements;
          } else {
            zipErrorToast = copy.zipInvalidFile;
          }
        }
      } else {
        readyStatements.push({
          id: `usr_${Date.now()}_${i}_${f.name}`,
          name: f.name,
          content: bytes,
        });
      }
    }

    if (readyStatements.length > 0) {
      commitLoadedStatements(readyStatements, customToast);
    } else if (zipErrorToast && encryptedQueue.length === 0) {
      showToast(zipErrorToast);
    }

    if (encryptedQueue.length > 0) {
      setZipPasswordError(null);
      setPendingZips((prev) => [...prev, ...encryptedQueue]);
    }
  }, [commitLoadedStatements, copy.zipInvalidFile, copy.zipNoStatements, showToast]);

  // PWA File Handling API (`window.launchQueue`) consumer for .csv / .xlsx / .zip
  const launchHandlerRef = useRef(handleAddFiles);
  useEffect(() => {
    launchHandlerRef.current = handleAddFiles;
  }, [handleAddFiles]);

  useEffect(() => {
    registerLaunchQueueConsumer(async (launchedFiles) => {
      await launchHandlerRef.current(
        launchedFiles,
        isZh
          ? `已通过系统文件关联导入 ${launchedFiles.length} 份本地账单（零上传）`
          : `Opened ${launchedFiles.length} statement file(s) via PWA File Handler (RAM only)`
      );
    });
  }, [isZh]);

  // Global Ctrl+V / Cmd+V paste support (statement files OR tabular CSV/TSV rows from Excel/Numbers/web tables)
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (isEditableEventTarget(event.target)) return;
      const clipboardData = event.clipboardData;
      if (!clipboardData) return;

      const pastedFiles = extractStatementFilesFromClipboard(clipboardData);
      if (pastedFiles.length > 0) {
        event.preventDefault();
        void handleAddFiles(
          pastedFiles,
          isZh
            ? `已从剪贴板导入 ${pastedFiles.length} 份本地账单文件（零上传）`
            : `Loaded ${pastedFiles.length} pasted statement file(s) in RAM`
        );
        return;
      }

      const rawText = clipboardData.getData('text/plain');
      if (!rawText || !rawText.trim()) return;

      const parsed = parsePastedTabularText(rawText, {
        baseCurrency: config.baseCurrency,
        fxRates: config.fxRates,
      });

      if (parsed.ok && parsed.statement) {
        event.preventDefault();
        const fmt = (parsed.delimiter ?? 'csv').toUpperCase();
        const toastMsg = parsed.needsManualMapping
          ? isZh
            ? `已粘贴 ${fmt} 表格，请映射日期/商户/金额列`
            : `Pasted ${fmt} table — map Date/Merchant/Amount columns`
          : isZh
            ? `已从剪贴板解析 ${parsed.rowCount} 条账单记录（${fmt} · 零上传）`
            : `Parsed ${parsed.rowCount} pasted rows from clipboard (${fmt} · RAM only)`;
        commitLoadedStatements([parsed.statement], toastMsg);
      } else if (parsed.reason === 'no_transactions') {
        showToast(
          isZh
            ? '剪贴板表格未识别出有效日期与金额列，可尝试导出 CSV/XLSX 导入'
            : 'No recognizable date & amount columns found in pasted table'
        );
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [commitLoadedStatements, config.baseCurrency, config.fxRates, handleAddFiles, isZh, showToast]);

  const handleZipPasswordSubmit = async (password: string) => {
    const current = pendingZips[0];
    if (!current || zipDecryptBusy) return;

    setZipDecryptBusy(true);
    setZipPasswordError(null);

    try {
      const extracted = await extractStatementsFromZip(current.bytes, password);
      const loaded: StatementFileInput[] = extracted.map((entry, idx) => ({
        id: `usr_dec_${Date.now()}_${idx}_${entry.fileName}`,
        name: entry.fileName,
        content: entry.content,
      }));

      commitLoadedStatements(
        loaded,
        isZh
          ? `已本地解密 ${current.fileName} 并解析 ${loaded.length} 份账单（零上传）`
          : `Decrypted ${current.fileName} in RAM & parsed ${loaded.length} statement(s)`
      );
      setPendingZips((prev) => prev.slice(1));
    } catch (err) {
      if (err instanceof ZipDecryptError) {
        if (err.code === 'WRONG_PASSWORD' || err.code === 'PASSWORD_REQUIRED') {
          setZipPasswordError(copy.zipWrongPassword);
        } else if (err.code === 'NO_STATEMENTS') {
          setZipPasswordError(copy.zipNoStatements);
        } else {
          setZipPasswordError(copy.zipInvalidFile);
        }
      } else {
        setZipPasswordError(copy.zipWrongPassword);
      }
    } finally {
      setZipDecryptBusy(false);
    }
  };

  const handleCloseZipModal = () => {
    if (zipDecryptBusy) return;
    setZipPasswordError(null);
    setPendingZips((prev) => prev.slice(1));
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
    downloadBlob(
      exportFullAuditMarkdown(report, lang, {
        killedIds,
        fxRates: config.fxRates,
        customRules,
      }),
      'subhunter-audit-report.md',
      'text/markdown;charset=utf-8'
    );
    showToast(isZh ? '已导出完整 Markdown 审计报告（含多币种与 30 天预测）' : 'Exported Full Markdown Audit Report');
  };
  const handleExportCsv = () => {
    downloadBlob(
      exportFullAuditCsv(report, lang, {
        killedIds,
        fxRates: config.fxRates,
        customRules,
      }),
      'subhunter-full-audit.csv',
      'text/csv;charset=utf-8'
    );
    showToast(isZh ? '已导出 Excel 兼容 UTF-8 BOM 完整审计 CSV' : 'Exported Full Audit CSV (UTF-8 BOM)');
  };
  const handleExportJson = () => {
    downloadBlob(exportAuditJson(report, killedIds), 'subhunter-audit.json', 'application/json;charset=utf-8');
    showToast(isZh ? '已导出结构化 JSON 数据' : 'Exported Audit JSON');
  };
  const handleExportIcs = (scope: ReminderScope = 'all') => {
    const now = new Date();
    const count = calendarRenewals(report, killedIds, scope, now).length;
    if (!count) {
      showToast(isZh ? '没有符合条件的续费提醒' : 'No active renewals in this selection.');
      return;
    }
    const name = typeof scope === 'object' ? 'single' : scope;
    downloadBlob(exportRenewalsIcs(report, lang, killedIds, scope, now), `subhunter-${name}.ics`, 'text/calendar;charset=utf-8');
    showToast(isZh ? `已导出 ${count} 项续费，提前 7 天和 1 天提醒` : `Exported ${count} renewals with alerts 7 days and 1 day ahead.`);
  };

  return (
    <div className="subhunter-shell bg-[#F7F6F2] text-[#0C0C0E] dark:bg-[#09090B] dark:text-[#F5F4F0]">
      <WebViewGuardBanner
        lang={lang}
        onCopied={() =>
          showToast(isZh ? '链接已复制，请粘贴到系统浏览器打开' : 'Link copied — paste into your system browser')
        }
      />

      {/* ================= BROADSHEET MASTHEAD HEADER ================= */}
      <header className="sticky top-0 z-30 border-b-2 border-[#0C0C0E] bg-[#F7F6F2]/95 backdrop-blur-sm dark:border-[#3F3F46] dark:bg-[#09090B]/95">
        <div className="mx-auto max-w-[1440px] px-3 py-2 sm:px-6 sm:py-0">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 sm:h-14 sm:flex-nowrap sm:gap-3">
            {/* Left: Bespoke Brand Mark + Masthead Title */}
            <div className="order-1 flex min-w-0 items-center gap-2 sm:gap-2.5">
              <BrandMark size={24} className="shrink-0 text-[#0C0C0E] sm:h-7 sm:w-7 dark:text-[#F5F4F0]" />
              <div className="min-w-0 leading-none">
                <div className="flex items-baseline gap-1.5 sm:gap-2">
                  <span className="font-serif text-[15px] font-bold tracking-tight sm:text-[19px]">SUBHUNTER</span>
                  <span className="hidden truncate text-[12px] font-semibold text-[#5C5A54] sm:inline dark:text-[#A1A1AA]">
                    {copy.brandSub}
                  </span>
                </div>
              </div>
            </div>

            {/* Browser network activity (Row 2 on 390px mobile, inline on sm+) */}
            <div className="order-3 flex basis-full items-center justify-between gap-2 border-t border-[#E2DFD7]/80 pt-1.5 sm:order-2 sm:basis-auto sm:border-t-0 sm:pt-0 dark:border-[#242429]">
              <PrivacyAuditPopover lang={lang} />
              <button
                type="button"
                onClick={() =>
                  document.getElementById('subhunter-intake-rail')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
                className="shrink-0 border border-[#0C0C0E] bg-[#0C0C0E] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#F7F6F2] sm:hidden dark:border-[#F5F4F0] dark:bg-[#F5F4F0] dark:text-[#09090B]"
              >
                {isZh ? '+ 导入账单/.ZIP' : '+ Drop .ZIP/CSV'}
              </button>
            </div>

            {/* Center: Quick Dataset Pill (Desktop) */}
            <div className="hidden items-center gap-1 border border-[#E2DFD7] bg-white p-0.5 xl:order-3 xl:flex dark:border-[#242429] dark:bg-[#111114]">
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
            <div className="order-2 flex shrink-0 items-center gap-1 sm:order-4 sm:gap-1.5">
              <select
                aria-label="Base Currency"
                value={config.baseCurrency}
                onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
                className="h-8 border border-[#E2DFD7] bg-white px-1.5 font-mono text-[11px] font-bold text-[#0C0C0E] focus:border-[#0C0C0E] focus:outline-none sm:px-2 dark:border-[#242429] dark:bg-[#111114] dark:text-[#F5F4F0]"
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
                className="inline-flex h-8 items-center gap-1 border border-[#E2DFD7] bg-white px-1.5 font-mono text-[11px] font-semibold text-[#0C0C0E] hover:border-[#0C0C0E] sm:px-2 dark:border-[#242429] dark:bg-[#111114] dark:text-[#F5F4F0]"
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
                onClick={() => {
                  setRulesPrefill(null);
                  setRulesOpen(true);
                }}
                title={isZh ? '自定义本地规则 (R)' : 'Custom Local Rules (R)'}
                aria-label="Custom Rules"
                data-testid="open-rules-drawer-btn"
                className="inline-flex h-8 items-center gap-1 border border-[#E2DFD7] bg-white px-1.5 font-mono text-[11px] font-semibold text-[#0C0C0E] hover:border-[#0C0C0E] sm:px-2 dark:border-[#242429] dark:bg-[#111114] dark:text-[#F5F4F0]"
              >
                <SlidersVertical className="h-3.5 w-3.5" />
                <span className="hidden md:inline">{isZh ? '规则' : 'Rules'}</span>
                {countActiveCustomRules(customRules) > 0 && (
                  <span className="bg-[#DC2626] px-1 text-[9.5px] font-bold text-white">
                    {countActiveCustomRules(customRules)}
                  </span>
                )}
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
                aria-label={copy.shareCardBtn}
                className="inline-flex h-8 items-center gap-1.5 bg-[#0C0C0E] px-2.5 text-[11.5px] font-semibold text-[#F7F6F2] transition-opacity hover:opacity-85 disabled:opacity-40 sm:px-3 dark:bg-[#F5F4F0] dark:text-[#09090B]"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{copy.shareCardBtn}</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* ================= MAIN BROADSHEET CONTAINER ================= */}
      <main className="mx-auto max-w-[1440px] px-3 pb-24 pt-4 sm:px-6 sm:py-5">
        {/* Subtle Editorial Demo Context Bar */}
        {demoSource && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border border-[#E2DFD7] bg-[#F0EEE7] px-3 py-2 text-[12px] text-[#3F3E3A] sm:px-3.5 dark:border-[#242429] dark:bg-[#141418] dark:text-[#B4B2AA]">
            <span className="leading-snug">{demoSource === 'cn' ? copy.demoBannerCn : copy.demoBannerGlobal}</span>
            <button
              type="button"
              onClick={() => {
                setFiles([]);
                setDemoSource(null);
              }}
              className="inline-flex min-h-[32px] shrink-0 items-center gap-1 border border-[#0C0C0E] px-2.5 py-1 font-mono text-[10.5px] font-semibold text-[#0C0C0E] hover:bg-[#0C0C0E] hover:text-[#F7F6F2] dark:border-[#71717A] dark:text-[#F5F4F0]"
            >
              <X className="h-3 w-3" />
              {copy.clearAndUpload}
            </button>
          </div>
        )}

        {/* ================= 4-COLUMN ARCHITECTURAL KPI LEDGER STRIP ================= */}
        <section className="grid grid-cols-1 divide-y divide-[#E2DFD7] border border-[#E2DFD7] bg-white sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x dark:divide-[#242429] dark:border-[#242429] dark:bg-[#111114]">
          {/* Col 1: Annual Hidden Drain (Signal Vermilion) */}
          <div className="p-3.5 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#78756E]">
                {copy.kpiDrainLabel}
              </span>
              <span className="shrink-0 font-mono text-[10px] text-[#78756E] tabular-nums">
                {report.dateRange.start.slice(0, 7)}–{report.dateRange.end.slice(0, 7)}
              </span>
            </div>
            <div className="mt-2 font-mono text-[28px] font-bold leading-none tracking-tight tabular-nums text-[#DC2626] sm:text-[34px] dark:text-[#EF4444]">
              {formatMoney(report.annualizedDrainBase, cur, { decimals: 0 })}
            </div>
            <p className="mt-2 text-[12px] text-[#5C5A54] tabular-nums dark:text-[#A1A1AA]">
              {copy.kpiDrainSub(formatMoney(report.monthlyDrainBase, cur, { decimals: 0 }), report.assassins.length)}
            </p>
          </div>

          {/* Col 2: Traps Caught */}
          <div className="p-3.5 sm:border-l sm:border-[#E2DFD7] sm:p-5 lg:border-l-0 dark:border-[#242429]">
            <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#78756E]">
              {copy.kpiTrapsLabel}
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono text-[28px] font-bold leading-none tabular-nums text-[#0C0C0E] sm:text-[34px] dark:text-[#F5F4F0]">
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
          <div className="p-3.5 sm:border-t sm:border-[#E2DFD7] sm:p-5 lg:border-t-0 dark:border-[#242429]">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#15803D] dark:text-[#4ADE80]">
                {copy.kpiSavedLabel}
              </span>
              <Scissors className="h-3.5 w-3.5 text-[#15803D] dark:text-[#4ADE80]" />
            </div>
            <div className="mt-2 font-mono text-[28px] font-bold leading-none tracking-tight tabular-nums text-[#15803D] sm:text-[34px] dark:text-[#22C55E]">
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
            className="group p-3.5 text-left transition-colors hover:bg-[#FAF9F5] sm:border-l sm:border-t sm:border-[#E2DFD7] sm:p-5 lg:border-l-0 lg:border-t-0 dark:border-[#242429] dark:hover:bg-[#16161B]"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#78756E]">
                {copy.kpiDedupLabel}
              </span>
              <ArrowRightLeft className="h-3.5 w-3.5 text-[#78756E] transition-transform group-hover:translate-x-0.5" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono text-[28px] font-bold leading-none tabular-nums text-[#0C0C0E] sm:text-[34px] dark:text-[#F5F4F0]">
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

        {/* ================= NEXT-30-DAY FORECAST & MULTI-CURRENCY FX STRIP ================= */}
        <ForecastAndFxStrip
          report={report}
          fxRates={config.fxRates}
          killedIds={killedIds}
          lang={lang}
          onUpdateFxRates={(fxRates) => setConfig((prev) => ({ ...prev, fxRates }))}
          onResetFxRates={() =>
            setConfig((prev) => ({ ...prev, fxRates: { ...DEFAULT_FX_RATES_TO_CNY } }))
          }
          onOpenRenewalsTab={() => setActiveTab('renewals')}
          onExportFullCsv={handleExportCsv}
          onExportFullMarkdown={handleExportMd}
        />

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

                  <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center sm:justify-end">
                    <div className="relative min-w-0 flex-1 sm:w-[210px]">
                      <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#78756E] sm:top-2" />
                      <input
                        ref={searchInputRef}
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder={copy.searchPlaceholder}
                        className="h-9 w-full border border-[#E2DFD7] bg-[#F7F6F2] pl-8 pr-2 text-[12px] text-[#0C0C0E] placeholder-[#78756E] focus:border-[#0C0C0E] focus:outline-none sm:h-auto sm:py-1.5 sm:text-[11.5px] dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#F5F4F0]"
                      />
                    </div>
                    <select
                      aria-label="Sort assassins"
                      value={sortMode}
                      onChange={(e) => setSortMode(e.target.value as SortMode)}
                      className="h-9 shrink-0 border border-[#E2DFD7] bg-[#F7F6F2] px-2 text-[12px] font-medium text-[#0C0C0E] focus:outline-none sm:h-auto sm:py-1.5 sm:text-[11.5px] dark:border-[#2C2C33] dark:bg-[#18181C] dark:text-[#F5F4F0]"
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
                        onExportReminder={() => handleExportIcs({ subscriptionId: assassin.id })}
                        onIgnoreMerchant={handleIgnoreMerchant}
                        onMergeMerchant={handleOpenMergeForAssassin}
                        onPinCadence={handlePinAssassinCadence}
                        defaultExpanded={idx === 0 && params.get('expand') === 'first'}
                      />
                    ))}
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
              <TransactionsLedger
                report={report}
                lang={lang}
                onPinTransactionMerchant={handlePinTransactionMerchant}
              />
            )}
          </div>

          {/* Right 4-Col Tactical Rail */}
          <div id="subhunter-intake-rail" className="scroll-mt-24 lg:col-span-4">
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
              onExportIcs={() => handleExportIcs()}
            />
          </div>
        </div>

        {/* Broadsheet Colophon Footer */}
        <footer className="mt-8 flex flex-col gap-2 border-t border-[#E2DFD7] pt-4 font-mono text-[11px] text-[#78756E] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between dark:border-[#242429]">
          <span>
            SUBHUNTER v0.5.0 · MIT OPEN SOURCE ·{' '}
            {isZh
              ? '纯确定性时间序列金融引擎 · 本地自定义规则 · 多币种折合与 30 天预测 · 加密 .ZIP 解密 · 零云端上传'
              : 'Pure Deterministic TypeScript Engine · Custom Local Rules · Multi-Currency & 30d Forecast · Encrypted .ZIP · Zero Cloud'}
          </span>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <a
              href="https://github.com/xixihhhh/subhunter"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#0C0C0E] hover:underline dark:hover:text-[#F5F4F0]"
            >
              GitHub
            </a>
            <span>·</span>
            <a
              href="https://github.com/xixihhhh/subhunter/releases/tag/v0.5.0"
              target="_blank"
              rel="noopener noreferrer"
              className="break-all hover:text-[#0C0C0E] hover:underline dark:hover:text-[#F5F4F0]"
            >
              CLI Release v0.5.0 (.tgz)
            </a>
          </div>
        </footer>
      </main>

      {/* ================= INTERACTIVE DRAWERS & MODALS ================= */}
      <DedupDrawer open={dedupOpen} onClose={() => setDedupOpen(false)} report={report} lang={lang} />

      <RulesDrawer
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        rules={customRules}
        lang={lang}
        prefill={rulesPrefill}
        onChangeRules={handleUpdateCustomRules}
      />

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

      <ZipPasswordModal
        fileName={pendingZips[0]?.fileName ?? null}
        entryNames={pendingZips[0]?.entryNames ?? []}
        queueRemaining={Math.max(0, pendingZips.length - 1)}
        lang={lang}
        error={zipPasswordError}
        busy={zipDecryptBusy}
        onSubmit={(pw) => void handleZipPasswordSubmit(pw)}
        onClose={handleCloseZipModal}
      />

      {/* Mobile (<640px) Safe-Area Bottom Navigation Bar */}
      <nav
        aria-label={isZh ? '移动端底部导航' : 'Mobile workspace navigation'}
        data-testid="mobile-bottom-nav"
        className="subhunter-mobile-nav fixed bottom-0 left-0 right-0 z-30 grid grid-cols-5 gap-1 border-t-2 border-[#0C0C0E] bg-[#F7F6F2]/95 backdrop-blur-sm sm:hidden dark:border-[#3F3F46] dark:bg-[#09090B]/95"
      >
        {(
          [
            ['assassins', isZh ? '刺客' : 'Assassins', ListChecks],
            ['categories', isZh ? '品类' : 'Categories', BarChart3],
            ['heatmap', isZh ? '热力' : 'Heatmap', Grid],
            ['renewals', isZh ? '续费' : 'Renewals', CalendarClock],
            ['ledger', isZh ? '账单' : 'Ledger', Table2],
          ] as const
        ).map(([key, label, Icon]) => {
          const isActive = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                setActiveTab(key);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 border px-1 py-1 text-[10px] font-semibold transition-colors ${
                isActive
                  ? 'border-[#0C0C0E] bg-[#0C0C0E] text-[#F7F6F2] dark:border-[#F5F4F0] dark:bg-[#F5F4F0] dark:text-[#09090B]'
                  : 'border-transparent text-[#5C5A54] hover:text-[#0C0C0E] dark:text-[#A1A1AA] dark:hover:text-[#F5F4F0]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Subtle Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="subhunter-toast"
          className="fixed bottom-20 left-1/2 z-50 w-[calc(100%-24px)] max-w-md -translate-x-1/2 border border-[#0C0C0E] bg-[#0C0C0E] px-4 py-2 text-center font-mono text-[12px] text-[#F7F6F2] shadow-lg sm:bottom-5 sm:w-auto dark:border-[#F5F4F0] dark:bg-[#F5F4F0] dark:text-[#09090B]"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
