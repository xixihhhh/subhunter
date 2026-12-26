import { describe, expect, it } from 'vitest';
import { runCli } from '../src/cli/index';
import {
  analyzeStatements,
  createDefaultConfig,
  DEFAULT_FX_RATES_TO_CNY,
  formatMoney,
  normalizeCurrencyCode,
  parseStatementFile,
  type StatementFileInput,
} from '../src/engine/index';

describe('Deep Edge Cases & Multi-Currency Resilience', () => {
  it('parses classic legacy Alipay CSV header format cleanly', () => {
    const legacyAlipay = [
      '支付宝交易记录明细查询',
      '---------------------------------',
      '交易号,商家订单号,交易创建时间,付款时间,最近修改时间,交易来源地,类型,交易对方,商品名称,金额（元）,收/支,交易状态,服务费（元）,成功退款（元）,备注,资金状态',
      '2025050101,M01,2025-05-01 09:00:00,2025-05-01 09:00:02,2025-05-01 09:00:02,APP,即时到账,优酷信息技术,优酷VIP月卡,15.00,支出,交易成功,0,0,,已支出',
      '2025060101,M02,2025-06-01 09:00:00,2025-06-01 09:00:02,2025-06-01 09:00:02,APP,即时到账,优酷信息技术,优酷VIP月卡,15.00,支出,交易成功,0,0,,已支出',
      '2025070101,M03,2025-07-01 09:00:00,2025-07-01 09:00:02,2025-07-01 09:00:02,APP,即时到账,优酷信息技术,优酷VIP月卡,25.00,支出,交易成功,0,0,,已支出',
    ].join('\n');

    const { report, parsedFiles } = analyzeStatements(
      [{ id: 'leg', name: 'alipay-old.csv', content: legacyAlipay }],
      { baseCurrency: 'CNY' }
    );
    expect(parsedFiles[0].platform).toBe('alipay');
    expect(report.assassins).toHaveLength(1);
    expect(report.assassins[0].merchantId).toBe('youku');
    expect(report.assassins[0].traps.some((t) => t.type === 'stealth_price_hike')).toBe(true);
  });

  it('handles empty or whitespace-only CSV files gracefully without crashing', () => {
    const parsed = parseStatementFile(
      { id: 'empty', name: 'empty.csv', content: '' },
      'CNY',
      DEFAULT_FX_RATES_TO_CNY
    );
    expect(parsed.rowsParsed).toBe(0);
    expect(parsed.needsManualMapping).toBe(true);
    expect(parsed.warnings.length).toBeGreaterThan(0);

    const { report } = analyzeStatements([{ id: 'empty', name: 'empty.csv', content: '' }]);
    expect(report.assassins).toHaveLength(0);
    expect(report.annualizedDrainBase).toBe(0);
  });

  it('combines multi-currency statements (CNY WeChat + USD Chase + EUR Revolut) into unified base currency', () => {
    const wx = [
      '交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态',
      '2025-05-05 09:00:00,商户消费,杭州网易云音乐科技有限公司,黑胶VIP,支出,¥15.00,零钱,支付成功',
      '2025-06-05 09:00:00,商户消费,杭州网易云音乐科技有限公司,黑胶VIP,支出,¥15.00,零钱,支付成功',
      '2025-07-05 09:00:00,商户消费,杭州网易云音乐科技有限公司,黑胶VIP,支出,¥15.00,零钱,支付成功',
    ].join('\n');
    const chase = [
      'Transaction Date,Post Date,Description,Category,Type,Amount,Memo',
      '05/10/2025,05/11/2025,OPENAI *CHATGPT,AI,Sale,-20.00,',
      '06/10/2025,06/11/2025,OPENAI *CHATGPT,AI,Sale,-20.00,',
      '07/10/2025,07/11/2025,OPENAI *CHATGPT,AI,Sale,-20.00,',
    ].join('\n');
    const revolut = [
      'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance',
      'CARD_PAYMENT,Current,2025-05-15 10:00:00,2025-05-15 10:01:00,Figma,-15.00,0,EUR,COMPLETED,100',
      'CARD_PAYMENT,Current,2025-06-15 10:00:00,2025-06-15 10:01:00,Figma,-15.00,0,EUR,COMPLETED,85',
      'CARD_PAYMENT,Current,2025-07-15 10:00:00,2025-07-15 10:01:00,Figma,-15.00,0,EUR,COMPLETED,70',
    ].join('\n');

    const files: StatementFileInput[] = [
      { id: '1', name: 'wx.csv', content: wx },
      { id: '2', name: 'chase.csv', content: chase },
      { id: '3', name: 'rev.csv', content: revolut },
    ];
    const fx = { ...DEFAULT_FX_RATES_TO_CNY, USD: 7.0, EUR: 8.0 };
    const { report } = analyzeStatements(files, { baseCurrency: 'CNY', fxRates: fx });

    expect(report.assassins).toHaveLength(3);
    // NetEase: 15*12 = 180; OpenAI: 20*7*12 = 1680; Figma: 15*8*12 = 1440; Total = 3300
    expect(report.annualizedDrainBase).toBe(3300);
  });

  it('tracks a subscription across a payment card switch WITHOUT falsely flagging duplicate billing', () => {
    // Switched Spotify from Chase (May-Jul) to Apple Card (Aug-Oct) — zero overlapping months!
    const chase = [
      'Transaction Date,Post Date,Description,Category,Type,Amount,Memo',
      '05/07/2025,05/08/2025,SPOTIFY USA,Entertainment,Sale,-10.99,',
      '06/07/2025,06/08/2025,SPOTIFY USA,Entertainment,Sale,-10.99,',
      '07/07/2025,07/08/2025,SPOTIFY USA,Entertainment,Sale,-10.99,',
    ].join('\n');
    const apple = [
      'Transaction Date,Clearing Date,Description,Merchant,Category,Type,Amount (USD),Purchased By',
      '08/07/2025,08/08/2025,SPOTIFY USA,Spotify,Entertainment,Purchase,10.99,Alex',
      '09/07/2025,09/08/2025,SPOTIFY USA,Spotify,Entertainment,Purchase,10.99,Alex',
      '10/07/2025,10/08/2025,SPOTIFY USA,Spotify,Entertainment,Purchase,10.99,Alex',
    ].join('\n');

    const { report } = analyzeStatements(
      [
        { id: 'ch', name: 'chase.csv', content: chase },
        { id: 'ap', name: 'apple.csv', content: apple },
      ],
      { baseCurrency: 'USD' }
    );

    expect(report.assassins).toHaveLength(1);
    const sp = report.assassins[0];
    expect(sp.chargeCount).toBe(6);
    expect(sp.traps.some((t) => t.type === 'cross_platform_duplicate')).toBe(false);
  });

  it('catches BOTH trial_to_paid AND subsequent stealth_price_hike on the same subscription', () => {
    const csv = [
      'Date,Description,Amount',
      '2025-05-01,LINKEDIN PREMIUM,-0.99',
      '2025-06-01,LINKEDIN PREMIUM,-29.99',
      '2025-07-01,LINKEDIN PREMIUM,-29.99',
      '2025-08-01,LINKEDIN PREMIUM,-39.99',
      '2025-09-01,LINKEDIN PREMIUM,-39.99',
    ].join('\n');

    const { report } = analyzeStatements([{ id: 'both', name: 'both.csv', content: csv }], {
      baseCurrency: 'USD',
    });
    const li = report.assassins[0];
    expect(li.traps.map((t) => t.type).sort()).toEqual(['stealth_price_hike', 'trial_to_paid']);
    expect(li.priceHikeMonths).toContain('2025-06');
    expect(li.priceHikeMonths).toContain('2025-08');
  });

  it('respects includeMicroClusters: false toggle cleanly', () => {
    const csv = [
      '交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态',
      '2025-05-27 06:00:00,商户消费,优视科技(夸克),夸克网盘免密自动扣款,支出,¥9.90,零钱,支付成功',
      '2025-06-27 06:00:00,商户消费,优视科技(夸克),夸克网盘免密自动扣款,支出,¥9.90,零钱,支付成功',
      '2025-07-27 06:00:00,商户消费,优视科技(夸克),夸克网盘免密自动扣款,支出,¥9.90,零钱,支付成功',
    ].join('\n');

    const withMicro = analyzeStatements([{ id: 'm', name: 'm.csv', content: csv }], {
      ...createDefaultConfig('CNY'),
      includeMicroClusters: true,
    });
    expect(withMicro.report.assassins[0].traps.some((t) => t.type === 'micro_deduction_cluster')).toBe(true);

    const withoutMicro = analyzeStatements([{ id: 'm', name: 'm.csv', content: csv }], {
      ...createDefaultConfig('CNY'),
      includeMicroClusters: false,
    });
    expect(withoutMicro.report.assassins[0].traps.some((t) => t.type === 'micro_deduction_cluster')).toBe(false);
  });

  it('supports Custom CSV with positiveIsExpense (negativeIsExpense: false)', () => {
    const csv = [
      'When,Vendor,Charge',
      '2025-05-01,Canva Pro,14.99',
      '2025-06-01,Canva Pro,14.99',
      '2025-07-01,Canva Pro,14.99',
    ].join('\n');

    const { report } = analyzeStatements(
      [
        {
          id: 'pos',
          name: 'pos.csv',
          content: csv,
          customMapping: {
            dateCol: 0,
            merchantCol: 1,
            amountCol: 2,
            defaultCurrency: 'USD',
            negativeIsExpense: false,
          },
        },
      ],
      { baseCurrency: 'USD' }
    );
    expect(report.assassins).toHaveLength(1);
    expect(report.assassins[0].merchantId).toBe('canva');
    expect(report.assassins[0].annualizedDrainBase).toBe(179.88);
  });

  it('formats approximate/redacted and compact money amounts cleanly', () => {
    expect(formatMoney(3248.5, 'CNY', { approximate: true })).toBe('~¥3,200');
    expect(formatMoney(456, 'USD', { approximate: true })).toBe('~$460');
    expect(formatMoney(25400, 'CNY', { compact: true })).toBe('¥25.4k');
    expect(formatMoney(1200, 'JPY')).toBe('JP¥1,200');
    expect(normalizeCurrencyCode('RMB')).toBe('CNY');
    expect(normalizeCurrencyCode('HK$')).toBe('HKD');
    expect(normalizeCurrencyCode('欧元')).toBe('EUR');
  });

  it('supports CLI --format csv, --format ics, and --min-hike threshold calibration', () => {
    const csvRes = runCli(['demo', 'cn', '--format', 'csv', '--lang', 'zh']);
    expect(csvRes.exitCode).toBe(0);
    expect(csvRes.stdout).toContain('爱奇艺');

    const icsRes = runCli(['demo', 'global', '--format', 'ics', '--currency', 'USD']);
    expect(icsRes.exitCode).toBe(0);
    expect(icsRes.stdout).toContain('BEGIN:VCALENDAR');
    expect(icsRes.stdout).toContain('Adobe Creative Cloud');

    // Raising --min-hike to 80 filters out all stealth price hikes from Global demo (max is Netflix +48.4%)
    const highHike = runCli(['demo', 'global', '--currency', 'USD', '--format', 'json', '--min-hike', '80']);
    const parsed = JSON.parse(highHike.stdout);
    expect(parsed.summary.trapCounts.stealth_price_hike).toBe(0);
  });

  it('recognizes known single-charge annual subscriptions (88VIP / Amazon Prime Annual)', () => {
    const csv = [
      '交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态',
      '2025-11-11 00:05:00,商户消费,淘宝,淘宝88VIP年度会员自动续费,支出,¥88.00,支付宝,支付成功',
    ].join('\n');

    const { report } = analyzeStatements([{ id: 'ann', name: 'ann.csv', content: csv }], { baseCurrency: 'CNY' });
    expect(report.assassins).toHaveLength(1);
    expect(report.assassins[0].merchantId).toBe('taobao_88vip');
    expect(report.assassins[0].cadence).toBe('annual');
    expect(report.assassins[0].annualizedDrainBase).toBe(88);
  });

  it('flags irregular recurring telecom/carrier micro-deductions as micro_cluster', () => {
    const csv = [
      '交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态',
      '2025-05-03 08:00:00,商户消费,咪咕视频彩铃,增值业务包自动扣费,支出,¥8.00,零钱,支付成功',
      '2025-06-19 08:00:00,商户消费,咪咕视频彩铃,增值业务包自动扣费,支出,¥8.00,零钱,支付成功',
      '2025-07-07 08:00:00,商户消费,咪咕视频彩铃,增值业务包自动扣费,支出,¥8.00,零钱,支付成功',
      '2025-08-29 08:00:00,商户消费,咪咕视频彩铃,增值业务包自动扣费,支出,¥8.00,零钱,支付成功',
    ].join('\n');

    const { report } = analyzeStatements([{ id: 'tel', name: 'tel.csv', content: csv }], { baseCurrency: 'CNY' });
    expect(report.assassins).toHaveLength(1);
    expect(report.assassins[0].merchantId).toBe('telecom_addon');
    expect(report.assassins[0].cadence).toBe('micro_cluster');
    expect(report.assassins[0].traps.some((t) => t.type === 'micro_deduction_cluster')).toBe(true);
  });

  it('computes accurate category share percentages summing near 100%', () => {
    const { report } = analyzeStatements(
      [
        {
          id: 'cat',
          name: 'cat.csv',
          content: [
            'Date,Description,Amount',
            '2025-05-01,NETFLIX.COM,-20.00',
            '2025-06-01,NETFLIX.COM,-20.00',
            '2025-07-01,NETFLIX.COM,-20.00',
            '2025-05-02,OPENAI *CHATGPT,-20.00',
            '2025-06-02,OPENAI *CHATGPT,-20.00',
            '2025-07-02,OPENAI *CHATGPT,-20.00',
          ].join('\n'),
        },
      ],
      { baseCurrency: 'USD' }
    );
    expect(report.categoryBreakdown).toHaveLength(2);
    expect(report.categoryBreakdown[0].sharePct).toBe(50);
    expect(report.categoryBreakdown[1].sharePct).toBe(50);
  });
});
