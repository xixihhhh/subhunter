import { DEFAULT_FX_RATES_TO_CNY } from './fx';
import { parseFlexibleDate, parseMoneyCell, parseStatementFile } from './parsers';
import type { CurrencyCode, CustomColumnMapping, StatementFileInput } from './types';

export type TabularDelimiter = 'tsv' | 'csv' | 'semicolon';

export interface PastedTabularResult {
  ok: boolean;
  delimiter?: TabularDelimiter;
  inferredHeader?: boolean;
  rowCount: number;
  statement?: StatementFileInput;
  needsManualMapping?: boolean;
  reason?: 'empty' | 'not_tabular' | 'no_transactions';
}

export interface ClipboardItemLike {
  kind: string;
  type?: string;
  getAsFile?: () => File | null;
}

export interface ClipboardDataLike {
  items?: ArrayLike<ClipboardItemLike> | null;
  files?: ArrayLike<File> | null;
  getData?: (format: string) => string;
}

const STATEMENT_FILE_EXT_RE = /\.(csv|tsv|txt|xlsx|zip)$/i;
const STATEMENT_MIME_RE =
  /^(text\/csv|text\/tab-separated-values|text\/plain|application\/zip|application\/x-zip-compressed|application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet)$/i;

export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as {
    tagName?: string;
    isContentEditable?: boolean;
    closest?: (selector: string) => unknown;
  };
  const tag = (el.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  if (el.isContentEditable) {
    return true;
  }
  if (typeof el.closest === 'function' && el.closest('[contenteditable="true"]')) {
    return true;
  }
  return false;
}

export function extractStatementFilesFromClipboard(clipboardData: ClipboardDataLike | null): File[] {
  if (!clipboardData) return [];

  const collected: File[] = [];
  if (clipboardData.items && clipboardData.items.length > 0) {
    for (let i = 0; i < clipboardData.items.length; i++) {
      const item = clipboardData.items[i];
      if (item && item.kind === 'file' && typeof item.getAsFile === 'function') {
        const file = item.getAsFile();
        if (file) collected.push(file);
      }
    }
  }

  if (collected.length === 0 && clipboardData.files && clipboardData.files.length > 0) {
    for (let i = 0; i < clipboardData.files.length; i++) {
      const file = clipboardData.files[i];
      if (file) collected.push(file);
    }
  }

  return collected.filter(
    (f) => STATEMENT_FILE_EXT_RE.test(f.name || '') || STATEMENT_MIME_RE.test(f.type || '')
  );
}

function countDelimiterOutsideQuotes(line: string, delimiter: string): number {
  let count = 0;
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && ch === delimiter) {
      count++;
    }
  }
  return count;
}

export function detectTabularDelimiter(text: string): TabularDelimiter | null {
  const sampleLines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0)
    .slice(0, 20);

  if (sampleLines.length === 0) return null;

  let tsvRich = 0;
  let csvRich = 0;
  let semiRich = 0;

  for (const line of sampleLines) {
    if (countDelimiterOutsideQuotes(line, '\t') >= 2) tsvRich++;
    if (countDelimiterOutsideQuotes(line, ',') >= 2) csvRich++;
    if (countDelimiterOutsideQuotes(line, ';') >= 2) semiRich++;
  }

  // Prefer TSV whenever tabs cleanly separate 3+ columns (amounts often contain thousand-separator commas)
  if (tsvRich >= 1 && tsvRich >= Math.ceil(sampleLines.length * 0.4)) return 'tsv';
  if (csvRich >= 1 && csvRich >= Math.ceil(sampleLines.length * 0.4)) return 'csv';
  if (semiRich >= 1 && semiRich >= Math.ceil(sampleLines.length * 0.4)) return 'semicolon';
  if (tsvRich > 0) return 'tsv';
  if (csvRich > 0) return 'csv';
  if (semiRich > 0) return 'semicolon';

  return null;
}

export function parseDelimitedMatrix(text: string, delimiter: TabularDelimiter): string[][] {
  const sep = delimiter === 'tsv' ? '\t' : delimiter === 'semicolon' ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const clean = (raw: string) => raw.replace(/^\uFEFF/, '').replace(/\u00A0+/g, ' ').trim();

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < text.length && text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === sep) {
      row.push(clean(field));
      field = '';
    } else if (ch === '\r') {
      if (i + 1 < text.length && text[i + 1] === '\n') i++;
      row.push(clean(field));
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(clean(field));
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(clean(field));
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.length > 0));
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function serializeMatrixToCsv(matrix: string[][]): string {
  return matrix.map((row) => row.map((cell) => escapeCsvCell(cell)).join(',')).join('\n');
}

const DIRECTION_CELL_RE =
  /^(支出|收入|不计收支|其他|\/|debit|credit|expense|income|purchase|payment|refund|out|in)$/i;

function inferHeaderlessMapping(
  rows: string[][],
  defaultCurrency: CurrencyCode
): CustomColumnMapping | null {
  const usable = rows.filter((r) => r.filter((c) => c.length > 0).length >= 3);
  if (usable.length === 0) return null;

  const colCount = Math.max(...usable.map((r) => r.length));
  const minHits = Math.max(1, Math.ceil(usable.length * 0.5));

  interface ColStats {
    idx: number;
    dateHits: number;
    moneyHits: number;
    moneyQuality: number;
    negativeHits: number;
    currencyHint?: CurrencyCode;
    dirHits: number;
    textHits: number;
    textQuality: number;
  }

  const stats: ColStats[] = [];

  for (let c = 0; c < colCount; c++) {
    const s: ColStats = {
      idx: c,
      dateHits: 0,
      moneyHits: 0,
      moneyQuality: 0,
      negativeHits: 0,
      dirHits: 0,
      textHits: 0,
      textQuality: 0,
    };

    for (const row of usable) {
      const cell = (row[c] ?? '').trim();
      if (!cell) continue;

      const dateMatch = parseFlexibleDate(cell);
      if (dateMatch && /[-/.]/.test(cell)) {
        s.dateHits++;
        continue;
      }

      if (DIRECTION_CELL_RE.test(cell)) {
        s.dirHits++;
        continue;
      }

      const moneyMatch = parseMoneyCell(cell);
      if (moneyMatch && moneyMatch.value !== 0) {
        s.moneyHits++;
        if (moneyMatch.value < 0) s.negativeHits++;
        if (moneyMatch.currencyHint && !s.currencyHint) {
          s.currencyHint = moneyMatch.currencyHint;
        }
        // Prefer columns with currency marks, decimals, or +/- signs over plain serial numbers
        const hasDecimalOrSymbol = /[.,¥￥$€£+-]/.test(cell);
        s.moneyQuality += hasDecimalOrSymbol ? 3 : 1;
        continue;
      }

      // Descriptive text (exclude long pure-digit transaction IDs)
      if (!/^\d{8,}$/.test(cell)) {
        s.textHits++;
        s.textQuality += Math.min(cell.length, 32);
      }
    }

    stats.push(s);
  }

  const dateCol = [...stats]
    .filter((s) => s.dateHits >= minHits)
    .sort((a, b) => b.dateHits - a.dateHits)[0];
  if (!dateCol) return null;

  const amountCol = [...stats]
    .filter((s) => s.idx !== dateCol.idx && s.moneyHits >= minHits)
    .sort((a, b) => b.moneyQuality - a.moneyQuality || b.moneyHits - a.moneyHits)[0];
  if (!amountCol) return null;

  const dirCol = [...stats]
    .filter((s) => s.idx !== dateCol.idx && s.idx !== amountCol.idx && s.dirHits >= minHits)
    .sort((a, b) => b.dirHits - a.dirHits)[0];

  const textCandidates = [...stats]
    .filter(
      (s) =>
        s.idx !== dateCol.idx &&
        s.idx !== amountCol.idx &&
        s.idx !== dirCol?.idx &&
        s.textHits >= minHits
    )
    .sort((a, b) => b.textHits - a.textHits || b.textQuality - a.textQuality);

  const merchantCol = textCandidates[0];
  if (!merchantCol) return null;
  const descriptionCol = textCandidates[1];

  const negativeIsExpense = dirCol ? true : amountCol.negativeHits > 0;

  return {
    dateCol: dateCol.idx,
    merchantCol: merchantCol.idx,
    descriptionCol: descriptionCol?.idx,
    amountCol: amountCol.idx,
    directionCol: dirCol?.idx,
    defaultCurrency: amountCol.currencyHint ?? defaultCurrency,
    negativeIsExpense,
    headerRowIndex: 0,
  };
}

/**
 * Parses clipboard text copied from Excel, Apple Numbers, Google Sheets, or bank web tables
 * (TSV, CSV, or semicolon-delimited, with or without headers) into a SubHunter StatementFileInput.
 */
export function parsePastedTabularText(
  rawText: string,
  options?: {
    fileId?: string;
    fileName?: string;
    baseCurrency?: CurrencyCode;
    fxRates?: Record<CurrencyCode, number>;
  }
): PastedTabularResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, rowCount: 0, reason: 'empty' };
  }

  const delimiter = detectTabularDelimiter(trimmed);
  if (!delimiter) {
    return { ok: false, rowCount: 0, reason: 'not_tabular' };
  }

  const matrix = parseDelimitedMatrix(trimmed, delimiter);
  const richRows = matrix.filter((r) => r.filter((c) => c.length > 0).length >= 3);
  if (richRows.length === 0) {
    return { ok: false, delimiter, rowCount: 0, reason: 'not_tabular' };
  }

  const baseCurrency = options?.baseCurrency ?? 'CNY';
  const fxRates = options?.fxRates ?? DEFAULT_FX_RATES_TO_CNY;
  const stamp = new Date().toISOString().replaceAll('-', '').replaceAll(':', '').replace('T', '').slice(0, 14);
  const fileId = options?.fileId ?? `paste_${stamp}_${Math.random().toString(36).slice(2, 6)}`;
  const fileName = options?.fileName ?? `clipboard-${delimiter}-${stamp}.csv`;

  const csvContent = serializeMatrixToCsv(matrix);
  const directInput: StatementFileInput = {
    id: fileId,
    name: fileName,
    content: csvContent,
  };

  // First try native platform / header-based parser (WeChat, Alipay, Chase, Amex, Apple Card, Revolut, Wise, Monzo, Custom headers)
  const directParsed = parseStatementFile(directInput, baseCurrency, fxRates);
  if (!directParsed.needsManualMapping && directParsed.rowsParsed > 0) {
    return {
      ok: true,
      delimiter,
      inferredHeader: false,
      rowCount: directParsed.rowsParsed,
      statement: directInput,
    };
  }

  // Fallback: infer headerless rows copied directly from Excel/Numbers/bank web pages
  const inferred = inferHeaderlessMapping(matrix, baseCurrency);
  if (inferred) {
    const colCount = Math.max(...matrix.map((r) => r.length));
    const syntheticHeader = Array.from({ length: colCount }, (_, i) => {
      if (i === inferred.dateCol) return 'Date';
      if (i === inferred.merchantCol) return 'Merchant';
      if (i === inferred.descriptionCol) return 'Description';
      if (i === inferred.directionCol) return 'Direction';
      if (i === inferred.amountCol) return 'Amount';
      return `Column ${i + 1}`;
    });

    const synthCsv = serializeMatrixToCsv([syntheticHeader, ...matrix]);
    const mappedInput: StatementFileInput = {
      id: fileId,
      name: fileName,
      content: synthCsv,
      customMapping: inferred,
      platformOverride: 'custom',
    };

    const mappedParsed = parseStatementFile(mappedInput, baseCurrency, fxRates);
    if (mappedParsed.rowsParsed > 0) {
      return {
        ok: true,
        delimiter,
        inferredHeader: true,
        rowCount: mappedParsed.rowsParsed,
        statement: mappedInput,
      };
    }
  }

  // Multi-row tabular paste with unrecognized columns -> let user open the Column Mapper
  if (richRows.length >= 2) {
    return {
      ok: true,
      delimiter,
      inferredHeader: false,
      rowCount: 0,
      needsManualMapping: true,
      statement: directInput,
    };
  }

  return { ok: false, delimiter, rowCount: 0, reason: 'no_transactions' };
}
