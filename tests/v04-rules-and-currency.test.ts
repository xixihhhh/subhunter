import { describe, expect, it } from 'vitest';
import {
  addIgnoredRule,
  analyzeStatements,
  buildCnDemoFiles,
  buildMultiCurrencyDashboard,
  buildNext30DayForecast,
  countActiveCustomRules,
  createDefaultConfig,
  createEmptyRulesBundle,
  DEFAULT_FX_RATES_TO_CNY,
  exportFullAuditCsv,
  exportFullAuditMarkdown,
  getFxRateToBase,
  loadCustomRulesFromStorage,
  parseCustomRulesJson,
  removeCustomRule,
  saveCustomRulesToStorage,
  serializeCustomRulesJson,
  upsertAliasRule,
  upsertPinnedCadenceRule,
  type RulesStorageLike,
  type StatementFileInput,
} from '../src/engine/index';

describe('SubHunter v0.4.0 — Custom Local Rules Engine (Merge / Ignore / Pin Cycle / JSON)', () => {
  it('merges/aliases messy merchant names (e.g. "APPLE.COM/BILL" + "Apple Services" -> "Apple Services") into one stream', () => {
    const csv = [
      'Date,Description,Amount',
      '2025-05-05,APPLE.COM/BILL,-14.99',
      '2025-06-05,Apple Services,-14.99',
      '2025-07-05,APPLE.COM/BILL,-14.99',
      '2025-08-05,Apple Services,-19.99',
    ].join('\n');

    // Without rule, both happen to resolve via built-in Apple dict, so also test two unknown custom aliases!
    const customCsv = [
      'Date,Description,Amount',
      '2025-05-05,CLOUDHOST US*01,-19.00',
      '2025-06-05,CloudHost Billing EU,-19.00',
      '2025-07-05,CLOUDHOST US*02,-19.00',
      '2025-08-05,CloudHost Billing EU,-24.00',
    ].join('\n');

    // Before custom merge rule: split across two unrelated unknown merchants -> not detected
    const before = analyzeStatements([{ id: 'm1', name: 'bank.csv', content: customCsv }], {
      baseCurrency: 'USD',
    });
    expect(before.report.assassins).toHaveLength(0);

    // After custom merge rule: combined into ONE unified monthly subscription catching the +26.3% hike!
    let rules = createEmptyRulesBundle();
    rules = upsertAliasRule(rules, ['APPLE.COM/BILL', 'Apple Services'], 'Apple Services');
    rules = upsertAliasRule(rules, ['CLOUDHOST US', 'CloudHost Billing EU'], 'CloudHost Pro');

    const afterCustom = analyzeStatements([{ id: 'm1', name: 'bank.csv', content: customCsv }], {
      baseCurrency: 'USD',
      customRules: rules,
    });
    expect(afterCustom.report.assassins).toHaveLength(1);
    expect(afterCustom.report.assassins[0].merchantNameEn).toBe('CloudHost Pro');
    expect(afterCustom.report.assassins[0].chargeCount).toBe(4);
    expect(afterCustom.report.assassins[0].cadence).toBe('monthly');
    expect(afterCustom.report.assassins[0].traps.some((t) => t.type === 'stealth_price_hike')).toBe(true);

    const afterApple = analyzeStatements([{ id: 'a1', name: 'apple.csv', content: csv }], {
      baseCurrency: 'USD',
      customRules: rules,
    });
    expect(afterApple.report.assassins).toHaveLength(1);
    expect(afterApple.report.assassins[0].merchantNameEn).toBe('Apple Services');
    expect(afterApple.report.assassins[0].chargeCount).toBe(4);
  });

  it('ignores false-positive recurring items (e.g. weekly lunch or rent)', () => {
    const csv = [
      'Date,Description,Amount',
      '2025-05-01,CITY APARTMENT RENT,-2200.00',
      '2025-06-01,CITY APARTMENT RENT,-2200.00',
      '2025-07-01,CITY APARTMENT RENT,-2200.00',
      '2025-05-03,SPOTIFY,-10.99',
      '2025-06-03,SPOTIFY,-10.99',
      '2025-07-03,SPOTIFY,-10.99',
    ].join('\n');

    const before = analyzeStatements([{ id: 'r1', name: 'rent.csv', content: csv }], {
      baseCurrency: 'USD',
    });
    expect(before.report.assassins.some((a) => a.merchantNameEn.includes('CITY APARTMENT RENT'))).toBe(true);

    const rules = addIgnoredRule(createEmptyRulesBundle(), 'CITY APARTMENT RENT', 'Rent');
    const after = analyzeStatements([{ id: 'r1', name: 'rent.csv', content: csv }], {
      baseCurrency: 'USD',
      customRules: rules,
    });
    expect(after.report.assassins).toHaveLength(1);
    expect(after.report.assassins[0].merchantId).toBe('spotify');
  });

  it('pins / force-marks a merchant as Monthly, Quarterly, or Yearly recurring even from a single charge', () => {
    const csv = [
      'Date,Description,Amount',
      '2025-11-10,NAMECHEAP DOMAIN RENEWAL,-48.00',
      '2025-12-01,LOCAL CO-WORKING DESK,-180.00',
    ].join('\n');

    // Single charges from unknown merchants are not auto-detected
    const baseline = analyzeStatements([{ id: 'p1', name: 'single.csv', content: csv }], {
      baseCurrency: 'USD',
    });
    expect(baseline.report.assassins).toHaveLength(0);

    let rules = createEmptyRulesBundle();
    rules = upsertPinnedCadenceRule(rules, 'NAMECHEAP DOMAIN', 'annual', 'Namecheap Domain');
    rules = upsertPinnedCadenceRule(rules, 'LOCAL CO-WORKING', 'quarterly', 'Coworking');

    const pinned = analyzeStatements([{ id: 'p1', name: 'single.csv', content: csv }], {
      baseCurrency: 'USD',
      customRules: rules,
    });
    expect(pinned.report.assassins).toHaveLength(2);
    const domain = pinned.report.assassins.find((a) => a.merchantNameEn.includes('NAMECHEAP'))!;
    const cowork = pinned.report.assassins.find((a) => a.merchantNameEn.includes('CO-WORKING'))!;

    expect(domain.cadence).toBe('annual');
    expect(domain.annualizedDrainBase).toBe(48);
    expect(domain.isPinnedCadence).toBe(true);

    expect(cowork.cadence).toBe('quarterly');
    expect(cowork.annualizedDrainBase).toBe(720); // $180 * 4
    expect(cowork.isPinnedCadence).toBe(true);
  });

  it('persists rules in localStorage and supports 1-click subhunter-rules.json Export/Import round-trip', () => {
    const memoryMap = new Map<string, string>();
    const mockStorage: RulesStorageLike = {
      getItem: (k) => memoryMap.get(k) ?? null,
      setItem: (k, v) => {
        memoryMap.set(k, v);
      },
    };

    let rules = createEmptyRulesBundle();
    rules = upsertAliasRule(rules, ['APPLE.COM/BILL', 'Apple Services'], 'Apple Services');
    rules = addIgnoredRule(rules, 'Weekly Lunch', 'Weekly Lunch');
    rules = upsertPinnedCadenceRule(rules, 'Server Host', 'monthly', 'Server Host');
    expect(countActiveCustomRules(rules)).toBe(3);

    expect(saveCustomRulesToStorage(rules, mockStorage)).toBe(true);
    const loaded = loadCustomRulesFromStorage(mockStorage);
    expect(loaded.aliases).toHaveLength(1);
    expect(loaded.ignored).toHaveLength(1);
    expect(loaded.pinnedCadences).toHaveLength(1);

    // Export & Import JSON round-trip
    const exportedJson = serializeCustomRulesJson(rules);
    expect(exportedJson).toContain('"format": "subhunter-rules"');
    const reimported = parseCustomRulesJson(exportedJson);
    expect(reimported.ok).toBe(true);
    expect(reimported.importedCount).toBe(3);
    expect(reimported.bundle!.aliases[0].targetName).toBe('Apple Services');
    expect(reimported.bundle!.pinnedCadences[0].cadence).toBe('monthly');

    // Removal helper
    const trimmed = removeCustomRule(reimported.bundle!, 'ignored', reimported.bundle!.ignored[0].id);
    expect(trimmed.ignored).toHaveLength(0);
    expect(countActiveCustomRules(trimmed)).toBe(2);

    // Malformed JSON rejected safely
    expect(parseCustomRulesJson('{not json').ok).toBe(false);
    expect(parseCustomRulesJson('[]').ok).toBe(false);
  });
});

describe('SubHunter v0.4.0 — Multi-Currency Dashboard, Next-30-Day Forecast & Full CSV/MD Export', () => {
  function buildMultiCurrencyStatements(): StatementFileInput[] {
    // 6-currency multi-statement dataset covering CNY, USD, EUR, HKD, JPY, GBP
    const csv = [
      'Date,Merchant,Amount,Currency',
      // CNY monthly (¥25/mo)
      '2026-01-10,爱奇艺VIP,-25.00,CNY',
      '2026-02-10,爱奇艺VIP,-25.00,CNY',
      '2026-03-10,爱奇艺VIP,-25.00,CNY',
      // USD monthly ($20/mo)
      '2026-01-15,OPENAI *CHATGPT,-20.00,USD',
      '2026-02-15,OPENAI *CHATGPT,-20.00,USD',
      '2026-03-15,OPENAI *CHATGPT,-20.00,USD',
      // EUR monthly (€10/mo)
      '2026-01-18,SPOTIFY,-10.00,EUR',
      '2026-02-18,SPOTIFY,-10.00,EUR',
      '2026-03-18,SPOTIFY,-10.00,EUR',
      // HKD monthly (HK$78/mo)
      '2026-01-20,NETFLIX,-78.00,HKD',
      '2026-02-20,NETFLIX,-78.00,HKD',
      '2026-03-20,NETFLIX,-78.00,HKD',
      // JPY monthly (¥1500/mo)
      '2026-01-22,YOUTUBE PREMIUM,-1500,JPY',
      '2026-02-22,YOUTUBE PREMIUM,-1500,JPY',
      '2026-03-22,YOUTUBE PREMIUM,-1500,JPY',
      // GBP monthly (£8/mo)
      '2026-01-25,DROPBOX,-8.00,GBP',
      '2026-02-25,DROPBOX,-8.00,GBP',
      '2026-03-25,DROPBOX,-8.00,GBP',
    ].join('\n');

    return [
      {
        id: 'mc_all',
        name: 'multi-currency-2026.csv',
        content: csv,
        customMapping: {
          dateCol: 0,
          merchantCol: 1,
          amountCol: 2,
          currencyCol: 3,
          negativeIsExpense: true,
          defaultCurrency: 'USD',
        },
        platformOverride: 'custom',
      },
    ];
  }

  it('normalizes all 6 currencies (CNY/USD/EUR/HKD/JPY/GBP) into base currency using editable offline FX rates', () => {
    const files = buildMultiCurrencyStatements();
    const { report } = analyzeStatements(files, createDefaultConfig('CNY'));
    expect(report.assassins).toHaveLength(6);

    const dash = buildMultiCurrencyDashboard(report, DEFAULT_FX_RATES_TO_CNY);
    expect(dash.baseCurrency).toBe('CNY');
    expect(dash.isMultiCurrency).toBe(true);
    expect(dash.currenciesPresent.sort()).toEqual(['CNY', 'EUR', 'GBP', 'HKD', 'JPY', 'USD']);
    expect(dash.fxTable).toHaveLength(6);

    const usdRow = dash.rows.find((r) => r.currency === 'USD')!;
    expect(usdRow.nativeAnnualTotal).toBe(240); // $20 * 12
    expect(usdRow.fxRateToBase).toBe(DEFAULT_FX_RATES_TO_CNY.USD);
    expect(usdRow.baseAnnualTotal).toBeCloseTo(240 * DEFAULT_FX_RATES_TO_CNY.USD, 1);

    // Editing USD offline FX rate recalculates cleanly with zero network requests
    const customFx = { ...DEFAULT_FX_RATES_TO_CNY, USD: 7.5 };
    const { report: customReport } = analyzeStatements(files, {
      ...createDefaultConfig('CNY'),
      fxRates: customFx,
    });
    const customDash = buildMultiCurrencyDashboard(customReport, customFx);
    const customUsdRow = customDash.rows.find((r) => r.currency === 'USD')!;
    expect(customUsdRow.baseAnnualTotal).toBe(1800); // $20 * 12 * 7.5
    expect(getFxRateToBase('USD', 'EUR', customFx)).toBeCloseTo(7.5 / customFx.EUR, 3);
  });

  it('computes accurate Next-30-Day Renewal Forecast excluding killed items', () => {
    const { report } = analyzeStatements(buildCnDemoFiles(), createDefaultConfig('CNY'));
    const fullForecast = buildNext30DayForecast(report, new Set(), 30);
    expect(fullForecast.windowDays).toBe(30);
    expect(fullForecast.chargeCount).toBeGreaterThan(0);
    expect(fullForecast.totalBaseAmount).toBeGreaterThan(0);
    expect(fullForecast.items.every((i) => i.daysUntil >= 0 && i.daysUntil <= 30)).toBe(true);

    // Marking the first upcoming renewal as killed drops it from the 30-day projected total
    const firstId = fullForecast.items[0].assassinId;
    const firstAmt = fullForecast.items[0].baseAmount;
    const afterKill = buildNext30DayForecast(report, new Set([firstId]), 30);
    expect(afterKill.totalBaseAmount).toBeCloseTo(fullForecast.totalBaseAmount - firstAmt, 2);
    expect(afterKill.items.some((i) => i.assassinId === firstId)).toBe(false);
  });

  it('exports UTF-8 BOM Full Audit CSV and Multi-Currency + 30-Day Forecast Markdown Report', () => {
    const files = buildMultiCurrencyStatements();
    const rules = upsertAliasRule(createEmptyRulesBundle(), ['OPENAI *CHATGPT'], 'ChatGPT Plus');
    const cfg = { ...createDefaultConfig('CNY'), customRules: rules };
    const { report } = analyzeStatements(files, cfg);

    const csvZh = exportFullAuditCsv(report, 'zh', { fxRates: cfg.fxRates, customRules: rules });
    expect(csvZh.startsWith('\uFEFF商户名称,')).toBe(true);
    expect(csvZh).toContain('离线汇率(1原币=CNY)');
    expect(csvZh).toContain('ChatGPT Plus');
    expect(csvZh).toContain('USD');
    expect(csvZh).toContain('EUR');

    const csvEn = exportFullAuditCsv(report, 'en', { fxRates: cfg.fxRates, customRules: rules });
    expect(csvEn.startsWith('\uFEFFMerchant,')).toBe(true);
    expect(csvEn).toContain('Offline FX Rate (to CNY)');
    expect(csvEn).toContain('Due Within 30d');

    const mdZh = exportFullAuditMarkdown(report, 'zh', { fxRates: cfg.fxRates, customRules: rules });
    expect(mdZh).toContain('## 2. 多币种折算总览');
    expect(mdZh).toContain('## 3. 未来 30 天将扣款预测');
    expect(mdZh).toContain('## 5. 本地自定义规则');
    expect(mdZh).toContain('ChatGPT Plus');

    const mdEn = exportFullAuditMarkdown(report, 'en', { fxRates: cfg.fxRates, customRules: rules });
    expect(mdEn).toContain('## 2. Multi-Currency Consolidation (Offline FX)');
    expect(mdEn).toContain('## 3. Next 30 Days Upcoming Charges');
    expect(mdEn).toContain('## 5. Active Local Custom Rules');
  });
});
