import { describe, expect, it } from 'vitest';
import {
  deduplicateTransactions,
  type NormalizedTx,
} from '../src/engine/index';

function makeTx(overrides: Partial<NormalizedTx>): NormalizedTx {
  const date = overrides.date ?? '2025-07-10';
  return {
    id: overrides.id ?? `id_${Math.random().toString(36).slice(2)}`,
    date,
    timestamp: Date.parse(`${date}T12:00:00Z`),
    rawDate: date,
    merchantRaw: overrides.merchantRaw ?? 'Test Merchant',
    merchantCanonical: overrides.merchantCanonical ?? 'm_test',
    merchantId: overrides.merchantId ?? 'm_test',
    merchantNameEn: overrides.merchantNameEn ?? 'Test Merchant',
    merchantNameZh: overrides.merchantNameZh ?? '测试商户',
    merchantCategory: overrides.merchantCategory ?? 'other',
    description: overrides.description ?? '',
    amount: overrides.amount ?? 100,
    currency: overrides.currency ?? 'CNY',
    amountInBase: overrides.amountInBase ?? overrides.amount ?? 100,
    direction: overrides.direction ?? 'expense',
    platform: overrides.platform ?? 'wechat',
    accountHint: overrides.accountHint ?? 'wechat',
    sourceFile: overrides.sourceFile ?? 'test.csv',
    rawRowIndex: overrides.rawRowIndex ?? 1,
    paymentMethod: overrides.paymentMethod ?? '零钱',
    status: overrides.status ?? '支付成功',
  };
}

describe('Deterministic Internal Transfer & Refund Deduplicator', () => {
  it('excludes wallet & wealth internal transfers (零钱通 / 余额宝 / ACH top-up)', () => {
    const txs = [
      makeTx({ id: 't1', merchantRaw: '零钱通', description: '银行卡转入零钱通', amount: 5000, direction: 'neutral' }),
      makeTx({ id: 't2', merchantRaw: '余额宝', description: '余额宝转出到银行卡', amount: 3200, direction: 'expense' }),
      makeTx({ id: 't3', merchantRaw: 'Apple Card Payment', description: 'ACH DEPOSIT INTERNET TRANSFER', amount: 800, direction: 'expense', platform: 'apple_card' }),
      makeTx({ id: 't4', merchantRaw: '爱奇艺', merchantId: 'iqiyi', merchantCanonical: 'iqiyi', amount: 25, direction: 'expense' }),
    ];

    const res = deduplicateTransactions(txs, 14);
    const active = res.transactions.filter((t) => !t.excludedReason);
    expect(active).toHaveLength(1);
    expect(active[0].id).toBe('t4');
    expect(res.dedupRecords).toHaveLength(3);
    expect(res.totalExcludedAmountBase).toBe(9000);
  });

  it('excludes CN & Global credit card repayments cleanly', () => {
    const txs = [
      makeTx({ id: 'cc1', merchantRaw: '招行信用卡还款', amount: 6420 }),
      makeTx({ id: 'cc2', merchantRaw: '花呗还款', amount: 2100 }),
      makeTx({ id: 'cc3', merchantRaw: 'AUTOMATIC PAYMENT - THANK YOU', amount: 1850, platform: 'chase', direction: 'income' }),
      makeTx({ id: 'real', merchantRaw: 'Spotify', merchantId: 'spotify', amount: 12.99 }),
    ];

    const res = deduplicateTransactions(txs, 14);
    const active = res.transactions.filter((t) => !t.excludedReason);
    expect(active.map((t) => t.id)).toEqual(['real']);
    expect(res.dedupRecords.every((r) => r.kind === 'credit_card_repayment')).toBe(true);
  });

  it('excludes closed / failed orders immediately', () => {
    const txs = [
      makeTx({ id: 'cl1', merchantRaw: '天猫超市', amount: 128, status: '交易关闭' }),
      makeTx({ id: 'cl2', merchantRaw: 'Revolut Charge', amount: 40, status: 'REVERTED' }),
    ];
    const res = deduplicateTransactions(txs);
    expect(res.transactions.filter((t) => !t.excludedReason)).toHaveLength(0);
    expect(res.dedupRecords.map((r) => r.kind)).toEqual(['closed_or_cancelled', 'closed_or_cancelled']);
  });

  it('matches reversed refunds within ±14 days and leaves exact net spend of zero', () => {
    const txs = [
      makeTx({ id: 'buy', date: '2025-11-10', merchantRaw: '淘宝数码旗舰店', merchantId: 'm_tb', amount: 389 }),
      makeTx({ id: 'ref', date: '2025-11-16', merchantRaw: '淘宝数码旗舰店', merchantId: 'm_tb', description: '退款', amount: 389, direction: 'income', status: '退款成功' }),
    ];

    const res = deduplicateTransactions(txs, 14);
    expect(res.transactions.filter((t) => !t.excludedReason)).toHaveLength(0);
    expect(res.dedupRecords).toHaveLength(1);
    expect(res.dedupRecords[0].kind).toBe('refund_pair');
    expect(res.dedupRecords[0].primaryTx.id).toBe('buy');
    expect(res.dedupRecords[0].matchedTx?.id).toBe('ref');
    expect(res.totalExcludedAmountBase).toBe(389);
  });

  it('does NOT pair a refund outside the configured ±N day window', () => {
    const txs = [
      makeTx({ id: 'buy', date: '2025-05-01', merchantRaw: 'Best Buy', merchantId: 'm_bb', amount: 199 }),
      makeTx({ id: 'ref', date: '2025-05-25', merchantRaw: 'Best Buy Refund', merchantId: 'm_bb', amount: 199, direction: 'income' }),
    ];

    // 24 days apart -> outside 14d window
    const strict14 = deduplicateTransactions(txs, 14);
    expect(strict14.transactions.find((t) => t.id === 'buy')?.excludedReason).toBeUndefined();

    // Raise window to 30 days -> now paired cleanly!
    const wide30 = deduplicateTransactions(txs, 30);
    expect(wide30.transactions.find((t) => t.id === 'buy')?.excludedReason).toBe('refund_matched');
    expect(wide30.transactions.find((t) => t.id === 'ref')?.excludedReason).toBe('refund_credit');
  });

  it('handles explicit WeChat 已全额退款 paired with refund income without double-counting exclusion', () => {
    const txs = [
      makeTx({ id: 'e1', date: '2025-09-08', merchantRaw: '美团外卖', merchantId: 'm_mt', amount: 68.5, status: '已全额退款' }),
      makeTx({ id: 'r1', date: '2025-09-08', merchantRaw: '美团外卖', merchantId: 'm_mt', amount: 68.5, direction: 'income', status: '已到账' }),
    ];

    const res = deduplicateTransactions(txs, 14);
    expect(res.dedupRecords).toHaveLength(1);
    expect(res.totalExcludedAmountBase).toBe(68.5);
    expect(res.transactions.every((t) => Boolean(t.excludedReason))).toBe(true);
  });

  it('cancels cross-account opposite-direction identical transfer pairs within ±2 days', () => {
    const txs = [
      makeTx({ id: 'out', date: '2025-08-01', merchantRaw: '招商银行转账', description: '银行卡转出', amount: 2500, direction: 'expense', platform: 'wechat', sourceFile: 'wx.csv' }),
      makeTx({ id: 'in', date: '2025-08-02', merchantRaw: '招商银行转入', description: '银行入账', amount: 2500, direction: 'income', platform: 'alipay', sourceFile: 'ali.csv' }),
    ];

    const res = deduplicateTransactions(txs, 14);
    expect(res.transactions.filter((t) => !t.excludedReason)).toHaveLength(0);
    expect(res.dedupRecords).toHaveLength(1);
    expect(res.dedupRecords[0].kind).toBe('internal_transfer');
    expect(res.dedupRecords[0].matchedTx?.id).toBe('in');
  });

  it('keeps normal expenses untouched while marking pure salary income as non_expense', () => {
    const txs = [
      makeTx({ id: 'sal', date: '2025-08-05', merchantRaw: 'ACME PAYROLL', merchantId: 'm_pay', amount: 25000, direction: 'income' }),
      makeTx({ id: 'sub', date: '2025-08-06', merchantRaw: 'Netflix', merchantId: 'netflix', amount: 15.49, direction: 'expense' }),
    ];

    const res = deduplicateTransactions(txs, 14);
    expect(res.transactions.find((t) => t.id === 'sal')?.excludedReason).toBe('non_expense');
    expect(res.transactions.find((t) => t.id === 'sub')?.excludedReason).toBeUndefined();
    expect(res.dedupRecords).toHaveLength(0);
  });
});
