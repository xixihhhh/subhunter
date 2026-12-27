import { detectBankPreset, readBankColumns, timeZoneOffset } from './bank-presets';
import { parseCsvMatrix } from './csv';
import { decodeStatementBytes } from './encoding';
import { convertCurrency, normalizeCurrencyCode, recognizedCurrency, roundMoney } from './fx';
import { resolveMerchant } from './merchants';
import { isXlsxBytes, parseXlsxMatrix } from './xlsx-parser';
import type {
  CurrencyCode,
  CustomColumnMapping,
  NormalizedTx,
  ParsedStatementResult,
  Platform,
  StatementFileInput,
  TxDirection,
} from './types';

function hashId(parts: string[]): string {
  const input = parts.join('|');
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `tx_${(h >>> 0).toString(36)}`;
}

/**
 * Parses a wide variety of real-world bank/wallet date strings into YYYY-MM-DD + UTC ms.
 */
export function parseFlexibleDate(raw: string): { iso: string; timestamp: number } | null {
  const s = raw.trim();
  if (!s) return null;

  // YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD (optional time)
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const hour = m[4] ? Number(m[4]) : 12;
    const min = m[5] ? Number(m[5]) : 0;
    const sec = m[6] ? Number(m[6]) : 0;
    if (!isValidYmd(year, month, day) || hour > 23 || min > 59 || sec > 59) return null;
    const iso = `${year}-${pad2(month)}-${pad2(day)}`;
    const timestamp = Date.UTC(year, month - 1, day, hour, min, sec);
    return { iso, timestamp };
  }

  // MM/DD/YYYY (US banks: Chase, Amex, Apple Card) or DD/MM/YYYY (UK/EU banks: Wise, Monzo)
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const year = Number(m[3]);
    const hour = m[4] ? Number(m[4]) : 12;
    const min = m[5] ? Number(m[5]) : 0;
    const sec = m[6] ? Number(m[6]) : 0;

    // Disambiguate DD/MM vs MM/DD: if a > 12 it must be DD/MM; if separator is '-' and a <= 31 (Wise DD-MM-YYYY), check!
    let month: number;
    let day: number;
    if (a > 12) {
      day = a;
      month = b;
    } else if (b > 12) {
      month = a;
      day = b;
    } else if (s.includes('-')) {
      // Wise typically uses DD-MM-YYYY
      day = a;
      month = b;
    } else {
      // Default MM/DD/YYYY for US CSVs
      month = a;
      day = b;
    }

    if (!isValidYmd(year, month, day) || hour > 23 || min > 59 || sec > 59) return null;
    const iso = `${year}-${pad2(month)}-${pad2(day)}`;
    const timestamp = Date.UTC(year, month - 1, day, hour, min, sec);
    return { iso, timestamp };
  }

  // Fallback native Date.parse for ISO strings like 2025-07-04T09:15:00Z
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    const d = new Date(parsed);
    const iso = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
    return { iso, timestamp: parsed };
  }

  return null;
}

function isValidYmd(y: number, m: number, d: number): boolean {
  return y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function parseMoneyCell(raw: string): { value: number; currencyHint?: CurrencyCode } | null {
  const s = raw.trim();
  if (!s) return null;

  let currencyHint: CurrencyCode | undefined;
  if (s.includes('HK$')) currencyHint = 'HKD';
  else if (s.includes('JP¥')) currencyHint = 'JPY';
  else if (s.includes('¥') || s.includes('￥') || /CNY|RMB/i.test(s)) currencyHint = 'CNY';
  else if (s.includes('$') || /USD/i.test(s)) currencyHint = 'USD';
  else if (s.includes('€') || /EUR/i.test(s)) currencyHint = 'EUR';
  else if (s.includes('£') || /GBP/i.test(s)) currencyHint = 'GBP';

  // Handle accounting negatives like ($12.34)
  const isParenNeg = /^\(.*\)$/.test(s);
  let cleaned = s
    .replace(/[¥￥$€£\s()]/g, '')
    .replace(/^([+-]?)(?:CNY|RMB|USD|EUR|GBP|JPY|HKD|HK|JP|US)/i, '$1');
  if (/^[+-]?\d{1,3}(?:\.\d{3})*,\d{2}$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else {
    if (cleaned.includes(',') && !/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) return null;
    cleaned = cleaned.replace(/,/g, '');
  }

  if (!cleaned || cleaned === '-' || cleaned === '/') return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  return { value: isParenNeg ? -Math.abs(num) : num, currencyHint };
}

function findHeaderRow(rows: string[][], fileName: string): {
  platform: Platform;
  headerRowIndex: number;
  headers: string[];
} {
  const maxScan = Math.min(rows.length, 45);
  let sawWeChatMeta = false;
  let sawAlipayMeta = false;

  for (let i = 0; i < maxScan; i++) {
    const row = rows[i];
    const joined = row.join(' ').trim();
    if (/微信支付账单/.test(joined)) sawWeChatMeta = true;
    if (/支付宝交易记录|支付宝账户/.test(joined)) sawAlipayMeta = true;

    const nonEmpty = row.filter((c) => c.length > 0);
    if (nonEmpty.length < 3) continue;

    const norm = row.map((c) => c.toLowerCase().replace(/\s+/g, ''));

    const bank = detectBankPreset(row, fileName + ' ' + rows.slice(0, i).flat().join(' '));
    if (bank) return { platform: bank, headerRowIndex: i, headers: row };

    // WeChat Pay header: 交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态...
    if (
      norm.some((h) => h.includes('交易时间')) &&
      norm.some((h) => h.includes('交易对方')) &&
      norm.some((h) => h.includes('金额')) &&
      (norm.some((h) => h.includes('当前状态')) || norm.some((h) => h.includes('交易类型')) || sawWeChatMeta) &&
      !norm.some((h) => h.includes('交易状态') || h.includes('交易分类') || h.includes('对方账号'))
    ) {
      return { platform: 'wechat', headerRowIndex: i, headers: row };
    }

    // Alipay header (modern or classic)
    if (
      (norm.some((h) => h.includes('交易时间') || h.includes('交易创建时间') || h.includes('付款时间'))) &&
      norm.some((h) => h.includes('交易对方')) &&
      norm.some((h) => h.includes('金额')) &&
      (norm.some((h) => h.includes('交易状态') || h.includes('交易分类') || h.includes('资金状态') || h.includes('商品说明')) || sawAlipayMeta)
    ) {
      return { platform: 'alipay', headerRowIndex: i, headers: row };
    }

    // Apple Card: Transaction Date,Clearing Date,Description,Merchant,Category,Type,Amount (USD),Purchased By
    if (
      norm.includes('transactiondate') &&
      norm.includes('clearingdate') &&
      norm.includes('merchant') &&
      norm.some((h) => h.startsWith('amount'))
    ) {
      return { platform: 'apple_card', headerRowIndex: i, headers: row };
    }

    // Chase: Transaction Date,Post Date,Description,Category,Type,Amount,Memo
    if (
      norm.includes('transactiondate') &&
      norm.includes('postdate') &&
      norm.includes('description') &&
      norm.includes('amount')
    ) {
      return { platform: 'chase', headerRowIndex: i, headers: row };
    }

    // Revolut: Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance
    if (
      norm.includes('starteddate') &&
      norm.includes('completeddate') &&
      norm.includes('description') &&
      norm.includes('currency') &&
      norm.includes('state')
    ) {
      return { platform: 'revolut', headerRowIndex: i, headers: row };
    }

    // Wise: TransferWise ID,Date,Amount,Currency,Description,...
    if (
      (norm.some((h) => h.includes('transferwiseid') || h.includes('wiseid'))) &&
      norm.includes('date') &&
      norm.includes('amount')
    ) {
      return { platform: 'wise', headerRowIndex: i, headers: row };
    }

    // Monzo: Transaction ID,Date,Time,Type,Name,Emoji,Category,Amount,Currency,...
    if (norm.includes('transactionid') && norm.includes('name') && norm.includes('emoji') && norm.includes('amount')) {
      return { platform: 'monzo', headerRowIndex: i, headers: row };
    }

    // Amex: explicit Card Member / Account # headers, OR 3-column Date,Description,Amount where charges are predominantly POSITIVE
    if (norm.includes('date') && norm.includes('description') && norm.includes('amount')) {
      if (norm.some((h) => h.includes('cardmember') || h.includes('account#'))) {
        return { platform: 'amex', headerRowIndex: i, headers: row };
      }
      if (row.length === 3 && norm[0] === 'date' && norm[1] === 'description' && norm[2] === 'amount') {
        const amtIdx = 2;
        let posCount = 0;
        let negCount = 0;
        for (let r = i + 1; r < Math.min(rows.length, i + 26); r++) {
          const m = parseMoneyCell(rows[r]?.[amtIdx] ?? '');
          if (!m || m.value === 0) continue;
          if (m.value > 0) posCount++;
          else negCount++;
        }
        if (posCount > negCount) {
          return { platform: 'amex', headerRowIndex: i, headers: row };
        }
      }
    }
  }

  // Fallback: pick first row with >= 3 non-empty cells that looks like headers
  for (let i = 0; i < maxScan; i++) {
    const row = rows[i];
    if (row.filter((c) => c.length > 0).length >= 3) {
      return { platform: 'custom', headerRowIndex: i, headers: row };
    }
  }

  return { platform: 'custom', headerRowIndex: 0, headers: rows[0] ?? [] };
}

function findColIndex(headers: string[], candidates: RegExp[]): number {
  for (const re of candidates) {
    const idx = headers.findIndex((h) => re.test(h.trim()));
    if (idx >= 0) return idx;
  }
  return -1;
}

export function inferCustomColumnMapping(headers: string[], headerRowIndex: number): CustomColumnMapping | null {
  const dateCol = findColIndex(headers, [/^(?:transaction\s*)?date$/i, /日期|时间/i, /date/i]);
  const merchantCol = findColIndex(headers, [
    /^(?:merchant|payee|counterparty|name)$/i,
    /交易对方|商户|对方名称/i,
    /description|memo|narrative|details/i,
  ]);
  const descriptionCol = findColIndex(headers, [/description|memo|商品|说明|备注|narrative/i]);
  const amountCol = findColIndex(headers, [/^amount/i, /金额|支出金额|交易金额/i, /debit|value|total/i]);
  const currencyCol = findColIndex(headers, [/currency|币种/i]);
  const directionCol = findColIndex(headers, [/收\/支|收支|type|direction|dr\/cr/i]);
  const statusCol = findColIndex(headers, [/状态|status|state/i]);
  const paymentMethodCol = findColIndex(headers, [/支付方式|付款方式|account|card/i]);

  if (dateCol < 0 || merchantCol < 0 || amountCol < 0) {
    return null;
  }

  return {
    dateCol,
    merchantCol,
    descriptionCol: descriptionCol >= 0 && descriptionCol !== merchantCol ? descriptionCol : undefined,
    amountCol,
    currencyCol: currencyCol >= 0 ? currencyCol : undefined,
    directionCol: directionCol >= 0 ? directionCol : undefined,
    statusCol: statusCol >= 0 ? statusCol : undefined,
    paymentMethodCol: paymentMethodCol >= 0 ? paymentMethodCol : undefined,
    defaultCurrency: headers.some((h) => /元|人民币|CNY/i.test(h)) ? 'CNY' : 'USD',
    negativeIsExpense: true,
    headerRowIndex,
  };
}

function parseCnDirection(raw: string): TxDirection {
  const s = raw.trim();
  if (s === '支出' || s.includes('支出')) return 'expense';
  if (s === '收入' || s.includes('收入')) return 'income';
  return 'neutral';
}

export function parseStatementFile(
  file: StatementFileInput,
  baseCurrency: CurrencyCode,
  fxRates: Record<CurrencyCode, number>
): ParsedStatementResult {
  const warnings: string[] = [];
  let matrix: string[][];
  let encoding: string;

  if (file.content instanceof Uint8Array && isXlsxBytes(file.content)) {
    const xlsxRes = parseXlsxMatrix(file.content);
    matrix = xlsxRes.matrix;
    encoding = 'xlsx';
    warnings.push(...xlsxRes.warnings);
  } else {
    const decoded = decodeStatementBytes(file.content);
    encoding = decoded.encoding;
    matrix = parseCsvMatrix(decoded.text);
  }

  if (matrix.length === 0) {
    return {
      fileId: file.id,
      fileName: file.name,
      platform: file.platformOverride ?? 'custom',
      encoding,
      rowsParsed: 0,
      transactions: [],
      headers: [],
      headerRowIndex: 0,
      previewRows: [],
      needsManualMapping: true,
      warnings: warnings.length > 0 ? warnings : ['File is empty.'],
    };
  }

  const detected = findHeaderRow(matrix, file.name);
  const platform: Platform = file.customMapping ? 'custom' : (file.platformOverride ?? detected.platform);
  const headerRowIndex = file.customMapping?.headerRowIndex ?? detected.headerRowIndex;
  const headers = matrix[headerRowIndex] ?? detected.headers;
  const dataRows = matrix.slice(headerRowIndex + 1);
  const previewRows = dataRows.filter((r) => r.some((c) => c.length > 0)).slice(0, 6);

  if (platform === 'custom') {
    const mapping = file.customMapping ?? inferCustomColumnMapping(headers, headerRowIndex);
    if (!mapping) {
      return {
        fileId: file.id,
        fileName: file.name,
        platform: 'custom',
        encoding,
        rowsParsed: 0,
        transactions: [],
        headers,
        headerRowIndex,
        previewRows,
        needsManualMapping: true,
        warnings: ['Could not automatically map CSV columns; manual mapping required.'],
      };
    }

    const txs = parseWithCustomMapping(dataRows, mapping, file, baseCurrency, fxRates);
    return {
      fileId: file.id,
      fileName: file.name,
      platform: 'custom',
      encoding,
      rowsParsed: txs.length,
      transactions: txs,
      headers,
      headerRowIndex,
      previewRows,
      detectedMapping: mapping,
      needsManualMapping: false,
      warnings,
    };
  }

  const txs = parseKnownPlatformRows(platform, headers, dataRows, file, baseCurrency, fxRates, warnings,
    matrix.slice(0, headerRowIndex).flat().join(' '));

  return {
    fileId: file.id,
    fileName: file.name,
    platform,
    encoding,
    rowsParsed: txs.length,
    transactions: txs,
    headers,
    headerRowIndex,
    previewRows,
    needsManualMapping: false,
    warnings,
  };
}

function parseKnownPlatformRows(
  platform: Platform,
  headers: string[],
  dataRows: string[][],
  file: StatementFileInput,
  baseCurrency: CurrencyCode,
  fxRates: Record<CurrencyCode, number>,
  warnings: string[],
  preamble: string
): NormalizedTx[] {
  const transactions: NormalizedTx[] = [];
  const bankReader = readBankColumns(platform, headers, preamble);

  const idxDate = findColIndex(headers, [
    /^交易时间$/,
    /^付款时间$/,
    /^交易创建时间$/,
    /^transaction date$/i,
    /^completed date$/i,
    /^started date$/i,
    /^date$/i,
  ]);
  const idxFallbackDate = findColIndex(headers, [/^started date$/i, /^交易创建时间$/]);
  const idxMerchant = findColIndex(headers, [/^交易对方$/, /^merchant$/i, /^name$/i, /^description$/i]);
  const idxDesc = findColIndex(headers, [/^商品说明$/, /^商品名称$/, /^商品$/, /^description$/i, /^memo$/i, /^payment reference$/i]);
  const idxAmount = findColIndex(headers, [/^金额/, /^amount/i]);
  const idxCurrency = findColIndex(headers, [/^currency$/i, /^币种$/]);
  const idxDir = findColIndex(headers, [/^收\/支$/, /^收支$/, /^type$/i]);
  const idxPayMethod = findColIndex(headers, [/^支付方式$/, /^收\/付款方式$/, /^card member$/i, /^product$/i, /^purchased by$/i]);
  const idxStatus = findColIndex(headers, [/^当前状态$/, /^交易状态$/, /^state$/i, /^资金状态$/]);
  const idxOrder = findColIndex(headers, [/^交易单号$/, /^交易订单号$/, /^交易号$/, /^transferwise id$/i, /^transaction id$/i]);
  const idxType = findColIndex(headers, [/^交易类型$/, /^交易分类$/, /^type$/i, /^category$/i]);

  if (!bankReader && (idxDate < 0 || idxAmount < 0)) {
    warnings.push(`Missing essential columns in ${file.name} (${platform}).`);
    return [];
  }

  for (let r = 0; r < dataRows.length; r++) {
    const row = dataRows[r];
    if (!row || row.every((c) => c === '')) continue;

    // Stop at Alipay/WeChat footer separator lines
    if (row[0].startsWith('---') || row[0].startsWith('共') || row[0].startsWith('特别提示')) continue;

    const bank = bankReader?.(row);
    if (bankReader && !bank) continue;
    const rawDate = bank ? bank.date : row[idxDate] || (idxFallbackDate >= 0 ? row[idxFallbackDate] : '') || '';
    const parsedDate = parseFlexibleDate(rawDate);
    if (!parsedDate) continue;
    if (bank?.zone) parsedDate.timestamp -= timeZoneOffset(bank.zone) * 60_000;

    const rawAmountStr = bank?.amount ?? row[idxAmount] ?? '';
    const parsedMoney = parseMoneyCell(rawAmountStr);
    if (!parsedMoney) continue;

    const rawMerchant = bank?.merchant ?? row[idxMerchant] ?? '';
    const rawDesc = bank?.description ?? row[idxDesc] ?? '';
    const rawType = bank?.type ?? row[idxType] ?? '';
    const rawPayMethod = bank?.method ?? row[idxPayMethod] ?? '';
    const rawStatus = bank?.status ?? row[idxStatus] ?? '';
    const rawOrder = bank?.order ?? row[idxOrder] ?? '';

    let currency: CurrencyCode =
      platform === 'wechat' || platform === 'alipay' || platform === 'icbc' || platform === 'cmb'
        ? 'CNY'
        : platform === 'monzo'
          ? 'GBP'
          : 'USD';

    const rawCurrency = bank?.currency ?? row[idxCurrency];
    if (rawCurrency) {
      if (bank && !recognizedCurrency(rawCurrency)) {
        const warning = 'Skipped unsupported currency: ' + rawCurrency;
        if (!warnings.includes(warning)) warnings.push(warning);
        continue;
      }
      currency = normalizeCurrencyCode(rawCurrency, currency);
    } else if (parsedMoney.currencyHint) {
      currency = parsedMoney.currencyHint;
    }

    let direction: TxDirection = 'expense';
    const rawDir = idxDir >= 0 ? row[idxDir] : '';

    if (bank) {
      direction = bank.direction;
    } else if (platform === 'wechat' || platform === 'alipay') {
      direction = parseCnDirection(rawDir);
      // Some older Alipay exports leave 收/支 empty for neutral transfers
      if (direction === 'neutral' && /支出/.test(rawStatus)) direction = 'expense';
    } else if (platform === 'chase' || platform === 'revolut' || platform === 'wise' || platform === 'monzo') {
      if (parsedMoney.value < 0) direction = 'expense';
      else if (parsedMoney.value > 0) direction = 'income';
      else direction = 'neutral';

      if (platform === 'revolut' && /^(?:TOPUP|EXCHANGE|TRANSFER)$/i.test(rawType)) {
        direction = 'neutral';
      }
    } else if (platform === 'amex') {
      // Amex: positive = charge/expense, negative = credit/payment
      if (parsedMoney.value > 0) direction = 'expense';
      else if (parsedMoney.value < 0) direction = 'income';
      else direction = 'neutral';
    } else if (platform === 'apple_card') {
      // Apple Card: Type = Purchase/Installment (positive), Payment/Credit (negative or Payment type)
      if (/payment/i.test(rawType)) direction = 'neutral';
      else if (/credit|refund/i.test(rawType) || parsedMoney.value < 0) direction = 'income';
      else direction = 'expense';
    }

    const absAmount = roundMoney(Math.abs(parsedMoney.value));
    if (absAmount === 0) continue;

    // Combine merchant + description intelligently
    const effectiveMerchantRaw = rawMerchant || rawDesc || rawType || 'Unknown';
    const effectiveDesc = rawDesc && rawDesc !== rawMerchant ? rawDesc : rawType;

    const resolved = resolveMerchant(effectiveMerchantRaw, effectiveDesc);
    const amountInBase = convertCurrency(absAmount, currency, baseCurrency, fxRates);

    const tx: NormalizedTx = {
      id: hashId([file.id, String(r), parsedDate.iso, effectiveMerchantRaw, String(absAmount), rawOrder]),
      date: parsedDate.iso,
      timestamp: parsedDate.timestamp,
      rawDate,
      merchantRaw: effectiveMerchantRaw,
      merchantCanonical: resolved.canonical,
      merchantId: resolved.id,
      merchantNameEn: resolved.nameEn,
      merchantNameZh: resolved.nameZh,
      merchantCategory: resolved.category,
      description: effectiveDesc,
      amount: absAmount,
      currency,
      amountInBase,
      direction,
      platform,
      accountHint: rawPayMethod || platform,
      sourceFile: file.name,
      rawRowIndex: r + 1,
      paymentMethod: rawPayMethod || platformLabelDefault(platform),
      status: rawStatus || 'Completed',
      orderId: rawOrder || undefined,
      refundReference: bank?.refundReference || undefined,
    };

    transactions.push(tx);
  }

  return transactions;
}

export function parseMappedCsvRows(
  dataRows: string[][],
  mapping: CustomColumnMapping,
  file: Pick<StatementFileInput, 'id' | 'name'>,
  baseCurrency: CurrencyCode,
  fxRates: Record<CurrencyCode, number>
): NormalizedTx[] {
  return parseWithCustomMapping(dataRows, mapping, file, baseCurrency, fxRates);
}

/**
 * Pure helper for parsing any CSV string/bytes using an explicit user-supplied
 * column mapping (Date / Merchant / Amount / Direction / Currency).
 */
export function parseCsvWithColumnMapping(
  content: Uint8Array | string,
  mapping: CustomColumnMapping,
  options: {
    fileId?: string;
    fileName?: string;
    baseCurrency: CurrencyCode;
    fxRates: Record<CurrencyCode, number>;
  }
): ParsedStatementResult {
  return parseStatementFile(
    {
      id: options.fileId ?? 'mapped_csv',
      name: options.fileName ?? 'mapped.csv',
      content,
      customMapping: mapping,
      platformOverride: 'custom',
    },
    options.baseCurrency,
    options.fxRates
  );
}

function parseWithCustomMapping(
  dataRows: string[][],
  mapping: CustomColumnMapping,
  file: Pick<StatementFileInput, 'id' | 'name'>,
  baseCurrency: CurrencyCode,
  fxRates: Record<CurrencyCode, number>
): NormalizedTx[] {
  const transactions: NormalizedTx[] = [];
  const defaultCurrency = mapping.defaultCurrency ?? baseCurrency;
  const negativeIsExpense = mapping.negativeIsExpense ?? true;

  for (let r = 0; r < dataRows.length; r++) {
    const row = dataRows[r];
    if (!row || row.every((c) => c === '')) continue;

    const rawDate = row[mapping.dateCol] ?? '';
    const parsedDate = parseFlexibleDate(rawDate);
    if (!parsedDate) continue;

    const rawAmount = row[mapping.amountCol] ?? '';
    const parsedMoney = parseMoneyCell(rawAmount);
    if (!parsedMoney) continue;

    const rawMerchant = row[mapping.merchantCol] ?? 'Unknown';
    const rawDesc = mapping.descriptionCol !== undefined ? (row[mapping.descriptionCol] ?? '') : '';
    const rawCurrency = mapping.currencyCol !== undefined ? row[mapping.currencyCol] : undefined;
    const rawDir = mapping.directionCol !== undefined ? (row[mapping.directionCol] ?? '') : '';
    const rawStatus = mapping.statusCol !== undefined ? (row[mapping.statusCol] ?? '') : 'Completed';
    const rawPay = mapping.paymentMethodCol !== undefined ? (row[mapping.paymentMethodCol] ?? '') : 'Custom CSV';

    const currency = normalizeCurrencyCode(rawCurrency, parsedMoney.currencyHint ?? defaultCurrency);

    let direction: TxDirection;
    if (rawDir) {
      if (/支出|debit|expense|out|purchase/i.test(rawDir)) direction = 'expense';
      else if (/收入|credit|income|refund|in/i.test(rawDir)) direction = 'income';
      else if (/不计收支|transfer|neutral|^\//i.test(rawDir)) direction = 'neutral';
      else direction = negativeIsExpense ? (parsedMoney.value < 0 ? 'expense' : 'income') : parsedMoney.value > 0 ? 'expense' : 'income';
    } else {
      direction = negativeIsExpense
        ? parsedMoney.value < 0
          ? 'expense'
          : 'income'
        : parsedMoney.value > 0
          ? 'expense'
          : 'income';
    }

    const absAmount = roundMoney(Math.abs(parsedMoney.value));
    if (absAmount === 0) continue;

    const resolved = resolveMerchant(rawMerchant, rawDesc);
    const amountInBase = convertCurrency(absAmount, currency, baseCurrency, fxRates);

    transactions.push({
      id: hashId([file.id, String(r), parsedDate.iso, rawMerchant, String(absAmount)]),
      date: parsedDate.iso,
      timestamp: parsedDate.timestamp,
      rawDate,
      merchantRaw: rawMerchant,
      merchantCanonical: resolved.canonical,
      merchantId: resolved.id,
      merchantNameEn: resolved.nameEn,
      merchantNameZh: resolved.nameZh,
      merchantCategory: resolved.category,
      description: rawDesc,
      amount: absAmount,
      currency,
      amountInBase,
      direction,
      platform: 'custom',
      accountHint: rawPay,
      sourceFile: file.name,
      rawRowIndex: r + 1,
      paymentMethod: rawPay,
      status: rawStatus || 'Completed',
    });
  }

  return transactions;
}

function platformLabelDefault(platform: Platform): string {
  switch (platform) {
    case 'wechat':
      return 'WeChat Pay';
    case 'alipay':
      return 'Alipay';
    case 'chase':
      return 'Chase Card';
    case 'amex':
      return 'Amex Card';
    case 'apple_card':
      return 'Apple Card';
    case 'revolut':
      return 'Revolut';
    case 'wise':
      return 'Wise';
    case 'monzo':
      return 'Monzo';
    case 'cmb':
      return 'CMB';
    case 'icbc':
      return 'ICBC';
    case 'paypal':
      return 'PayPal';
    default:
      return 'Custom CSV';
  }
}
