import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  analyzeStatements, calendarRenewals, DEFAULT_FX_RATES_TO_CNY,
  exportRenewalsIcs, parseFlexibleDate, parseMoneyCell, parseStatementFile, projectedBillingDate,
} from '../src/engine';
import { runCli } from '../src/cli';

function fixture(id: string) {
  return { id, name: 'statement.csv', content: new Uint8Array(readFileSync('tests/fixtures/' + id + '.csv')) };
}
const parse = (id: string) => parseStatementFile(fixture(id), 'CNY', DEFAULT_FX_RATES_TO_CNY);

describe('Synthetic CMB, ICBC, PayPal statements', () => {
  it.each(['cmb-debit', 'icbc-debit'])('recognizes UTF-8 and genuine GB18030 %s records', id => {
    const utf = parse(id);
    const gb = parse(id + '.gb18030');
    expect(utf.encoding).toBe('utf-8');
    expect(gb.encoding).toBe('gb18030');
    expect(gb.platform).toBe(id.split('-')[0]);
    expect(gb.needsManualMapping).toBe(false);
    expect(gb.transactions.map(tx => [tx.date, tx.merchantRaw, tx.amount]))
      .toEqual(utf.transactions.map(tx => [tx.date, tx.merchantRaw, tx.amount]));
  });

  it('keeps CMB merchant, timestamp, signed thousands, repayment and matching refund', () => {
    const { report } = analyzeStatements([fixture('cmb-debit.gb18030')]);
    expect(report.allTransactions[0]).toMatchObject({
      merchantRaw: '淘宝88VIP', amount: 1234.56, timestamp: Date.UTC(2026, 0, 31, 8, 41, 12),
      currency: 'CNY', direction: 'expense', orderId: 'CMB001',
    });
    expect(report.activeExpensesCount).toBe(4);
    expect(report.totalNetSpendBase).toBe(1295.56);
    expect(report.dedupRecords.map(r => r.kind)).toEqual(['credit_card_repayment', 'refund_pair']);
    expect(report.trapCounts.trial_to_paid).toBe(1);
  });

  it('treats positive credit-card purchases separately from repayments across the year boundary', () => {
    const { report } = analyzeStatements([fixture('cmb-credit')]);
    expect(report.filesProcessed[0].platform).toBe('cmb');
    expect(report.allTransactions[0]).toMatchObject({ amount: 1208.13, date: '2025-12-30', direction: 'expense' });
    expect(report.allTransactions[1].date).toBe('2026-01-02');
    expect(report.totalNetSpendBase).toBe(1208.13);
  });

  it('parses ICBC debit/credit splits and compact dates and eliminates transfers and refunds', () => {
    const { report } = analyzeStatements([fixture('icbc-debit.gb18030')]);
    expect(report.allTransactions[0]).toMatchObject({
      amount: 3765.04, merchantRaw: '合成商户', direction: 'expense', timestamp: Date.UTC(2026, 2, 1, 9, 4, 22),
    });
    expect(report.allTransactions[1].excludedReason).toBe('internal_transfer');
    expect(report.allTransactions[2]).toMatchObject({ amount: 8000.09, direction: 'income' });
    expect(report.totalNetSpendBase).toBe(3765.04);
    const signed = parse('icbc-signed');
    expect(signed.platform).toBe('icbc');
    expect(signed.transactions[0]).toMatchObject({ amount: 72.02, currency: 'CNY', direction: 'expense' });
  });

  it('prefers PayPal Gross to Net, retains zone and currency, skips denied/pending and links refunds', () => {
    const { report } = analyzeStatements([fixture('paypal-activity')]);
    expect(report.filesProcessed[0].platform).toBe('paypal');
    expect(report.allTransactions.map(x => x.orderId)).toEqual(['P001', 'P004', 'P005', 'P006', 'P007', 'P008']);
    expect(report.allTransactions[0]).toMatchObject({ merchantRaw: 'Studio, Example', amount: 1234.56, currency: 'USD',
      timestamp: Date.UTC(2026, 0, 12, 20, 22, 3), direction: 'expense' });
    expect(report.allTransactions[3].linkedTxId).toBe(report.allTransactions[2].id);
    expect(report.allTransactions[4].excludedReason).toBe('internal_transfer');
    expect(report.activeExpensesCount).toBe(2);
  });

  it('avoids matching a different debit with the same value when a PayPal reference is present', () => {
    const content = ['Date,Name,Type,Status,Currency,Gross,Net,Transaction ID,Reference Txn ID',
      '01/01/2026,Alpha,Payment,Completed,USD,-8,-8,A,',
      '01/03/2026,Beta,Payment,Completed,USD,-8,-8,B,',
      '01/04/2026,Alpha,Payment Refund,Completed,USD,8,8,C,A'].join('\n');
    const { report } = analyzeStatements([{ id: 'x', name: 'input.csv', content }]);
    expect(report.allTransactions[0].excludedReason).toBe('refund_matched');
    expect(report.allTransactions[1].excludedReason).toBeUndefined();
  });

  it('validates dates and handles currency codes and grouping separators', () => {
    expect(parseFlexibleDate('2026-02-29 12:30:00')).toBeNull();
    expect(parseFlexibleDate('2026/04/31')).toBeNull();
    expect(parseMoneyCell('USD 1,234.56')?.value).toBe(1234.56);
    expect(parseMoneyCell('€1.234,56')?.value).toBe(1234.56);
  });
});

describe('RFC 5545 renewal countdown', () => {
  const { report } = analyzeStatements([fixture('cmb-debit'), fixture('paypal-activity')]);
  const now = new Date(2027, 0, 15, 12);

  it('anchors to calendar dates through February, leap years and old statements', () => {
    expect(projectedBillingDate('2024-02-29', 'annual', 365)).toBe('2025-02-28');
    expect(projectedBillingDate('2026-01-31', 'monthly', 30)).toBe('2026-02-28');
    expect(projectedBillingDate('2026-01-31', 'monthly', 30, '2026-03-02')).toBe('2026-03-31');
    expect(projectedBillingDate('2026-01-31', 'quarterly', 91)).toBe('2026-04-30');
    expect(calendarRenewals(report, new Set(), 'annual-trial', now).map(r => r.expectedDate))
      .toEqual(['2027-01-31', '2027-02-01', '2027-02-01']);
  });

  it('exports all flagged traps or a single active entry with two alarms and a localized guide', () => {
    const trap = report.assassins.find(a => a.merchantId === 'iqiyi')!;
    const ics = exportRenewalsIcs(report, 'zh', new Set(), 'traps', now);
    const unfolded = ics.replace(/\r\n /g, '');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(unfolded).toContain('DTSTART;VALUE=DATE:20270201\r\nDTEND;VALUE=DATE:20270202');
    expect(unfolded).toContain('爱奇艺');
    expect(unfolded).toContain('CNY');
    expect(unfolded).toContain(trap.cancelGuide.stepsZh[0].slice(0, 8));
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(2);
    expect(ics.match(/TRIGGER:-P\dD/g)).toEqual(['TRIGGER:-P7D', 'TRIGGER:-P1D']);
    expect(exportRenewalsIcs(report, 'en', new Set([trap.id]), { subscriptionId: trap.id }, now)).not.toContain('VEVENT');
    expect(exportRenewalsIcs(report, 'en', new Set(), { subscriptionId: trap.id }, now))
      .toContain('SUMMARY:Expected renewal');
  });

  it('uses CRLF, UTF-8 folding and TEXT escaping without allowing injected properties', () => {
    const hostile = structuredClone(report);
    const value = '中😀文'.repeat(28) + ',;\\\r\nBEGIN:VEVENT';
    hostile.upcomingRenewals[0].merchantNameZh = value;
    const ics = exportRenewalsIcs(hostile, 'zh', new Set(), 'all', now);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    for (const line of ics.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(ics.split('\r\n').filter(x => x === 'BEGIN:VEVENT')).toHaveLength(3);
    expect(ics.replace(/\r\n /g, '')).toContain('中😀文'.repeat(28) + '\\,\\;\\\\\\nBEGIN:VEVENT');
  });

  it('keeps CLI output valid and rejects unknown selectors', () => {
    const args = ['scan', 'tests/fixtures/cmb-debit.csv', '--format', 'ics'];
    const one = runCli([...args, '--subscription', 'iqiyi']);
    expect(one.exitCode).toBe(0);
    expect(one.stdout.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(one.stdout.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(runCli([...args, '--ics-scope', 'annual-trial']).stdout.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(runCli([...args, '--subscription', 'missing']).exitCode).toBe(1);
  });
});
