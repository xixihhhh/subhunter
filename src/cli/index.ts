import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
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
  getCancelGuide,
  listAllCancelPlaybooks,
  normalizeCurrencyCode,
  platformNameEn,
  platformNameZh,
  type AuditReport,
  type CurrencyCode,
  type StatementFileInput,
  type UiLang,
} from '../engine/index';

const VERSION = '0.5.0';
const RELEASE_TGZ_URL =
  'https://github.com/xixihhhh/subhunter/releases/download/v0.5.0/subhunter-0.5.0.tgz';

interface CliOptions {
  command: string;
  targets: string[];
  currency?: CurrencyCode;
  lang: UiLang;
  format: 'table' | 'json' | 'markdown' | 'csv' | 'ics';
  out?: string;
  icsScope?: string;
  subscription?: string;
  minHike?: number;
  refundDays?: number;
  demo?: 'cn' | 'global';
  strict: boolean;
  noColor: boolean;
}

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
};

function paint(text: string, code: string, enabled: boolean): string {
  return enabled ? `${code}${text}${ANSI.reset}` : text;
}

export function parseCliArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    command: 'help',
    targets: [],
    lang: 'en',
    format: 'table',
    strict: false,
    noColor: !process.stdout.isTTY,
  };

  const args = [...argv];
  if (args.length === 0) return opts;

  if (args[0] === '--version' || args[0] === '-v') {
    opts.command = 'version';
    return opts;
  }
  if (args[0] === '--help' || args[0] === '-h') {
    opts.command = 'help';
    return opts;
  }

  if (['scan', 'demo', 'guides', 'help'].includes(args[0])) {
    opts.command = args.shift()!;
  } else {
    // Allow shorthand `subhunter ./bills/`
    opts.command = 'scan';
  }

  while (args.length > 0) {
    const token = args.shift()!;
    if (token === '--help' || token === '-h') {
      opts.command = 'help';
      return opts;
    }
    if (token === '--version' || token === '-v') {
      opts.command = 'version';
      return opts;
    }
    if (token === '--currency' || token === '-c') {
      opts.currency = normalizeCurrencyCode(args.shift(), 'CNY');
    } else if (token === '--lang' || token === '-l') {
      const v = (args.shift() ?? 'en').toLowerCase();
      opts.lang = v.startsWith('zh') ? 'zh' : 'en';
    } else if (token === '--format' || token === '-f') {
      const v = (args.shift() ?? 'table').toLowerCase();
      if (v === 'json' || v === 'markdown' || v === 'md' || v === 'csv' || v === 'ics' || v === 'table') {
        opts.format = v === 'md' ? 'markdown' : v;
      }
    } else if (token === '--ics-scope') {
      opts.icsScope = args.shift() ?? '';
    } else if (token === '--subscription') {
      opts.subscription = args.shift() ?? '';
    } else if (token === '--out' || token === '-o') {
      opts.out = args.shift();
    } else if (token === '--min-hike') {
      const num = Number(args.shift());
      if (Number.isFinite(num) && num > 0) opts.minHike = num;
    } else if (token === '--refund-days') {
      const num = Number(args.shift());
      if (Number.isFinite(num) && num >= 0) opts.refundDays = num;
    } else if (token === '--demo') {
      const v = (args.shift() ?? 'cn').toLowerCase();
      opts.demo = v === 'global' ? 'global' : 'cn';
    } else if (token === '--strict') {
      opts.strict = true;
    } else if (token === '--no-color') {
      opts.noColor = true;
    } else if (!token.startsWith('-')) {
      opts.targets.push(token);
    }
  }

  return opts;
}

function collectStatementFiles(targets: string[]): string[] {
  const found: string[] = [];
  const supportedExts = new Set(['.csv', '.txt', '.xlsx']);
  const visit = (p: string) => {
    const abs = resolve(p);
    const st = statSync(abs);
    if (st.isDirectory()) {
      for (const entry of readdirSync(abs)) {
        if (entry.startsWith('.')) continue;
        visit(join(abs, entry));
      }
    } else if (st.isFile() && supportedExts.has(extname(abs).toLowerCase())) {
      found.push(abs);
    }
  };
  for (const t of targets) {
    visit(t);
  }
  return found.sort();
}

export function formatAnsiReport(report: AuditReport, lang: UiLang, useColor: boolean): string {
  const isZh = lang === 'zh';
  const cur = report.baseCurrency;
  const rule = '─'.repeat(78);
  const dblRule = '═'.repeat(78);
  const lines: string[] = [];

  lines.push(paint(dblRule, ANSI.bold, useColor));
  lines.push(
    paint(
      isZh
        ? ` SUBHUNTER 刺客猎手 v${VERSION}  ·  100% 本地离线订阅审计`
        : ` SUBHUNTER v${VERSION}  ·  100% LOCAL-FIRST SUBSCRIPTION ASSASSIN RADAR`,
      ANSI.bold,
      useColor
    )
  );
  lines.push(paint(dblRule, ANSI.bold, useColor));

  lines.push(
    isZh
      ? ` 审计区间: ${report.dateRange.start} ~ ${report.dateRange.end} (${report.dateRange.monthsCovered}个月)  |  文件: ${report.filesProcessed.length} 份  |  原始流水: ${report.totalRawRows} 笔`
      : ` Period: ${report.dateRange.start} to ${report.dateRange.end} (${report.dateRange.monthsCovered} mo)  |  Files: ${report.filesProcessed.length}  |  Raw rows: ${report.totalRawRows}`
  );
  lines.push(rule);

  const drainFormatted = formatMoney(report.annualizedDrainBase, cur);
  const monthlyFormatted = formatMoney(report.monthlyDrainBase, cur);
  const trapTotal =
    report.trapCounts.trial_to_paid +
    report.trapCounts.stealth_price_hike +
    report.trapCounts.cross_platform_duplicate +
    report.trapCounts.micro_deduction_cluster;

  lines.push(
    ` ${isZh ? '年度隐形暗扣总额' : 'ANNUAL HIDDEN DRAIN'}: ${paint(drainFormatted, ANSI.bold + ANSI.red, useColor)}  (${monthlyFormatted}/${isZh ? '月' : 'mo'})`
  );
  lines.push(
    ` ${isZh ? '订阅刺客检出' : 'ASSASSINS FOUND'}:     ${paint(String(report.assassins.length), ANSI.bold, useColor)}  |  ${isZh ? '高危陷阱' : 'TRAPS'}: ${paint(String(trapTotal), ANSI.bold + ANSI.red, useColor)} (${isZh ? '首月陷阱' : 'trial'}:${report.trapCounts.trial_to_paid}, ${isZh ? '涨价' : 'hike'}:${report.trapCounts.stealth_price_hike}, ${isZh ? '重复' : 'dup'}:${report.trapCounts.cross_platform_duplicate}, ${isZh ? '免密小额' : 'micro'}:${report.trapCounts.micro_deduction_cluster})`
  );
  lines.push(
    ` ${isZh ? '内部互转/退款剔除' : 'DEDUP CLEARED'}:       ${paint(String(report.dedupRecords.length), ANSI.green, useColor)} ${isZh ? '笔' : 'items'} (${formatMoney(report.totalExcludedAmountBase, cur)} ${isZh ? '已自动对冲' : 'excluded'})`
  );
  lines.push(rule);

  if (report.assassins.length === 0) {
    lines.push(paint(isZh ? ' ✓ 未发现明显周期性订阅暗扣。' : ' ✓ No recurring subscription assassins detected.', ANSI.green, useColor));
    return lines.join('\n');
  }

  for (let i = 0; i < report.assassins.length; i++) {
    const a = report.assassins[i];
    const name = isZh ? a.merchantNameZh : a.merchantNameEn;
    const plats = a.platforms.map((p) => (isZh ? platformNameZh(p) : platformNameEn(p))).join(' + ');
    const annual = formatMoney(a.annualizedDrainBase, cur);
    const latest = formatMoney(a.latestAmount, a.latestCurrency);
    const idxStr = String(i + 1).padStart(2, '0');
    const tag = a.traps.length > 0 ? paint('[TRAP]', ANSI.bold + ANSI.red, useColor) : paint('[SUB] ', ANSI.dim, useColor);

    lines.push(` ${idxStr}. ${tag} ${paint(name, ANSI.bold, useColor)} — ${paint(`${annual}/${isZh ? '年' : 'yr'}`, ANSI.bold, useColor)} (${latest} · ${a.cadence} · ${a.chargeCount}x · ${plats})`);
    for (const t of a.traps) {
      const msg = isZh ? t.summaryZh : t.summaryEn;
      lines.push(`     ${paint('▲', ANSI.red, useColor)} ${paint(msg, ANSI.red, useColor)}`);
    }
    if (a.cancelGuide.cancelUrl) {
      lines.push(`     ${paint(isZh ? '退订:' : 'Cancel:', ANSI.dim, useColor)} ${a.cancelGuide.cancelUrl}`);
    }
  }

  lines.push(rule);
  lines.push(
    paint(
      isZh
        ? ' 提示: 运行 `subhunter guides <商户>` 查看详细微信/支付宝/Apple 退订步骤'
        : ' Tip: run `subhunter guides <merchant>` for exact step-by-step cancellation paths',
      ANSI.dim,
      useColor
    )
  );
  return lines.join('\n');
}

function printHelp(): string {
  return [
    `SubHunter (刺客猎手) v${VERSION} — 100% Local-First Offline Subscription Assassin Radar`,
    '',
    'USAGE:',
    '  subhunter scan <file-or-dir...> [options]',
    '  subhunter demo [cn|global] [options]',
    '  subhunter guides [merchant-id]',
    '',
    'OPTIONS:',
    '  -c, --currency <CNY|USD|EUR|GBP|JPY|HKD>  Base display currency',
    '  -l, --lang <en|zh>                        Output language (default: en)',
    '  -f, --format <table|json|markdown|csv|ics> Output format (default: table)',
    '  -o, --out <path>                          Write output to file',
    '  --min-hike <percent>                      Stealth price-hike threshold % (default: 10)',
    '  --refund-days <days>                      Refund matching window in days (default: 14)',
    '  --demo <cn|global>                        Run against built-in 12-month demo CSVs',
    '  --ics-scope <all|annual-trial|traps>      Filter renewal reminders (default: all)',
    '  --subscription <id>                       Single renewal by subscription or merchant ID',
    '  --strict                                  Exit with code 2 if high-risk traps are found',
    '  --no-color                                Disable ANSI colors',
    '  -v, --version                             Print version',
    '  -h, --help                                Show this help',
    '',
    'EXAMPLES:',
    `  npx -y --package ${RELEASE_TGZ_URL} subhunter scan ./bills/ --lang zh --currency CNY`,
    `  npx -y --package ${RELEASE_TGZ_URL} subhunter scan ./wechat.xlsx ./alipay.csv --format markdown --out audit.md`,
    `  npx -y --package ${RELEASE_TGZ_URL} subhunter demo cn --lang zh`,
    `  npx -y --package ${RELEASE_TGZ_URL} subhunter demo global --currency USD --format json`,
    `  npx -y --package ${RELEASE_TGZ_URL} subhunter guides adobe`,
  ].join('\n');
}

export function runCli(argv: string[]): { exitCode: number; stdout: string; stderr: string } {
  const opts = parseCliArgs(argv);

  if (opts.command === 'version') {
    return { exitCode: 0, stdout: `subhunter v${VERSION}\n`, stderr: '' };
  }

  if (opts.command === 'help') {
    return { exitCode: 0, stdout: `${printHelp()}\n`, stderr: '' };
  }

  if (opts.command === 'guides') {
    const query = (opts.targets[0] ?? '').toLowerCase();
    const all = listAllCancelPlaybooks();
    const matched = query
      ? all.filter((item) => item.merchantId.includes(query))
      : all;

    if (matched.length === 0) {
      const fallback = getCancelGuide(query || 'custom', query === 'wechat' ? ['wechat'] : query === 'alipay' ? ['alipay'] : []);
      const steps = opts.lang === 'zh' ? fallback.stepsZh : fallback.stepsEn;
      return {
        exitCode: 0,
        stdout: `${opts.lang === 'zh' ? fallback.channelTitleZh : fallback.channelTitleEn}\n${steps.map((s, i) => `  ${i + 1}. ${s}`).join('\n')}\n`,
        stderr: '',
      };
    }

    const blocks = matched.map(({ merchantId, guide }) => {
      const steps = opts.lang === 'zh' ? guide.stepsZh : guide.stepsEn;
      return [
        `[${merchantId}] ${opts.lang === 'zh' ? guide.channelTitleZh : guide.channelTitleEn}`,
        ...steps.map((s, i) => `  ${i + 1}. ${s}`),
        guide.cancelUrl ? `  URL: ${guide.cancelUrl}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    });

    return { exitCode: 0, stdout: `${blocks.join('\n\n')}\n`, stderr: '' };
  }

  // Build statement file inputs
  let files: StatementFileInput[] = [];
  let defaultCurrency: CurrencyCode = opts.currency ?? 'CNY';

  if (opts.command === 'demo' || opts.demo) {
    const mode = opts.demo ?? (opts.targets[0] === 'global' ? 'global' : 'cn');
    files = mode === 'global' ? buildGlobalDemoFiles() : buildCnDemoFiles();
    if (!opts.currency) {
      defaultCurrency = mode === 'global' ? 'USD' : 'CNY';
    }
  } else {
    if (opts.targets.length === 0) {
      return {
        exitCode: 1,
        stdout: '',
        stderr: 'Error: Please pass at least one CSV/XLSX file or directory (e.g. `subhunter scan ./bills/`), or use `--demo cn|global`.\n',
      };
    }

    let paths: string[];
    try {
      paths = collectStatementFiles(opts.targets);
    } catch (err) {
      return {
        exitCode: 1,
        stdout: '',
        stderr: `Error reading path: ${err instanceof Error ? err.message : String(err)}\n`,
      };
    }

    if (paths.length === 0) {
      return {
        exitCode: 1,
        stdout: '',
        stderr: 'Error: No .csv, .txt, or .xlsx statement files found in the specified paths.\n',
      };
    }

    files = paths.map((fp, i) => ({
      id: `cli_${i}_${basename(fp)}`,
      name: basename(fp),
      content: new Uint8Array(readFileSync(fp)),
    }));
  }

  const baseConfig = createDefaultConfig(defaultCurrency);
  const { report } = analyzeStatements(files, {
    ...baseConfig,
    baseCurrency: defaultCurrency,
    priceHikeMinPct: opts.minHike ?? baseConfig.priceHikeMinPct,
    refundWindowDays: opts.refundDays ?? baseConfig.refundWindowDays,
  });

  let output = '';
  switch (opts.format) {
    case 'json':
      output = exportAuditJson(report);
      break;
    case 'markdown':
      output = exportAuditMarkdown(report, opts.lang);
      break;
    case 'csv':
      output = exportAssassinsCsv(report, opts.lang);
      break;
    case 'ics': {
      const scope = opts.icsScope ?? 'all';
      if (scope !== 'all' && scope !== 'annual-trial' && scope !== 'traps') {
        return { exitCode: 1, stdout: '', stderr: 'Expected --ics-scope all, annual-trial or traps.\n' };
      }
      const found = report.assassins.find(a => a.id === opts.subscription || a.merchantId === opts.subscription);
      if (opts.subscription !== undefined && !found) {
        return { exitCode: 1, stdout: '', stderr: 'Unknown subscription ID. Check the JSON report.\n' };
      }
      output = exportRenewalsIcs(report, opts.lang, new Set(), found ? { subscriptionId: found.id } : scope);
      break;
    }
    case 'table':
    default:
      output = formatAnsiReport(report, opts.lang, !opts.noColor && !opts.out);
      break;
  }

  if (opts.out) {
    writeFileSync(resolve(opts.out), output, 'utf-8');
    const msg =
      opts.lang === 'zh'
        ? `已导出审计报告 (${opts.format}) -> ${resolve(opts.out)}\n`
        : `Exported audit report (${opts.format}) -> ${resolve(opts.out)}\n`;
    return { exitCode: 0, stdout: msg, stderr: '' };
  }

  const hasHighTrap =
    report.trapCounts.trial_to_paid +
      report.trapCounts.stealth_price_hike +
      report.trapCounts.cross_platform_duplicate >
    0;

  return {
    exitCode: opts.strict && hasHighTrap ? 2 : 0,
    stdout: opts.format === 'ics' ? output : `${output}\n`,
    stderr: '',
  };
}

// Run when invoked directly as a CLI binary (skip under Vitest imports)
const isTestEnv = Boolean(typeof process !== 'undefined' && process.env.VITEST);
if (!isTestEnv && typeof process !== 'undefined' && process.argv[1]) {
  const res = runCli(process.argv.slice(2));
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  process.exit(res.exitCode);
}
