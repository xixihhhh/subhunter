import type { StatementFileInput } from './types';

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function monthsSequence(startYear: number, startMonth: number, count: number): Array<{ y: number; m: number }> {
  const out: Array<{ y: number; m: number }> = [];
  let y = startYear;
  let m = startMonth;
  for (let i = 0; i < count; i++) {
    out.push({ y, m });
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

/**
 * Generates an authentic 12-month WeChat Pay CSV + Alipay CSV pair (2025-05 to 2026-04).
 * Parsed end-to-end through the real WeChat & Alipay CSV parsers — ZERO hardcoded audit results!
 * Includes:
 * - Trial-to-Paid Traps: WPS超级会员 (¥1.00 -> ¥28.00/mo), 扫描全能王 (¥0.99 -> ¥19.00/mo)
 * - Stealth Price Hikes: 爱奇艺黄金VIP (¥15.00 -> ¥25.00/mo, +66.7%), 百度网盘SVIP (¥19.00 -> ¥25.00/mo, +31.6%)
 * - Cross-Platform Duplicate: 腾讯视频VIP billed on BOTH WeChat Pay (¥25/mo) AND Alipay (¥25/mo) for 8 months!
 * - Micro-Deduction Cluster: 夸克网盘免密小额 (¥9.90/mo)
 * - Quarterly & Annual: 哔哩哔哩大会员 (¥45/季), 京东PLUS (¥99/年)
 * - Internal Transfers & Refunds: 零钱通/余额宝互转, 招行信用卡还款, 3 reversed refunds within ±14d, daily coffee/food noise!
 */
export function buildCnDemoFiles(): StatementFileInput[] {
  const months = monthsSequence(2025, 5, 12);

  // === 1. WeChat Pay CSV ===
  const wxLines: string[] = [
    '微信支付账单明细,,,,,,,,',
    '微信昵称：[演示账户],,,,,,,,',
    '起始时间：[2025-05-01 00:00:00] 终止时间：[2026-04-30 23:59:59],,,,,,,,',
    '导出类型：[全部],,,,,,,,',
    '导出时间：[2026-04-30 10:15:00],,,,,,,,',
    '----------------------微信支付账单明细列表--------------------,,,,,,,,',
    '交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注',
  ];

  let wxSeq = 100001;
  const addWx = (
    y: number,
    m: number,
    d: number,
    time: string,
    type: string,
    counterparty: string,
    item: string,
    dir: string,
    amt: number,
    payMethod: string,
    status: string
  ) => {
    const dt = `${y}-${pad2(m)}-${pad2(d)} ${time}`;
    wxLines.push(
      `${dt},${type},${counterparty},${item},${dir},¥${amt.toFixed(2)},${payMethod},${status},42000024${wxSeq++},MCH${wxSeq},/`
    );
  };

  months.forEach(({ y, m }, idx) => {
    // 1) WPS Trial-to-Paid Trap: ¥1.00 first month -> ¥28.00/mo starting month 2!
    if (idx >= 2) {
      const amt = idx === 2 ? 1.0 : 28.0;
      addWx(y, m, 6, '09:12:04', '商户消费', '珠海金山办公软件有限公司', 'WPS超级会员连续包月', '支出', amt, '招商银行(8821)', '支付成功');
    }

    // 2) iQIYI Stealth Price Hike: ¥15.00 for first 6 months -> silently jumps to ¥25.00 (+66.7%)!
    const iqiyiAmt = idx < 6 ? 15.0 : 25.0;
    addWx(y, m, 11, '04:08:19', '商户消费', '北京爱奇艺科技有限公司', '爱奇艺黄金VIP自动续费', '支出', iqiyiAmt, '零钱', '支付成功');

    // 3) Tencent Video (WeChat side of Cross-Platform Duplicate!)
    if (idx >= 3) {
      addWx(y, m, 14, '06:21:55', '商户消费', '腾讯视频', '腾讯视频VIP连续包月', '支出', 25.0, '零钱通', '支付成功');
    }

    // 4) NetEase Cloud Music steady monthly
    addWx(y, m, 18, '08:03:11', '商户消费', '杭州网易云音乐科技有限公司', '黑胶VIP连续包月', '支出', 15.0, '零钱', '支付成功');

    // 5) Bilibili quarterly (months 1, 4, 7, 10)
    if (idx % 3 === 1) {
      addWx(y, m, 22, '10:40:00', '商户消费', '上海宽娱数码科技有限公司', '哔哩哔哩大会员连续包季', '支出', 45.0, '招商银行(8821)', '支付成功');
    }

    // 6) JD PLUS annual (once in Nov)
    if (m === 11) {
      addWx(y, m, 11, '00:05:12', '商户消费', '北京京东世纪信息技术有限公司', '京东PLUS会员年卡自动续费', '支出', 99.0, '招商银行(8821)', '支付成功');
    }

    // 7) Internal transfers & credit card repayments (must be cleanly excluded by dedup engine!)
    if (idx % 2 === 0) {
      addWx(y, m, 3, '11:20:00', '零钱通转入', '零钱通', '银行卡转入零钱通', '/', 5000.0, '招商银行(8821)', '已存入零钱通');
    }
    if (idx % 3 === 0) {
      addWx(y, m, 20, '14:10:00', '信用卡还款', '招行信用卡还款', '招商银行信用卡还款', '支出', 6420.0, '零钱通', '支付成功');
    }

    // 8) Everyday non-subscription noise (different amounts & irregular dates — zero false positives!)
    addWx(y, m, 2 + (idx % 5), '08:45:00', '商户消费', '瑞幸咖啡', '生椰拿铁', '支出', 13.5 + (idx % 4) * 3.2, '零钱', '支付成功');
    addWx(y, m, 15 + (idx % 7), '19:15:30', '商户消费', '盒马鲜生', '日用生鲜采购', '支出', 84.6 + idx * 7.3, '招商银行(8821)', '支付成功');
  });

  // Reversed Refunds in WeChat Pay (must pair & cancel out cleanly!)
  addWx(2025, 9, 8, '12:30:00', '商户消费', '美团外卖', '午餐订单', '支出', 68.5, '零钱', '已全额退款');
  addWx(2025, 9, 8, '13:02:11', '退款', '美团外卖', '美团外卖退款', '收入', 68.5, '零钱', '已到账');
  addWx(2026, 1, 19, '16:11:00', '商户消费', '携程旅行', '高铁退票订单', '支出', 553.0, '招商银行(8821)', '支付成功');
  addWx(2026, 1, 22, '10:05:00', '退款', '携程旅行', '携程车票退款', '收入', 553.0, '招商银行(8821)', '已到账');

  // === 2. Alipay CSV ===
  const aliLines: string[] = [
    '#支付宝交易记录明细查询',
    '#账号:[demo@example.com]',
    '#起始日期:[2025-05-01 00:00:00]    终止日期:[2026-04-30 23:59:59]',
    '#-----------------------------------------------------------------------',
    '交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注',
  ];

  let aliSeq = 800001;
  const addAli = (
    y: number,
    m: number,
    d: number,
    time: string,
    cat: string,
    counterparty: string,
    item: string,
    dir: string,
    amt: number,
    payMethod: string,
    status: string
  ) => {
    const dt = `${y}-${pad2(m)}-${pad2(d)} ${time}`;
    aliLines.push(
      `${dt},${cat},${counterparty},acc@alipay,${item},${dir},${amt.toFixed(2)},${payMethod},${status},2025${aliSeq++},ALI${aliSeq},`
    );
  };

  months.forEach(({ y, m }, idx) => {
    // 1) Baidu Netdisk SVIP Stealth Price Hike: ¥19.00 -> ¥25.00 (+31.6%) starting month 8!
    const bdAmt = idx < 7 ? 19.0 : 25.0;
    addAli(y, m, 9, '05:14:22', '软件服务', '北京百度网讯科技有限公司', '百度网盘超级会员连续包月', '支出', bdAmt, '余额宝', '交易成功');

    // 2) Tencent Video (Alipay / Apple ID side of Cross-Platform Duplicate!)
    if (idx >= 2) {
      addAli(y, m, 16, '03:45:10', '娱乐影音', '腾讯视频', '腾讯视频VIP自动续费(支付宝免密)', '支出', 25.0, '花呗', '交易成功');
    }

    // 3) CamScanner Trial-to-Paid Trap: ¥0.99 first month -> ¥19.00/mo!
    if (idx >= 5) {
      const csAmt = idx === 5 ? 0.99 : 19.0;
      addAli(y, m, 19, '07:10:00', '软件服务', '合合信息(扫描全能王)', '扫描全能王高级账号自动扣款', '支出', csAmt, '余额宝', '交易成功');
    }

    // 4) iCloud+ 200GB via Cloud on Guizhou
    addAli(y, m, 24, '02:30:18', '数码电器', '云上贵州大数据产业发展有限公司', 'iCloud+ 200GB 储存空间方案', '支出', 21.0, '招商银行储蓄卡', '交易成功');

    // 5) Quark Cloud Drive Micro-Deduction Cluster (¥9.90/mo silent auto-debit)
    addAli(y, m, 27, '06:05:44', '软件服务', '优视科技(夸克)', '夸克网盘SVIP免密自动扣款', '支出', 9.9, '余额宝', '交易成功');

    // 6) Internal transfers: YuEBao & Huabei repayments (excluded by dedup!)
    if (idx % 2 === 1) {
      addAli(y, m, 5, '09:00:00', '投资理财', '余额宝', '银行卡转入余额宝', '不计收支', 4000.0, '招商银行储蓄卡', '交易成功');
    }
    if (idx % 3 === 1) {
      addAli(y, m, 10, '10:00:00', '信用借还', '花呗还款', '花呗自动还款', '不计收支', 2890.0, '余额宝', '交易成功');
    }

    // 7) Everyday non-subscription noise
    addAli(y, m, 12 + (idx % 4), '20:10:00', '服饰装扮', '优衣库官方旗舰店', '日常衣物', '支出', 149.0 + idx * 19, '花呗', '交易成功');
  });

  // Reversed refund in Alipay (within 4 days) + closed order
  addAli(2025, 11, 14, '21:18:00', '数码电器', '淘宝数码旗舰店', '蓝牙降噪耳机', '支出', 389.0, '花呗', '交易成功');
  addAli(2025, 11, 18, '15:40:00', '退款', '淘宝数码旗舰店', '退款-蓝牙降噪耳机', '收入', 389.0, '花呗', '退款成功');
  addAli(2026, 2, 4, '11:02:00', '购物', '天猫超市', '未支付关闭订单', '支出', 128.0, '余额宝', '交易关闭');

  return [
    {
      id: 'demo_cn_wechat',
      name: 'wechat-pay-2025-2026-demo.csv',
      content: wxLines.join('\n'),
    },
    {
      id: 'demo_cn_alipay',
      name: 'alipay-2025-2026-demo.csv',
      content: aliLines.join('\n'),
    },
  ];
}

/**
 * Generates an authentic 12-month Global Demo pair: Chase Sapphire CSV + Apple Card CSV.
 * Includes:
 * - Trial-to-Paid Traps: LinkedIn Premium ($0.99 -> $39.99/mo), New York Times ($1.00 -> $17.00/mo)
 * - Stealth Price Hikes: Adobe Creative Cloud ($54.99 -> $69.99/mo, +27.3%), Netflix ($15.49 -> $22.99/mo, +48.4%), Spotify ($10.99 -> $12.99/mo, +18.2%)
 * - Cross-Platform Duplicate: Dropbox Plus ($11.99/mo billed on BOTH Chase & Apple Card!)
 * - Annual / Quarterly / Micro: Amazon Prime ($139/yr), 1Password ($35.88/yr), Notion ($30/qtr), ChatGPT Plus ($20/mo), iCloud+ ($2.99/mo micro)
 * - Credit card autopay payments & ±14d reversed refunds!
 */
export function buildGlobalDemoFiles(): StatementFileInput[] {
  const months = monthsSequence(2025, 5, 12);

  // === 1. Chase Sapphire CSV (negative = expense, positive = payment/refund) ===
  const chaseLines: string[] = [
    'Transaction Date,Post Date,Description,Category,Type,Amount,Memo',
  ];
  const addChase = (y: number, m: number, d: number, desc: string, cat: string, type: string, amt: number) => {
    const dt = `${pad2(m)}/${pad2(d)}/${y}`;
    chaseLines.push(`${dt},${dt},"${desc}",${cat},${type},${amt.toFixed(2)},`);
  };

  months.forEach(({ y, m }, idx) => {
    // Adobe Creative Cloud Stealth Hike: $54.99 -> $69.99 (+27.3%) at month 7
    const adobeAmt = idx < 6 ? -54.99 : -69.99;
    addChase(y, m, 4, 'ADOBE *CREATIVE CLOUD', 'Software', 'Sale', adobeAmt);

    // Netflix Stealth Hike: $15.49 -> $22.99 (+48.4%) at month 6
    const nfAmt = idx < 5 ? -15.49 : -22.99;
    addChase(y, m, 9, 'NETFLIX.COM', 'Entertainment', 'Sale', nfAmt);

    // LinkedIn Trial-to-Paid Trap: $0.99 -> $39.99/mo starting month 4
    if (idx >= 3) {
      const liAmt = idx === 3 ? -0.99 : -39.99;
      addChase(y, m, 13, 'LINKEDIN PRE*SUBSCRIPTION', 'Business', 'Sale', liAmt);
    }

    // Dropbox Plus (Chase side of duplicate!)
    if (idx >= 2) {
      addChase(y, m, 17, 'DROPBOX*PLUS PLAN', 'Cloud', 'Sale', -11.99);
    }

    // ChatGPT Plus steady monthly
    addChase(y, m, 21, 'OPENAI *CHATGPT SUBSCR', 'AI & Dev', 'Sale', -20.0);

    // Notion Quarterly
    if (idx % 3 === 0) {
      addChase(y, m, 19, 'NOTION LABS INC', 'Software', 'Sale', -30.0);
    }

    // Amazon Prime Annual
    if (m === 10) {
      addChase(y, m, 15, 'AMZN PRIME*ANNUAL MEMB', 'Shopping', 'Sale', -139.0);
    }

    // Chase Autopay Payment (excluded by dedup!)
    addChase(y, m, 25, 'AUTOMATIC PAYMENT - THANK YOU', 'Payment', 'Payment', 1840.0 + idx * 45);

    // Everyday non-subscription noise
    addChase(y, m, 6 + (idx % 4), 'WHOLE FOODS MARKET #104', 'Groceries', 'Sale', -(62.4 + idx * 8.1));
    addChase(y, m, 14 + (idx % 5), 'BLUE BOTTLE COFFEE', 'Dining', 'Sale', -(6.75 + (idx % 3) * 2.1));
  });

  // Reversed refund in Chase within 5 days
  addChase(2025, 11, 20, 'BEST BUY #0491', 'Electronics', 'Sale', -189.99);
  addChase(2025, 11, 25, 'BEST BUY #0491 REFUND', 'Electronics', 'Return', 189.99);

  // === 2. Apple Card CSV (positive = Purchase, negative = Credit/Payment) ===
  const appleLines: string[] = [
    'Transaction Date,Clearing Date,Description,Merchant,Category,Type,Amount (USD),Purchased By',
  ];
  const addApple = (
    y: number,
    m: number,
    d: number,
    desc: string,
    merchant: string,
    cat: string,
    type: string,
    amt: number
  ) => {
    const dt = `${pad2(m)}/${pad2(d)}/${y}`;
    appleLines.push(`${dt},${dt},"${desc}","${merchant}",${cat},${type},${amt.toFixed(2)},Alex Demo`);
  };

  months.forEach(({ y, m }, idx) => {
    // Spotify Stealth Hike: $10.99 -> $12.99 (+18.2%) at month 8
    const spAmt = idx < 7 ? 10.99 : 12.99;
    addApple(y, m, 7, 'SPOTIFY USA RECURRING', 'Spotify', 'Entertainment', 'Purchase', spAmt);

    // NYTimes Trial-to-Paid Trap: $1.00 -> $17.00 starting month 5
    if (idx >= 4) {
      const nytAmt = idx === 4 ? 1.0 : 17.0;
      addApple(y, m, 11, 'NYTIMES DIGITAL SUBSCRIPTION', 'New York Times', 'News', 'Purchase', nytAmt);
    }

    // Dropbox Plus (Apple Card side of duplicate!)
    if (idx >= 3) {
      addApple(y, m, 18, 'APPLE.COM/BILL DROPBOX PLUS', 'Dropbox', 'Cloud', 'Purchase', 11.99);
    }

    // YouTube Premium steady monthly
    addApple(y, m, 22, 'GOOGLE *YOUTUBEPREMIUM', 'YouTube Premium', 'Entertainment', 'Purchase', 13.99);

    // iCloud+ 200GB micro-deduction ($2.99/mo)
    addApple(y, m, 26, 'APPLE.COM/BILL ICLOUD+ 200GB', 'iCloud+', 'Cloud', 'Purchase', 2.99);

    // 1Password Annual
    if (m === 1) {
      addApple(y, m, 14, '1PASSWORD ANNUAL FAMILY', '1Password', 'Software', 'Purchase', 35.88);
    }

    // Apple Card Payment (excluded by dedup!)
    if (idx % 2 === 0) {
      addApple(y, m, 28, 'ACH DEPOSIT INTERNET TRANSFER', 'Apple Card Payment', 'Payment', 'Payment', -(420.0 + idx * 15));
    }

    // Noise
    addApple(y, m, 3 + (idx % 6), 'TRADER JOES #201', 'Trader Joes', 'Groceries', 'Purchase', 48.2 + idx * 4.7);
  });

  // Reversed refund on Apple Card
  addApple(2026, 2, 10, 'DELTA AIR LINES', 'Delta Air Lines', 'Travel', 'Purchase', 420.0);
  addApple(2026, 2, 16, 'DELTA AIR LINES REFUND', 'Delta Air Lines', 'Travel', 'Credit', -420.0);

  return [
    {
      id: 'demo_global_chase',
      name: 'chase-sapphire-2025-2026-demo.csv',
      content: chaseLines.join('\n'),
    },
    {
      id: 'demo_global_apple',
      name: 'apple-card-2025-2026-demo.csv',
      content: appleLines.join('\n'),
    },
  ];
}
