import { describe, expect, it } from 'vitest';
import {
  convertCurrency,
  decodeStatementBytes,
  DEFAULT_FX_RATES_TO_CNY,
  inferCustomColumnMapping,
  parseCsvMatrix,
  parseFlexibleDate,
  parseMoneyCell,
  parseStatementFile,
} from '../src/engine/index';

describe('Encoding & RFC-4180 CSV Parsing', () => {
  it('decodes UTF-8 BOM cleanly', () => {
    const raw = new TextEncoder().encode('交易时间,金额\n2025-05-01,25.00');
    const withBom = new Uint8Array(3 + raw.length);
    withBom.set([0xef, 0xbb, 0xbf], 0);
    withBom.set(raw, 3);
    const decoded = decodeStatementBytes(withBom);
    expect(decoded.encoding).toBe('utf-8-bom');
    expect(decoded.text).toContain('交易时间,金额');
    expect(decoded.text.charCodeAt(0)).not.toBe(0xfeff);
  });

  it('decodes genuine GB18030/GBK Chinese bytes from Alipay/WeChat exports', () => {
    // GBK bytes for "交易时间,交易对方,金额,收/支,交易状态\n2025-06-01,爱奇艺,25.00,支出,交易成功"
    // 交易时间: BD BB D2 D7 CA B1 BC E4
    // 交易对方: BD BB D2 D7 B6 D4 B7 BD
    // 金额: BD F0 B6 EE
    // 收/支: CA D5 2F D6 A7
    // 交易状态: BD BB D2 D7 D7 B4 CC AC
    // 爱奇艺: B0 AE C6 E6 D2 D5
    // 支出: D6 A7 B3 F6
    // 交易成功: BD BB D2 D7 B3 C9 B9 A6
    const ascii = (s: string) => Array.from(s).map((c) => c.charCodeAt(0));
    const gbkBytes = new Uint8Array([
      0xbd, 0xbb, 0xd2, 0xd7, 0xca, 0xb1, 0xbc, 0xe4, 0x2c, // 交易时间,
      0xbd, 0xbb, 0xd2, 0xd7, 0xb6, 0xd4, 0xb7, 0xbd, 0x2c, // 交易对方,
      0xbd, 0xf0, 0xb6, 0xee, 0x2c, // 金额,
      0xca, 0xd5, 0x2f, 0xd6, 0xa7, 0x2c, // 收/支,
      0xbd, 0xbb, 0xd2, 0xd7, 0xd7, 0xb4, 0xcc, 0xac, 0x0a, // 交易状态\n
      ...ascii('2025-06-01 08:00:00,'),
      0xb0, 0xae, 0xc6, 0xe6, 0xd2, 0xd5, 0x2c, // 爱奇艺,
      ...ascii('25.00,'),
      0xd6, 0xa7, 0xb3, 0xf6, 0x2c, // 支出,
      0xbd, 0xbb, 0xd2, 0xd7, 0xb3, 0xc9, 0xb9, 0xa6, // 交易成功
    ]);

    const decoded = decodeStatementBytes(gbkBytes);
    expect(decoded.encoding).toBe('gb18030');
    expect(decoded.text).toContain('交易时间');
    expect(decoded.text).toContain('爱奇艺');

    const parsed = parseStatementFile(
      { id: 'gbk_test', name: 'alipay-gbk.csv', content: gbkBytes },
      'CNY',
      DEFAULT_FX_RATES_TO_CNY
    );
    expect(parsed.encoding).toBe('gb18030');
    expect(parsed.platform).toBe('alipay');
    expect(parsed.transactions).toHaveLength(1);
    expect(parsed.transactions[0].merchantId).toBe('iqiyi');
    expect(parsed.transactions[0].amount).toBe(25);
    expect(parsed.transactions[0].direction).toBe('expense');
  });

  it('decodes UTF-16LE BOM cleanly', () => {
    const str = 'Date,Description,Amount\n06/01/2025,NETFLIX.COM,15.49';
    const bytes = new Uint8Array(2 + str.length * 2);
    bytes[0] = 0xff;
    bytes[1] = 0xfe;
    for (let i = 0; i < str.length; i++) {
      bytes[2 + i * 2] = str.charCodeAt(i) & 0xff;
      bytes[2 + i * 2 + 1] = str.charCodeAt(i) >> 8;
    }
    const decoded = decodeStatementBytes(bytes);
    expect(decoded.encoding).toBe('utf-16le');
    expect(decoded.text).toContain('NETFLIX.COM');
  });

  it('parses RFC-4180 quoted commas, escaped quotes, and Alipay trailing tabs', () => {
    const csv = 'A,B,C\r\n"Hello, ""World""",2025-05-01\t,"¥1,234.50"';
    const matrix = parseCsvMatrix(csv);
    expect(matrix).toHaveLength(2);
    expect(matrix[1][0]).toBe('Hello, "World"');
    expect(matrix[1][1]).toBe('2025-05-01');
    expect(matrix[1][2]).toBe('¥1,234.50');
  });

  it('parses diverse money and date formats deterministically', () => {
    expect(parseMoneyCell('¥28.00')).toEqual({ value: 28, currencyHint: 'CNY' });
    expect(parseMoneyCell('($19.99)')).toEqual({ value: -19.99, currencyHint: 'USD' });
    expect(parseMoneyCell('€12.50')).toEqual({ value: 12.5, currencyHint: 'EUR' });
    expect(parseMoneyCell('HK$68.00')).toEqual({ value: 68, currencyHint: 'HKD' });
    expect(parseFlexibleDate('2025-05-06 09:12:04')?.iso).toBe('2025-05-06');
    expect(parseFlexibleDate('05/19/2025')?.iso).toBe('2025-05-19');
    expect(parseFlexibleDate('19-05-2025')?.iso).toBe('2025-05-19');
  });

  it('converts multi-currency amounts accurately with custom FX rates', () => {
    expect(convertCurrency(10, 'USD', 'CNY', DEFAULT_FX_RATES_TO_CNY)).toBe(72.4);
    expect(convertCurrency(100, 'CNY', 'USD', { ...DEFAULT_FX_RATES_TO_CNY, USD: 7.0 })).toBe(14.29);
    expect(convertCurrency(50, 'EUR', 'EUR', DEFAULT_FX_RATES_TO_CNY)).toBe(50);
  });
});

describe('Multi-Platform Statement Parsers', () => {
  it('parses WeChat Pay CSV with Chinese metadata preamble, ¥ prefix, and neutral flags', () => {
    const wxCsv = [
      '微信支付账单明细,,,,,,,,',
      '微信昵称：[测试],,,,,,,,',
      '----------------------微信支付账单明细列表--------------------,,,,,,,,',
      '交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注',
      '2025-07-06 09:12:04,商户消费,珠海金山办公软件有限公司,WPS超级会员,支出,¥28.00,零钱,支付成功,420001,M1,/',
      '2025-07-07 10:00:00,零钱通转入,零钱通,银行卡转入,/,¥5000.00,招行,已存入零钱通,420002,M2,/',
      '2025-07-08 11:00:00,退款,美团外卖,订单退款,收入,¥36.00,零钱,已到账,420003,M3,/',
    ].join('\n');

    const res = parseStatementFile({ id: 'wx', name: 'wx.csv', content: wxCsv }, 'CNY', DEFAULT_FX_RATES_TO_CNY);
    expect(res.platform).toBe('wechat');
    expect(res.rowsParsed).toBe(3);
    expect(res.transactions[0].merchantId).toBe('wps');
    expect(res.transactions[0].direction).toBe('expense');
    expect(res.transactions[0].amount).toBe(28);
    expect(res.transactions[1].direction).toBe('neutral');
    expect(res.transactions[2].direction).toBe('income');
  });

  it('parses Alipay CSV with # comment headers, 不计收支, and 交易关闭', () => {
    const aliCsv = [
      '#支付宝交易记录明细查询',
      '#账号:[user@test.com]',
      '#-----------------------------------',
      '交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注',
      '2025-08-09 05:14:22,软件服务,北京百度网讯科技有限公司,a@b,百度网盘超级会员,支出,25.00,余额宝,交易成功,20251,M1,',
      '2025-08-10 09:00:00,投资理财,余额宝,a@b,转入余额宝,不计收支,3000.00,招行,交易成功,20252,M2,',
      '2025-08-11 10:00:00,购物,天猫超市,a@b,关闭订单,支出,99.00,花呗,交易关闭,20253,M3,',
    ].join('\n');

    const res = parseStatementFile({ id: 'ali', name: 'ali.csv', content: aliCsv }, 'CNY', DEFAULT_FX_RATES_TO_CNY);
    expect(res.platform).toBe('alipay');
    expect(res.rowsParsed).toBe(3);
    expect(res.transactions[0].merchantId).toBe('baidu_netdisk');
    expect(res.transactions[1].direction).toBe('neutral');
    expect(res.transactions[2].status).toBe('交易关闭');
  });

  it('parses Chase CSV (negative = expense, positive = payment/return)', () => {
    const csv = [
      'Transaction Date,Post Date,Description,Category,Type,Amount,Memo',
      '06/04/2025,06/05/2025,ADOBE *CREATIVE CLOUD,Software,Sale,-69.99,',
      '06/25/2025,06/25/2025,AUTOMATIC PAYMENT - THANK YOU,Payment,Payment,1200.00,',
    ].join('\n');

    const res = parseStatementFile({ id: 'ch', name: 'chase.csv', content: csv }, 'USD', DEFAULT_FX_RATES_TO_CNY);
    expect(res.platform).toBe('chase');
    expect(res.transactions[0].merchantId).toBe('adobe');
    expect(res.transactions[0].direction).toBe('expense');
    expect(res.transactions[0].amount).toBe(69.99);
    expect(res.transactions[1].direction).toBe('income');
  });

  it('parses Amex CSV (positive = charge, negative = credit)', () => {
    const csv = [
      'Date,Description,Card Member,Account #,Amount',
      '07/01/2025,SPOTIFY USA,JANE DOE,-12345,12.99',
      '07/15/2025,ONLINE PAYMENT - THANK YOU,JANE DOE,-12345,-500.00',
    ].join('\n');

    const res = parseStatementFile({ id: 'ax', name: 'amex.csv', content: csv }, 'USD', DEFAULT_FX_RATES_TO_CNY);
    expect(res.platform).toBe('amex');
    expect(res.transactions[0].merchantId).toBe('spotify');
    expect(res.transactions[0].direction).toBe('expense');
    expect(res.transactions[1].direction).toBe('income');
  });

  it('parses Apple Card CSV (Purchase vs Payment vs Credit)', () => {
    const csv = [
      'Transaction Date,Clearing Date,Description,Merchant,Category,Type,Amount (USD),Purchased By',
      '08/26/2025,08/27/2025,APPLE.COM/BILL ICLOUD+,iCloud+,Cloud,Purchase,2.99,Jane',
      '08/28/2025,08/28/2025,ACH DEPOSIT INTERNET TRANSFER,Apple Card Payment,Payment,Payment,-300.00,Jane',
      '08/29/2025,08/30/2025,DELTA REFUND,Delta,Travel,Credit,-220.00,Jane',
    ].join('\n');

    const res = parseStatementFile({ id: 'ap', name: 'apple.csv', content: csv }, 'USD', DEFAULT_FX_RATES_TO_CNY);
    expect(res.platform).toBe('apple_card');
    expect(res.transactions[0].merchantId).toBe('icloud');
    expect(res.transactions[0].direction).toBe('expense');
    expect(res.transactions[1].direction).toBe('neutral');
    expect(res.transactions[2].direction).toBe('income');
  });

  it('parses Revolut, Wise, and Monzo multi-currency CSVs', () => {
    const revCsv = [
      'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance',
      'CARD_PAYMENT,Current,2025-09-01 10:00:00,2025-09-01 10:05:00,Netflix,-13.99,0,EUR,COMPLETED,500',
      'TOPUP,Current,2025-09-02 10:00:00,2025-09-02 10:01:00,Apple Pay Top-Up,200.00,0,EUR,COMPLETED,700',
    ].join('\n');
    const rev = parseStatementFile({ id: 'rev', name: 'rev.csv', content: revCsv }, 'CNY', DEFAULT_FX_RATES_TO_CNY);
    expect(rev.platform).toBe('revolut');
    expect(rev.transactions[0].currency).toBe('EUR');
    expect(rev.transactions[0].amountInBase).toBe(convertCurrency(13.99, 'EUR', 'CNY'));
    expect(rev.transactions[1].direction).toBe('neutral');

    const wiseCsv = [
      'TransferWise ID,Date,Amount,Currency,Description,Payment Reference',
      'CARD-1,14-09-2025,-9.99,GBP,Spotify UK,SUB',
    ].join('\n');
    const wise = parseStatementFile({ id: 'wise', name: 'wise.csv', content: wiseCsv }, 'CNY', DEFAULT_FX_RATES_TO_CNY);
    expect(wise.platform).toBe('wise');
    expect(wise.transactions[0].date).toBe('2025-09-14');
    expect(wise.transactions[0].currency).toBe('GBP');

    const monzoCsv = [
      'Transaction ID,Date,Time,Type,Name,Emoji,Category,Amount,Currency',
      'tx_1,18/09/2025,09:00:00,Card payment,Dropbox,,Bills,-9.99,GBP',
    ].join('\n');
    const monzo = parseStatementFile({ id: 'mz', name: 'monzo.csv', content: monzoCsv }, 'GBP', DEFAULT_FX_RATES_TO_CNY);
    expect(monzo.platform).toBe('monzo');
    expect(monzo.transactions[0].merchantId).toBe('dropbox');
    expect(monzo.transactions[0].amount).toBe(9.99);
  });

  it('auto-maps recognizable custom CSV headers and flags unrecognizable ones for manual mapping', () => {
    const customCsv = [
      'Date,Payee,Amount,Currency',
      '2025-10-01,OPENAI *CHATGPT,-20.00,USD',
    ].join('\n');
    const auto = parseStatementFile({ id: 'c1', name: 'custom.csv', content: customCsv }, 'USD', DEFAULT_FX_RATES_TO_CNY);
    expect(auto.platform).toBe('custom');
    expect(auto.needsManualMapping).toBe(false);
    expect(auto.transactions[0].merchantId).toBe('openai');

    const weirdCsv = ['ColA,ColB,ColC', '2025-10-01,Notion,-10.00'].join('\n');
    expect(inferCustomColumnMapping(['ColA', 'ColB', 'ColC'], 0)).toBeNull();
    const unmapped = parseStatementFile({ id: 'c2', name: 'weird.csv', content: weirdCsv }, 'USD', DEFAULT_FX_RATES_TO_CNY);
    expect(unmapped.needsManualMapping).toBe(true);

    const mapped = parseStatementFile(
      {
        id: 'c2',
        name: 'weird.csv',
        content: weirdCsv,
        customMapping: {
          dateCol: 0,
          merchantCol: 1,
          amountCol: 2,
          defaultCurrency: 'USD',
          negativeIsExpense: true,
        },
      },
      'USD',
      DEFAULT_FX_RATES_TO_CNY
    );
    expect(mapped.needsManualMapping).toBe(false);
    expect(mapped.transactions[0].merchantId).toBe('notion');
    expect(mapped.transactions[0].amount).toBe(10);
  });
});
