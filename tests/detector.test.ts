import { describe, expect, it } from 'vitest';
import {
  analyzeStatements,
  buildCnDemoFiles,
  buildGlobalDemoFiles,
  createDefaultConfig,
  resolveMerchant,
  type StatementFileInput,
} from '../src/engine/index';

describe('Bilingual Merchant Alias Normalization', () => {
  it('merges Apple / 云上贵州 / iTunes aliases and distinguishes iCloud+', () => {
    expect(resolveMerchant('云上贵州大数据产业发展有限公司', 'iCloud+ 200GB 储存空间').id).toBe('icloud');
    expect(resolveMerchant('APPLE.COM/BILL', 'ICLOUD+ STORAGE').id).toBe('icloud');
    expect(resolveMerchant('云上贵州大数据产业发展有限公司', 'App Store 扣费').id).toBe('apple_services');
    expect(resolveMerchant('APPLE.COM/BILL', 'ITUNES').id).toBe('apple_services');
  });

  it('normalizes major CN & Global subscription merchant aliases', () => {
    expect(resolveMerchant('珠海金山办公软件有限公司', 'WPS超级会员').id).toBe('wps');
    expect(resolveMerchant('WPS稻壳会员').id).toBe('wps');
    expect(resolveMerchant('北京爱奇艺科技有限公司').id).toBe('iqiyi');
    expect(resolveMerchant('上海宽娱数码科技有限公司', '大会员').id).toBe('bilibili');
    expect(resolveMerchant('北京百度网讯科技有限公司', '百度网盘SVIP').id).toBe('baidu_netdisk');
    expect(resolveMerchant('优视科技', '夸克网盘').id).toBe('quark_drive');
    expect(resolveMerchant('ADOBE *CREATIVE CLOUD').id).toBe('adobe');
    expect(resolveMerchant('OPENAI *CHATGPT SUBSCR').id).toBe('openai');
    expect(resolveMerchant('GOOGLE *YOUTUBEPREMIUM').id).toBe('youtube_premium');
    expect(resolveMerchant('AGILEBITS 1PASSWORD').id).toBe('onepassword');
    expect(resolveMerchant('AMZN PRIME*ANNUAL').id).toBe('amazon_prime');
    expect(resolveMerchant('LINKEDIN PRE*SUB').id).toBe('linkedin');
  });

  it('cleans processor noise on unknown merchants so identical stores group together', () => {
    const a = resolveMerchant('SQ *ACME GYM #1024');
    const b = resolveMerchant('ACME GYM');
    expect(a.id).toBe(b.id);
  });
});

describe('Time-Series Cadence & Trap Detection Engine', () => {
  it('detects Weekly (7±2d) cadence and annualizes ×52', () => {
    const csv = [
      'Date,Description,Amount',
      '2025-07-01,MealKit Weekly Plan,-29.00',
      '2025-07-08,MealKit Weekly Plan,-29.00',
      '2025-07-15,MealKit Weekly Plan,-29.00',
      '2025-07-22,MealKit Weekly Plan,-29.00',
    ].join('\n');
    const { report } = analyzeStatements([{ id: 'w', name: 'w.csv', content: csv }], { baseCurrency: 'USD' });
    expect(report.assassins).toHaveLength(1);
    expect(report.assassins[0].cadence).toBe('weekly');
    expect(report.assassins[0].annualizedDrainBase).toBe(1508);
  });

  it('detects Monthly, Quarterly, and Annual cadences accurately', () => {
    const csv = [
      'Date,Description,Amount',
      // Monthly
      '2025-05-10,SPOTIFY,-10.99',
      '2025-06-10,SPOTIFY,-10.99',
      '2025-07-10,SPOTIFY,-10.99',
      // Quarterly
      '2025-01-15,NOTION LABS,-30.00',
      '2025-04-16,NOTION LABS,-30.00',
      '2025-07-16,NOTION LABS,-30.00',
      // Annual (2 years apart)
      '2024-11-01,1PASSWORD,-36.00',
      '2025-11-02,1PASSWORD,-36.00',
    ].join('\n');

    const { report } = analyzeStatements([{ id: 'c', name: 'c.csv', content: csv }], { baseCurrency: 'USD' });
    const byId = new Map(report.assassins.map((a) => [a.merchantId, a]));
    expect(byId.get('spotify')?.cadence).toBe('monthly');
    expect(byId.get('spotify')?.annualizedDrainBase).toBe(131.88);
    expect(byId.get('notion')?.cadence).toBe('quarterly');
    expect(byId.get('notion')?.annualizedDrainBase).toBe(120);
    expect(byId.get('onepassword')?.cadence).toBe('annual');
    expect(byId.get('onepassword')?.annualizedDrainBase).toBe(36);
  });

  it('detects Trial-to-Paid Trap (¥1 -> ¥28) without falsely double-firing stealth_price_hike', () => {
    const csv = [
      '交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态',
      '2025-07-06 09:00:00,商户消费,珠海金山办公软件有限公司,WPS超级会员连续包月,支出,¥1.00,零钱,支付成功',
      '2025-08-06 09:00:00,商户消费,珠海金山办公软件有限公司,WPS超级会员连续包月,支出,¥28.00,零钱,支付成功',
      '2025-09-06 09:00:00,商户消费,珠海金山办公软件有限公司,WPS超级会员连续包月,支出,¥28.00,零钱,支付成功',
      '2025-10-06 09:00:00,商户消费,珠海金山办公软件有限公司,WPS超级会员连续包月,支出,¥28.00,零钱,支付成功',
    ].join('\n');

    const { report } = analyzeStatements([{ id: 't', name: 'wx.csv', content: csv }], { baseCurrency: 'CNY' });
    expect(report.assassins).toHaveLength(1);
    const wps = report.assassins[0];
    expect(wps.traps.map((t) => t.type)).toEqual(['trial_to_paid']);
    expect(wps.traps[0].priceChange?.fromAmount).toBe(1);
    expect(wps.traps[0].priceChange?.toAmount).toBe(28);
    expect(wps.priceHikeMonths).toContain('2025-08');
  });

  it('detects Stealth Price Hike (¥15 -> ¥25, +66.7%) and honors priceHikeMinPct threshold', () => {
    const csv = [
      '交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态',
      '2025-05-11 04:00:00,商户消费,北京爱奇艺科技有限公司,黄金VIP,支出,¥15.00,零钱,支付成功',
      '2025-06-11 04:00:00,商户消费,北京爱奇艺科技有限公司,黄金VIP,支出,¥15.00,零钱,支付成功',
      '2025-07-11 04:00:00,商户消费,北京爱奇艺科技有限公司,黄金VIP,支出,¥25.00,零钱,支付成功',
      '2025-08-11 04:00:00,商户消费,北京爱奇艺科技有限公司,黄金VIP,支出,¥25.00,零钱,支付成功',
    ].join('\n');

    const { report } = analyzeStatements([{ id: 'h', name: 'wx.csv', content: csv }], {
      baseCurrency: 'CNY',
      priceHikeMinPct: 10,
    });
    const iqiyi = report.assassins[0];
    expect(iqiyi.traps.some((t) => t.type === 'stealth_price_hike')).toBe(true);
    const hike = iqiyi.traps.find((t) => t.type === 'stealth_price_hike')!;
    expect(hike.priceChange?.fromAmount).toBe(15);
    expect(hike.priceChange?.toAmount).toBe(25);
    expect(hike.priceChange?.deltaPct).toBeCloseTo(66.67, 1);
    expect(hike.priceChange?.effectiveDate).toBe('2025-07-11');

    // If user raises threshold above 70%, it no longer flags
    const highThreshold = analyzeStatements([{ id: 'h', name: 'wx.csv', content: csv }], {
      baseCurrency: 'CNY',
      priceHikeMinPct: 75,
    });
    expect(highThreshold.report.assassins[0].traps.some((t) => t.type === 'stealth_price_hike')).toBe(false);
  });

  it('detects Cross-Platform Duplicate Billing across WeChat + Alipay and calculates wasted annual drain', () => {
    const wx = [
      '交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态',
      '2025-06-14 06:00:00,商户消费,腾讯视频,VIP月卡,支出,¥25.00,零钱,支付成功',
      '2025-07-14 06:00:00,商户消费,腾讯视频,VIP月卡,支出,¥25.00,零钱,支付成功',
      '2025-08-14 06:00:00,商户消费,腾讯视频,VIP月卡,支出,¥25.00,零钱,支付成功',
    ].join('\n');
    const ali = [
      '交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态',
      '2025-06-16 03:00:00,影音,腾讯视频,a@b,VIP自动续费,支出,25.00,花呗,交易成功',
      '2025-07-16 03:00:00,影音,腾讯视频,a@b,VIP自动续费,支出,25.00,花呗,交易成功',
      '2025-08-16 03:00:00,影音,腾讯视频,a@b,VIP自动续费,支出,25.00,花呗,交易成功',
    ].join('\n');

    const files: StatementFileInput[] = [
      { id: 'wx', name: 'wx.csv', content: wx },
      { id: 'ali', name: 'ali.csv', content: ali },
    ];
    const { report } = analyzeStatements(files, { baseCurrency: 'CNY' });
    expect(report.assassins).toHaveLength(1);
    const tv = report.assassins[0];
    expect(tv.platforms.sort()).toEqual(['alipay', 'wechat']);
    expect(tv.annualizedDrainBase).toBe(600);
    const dupTrap = tv.traps.find((t) => t.type === 'cross_platform_duplicate');
    expect(dupTrap).toBeDefined();
    expect(dupTrap?.duplicateAnnualWasteBase).toBe(300);
  });

  it('produces zero false positives on irregular everyday grocery/coffee spend', () => {
    const csv = [
      'Date,Description,Amount',
      '2025-05-02,WHOLE FOODS MARKET,-64.20',
      '2025-06-05,WHOLE FOODS MARKET,-112.80',
      '2025-07-03,WHOLE FOODS MARKET,-41.15',
      '2025-08-11,WHOLE FOODS MARKET,-88.90',
    ].join('\n');

    const { report } = analyzeStatements([{ id: 'n', name: 'noise.csv', content: csv }], { baseCurrency: 'USD' });
    expect(report.assassins).toHaveLength(0);
  });

  it('respects ignoredMerchantIds filter cleanly', () => {
    const files = buildCnDemoFiles();
    const full = analyzeStatements(files, createDefaultConfig('CNY'));
    expect(full.report.assassins.some((a) => a.merchantId === 'iqiyi')).toBe(true);

    const ignored = analyzeStatements(files, {
      ...createDefaultConfig('CNY'),
      ignoredMerchantIds: ['iqiyi'],
    });
    expect(ignored.report.assassins.some((a) => a.merchantId === 'iqiyi')).toBe(false);
  });
});

describe('Built-in 12-Month Realistic Demo Datasets End-to-End', () => {
  it('parses CN 12-month Demo (WeChat + Alipay) and catches all planted traps & dedups cleanly', () => {
    const { report, parsedFiles } = analyzeStatements(buildCnDemoFiles(), createDefaultConfig('CNY'));
    expect(parsedFiles.map((p) => p.platform)).toEqual(['wechat', 'alipay']);
    expect(report.dateRange.monthsCovered).toBe(12);
    expect(report.assassins.length).toBeGreaterThanOrEqual(10);

    // Verify all 4 trap categories are caught deterministically
    expect(report.trapCounts.trial_to_paid).toBe(2); // WPS + CamScanner
    expect(report.trapCounts.stealth_price_hike).toBe(2); // iQIYI + Baidu Netdisk
    expect(report.trapCounts.cross_platform_duplicate).toBe(1); // Tencent Video
    expect(report.trapCounts.micro_deduction_cluster).toBeGreaterThanOrEqual(1); // Quark / NetEase

    // Verify biggest price hike is iQIYI (+66.7%)
    expect(report.biggestPriceHike?.merchantNameEn).toContain('iQIYI');
    expect(report.biggestPriceHike?.detail.deltaPct).toBeCloseTo(66.67, 1);

    // Verify internal transfers, credit card repayments, and 3 reversed refunds + 1 closed order were excluded
    expect(report.dedupRecords.length).toBeGreaterThanOrEqual(20);
    expect(report.dedupRecords.filter((d) => d.kind === 'refund_pair')).toHaveLength(3);
    expect(report.dedupRecords.some((d) => d.kind === 'credit_card_repayment')).toBe(true);
    expect(report.dedupRecords.some((d) => d.kind === 'wallet_topup')).toBe(true);

    // Verify everyday coffee / Freshippo / Uniqlo noise produced ZERO false positives
    expect(report.assassins.some((a) => a.merchantNameZh.includes('瑞幸'))).toBe(false);
    expect(report.assassins.some((a) => a.merchantNameZh.includes('盒马'))).toBe(false);
    expect(report.assassins.some((a) => a.merchantNameZh.includes('优衣库'))).toBe(false);
  });

  it('parses Global 12-month Demo (Chase + Apple Card) and catches Adobe/Netflix/Spotify hikes, LinkedIn/NYT trials & Dropbox duplicate', () => {
    const { report, parsedFiles } = analyzeStatements(buildGlobalDemoFiles(), createDefaultConfig('USD'));
    expect(parsedFiles.map((p) => p.platform)).toEqual(['chase', 'apple_card']);
    expect(report.dateRange.monthsCovered).toBe(12);

    expect(report.trapCounts.trial_to_paid).toBe(2); // LinkedIn + NYTimes
    expect(report.trapCounts.stealth_price_hike).toBe(3); // Adobe + Netflix + Spotify
    expect(report.trapCounts.cross_platform_duplicate).toBe(1); // Dropbox
    expect(report.trapCounts.micro_deduction_cluster).toBeGreaterThanOrEqual(1); // iCloud+ $2.99

    expect(report.biggestPriceHike?.merchantNameEn).toBe('Netflix');
    expect(report.dedupRecords.filter((d) => d.kind === 'refund_pair')).toHaveLength(2); // Best Buy + Delta
    expect(report.assassins.some((a) => a.merchantNameEn.includes('WHOLE FOODS'))).toBe(false);
    expect(report.upcomingRenewals.length).toBe(report.assassins.length);
    expect(report.monthlyTimeline).toHaveLength(12);
  });
});
