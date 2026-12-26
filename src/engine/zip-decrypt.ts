import {
  configure,
  ERR_ENCRYPTED,
  ERR_INVALID_AUTHENTICATION_CODE,
  ERR_INVALID_COMPRESSED_DATA,
  ERR_INVALID_CRC32,
  ERR_INVALID_PASSWORD,
  Uint8ArrayReader,
  Uint8ArrayWriter,
  ZipReader,
} from '@zip.js/zip.js';

let zipConfigured = false;
function ensureZipConfigured() {
  if (!zipConfigured) {
    // Run pure JS in-thread so decryption works identically offline in Browser PWA & Node CLI/Vitest
    configure({ useWebWorkers: false });
    zipConfigured = true;
  }
}

export type ZipDecryptErrorCode =
  | 'PASSWORD_REQUIRED'
  | 'WRONG_PASSWORD'
  | 'NO_STATEMENTS'
  | 'INVALID_ZIP';

export class ZipDecryptError extends Error {
  readonly code: ZipDecryptErrorCode;

  constructor(code: ZipDecryptErrorCode, message: string) {
    super(message);
    this.name = 'ZipDecryptError';
    this.code = code;
  }
}

export interface ZipInspectionResult {
  isEncrypted: boolean;
  totalEntries: number;
  statementEntryNames: string[];
}

export interface ExtractedStatementEntry {
  fileName: string;
  entryPath: string;
  content: Uint8Array;
  encrypted: boolean;
}

const STATEMENT_EXT_RE = /\.(xlsx|csv|txt)$/i;

export function isZipMagicBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06 || bytes[3] === 0x08)
  );
}

function bytesContainAscii(haystack: Uint8Array, needle: string): boolean {
  const nLen = needle.length;
  if (nLen === 0 || haystack.length < nLen) return false;
  const first = needle.charCodeAt(0);
  outer: for (let i = 0; i <= haystack.length - nLen; i++) {
    if (haystack[i] !== first) continue;
    for (let j = 1; j < nLen; j++) {
      if (haystack[i + j] !== needle.charCodeAt(j)) continue outer;
    }
    return true;
  }
  return false;
}

function looksLikeOoxmlWorkbook(bytes: Uint8Array): boolean {
  return (
    bytesContainAscii(bytes, 'xl/workbook.xml') ||
    bytesContainAscii(bytes, 'xl/worksheets/') ||
    bytesContainAscii(bytes, '[Content_Types].xml')
  );
}

/**
 * Returns true if the dropped file is a .zip archive container (and NOT an .xlsx spreadsheet,
 * which also starts with PK zip magic bytes).
 */
export function isZipArchiveFile(fileName: string, bytes?: Uint8Array): boolean {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.xlsx')) return false;
  if (lower.endsWith('.zip')) return true;
  if (bytes && isZipMagicBytes(bytes)) {
    return !looksLikeOoxmlWorkbook(bytes);
  }
  return false;
}

function isIgnorableZipEntry(filename: string): boolean {
  const normalized = filename.replace(/\\/g, '/');
  if (normalized.startsWith('__MACOSX/') || normalized.includes('/__MACOSX/')) return true;
  const base = normalized.split('/').pop() ?? normalized;
  if (!base || base.startsWith('._')) return true;
  return false;
}

function getBasename(entryPath: string): string {
  const normalized = entryPath.replace(/\\/g, '/');
  const base = normalized.split('/').pop() ?? normalized;
  return base || entryPath;
}

function isWrongPasswordError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (
    msg === ERR_INVALID_PASSWORD ||
    msg === ERR_INVALID_AUTHENTICATION_CODE ||
    msg === ERR_ENCRYPTED ||
    msg === ERR_INVALID_CRC32 ||
    msg === ERR_INVALID_COMPRESSED_DATA
  ) {
    return true;
  }
  return /invalid password|encrypted|authentication|crc|compressed data/i.test(msg);
}

/**
 * Inspects a .zip buffer locally in RAM to detect whether any statement files inside
 * require a decryption password (supports PKWARE ZipCrypto & AES-128/192/256).
 */
export async function inspectZipArchive(bytes: Uint8Array): Promise<ZipInspectionResult> {
  ensureZipConfigured();
  if (!isZipMagicBytes(bytes)) {
    throw new ZipDecryptError('INVALID_ZIP', 'File is not a valid ZIP archive.');
  }

  let reader: ZipReader<Uint8Array> | null = null;
  try {
    reader = new ZipReader(new Uint8ArrayReader(bytes));
    const entries = await reader.getEntries();
    const fileEntries = entries.filter((e) => !e.directory && !isIgnorableZipEntry(e.filename));
    const statementEntries = fileEntries.filter((e) => STATEMENT_EXT_RE.test(e.filename));

    return {
      isEncrypted: statementEntries.some((e) => e.encrypted) || fileEntries.some((e) => e.encrypted),
      totalEntries: fileEntries.length,
      statementEntryNames: statementEntries.map((e) => getBasename(e.filename)),
    };
  } catch (err) {
    if (err instanceof ZipDecryptError) throw err;
    throw new ZipDecryptError(
      'INVALID_ZIP',
      err instanceof Error ? err.message : 'Unable to read ZIP archive.'
    );
  } finally {
    if (reader) {
      await reader.close().catch(() => {});
    }
  }
}

/**
 * Decrypts (if password-protected) and extracts all .xlsx / .csv / .txt statement files
 * from a .zip buffer 100% locally in RAM.
 */
export async function extractStatementsFromZip(
  bytes: Uint8Array,
  password?: string
): Promise<ExtractedStatementEntry[]> {
  ensureZipConfigured();
  if (!isZipMagicBytes(bytes)) {
    throw new ZipDecryptError('INVALID_ZIP', 'File is not a valid ZIP archive.');
  }

  let reader: ZipReader<Uint8Array> | null = null;
  try {
    reader = new ZipReader(new Uint8ArrayReader(bytes));
    const entries = await reader.getEntries();
    const statementEntries = entries.filter(
      (e) => !e.directory && !isIgnorableZipEntry(e.filename) && STATEMENT_EXT_RE.test(e.filename)
    );

    if (statementEntries.length === 0) {
      throw new ZipDecryptError(
        'NO_STATEMENTS',
        'No .xlsx, .csv, or .txt statement files were found inside this ZIP archive.'
      );
    }

    const needsPassword = statementEntries.some((e) => e.encrypted);
    const trimmedPassword = password ?? '';
    if (needsPassword && trimmedPassword.length === 0) {
      throw new ZipDecryptError(
        'PASSWORD_REQUIRED',
        'This ZIP archive is password-protected. Please enter the decryption password.'
      );
    }

    const extracted: ExtractedStatementEntry[] = [];
    for (const entry of statementEntries) {
      if (entry.directory || !('getData' in entry) || typeof entry.getData !== 'function') {
        continue;
      }
      try {
        const content = await entry.getData(
          new Uint8ArrayWriter(),
          entry.encrypted ? { password: trimmedPassword } : undefined
        );
        extracted.push({
          fileName: getBasename(entry.filename),
          entryPath: entry.filename,
          content,
          encrypted: entry.encrypted,
        });
      } catch (err) {
        if (entry.encrypted && isWrongPasswordError(err)) {
          throw new ZipDecryptError(
            'WRONG_PASSWORD',
            'Incorrect ZIP password. Please double-check the 6-digit password and try again.'
          );
        }
        throw err;
      }
    }

    return extracted;
  } catch (err) {
    if (err instanceof ZipDecryptError) throw err;
    if (isWrongPasswordError(err)) {
      throw new ZipDecryptError(
        password ? 'WRONG_PASSWORD' : 'PASSWORD_REQUIRED',
        password
          ? 'Incorrect ZIP password. Please double-check the 6-digit password and try again.'
          : 'This ZIP archive is password-protected.'
      );
    }
    throw new ZipDecryptError(
      'INVALID_ZIP',
      err instanceof Error ? err.message : 'Unable to extract ZIP archive.'
    );
  } finally {
    if (reader) {
      await reader.close().catch(() => {});
    }
  }
}
