import { deflateRawSync } from 'node:zlib';
import {
  configure,
  TextReader,
  Uint8ArrayReader,
  Uint8ArrayWriter,
  ZipWriter,
} from '@zip.js/zip.js';
import { describe, expect, it } from 'vitest';
import {
  analyzeStatements,
  computePrivacyAuditSnapshot,
  createDefaultConfig,
  extractStatementsFromZip,
  formatAuditBytes,
  inspectZipArchive,
  isExternalResourceUrl,
  isZipArchiveFile,
  ZipDecryptError,
} from '../src/engine/index';
import { detectInitialLang } from '../src/i18n/dict';

configure({ useWebWorkers: false });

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

function buildMinimalWeChatXlsx(): Uint8Array {
  const sharedStrings = [
    '微信支付账单明细',
    '交易时间',
    '交易类型',
    '交易对方',
    '商品',
    '收/支',
    '金额(元)',
    '支付方式',
    '当前状态',
    '商户消费',
    '珠海金山办公软件有限公司',
    'WPS超级会员连续包月',
    '支出',
    '零钱',
    '支付成功',
  ];

  const ssXml =
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sharedStrings.length}" uniqueCount="${sharedStrings.length}">` +
    sharedStrings.map((s) => `<si><t>${s}</t></si>`).join('') +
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

  const serial = (iso: string) => (Date.parse(`${iso}Z`) - Date.UTC(1899, 11, 30)) / 86_400_000;

  const sheetRows = [
    `<row r="1"><c r="A1" t="s"><v>0</v></c></row>`,
    `<row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" t="s"><v>2</v></c><c r="C2" t="s"><v>3</v></c><c r="D2" t="s"><v>4</v></c><c r="E2" t="s"><v>5</v></c><c r="F2" t="s"><v>6</v></c><c r="G2" t="s"><v>7</v></c><c r="H2" t="s"><v>8</v></c></row>`,
    // Trial-to-paid ¥1 -> ¥28 -> ¥28 -> ¥28
    `<row r="3"><c r="A3" s="1"><v>${serial('2025-06-06T09:00:00')}</v></c><c r="B3" t="s"><v>9</v></c><c r="C3" t="s"><v>10</v></c><c r="D3" t="s"><v>11</v></c><c r="E3" t="s"><v>12</v></c><c r="F3"><v>1.00</v></c><c r="G3" t="s"><v>13</v></c><c r="H3" t="s"><v>14</v></c></row>`,
    `<row r="4"><c r="A4" s="1"><v>${serial('2025-07-06T09:00:00')}</v></c><c r="B4" t="s"><v>9</v></c><c r="C4" t="s"><v>10</v></c><c r="D4" t="s"><v>11</v></c><c r="E4" t="s"><v>12</v></c><c r="F4"><v>28.00</v></c><c r="G4" t="s"><v>13</v></c><c r="H4" t="s"><v>14</v></c></row>`,
    `<row r="5"><c r="A5" s="1"><v>${serial('2025-08-06T09:00:00')}</v></c><c r="B5" t="s"><v>9</v></c><c r="C5" t="s"><v>10</v></c><c r="D5" t="s"><v>11</v></c><c r="E5" t="s"><v>12</v></c><c r="F5"><v>28.00</v></c><c r="G5" t="s"><v>13</v></c><c r="H5" t="s"><v>14</v></c></row>`,
    `<row r="6"><c r="A6" s="1"><v>${serial('2025-09-06T09:00:00')}</v></c><c r="B6" t="s"><v>9</v></c><c r="C6" t="s"><v>10</v></c><c r="D6" t="s"><v>11</v></c><c r="E6" t="s"><v>12</v></c><c r="F6"><v>28.00</v></c><c r="G6" t="s"><v>13</v></c><c r="H6" t="s"><v>14</v></c></row>`,
  ].join('');

  const sheetXml =
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`;

  const entries = [
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: relsXml },
    { name: 'xl/sharedStrings.xml', content: ssXml },
    { name: 'xl/styles.xml', content: stylesXml },
    { name: 'xl/worksheets/sheet1.xml', content: sheetXml },
  ];

  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const raw = enc.encode(entry.content);
    const payload = new Uint8Array(deflateRawSync(raw));
    const crc = crc32(raw);

    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 8, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, payload.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lfh.set(nameBytes, 30);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 8, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, payload.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);

    localParts.push(lfh, payload);
    cdParts.push(cd);
    offset += lfh.length + payload.length;
  }

  const cdOffset = offset;
  const cdSize = cdParts.reduce((a, b) => a + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, cdOffset, true);

  const all = [...localParts, ...cdParts, eocd];
  const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let cur = 0;
  for (const part of all) {
    out.set(part, cur);
    cur += part.length;
  }
  return out;
}

const SAMPLE_ALIPAY_CSV = [
  '支付宝交易记录明细查询',
  '交易时间,交易分类,交易对方,商品说明,收/支,金额,收/付款方式,交易状态',
  '2025-06-11 08:00:00,文化休闲,北京爱奇艺科技有限公司,爱奇艺黄金VIP连续包月,支出,15.00,余额宝,交易成功',
  '2025-07-11 08:00:00,文化休闲,北京爱奇艺科技有限公司,爱奇艺黄金VIP连续包月,支出,15.00,余额宝,交易成功',
  '2025-08-11 08:00:00,文化休闲,北京爱奇艺科技有限公司,爱奇艺黄金VIP连续包月,支出,25.00,余额宝,交易成功',
  '2025-09-11 08:00:00,文化休闲,北京爱奇艺科技有限公司,爱奇艺黄金VIP连续包月,支出,25.00,余额宝,交易成功',
].join('\n');

async function buildZipArchive(
  files: Array<{ name: string; content: string | Uint8Array }>,
  opts?: { password?: string; zipCrypto?: boolean }
): Promise<Uint8Array> {
  const writer = new Uint8ArrayWriter();
  const zipWriter = new ZipWriter(writer);
  for (const file of files) {
    const reader =
      typeof file.content === 'string'
        ? new TextReader(file.content)
        : new Uint8ArrayReader(file.content);
    await zipWriter.add(file.name, reader, {
      password: opts?.password,
      zipCrypto: opts?.zipCrypto,
    });
  }
  await zipWriter.close();
  return writer.getData();
}

describe('Encrypted .ZIP Direct Unpacker (`src/engine/zip-decrypt.ts`)', () => {
  it('distinguishes .zip containers from .xlsx spreadsheets (despite identical PK magic bytes)', async () => {
    const xlsxBytes = buildMinimalWeChatXlsx();
    const zipBytes = await buildZipArchive([{ name: 'alipay.csv', content: SAMPLE_ALIPAY_CSV }]);

    expect(isZipArchiveFile('wechat-bill.xlsx', xlsxBytes)).toBe(false);
    expect(isZipArchiveFile('wechat-bill.zip', zipBytes)).toBe(true);
    expect(isZipArchiveFile('unknown-archive', zipBytes)).toBe(true);
    expect(isZipArchiveFile('unknown-sheet', xlsxBytes)).toBe(false);
  });

  it('decrypts PKWARE ZipCrypto password-protected .zip containing WeChat .xlsx + Alipay .csv and runs full assassin detection', async () => {
    const xlsxBytes = buildMinimalWeChatXlsx();
    const zipBytes = await buildZipArchive(
      [
        { name: '微信支付账单(20250601-20250930)/微信支付账单.xlsx', content: xlsxBytes },
        { name: 'alipay_record_2025.csv', content: SAMPLE_ALIPAY_CSV },
        { name: '__MACOSX/._alipay_record_2025.csv', content: 'junk' },
      ],
      { password: '384921', zipCrypto: true }
    );

    const inspection = await inspectZipArchive(zipBytes);
    expect(inspection.isEncrypted).toBe(true);
    expect(inspection.statementEntryNames).toEqual(['微信支付账单.xlsx', 'alipay_record_2025.csv']);

    const extracted = await extractStatementsFromZip(zipBytes, '384921');
    expect(extracted).toHaveLength(2);
    expect(extracted[0].fileName).toBe('微信支付账单.xlsx');
    expect(extracted[1].fileName).toBe('alipay_record_2025.csv');

    const { report } = analyzeStatements(
      extracted.map((e, idx) => ({ id: `dec_${idx}`, name: e.fileName, content: e.content })),
      createDefaultConfig('CNY')
    );

    expect(report.assassins).toHaveLength(2);
    expect(report.trapCounts.trial_to_paid).toBe(1);
    expect(report.trapCounts.stealth_price_hike).toBe(1);
  });

  it('decrypts AES-256 encrypted .zip archives cleanly', async () => {
    const xlsxBytes = buildMinimalWeChatXlsx();
    const zipBytes = await buildZipArchive(
      [{ name: 'wechat-aes256.xlsx', content: xlsxBytes }],
      { password: '908172', zipCrypto: false }
    );

    const inspection = await inspectZipArchive(zipBytes);
    expect(inspection.isEncrypted).toBe(true);

    const extracted = await extractStatementsFromZip(zipBytes, '908172');
    expect(extracted).toHaveLength(1);
    expect(extracted[0].fileName).toBe('wechat-aes256.xlsx');

    const { report } = analyzeStatements(
      [{ id: 'aes_1', name: extracted[0].fileName, content: extracted[0].content }],
      createDefaultConfig('CNY')
    );
    expect(report.assassins).toHaveLength(1);
    expect(report.trapCounts.trial_to_paid).toBe(1);
  });

  it('returns graceful typed ZipDecryptError for wrong passwords (both ZipCrypto & AES-256) and missing passwords', async () => {
    const xlsxBytes = buildMinimalWeChatXlsx();
    for (const zipCrypto of [true, false]) {
      const zipBytes = await buildZipArchive(
        [{ name: 'wechat.xlsx', content: xlsxBytes }],
        { password: '654321', zipCrypto }
      );

      // Missing password -> PASSWORD_REQUIRED
      await expect(extractStatementsFromZip(zipBytes)).rejects.toSatisfy(
        (err: unknown) => err instanceof ZipDecryptError && err.code === 'PASSWORD_REQUIRED'
      );

      // Wrong password -> WRONG_PASSWORD
      await expect(extractStatementsFromZip(zipBytes, '000000')).rejects.toSatisfy(
        (err: unknown) => err instanceof ZipDecryptError && err.code === 'WRONG_PASSWORD'
      );
    }
  });

  it('unpacks unencrypted .zip immediately and rejects non-statement or corrupted archives cleanly', async () => {
    const plainZip = await buildZipArchive([{ name: 'alipay.csv', content: SAMPLE_ALIPAY_CSV }]);
    const inspection = await inspectZipArchive(plainZip);
    expect(inspection.isEncrypted).toBe(false);

    const extracted = await extractStatementsFromZip(plainZip);
    expect(extracted).toHaveLength(1);
    expect(extracted[0].fileName).toBe('alipay.csv');

    const noStatementZip = await buildZipArchive([{ name: 'readme.pdf', content: 'PDF bytes' }]);
    await expect(extractStatementsFromZip(noStatementZip)).rejects.toSatisfy(
      (err: unknown) => err instanceof ZipDecryptError && err.code === 'NO_STATEMENTS'
    );

    const bogus = new TextEncoder().encode('not-a-zip');
    await expect(extractStatementsFromZip(bogus)).rejects.toSatisfy(
      (err: unknown) => err instanceof ZipDecryptError && err.code === 'INVALID_ZIP'
    );
  });
});

describe('Automatic Browser Language Detection (`detectInitialLang`)', () => {
  it('follows strict priority: URL ?lang=zh|en -> localStorage -> navigator.language', () => {
    // 1. URL query param always wins
    expect(detectInitialLang({ search: '?lang=en', storedLang: 'zh', navigatorLanguage: 'zh-CN' })).toBe('en');
    expect(detectInitialLang({ search: '?lang=zh', storedLang: 'en', navigatorLanguage: 'en-US' })).toBe('zh');
    expect(detectInitialLang({ search: '?foo=1&lang=EN', storedLang: 'zh', navigatorLanguage: 'zh-CN' })).toBe('en');

    // 2. localStorage wins when URL has no valid lang param
    expect(detectInitialLang({ search: '', storedLang: 'en', navigatorLanguage: 'zh-CN' })).toBe('en');
    expect(detectInitialLang({ search: '?lang=fr', storedLang: 'zh', navigatorLanguage: 'en-US' })).toBe('zh');

    // 3. navigator.language fallback when neither URL nor localStorage sets valid lang
    expect(detectInitialLang({ search: '', storedLang: null, navigatorLanguage: 'zh-CN' })).toBe('zh');
    expect(detectInitialLang({ search: '', storedLang: null, navigatorLanguage: 'zh-TW' })).toBe('zh');
    expect(detectInitialLang({ search: '', storedLang: null, navigatorLanguage: 'ZH-Hans' })).toBe('zh');
    expect(detectInitialLang({ search: '', storedLang: null, navigatorLanguage: 'en-US' })).toBe('en');
    expect(detectInitialLang({ search: '', storedLang: null, navigatorLanguage: 'ja-JP' })).toBe('en');
    expect(detectInitialLang({ search: '', storedLang: 'invalid', navigatorLanguage: '' })).toBe('en');
  });
});

describe('Live Zero-Upload Privacy Audit (`src/engine/privacy-audit.ts`)', () => {
  it('reports Uploaded Bytes: 0 B & External Requests: 0 for same-origin and local blob/data resources', () => {
    const origin = 'https://xixihhhh.github.io';
    const entries = [
      { name: 'https://xixihhhh.github.io/subhunter/bundle/app.js', initiatorType: 'script', transferSize: 120000 },
      { name: 'https://xixihhhh.github.io/subhunter/bundle/index.css', initiatorType: 'link', transferSize: 22000 },
      { name: 'blob:https://xixihhhh.github.io/abc-123', initiatorType: 'other', transferSize: 0 },
      { name: 'data:image/png;base64,AAAA', initiatorType: 'img', transferSize: 0 },
    ];

    expect(isExternalResourceUrl(entries[0].name, origin)).toBe(false);
    expect(isExternalResourceUrl(entries[2].name, origin)).toBe(false);

    const snap = computePrivacyAuditSnapshot(entries, origin, { isOnline: false, observerActive: true });
    expect(snap.uploadedBytes).toBe(0);
    expect(snap.externalRequests).toBe(0);
    expect(snap.sameOriginResources).toBe(4);
    expect(snap.isOnline).toBe(false);
    expect(formatAuditBytes(snap.uploadedBytes)).toBe('0 B');
  });

  it('flags external network calls and formats byte counters cleanly', () => {
    const origin = 'https://xixihhhh.github.io';
    const entries = [
      { name: 'https://xixihhhh.github.io/subhunter/bundle/app.js', initiatorType: 'script', transferSize: 80000 },
      { name: 'https://analytics.example.com/collect', initiatorType: 'fetch', transferSize: 2048 },
      { name: 'https://cdn.example.net/font.woff2', initiatorType: 'css', transferSize: 4096 },
    ];

    expect(isExternalResourceUrl('https://analytics.example.com/collect', origin)).toBe(true);
    const snap = computePrivacyAuditSnapshot(entries, origin);
    expect(snap.externalRequests).toBe(2);
    expect(snap.uploadedBytes).toBe(0); // transferSize is a response size
    expect(computePrivacyAuditSnapshot(entries, origin, { extraUploadedBytes: 37 }).uploadedBytes).toBe(37);
    expect(snap.sameOriginResources).toBe(1);
    expect(formatAuditBytes(0)).toBe('0 B');
    expect(formatAuditBytes(512)).toBe('512 B');
    expect(formatAuditBytes(2048)).toBe('2.0 KB');
    expect(formatAuditBytes(1024 * 1024 * 1.5)).toBe('1.50 MB');
  });
});
