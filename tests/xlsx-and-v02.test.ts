import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { runCli } from '../src/cli/index';
import {
  analyzeStatements,
  buildCnDemoFiles,
  computeCategoryBreakdown,
  createDefaultConfig,
  DEFAULT_FX_RATES_TO_CNY,
  excelSerialToIso,
  inflateRaw,
  isXlsxBytes,
  parseCsvWithColumnMapping,
  parseMappedCsvRows,
  parseStatementFile,
  parseXlsxMatrix,
} from '../src/engine/index';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

// Standard IEEE 802.3 CRC-32 for building authentic ZIP/.xlsx buffers in tests
function crc32(buf: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipInputEntry {
  name: string;
  content: string | Uint8Array;
  compress?: boolean;
  useDataDescriptor?: boolean;
}

function buildValidZip(entries: ZipInputEntry[]): Uint8Array {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const raw = typeof entry.content === 'string' ? enc.encode(entry.content) : entry.content;
    const method = entry.compress ? 8 : 0;
    const payload = entry.compress ? new Uint8Array(deflateRawSync(raw)) : raw;
    const crc = crc32(raw);
    const flags = entry.useDataDescriptor ? 0x0008 : 0x0000;

    // Local File Header (30 bytes + name)
    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, flags, true);
    lv.setUint16(8, method, true);
    lv.setUint32(14, entry.useDataDescriptor ? 0 : crc, true);
    lv.setUint32(18, entry.useDataDescriptor ? 0 : payload.length, true);
    lv.setUint32(22, entry.useDataDescriptor ? 0 : raw.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lfh.set(nameBytes, 30);

    // Optional Data Descriptor (16 bytes)
    const dd = entry.useDataDescriptor ? new Uint8Array(16) : new Uint8Array(0);
    if (entry.useDataDescriptor) {
      const dv = new DataView(dd.buffer);
      dv.setUint32(0, 0x08074b50, true);
      dv.setUint32(4, crc, true);
      dv.setUint32(8, payload.length, true);
      dv.setUint32(12, raw.length, true);
    }

    // Central Directory Entry (46 bytes + name)
    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, flags, true);
    cv.setUint16(10, method, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, payload.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);

    localParts.push(lfh, payload, dd);
    cdParts.push(cd);
    offset += lfh.length + payload.length + dd.length;
  }

  const cdOffset = offset;
  const cdSize = cdParts.reduce((acc, p) => acc + p.length, 0);

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, cdOffset, true);

  const allParts = [...localParts, ...cdParts, eocd];
  const totalLen = allParts.reduce((acc, p) => acc + p.length, 0);
  const out = new Uint8Array(totalLen);
  let cursor = 0;
  for (const part of allParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

function buildWeChatXlsxBuffer(opts: { compress: boolean; useDataDescriptor?: boolean }): Uint8Array {
  const sharedStrings = [
    '微信支付账单明细',
    '微信昵称：[刺客测试员]',
    '起始时间：[2025-05-01 00:00:00] 终止时间：[2025-10-31 23:59:59]',
    '----------------------微信支付账单明细列表--------------------',
    '交易时间',
    '交易类型',
    '交易对方',
    '商品',
    '收/支',
    '金额(元)',
    '支付方式',
    '当前状态',
    '交易单号',
    '商户消费',
    '珠海金山办公软件有限公司',
    'WPS超级会员连续包月',
    '支出',
    '零钱',
    '支付成功',
    '北京爱奇艺科技有限公司',
    '爱奇艺黄金VIP自动续费',
    '零钱通转入',
    '零钱通',
    '银行卡转入',
    '/',
    '招商银行',
    '已存入零钱通',
  ];

  const ssXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sharedStrings.length}" uniqueCount="${sharedStrings.length}">` +
    sharedStrings
      .map((s, idx) =>
        idx === 15
          ? `<si><r><t>WPS超级会员</t></r><r><t>连续包月</t></r></si>` // Rich-text shared string test
          : `<si><t>${s}</t></si>`
      )
      .join('') +
    `</sst>`;

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy-mm-dd hh:mm:ss"/></numFmts>` +
    `<cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="164"/></cellXfs>` +
    `</styleSheet>`;

  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets><sheet name="微信账单" sheetId="1" r:id="rId1"/></sheets>` +
    `</workbook>`;

  const relsXml =
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
    `</Relationships>`;

  // Excel serial date helper: days from 1899-12-30
  const serial = (iso: string) => (Date.parse(`${iso}Z`) - Date.UTC(1899, 11, 30)) / 86_400_000;

  const sheetRows = [
    // Preamble rows (4 rows before actual WeChat header)
    `<row r="1"><c r="A1" t="s"><v>0</v></c></row>`,
    `<row r="2"><c r="A2" t="s"><v>1</v></c></row>`,
    `<row r="3"><c r="A3" t="s"><v>2</v></c></row>`,
    `<row r="4"><c r="A4" t="s"><v>3</v></c></row>`,
    // Header row
    `<row r="5">` +
      `<c r="A5" t="s"><v>4</v></c><c r="B5" t="s"><v>5</v></c><c r="C5" t="s"><v>6</v></c>` +
      `<c r="D5" t="s"><v>7</v></c><c r="E5" t="s"><v>8</v></c><c r="F5" t="s"><v>9</v></c>` +
      `<c r="G5" t="s"><v>10</v></c><c r="H5" t="s"><v>11</v></c><c r="I5" t="s"><v>12</v></c>` +
      `</row>`,
    // WPS Trial-to-Paid: ¥1 -> ¥28 -> ¥28 -> ¥28 (using numeric Excel serial dates + inlineStr + formula cached values!)
    `<row r="6"><c r="A6" s="1"><v>${serial('2025-06-06T09:12:04')}</v></c><c r="B6" t="s"><v>13</v></c><c r="C6" t="s"><v>14</v></c><c r="D6" t="s"><v>15</v></c><c r="E6" t="s"><v>16</v></c><c r="F6" t="inlineStr"><is><t>¥1.00</t></is></c><c r="G6" t="s"><v>17</v></c><c r="H6" t="s"><v>18</v></c><c r="I6" t="str"><v>WX001</v></c></row>`,
    `<row r="7"><c r="A7" s="1"><v>${serial('2025-07-06T09:12:04')}</v></c><c r="B7" t="s"><v>13</v></c><c r="C7" t="s"><v>14</v></c><c r="D7" t="s"><v>15</v></c><c r="E7" t="s"><v>16</v></c><c r="F7"><f>20+8</f><v>28.00</v></c><c r="G7" t="s"><v>17</v></c><c r="H7" t="s"><v>18</v></c><c r="I7" t="str"><v>WX002</v></c></row>`,
    `<row r="8"><c r="A8" s="1"><v>${serial('2025-08-06T09:12:04')}</v></c><c r="B8" t="s"><v>13</v></c><c r="C8" t="s"><v>14</v></c><c r="D8" t="s"><v>15</v></c><c r="E8" t="s"><v>16</v></c><c r="F8"><v>28</v></c><c r="G8" t="s"><v>17</v></c><c r="H8" t="s"><v>18</v></c><c r="I8" t="str"><v>WX003</v></c></row>`,
    `<row r="9"><c r="A9" s="1"><v>${serial('2025-09-06T09:12:04')}</v></c><c r="B9" t="s"><v>13</v></c><c r="C9" t="s"><v>14</v></c><c r="D9" t="s"><v>15</v></c><c r="E9" t="s"><v>16</v></c><c r="F9"><v>28</v></c><c r="G9" t="s"><v>17</v></c><c r="H9" t="s"><v>18</v></c><c r="I9" t="str"><v>WX004</v></c></row>`,
    // iQIYI Stealth Price Hike: ¥15 -> ¥15 -> ¥25 -> ¥25
    `<row r="10"><c r="A10" s="1"><v>${serial('2025-06-11T04:00:00')}</v></c><c r="B10" t="s"><v>13</v></c><c r="C10" t="s"><v>19</v></c><c r="D10" t="s"><v>20</v></c><c r="E10" t="s"><v>16</v></c><c r="F10"><v>15.00</v></c><c r="G10" t="s"><v>17</v></c><c r="H10" t="s"><v>18</v></c><c r="I10" t="str"><v>WX005</v></c></row>`,
    `<row r="11"><c r="A11" s="1"><v>${serial('2025-07-11T04:00:00')}</v></c><c r="B11" t="s"><v>13</v></c><c r="C11" t="s"><v>19</v></c><c r="D11" t="s"><v>20</v></c><c r="E11" t="s"><v>16</v></c><c r="F11"><v>15.00</v></c><c r="G11" t="s"><v>17</v></c><c r="H11" t="s"><v>18</v></c><c r="I11" t="str"><v>WX006</v></c></row>`,
    `<row r="12"><c r="A12" s="1"><v>${serial('2025-08-11T04:00:00')}</v></c><c r="B12" t="s"><v>13</v></c><c r="C12" t="s"><v>19</v></c><c r="D12" t="s"><v>20</v></c><c r="E12" t="s"><v>16</v></c><c r="F12"><v>25.00</v></c><c r="G12" t="s"><v>17</v></c><c r="H12" t="s"><v>18</v></c><c r="I12" t="str"><v>WX007</v></c></row>`,
    `<row r="13"><c r="A13" s="1"><v>${serial('2025-09-11T04:00:00')}</v></c><c r="B13" t="s"><v>13</v></c><c r="C13" t="s"><v>19</v></c><c r="D13" t="s"><v>20</v></c><c r="E13" t="s"><v>16</v></c><c r="F13"><v>25.00</v></c><c r="G13" t="s"><v>17</v></c><c r="H13" t="s"><v>18</v></c><c r="I13" t="str"><v>WX008</v></c></row>`,
    // Internal wallet top-up (零钱通转入) that must be deduped
    `<row r="14"><c r="A14" s="1"><v>${serial('2025-07-15T10:30:00')}</v></c><c r="B14" t="s"><v>21</v></c><c r="C14" t="s"><v>22</v></c><c r="D14" t="s"><v>23</v></c><c r="E14" t="s"><v>24</v></c><c r="F14"><v>5000.00</v></c><c r="G14" t="s"><v>25</v></c><c r="H14" t="s"><v>26</v></c><c r="I14" t="str"><v>WX009</v></c></row>`,
  ].join('');

  const sheetXml =
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetData>${sheetRows}</sheetData>` +
    `</worksheet>`;

  return buildValidZip([
    { name: 'xl/workbook.xml', content: workbookXml, compress: opts.compress, useDataDescriptor: opts.useDataDescriptor },
    { name: 'xl/_rels/workbook.xml.rels', content: relsXml, compress: opts.compress, useDataDescriptor: opts.useDataDescriptor },
    { name: 'xl/sharedStrings.xml', content: ssXml, compress: opts.compress, useDataDescriptor: opts.useDataDescriptor },
    { name: 'xl/styles.xml', content: stylesXml, compress: opts.compress, useDataDescriptor: opts.useDataDescriptor },
    { name: 'xl/worksheets/sheet1.xml', content: sheetXml, compress: opts.compress, useDataDescriptor: opts.useDataDescriptor },
  ]);
}

describe('Pure-JS RFC-1951 Inflate & Native .xlsx Parser', () => {
  it('decompresses small, medium, and multi-KB UTF-8 dynamic Huffman DEFLATE streams identically to Node zlib', () => {
    const enc = new TextEncoder();
    const dec = new TextDecoder('utf-8');

    const samples = [
      'hello',
      'SubHunter v0.2.0 微信支付账单明细 &amp; Alipay',
      Array.from({ length: 120 }, (_, i) => `<row r="${i + 1}"><c t="inlineStr"><is><t>北京爱奇艺科技有限公司 黄金VIP ¥25.00 row-${i}</t></is></c></row>`).join('\n'),
    ];

    for (const s of samples) {
      const raw = enc.encode(s);
      const deflated = new Uint8Array(deflateRawSync(raw));
      const inflated = inflateRaw(deflated);
      expect(dec.decode(inflated)).toBe(s);
    }
  });

  it('converts Excel numeric serial dates & datetimes accurately (including 1900 leap-year adjustment)', () => {
    expect(excelSerialToIso(1)).toBe('1900-01-01');
    expect(excelSerialToIso(61)).toBe('1900-03-01');
    expect(excelSerialToIso(45844)).toBe('2025-07-06');
    const withTime = 45844 + (9 * 3600 + 12 * 60 + 4) / 86_400;
    expect(excelSerialToIso(withTime)).toBe('2025-07-06 09:12:04');
  });

  it('parses both STORED (method 0) and DEFLATED (method 8 + data descriptors) WeChat Pay .xlsx workbooks end-to-end', () => {
    for (const variant of [
      { label: 'stored', compress: false, useDataDescriptor: false },
      { label: 'deflated', compress: true, useDataDescriptor: false },
      { label: 'deflated+data-descriptor', compress: true, useDataDescriptor: true },
    ]) {
      const xlsxBytes = buildWeChatXlsxBuffer({
        compress: variant.compress,
        useDataDescriptor: variant.useDataDescriptor,
      });

      expect(isXlsxBytes(xlsxBytes)).toBe(true);
      const matrixRes = parseXlsxMatrix(xlsxBytes);
      expect(matrixRes.warnings).toHaveLength(0);
      expect(matrixRes.sheetName).toBe('微信账单');
      expect(matrixRes.matrix.length).toBe(14);
      // Verify rich-text shared string concatenation & Excel serial date formatting
      expect(matrixRes.matrix[5][0]).toBe('2025-06-06 09:12:04');
      expect(matrixRes.matrix[5][3]).toBe('WPS超级会员连续包月');
      // Verify formula cached value <f>20+8</f><v>28.00</v>
      expect(matrixRes.matrix[6][5]).toBe('28.00');

      const parsed = parseStatementFile(
        { id: `wx_${variant.label}`, name: `wechat-${variant.label}.xlsx`, content: xlsxBytes },
        'CNY',
        DEFAULT_FX_RATES_TO_CNY
      );
      expect(parsed.encoding).toBe('xlsx');
      expect(parsed.platform).toBe('wechat');
      expect(parsed.rowsParsed).toBe(9);

      const { report } = analyzeStatements(
        [{ id: `wx_${variant.label}`, name: `wechat-${variant.label}.xlsx`, content: xlsxBytes }],
        createDefaultConfig('CNY')
      );
      expect(report.assassins).toHaveLength(2);
      expect(report.trapCounts.trial_to_paid).toBe(1);
      expect(report.trapCounts.stealth_price_hike).toBe(1);
      expect(report.dedupRecords.some((d) => d.kind === 'wallet_topup')).toBe(true);
    }
  });

  it('handles sparse cells, XML entities, and style-less Excel date columns cleanly', () => {
    const sheetXml =
      `<?xml version="1.0" encoding="UTF-8"?>` +
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>` +
      `<row r="1"><c r="A1" t="inlineStr"><is><t>Date</t></is></c><c r="C1" t="inlineStr"><is><t>Description</t></is></c><c r="D1" t="inlineStr"><is><t>Amount</t></is></c></row>` +
      `<row r="2"><c r="A2"><v>45844</v></c><c r="C2" t="inlineStr"><is><t>AT&amp;T Fiber</t></is></c><c r="D2"><v>-65.00</v></c></row>` +
      `</sheetData></worksheet>`;

    const zipBytes = buildValidZip([{ name: 'xl/worksheets/sheet1.xml', content: sheetXml, compress: true }]);
    const { matrix } = parseXlsxMatrix(zipBytes);
    expect(matrix[0]).toEqual(['Date', '', 'Description', 'Amount']);
    expect(matrix[1]).toEqual(['2025-07-06', '', 'AT&T Fiber', '-65.00']);
  });

  it('allows CLI `subhunter scan` to audit native .xlsx files on disk directly', () => {
    const dir = mkdtempSync(join(tmpdir(), 'subhunter-xlsx-cli-'));
    tempDirs.push(dir);
    const xlsxBytes = buildWeChatXlsxBuffer({ compress: true, useDataDescriptor: true });
    writeFileSync(join(dir, 'wechat-2025.xlsx'), xlsxBytes);

    const res = runCli(['scan', dir, '--lang', 'zh', '--currency', 'CNY', '--format', 'json']);
    expect(res.exitCode).toBe(0);
    const data = JSON.parse(res.stdout);
    expect(data.version).toBe('0.2.0');
    expect(data.summary.assassinsFound).toBe(2);
    expect(data.summary.trapCounts.trial_to_paid).toBe(1);
    expect(data.summary.trapCounts.stealth_price_hike).toBe(1);
  });
});

describe('Pure Custom CSV Column Mapper Engine Helpers', () => {
  it('parses custom bank CSV with Direction, Currency, positive-expense mode, and headerRowIndex', () => {
    const customBankCsv = [
      'Custom Bank Export Statement',
      'BookedOn,Counterparty,Memo,FlowType,Val,IsoCur',
      '2025-05-05,OPENAI *CHATGPT,Plus Plan,Debit,20.00,USD',
      '2025-06-05,OPENAI *CHATGPT,Plus Plan,Debit,20.00,USD',
      '2025-07-05,OPENAI *CHATGPT,Plus Plan,Debit,20.00,USD',
      '2025-07-10,INTERNAL SAVINGS,Move,Transfer,500.00,EUR',
      '2025-07-12,EMPLOYER PAYROLL,Salary,Credit,4000.00,EUR',
    ].join('\n');

    const mapping = {
      dateCol: 0,
      merchantCol: 1,
      descriptionCol: 2,
      directionCol: 3,
      amountCol: 4,
      currencyCol: 5,
      defaultCurrency: 'EUR' as const,
      negativeIsExpense: false,
      headerRowIndex: 1,
    };

    const parsed = parseCsvWithColumnMapping(customBankCsv, mapping, {
      fileName: 'nordbank.csv',
      baseCurrency: 'USD',
      fxRates: DEFAULT_FX_RATES_TO_CNY,
    });

    expect(parsed.platform).toBe('custom');
    expect(parsed.needsManualMapping).toBe(false);
    expect(parsed.rowsParsed).toBe(5);
    expect(parsed.transactions[0].direction).toBe('expense');
    expect(parsed.transactions[0].currency).toBe('USD');
    expect(parsed.transactions[3].direction).toBe('neutral');
    expect(parsed.transactions[4].direction).toBe('income');

    // Run full detection engine with the same custom mapping
    const { report } = analyzeStatements(
      [{ id: 'nb', name: 'nordbank.csv', content: customBankCsv, customMapping: mapping }],
      createDefaultConfig('USD')
    );
    expect(report.assassins).toHaveLength(1);
    expect(report.assassins[0].merchantId).toBe('openai');
    expect(report.assassins[0].annualizedDrainBase).toBe(240);
  });

  it('exposes parseMappedCsvRows for live preview statistics', () => {
    const rows = [
      ['2025-08-01', 'Netflix', '支出', '15.99', 'USD'],
      ['2025-08-02', 'Refund', '收入', '15.99', 'USD'],
      ['bad-date', 'Ignored', '支出', '10.00', 'USD'],
    ];
    const txs = parseMappedCsvRows(
      rows,
      { dateCol: 0, merchantCol: 1, directionCol: 2, amountCol: 3, currencyCol: 4 },
      { id: 'prev', name: 'prev.csv' },
      'USD',
      DEFAULT_FX_RATES_TO_CNY
    );
    expect(txs).toHaveLength(2);
    expect(txs[0].direction).toBe('expense');
    expect(txs[1].direction).toBe('income');
  });
});

describe('Annual Category Breakdown Math (`computeCategoryBreakdown`)', () => {
  it('computes accurate annual/monthly spend, percentages, trap counts, and live killed savings', () => {
    const { report } = analyzeStatements(buildCnDemoFiles(), createDefaultConfig('CNY'));
    const full = computeCategoryBreakdown(report.assassins);

    expect(full.length).toBeGreaterThanOrEqual(4);
    const pctSum = full.reduce((acc, item) => acc + item.sharePct, 0);
    expect(pctSum).toBeGreaterThan(99.5);
    expect(pctSum).toBeLessThan(100.5);

    // Verify descending annual drain order
    for (let i = 1; i < full.length; i++) {
      expect(full[i - 1].annualizedDrainBase).toBeGreaterThanOrEqual(full[i].annualizedDrainBase);
    }

    // Mark the top assassin killed and verify killed savings math per category
    const target = report.assassins[0];
    const withKilled = computeCategoryBreakdown(report.assassins, new Set([target.id]));
    const catRow = withKilled.find((c) => c.category === target.category)!;
    expect(catRow.killedCount).toBe(1);
    expect(catRow.killedAnnualSavingsBase).toBe(target.annualizedDrainBase);
    expect(catRow.activeAnnualDrainBase).toBeCloseTo(
      catRow.annualizedDrainBase - target.annualizedDrainBase,
      2
    );
    expect(catRow.monthlyDrainBase).toBeCloseTo(catRow.annualizedDrainBase / 12, 1);

    // Empty input returns clean empty array
    expect(computeCategoryBreakdown([])).toEqual([]);
  });
});
