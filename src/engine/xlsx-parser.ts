/**
 * Pure-JS, zero-dependency .xlsx (OOXML ZIP + XML) parser designed for WeChat Pay,
 * Alipay, and bank Excel statements. Runs 100% identically & synchronously in both
 * Browser RAM and Node CLI/Vitest (no Node-only imports, no external packages).
 */

export interface XlsxParseOutput {
  matrix: string[][];
  sheetName: string;
  warnings: string[];
}

// RFC-1951 Section 3.2.5 fixed tables
const LEN_BASE = new Uint16Array([
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258,
]);
const LEN_EXTRA = new Uint8Array([
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
]);
const DIST_BASE = new Uint16Array([
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145,
  8193, 12289, 16385, 24577,
]);
const DIST_EXTRA = new Uint8Array([
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
]);
const CL_ORDER = new Uint8Array([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);

interface HuffmanTable {
  table: Uint32Array;
  maxBits: number;
}

function reverseBits(val: number, len: number): number {
  let res = 0;
  for (let i = 0; i < len; i++) {
    res = (res << 1) | ((val >>> i) & 1);
  }
  return res;
}

function buildHuffmanTable(lengths: Uint8Array): HuffmanTable {
  let maxBits = 0;
  const blCount = new Uint16Array(16);
  for (let i = 0; i < lengths.length; i++) {
    const l = lengths[i];
    if (l > 15) throw new Error(`Invalid Huffman code length: ${l}`);
    if (l > 0) {
      blCount[l]++;
      if (l > maxBits) maxBits = l;
    }
  }
  if (maxBits === 0) {
    return { table: new Uint32Array(1), maxBits: 1 };
  }

  const nextCode = new Uint16Array(16);
  let code = 0;
  for (let bits = 1; bits <= maxBits; bits++) {
    code = (code + blCount[bits - 1]) << 1;
    nextCode[bits] = code;
  }

  const size = 1 << maxBits;
  const table = new Uint32Array(size);
  for (let sym = 0; sym < lengths.length; sym++) {
    const len = lengths[sym];
    if (len === 0) continue;
    const c = nextCode[len]++;
    const rev = reverseBits(c, len);
    const step = 1 << len;
    const entry = (sym << 5) | len;
    for (let idx = rev; idx < size; idx += step) {
      table[idx] = entry;
    }
  }

  return { table, maxBits };
}

let FIXED_LIT_TABLE: HuffmanTable | null = null;
let FIXED_DIST_TABLE: HuffmanTable | null = null;

function getFixedTables(): { lit: HuffmanTable; dist: HuffmanTable } {
  if (!FIXED_LIT_TABLE || !FIXED_DIST_TABLE) {
    const litLen = new Uint8Array(288);
    litLen.fill(8, 0, 144);
    litLen.fill(9, 144, 256);
    litLen.fill(7, 256, 280);
    litLen.fill(8, 280, 288);
    const distLen = new Uint8Array(32);
    distLen.fill(5);
    FIXED_LIT_TABLE = buildHuffmanTable(litLen);
    FIXED_DIST_TABLE = buildHuffmanTable(distLen);
  }
  return { lit: FIXED_LIT_TABLE, dist: FIXED_DIST_TABLE };
}

/**
 * Pure-JS RFC-1951 raw DEFLATE decompressor.
 * Supports block types 0 (stored), 1 (fixed Huffman), and 2 (dynamic Huffman).
 */
export function inflateRaw(src: Uint8Array): Uint8Array {
  let bitPos = 0;
  const totalBits = src.length * 8;

  const readBits = (n: number): number => {
    if (n === 0) return 0;
    if (bitPos + n > totalBits) {
      throw new Error('Unexpected end of DEFLATE stream');
    }
    const byteIdx = bitPos >>> 3;
    const shift = bitPos & 7;
    const b0 = src[byteIdx] ?? 0;
    const b1 = src[byteIdx + 1] ?? 0;
    const b2 = src[byteIdx + 2] ?? 0;
    const val = ((b0 | (b1 << 8) | (b2 << 16)) >>> shift) & ((1 << n) - 1);
    bitPos += n;
    return val;
  };

  const decodeSym = (h: HuffmanTable): number => {
    const byteIdx = bitPos >>> 3;
    const shift = bitPos & 7;
    const b0 = src[byteIdx] ?? 0;
    const b1 = src[byteIdx + 1] ?? 0;
    const b2 = src[byteIdx + 2] ?? 0;
    const peek = ((b0 | (b1 << 8) | (b2 << 16)) >>> shift) & ((1 << h.maxBits) - 1);
    const entry = h.table[peek];
    const len = entry & 31;
    if (len === 0 || bitPos + len > totalBits) {
      throw new Error('Invalid Huffman symbol in DEFLATE stream');
    }
    bitPos += len;
    return entry >>> 5;
  };

  let out = new Uint8Array(Math.max(256, src.length * 3));
  let outPos = 0;

  const ensureCapacity = (extra: number) => {
    if (outPos + extra <= out.length) return;
    let nextLen = out.length * 2;
    while (nextLen < outPos + extra) nextLen *= 2;
    const grown = new Uint8Array(nextLen);
    grown.set(out.subarray(0, outPos));
    out = grown;
  };

  let isFinal = 0;
  while (!isFinal) {
    isFinal = readBits(1);
    const btype = readBits(2);

    if (btype === 0) {
      // Stored uncompressed block
      if ((bitPos & 7) !== 0) {
        bitPos = (bitPos + 7) & ~7;
      }
      const p = bitPos >>> 3;
      if (p + 4 > src.length) throw new Error('Truncated stored DEFLATE block');
      const len = src[p] | (src[p + 1] << 8);
      const nlen = src[p + 2] | (src[p + 3] << 8);
      if ((len ^ 0xffff) !== nlen) throw new Error('Corrupt stored DEFLATE block length');
      if (p + 4 + len > src.length) throw new Error('Truncated stored DEFLATE payload');
      ensureCapacity(len);
      out.set(src.subarray(p + 4, p + 4 + len), outPos);
      outPos += len;
      bitPos = (p + 4 + len) * 8;
      continue;
    }

    let litTable: HuffmanTable;
    let distTable: HuffmanTable;

    if (btype === 1) {
      const fixed = getFixedTables();
      litTable = fixed.lit;
      distTable = fixed.dist;
    } else if (btype === 2) {
      const hlit = readBits(5) + 257;
      const hdist = readBits(5) + 1;
      const hclen = readBits(4) + 4;

      const clLens = new Uint8Array(19);
      for (let i = 0; i < hclen; i++) {
        clLens[CL_ORDER[i]] = readBits(3);
      }
      const clTable = buildHuffmanTable(clLens);

      const allLens = new Uint8Array(hlit + hdist);
      let idx = 0;
      while (idx < allLens.length) {
        const sym = decodeSym(clTable);
        if (sym < 16) {
          allLens[idx++] = sym;
        } else if (sym === 16) {
          if (idx === 0) throw new Error('Invalid DEFLATE repeat code at start');
          const repeat = readBits(2) + 3;
          const prev = allLens[idx - 1];
          for (let k = 0; k < repeat && idx < allLens.length; k++) allLens[idx++] = prev;
        } else if (sym === 17) {
          const repeat = readBits(3) + 3;
          for (let k = 0; k < repeat && idx < allLens.length; k++) allLens[idx++] = 0;
        } else if (sym === 18) {
          const repeat = readBits(7) + 11;
          for (let k = 0; k < repeat && idx < allLens.length; k++) allLens[idx++] = 0;
        } else {
          throw new Error(`Invalid code-length symbol: ${sym}`);
        }
      }

      litTable = buildHuffmanTable(allLens.subarray(0, hlit));
      distTable = buildHuffmanTable(allLens.subarray(hlit));
    } else {
      throw new Error(`Invalid DEFLATE block type: ${btype}`);
    }

    while (true) {
      const sym = decodeSym(litTable);
      if (sym < 256) {
        ensureCapacity(1);
        out[outPos++] = sym;
      } else if (sym === 256) {
        break;
      } else {
        const lenIdx = sym - 257;
        if (lenIdx < 0 || lenIdx >= LEN_BASE.length) {
          throw new Error(`Invalid DEFLATE length symbol: ${sym}`);
        }
        const length = LEN_BASE[lenIdx] + readBits(LEN_EXTRA[lenIdx]);
        const distSym = decodeSym(distTable);
        if (distSym >= DIST_BASE.length) {
          throw new Error(`Invalid DEFLATE distance symbol: ${distSym}`);
        }
        const distance = DIST_BASE[distSym] + readBits(DIST_EXTRA[distSym]);
        if (distance > outPos) {
          throw new Error('DEFLATE distance exceeds output buffer');
        }
        ensureCapacity(length);
        // Byte-by-byte copy handles overlapping LZ77 runs accurately
        for (let k = 0; k < length; k++) {
          out[outPos] = out[outPos - distance];
          outPos++;
        }
      }
    }
  }

  return out.subarray(0, outPos);
}

/**
 * Checks whether a buffer starts with a ZIP local header or EOCD signature (PK..).
 */
export function isXlsxBytes(input: Uint8Array | string): boolean {
  if (typeof input === 'string') return false;
  if (input.length < 4) return false;
  return (
    input[0] === 0x50 &&
    input[1] === 0x4b &&
    ((input[2] === 0x03 && input[3] === 0x04) || (input[2] === 0x05 && input[3] === 0x06))
  );
}

function readU16(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readU32(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0
  );
}

const utf8Decoder = new TextDecoder('utf-8');

/**
 * Minimal pure-JS ZIP archive reader supporting Central Directory + Local File Headers
 * (including data-descriptor entries where local compressedSize is 0) and STORE / DEFLATE.
 */
export function readZipEntries(bytes: Uint8Array): Map<string, Uint8Array> {
  const entries = new Map<string, Uint8Array>();

  // Locate End of Central Directory (0x06054b50) scanning backwards
  const minEocd = Math.max(0, bytes.length - 65557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= minEocd; i--) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset >= 0) {
    const cdCount = readU16(bytes, eocdOffset + 10);
    const cdSize = readU32(bytes, eocdOffset + 12);
    const cdOffset = readU32(bytes, eocdOffset + 16);

    let pos = cdOffset;
    const cdEnd = Math.min(bytes.length, cdOffset + cdSize);

    for (let i = 0; i < cdCount && pos + 46 <= cdEnd; i++) {
      if (readU32(bytes, pos) !== 0x02014b50) break;
      const compressionMethod = readU16(bytes, pos + 10);
      const compressedSize = readU32(bytes, pos + 20);
      const nameLen = readU16(bytes, pos + 28);
      const extraLen = readU16(bytes, pos + 30);
      const commentLen = readU16(bytes, pos + 32);
      const localHeaderOffset = readU32(bytes, pos + 42);

      const rawName = utf8Decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen)).replace(/^\/+/, '');
      pos += 46 + nameLen + extraLen + commentLen;

      if (rawName.endsWith('/')) continue;
      if (localHeaderOffset + 30 > bytes.length || readU32(bytes, localHeaderOffset) !== 0x04034b50) {
        continue;
      }

      const lfhNameLen = readU16(bytes, localHeaderOffset + 26);
      const lfhExtraLen = readU16(bytes, localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
      const dataEnd = dataStart + compressedSize;
      if (dataEnd > bytes.length) continue;

      const slice = bytes.subarray(dataStart, dataEnd);
      if (compressionMethod === 0) {
        entries.set(rawName, slice);
      } else if (compressionMethod === 8) {
        entries.set(rawName, inflateRaw(slice));
      }
    }

    if (entries.size > 0) return entries;
  }

  // Fallback: sequential Local File Header walk
  let offset = 0;
  while (offset + 30 <= bytes.length && readU32(bytes, offset) === 0x04034b50) {
    const compressionMethod = readU16(bytes, offset + 8);
    const compressedSize = readU32(bytes, offset + 18);
    const nameLen = readU16(bytes, offset + 26);
    const extraLen = readU16(bytes, offset + 28);
    const name = utf8Decoder.decode(bytes.subarray(offset + 30, offset + 30 + nameLen)).replace(/^\/+/, '');
    const dataStart = offset + 30 + nameLen + extraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) break;

    if (!name.endsWith('/')) {
      const slice = bytes.subarray(dataStart, dataEnd);
      if (compressionMethod === 0) entries.set(name, slice);
      else if (compressionMethod === 8) entries.set(name, inflateRaw(slice));
    }
    offset = dataEnd;
  }

  return entries;
}

/**
 * Converts an Excel serial date number (1900 date system, accounting for the
 * historic 1900-02-29 bug) into an ISO date or datetime string.
 */
export function excelSerialToIso(serial: number): string {
  if (!Number.isFinite(serial) || serial <= 0) return '';
  // Excel 1900 leap-year bug: serial >= 60 is shifted +1 day from 1899-12-31 -> base 1899-12-30
  const adjustedSerial = serial >= 60 ? serial : serial + 1;
  const totalSeconds = Math.round(adjustedSerial * 86_400);
  const ms = Date.UTC(1899, 11, 30) + totalSeconds * 1000;
  const d = new Date(ms);

  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const hh = d.getUTCHours();
  const mm = d.getUTCMinutes();
  const ss = d.getUTCSeconds();

  if (hh === 0 && mm === 0 && ss === 0) {
    return `${y}-${m}-${day}`;
  }
  return `${y}-${m}-${day} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function unescapeXml(raw: string): string {
  if (!raw.includes('&')) return raw;
  return raw.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_match, ent: string) => {
    switch (ent) {
      case 'amp':
        return '&';
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
      default:
        if (ent.startsWith('#x') || ent.startsWith('#X')) {
          const cp = Number.parseInt(ent.slice(2), 16);
          return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
        }
        if (ent.startsWith('#')) {
          const cp = Number.parseInt(ent.slice(1), 10);
          return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
        }
        return '';
    }
  });
}

function cleanXlsxCell(raw: string): string {
  return raw.replace(/^\uFEFF/, '').replace(/[\t\u00A0]+/g, ' ').trim();
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const siRe = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g;
  const tRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRe.exec(xml)) !== null) {
    const inner = siMatch[1];
    let text = '';
    tRe.lastIndex = 0;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRe.exec(inner)) !== null) {
      text += unescapeXml(tMatch[1]);
    }
    strings.push(cleanXlsxCell(text));
  }
  return strings;
}

function isDateFormatCode(formatCode: string): boolean {
  // Strip quoted literal strings and [Color]/[Locale] brackets
  const cleaned = formatCode
    .replace(/"[^"]*"/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\\./g, '')
    .toLowerCase();
  // Must contain date/time tokens (y, d, h) and not be a plain currency/number format
  return /(?:yy|dd|mm\/dd|yyyy|hh:mm|mm-dd|m\/d)/.test(cleaned);
}

function parseDateStyleIndices(stylesXml: string): Set<number> {
  const dateStyles = new Set<number>();
  const customDateFmtIds = new Set<number>();

  // Built-in Excel date/time numFmtIds (ECMA-376)
  const builtinDateIds = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);

  const numFmtRe = /<numFmt\b([^>]*)\/?>/g;
  let nfMatch: RegExpExecArray | null;
  while ((nfMatch = numFmtRe.exec(stylesXml)) !== null) {
    const attrs = nfMatch[1];
    const idM = attrs.match(/\bnumFmtId="(\d+)"/);
    const codeM = attrs.match(/\bformatCode="([^"]*)"/);
    if (idM && codeM && isDateFormatCode(unescapeXml(codeM[1]))) {
      customDateFmtIds.add(Number(idM[1]));
    }
  }

  const xfsSection = stylesXml.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/);
  if (!xfsSection) return dateStyles;

  const xfRe = /<xf\b([^>]*)(?:\/>|>[\s\S]*?<\/xf>)/g;
  let xfMatch: RegExpExecArray | null;
  let idx = 0;
  while ((xfMatch = xfRe.exec(xfsSection[1])) !== null) {
    const idM = xfMatch[1].match(/\bnumFmtId="(\d+)"/);
    if (idM) {
      const fmtId = Number(idM[1]);
      if (builtinDateIds.has(fmtId) || customDateFmtIds.has(fmtId)) {
        dateStyles.add(idx);
      }
    }
    idx++;
  }

  return dateStyles;
}

function resolveFirstWorksheetPath(entries: Map<string, Uint8Array>): { path: string; name: string } {
  let sheetName = 'Sheet1';
  const wbBytes = entries.get('xl/workbook.xml');
  const relsBytes = entries.get('xl/_rels/workbook.xml.rels');

  if (wbBytes) {
    const wbXml = utf8Decoder.decode(wbBytes);
    const firstSheet = wbXml.match(/<sheet\b([^>]*)\/?>/);
    if (firstSheet) {
      const attrs = firstSheet[1];
      const nameM = attrs.match(/\bname="([^"]*)"/);
      if (nameM) sheetName = unescapeXml(nameM[1]);
      const ridM = attrs.match(/\br:id="([^"]*)"/);
      if (ridM && relsBytes) {
        const relsXml = utf8Decoder.decode(relsBytes);
        const relRe = /<Relationship\b([^>]*)\/?>/g;
        let relM: RegExpExecArray | null;
        while ((relM = relRe.exec(relsXml)) !== null) {
          const rAttrs = relM[1];
          const idAttr = rAttrs.match(/\bId="([^"]*)"/)?.[1];
          const targetAttr = rAttrs.match(/\bTarget="([^"]*)"/)?.[1];
          if (idAttr === ridM[1] && targetAttr) {
            const normalized = targetAttr.startsWith('/')
              ? targetAttr.replace(/^\/+/, '')
              : targetAttr.startsWith('xl/')
                ? targetAttr
                : `xl/${targetAttr.replace(/^\.\//, '')}`;
            if (entries.has(normalized)) {
              return { path: normalized, name: sheetName };
            }
          }
        }
      }
    }
  }

  if (entries.has('xl/worksheets/sheet1.xml')) {
    return { path: 'xl/worksheets/sheet1.xml', name: sheetName };
  }

  for (const key of entries.keys()) {
    if (/^xl\/worksheets\/sheet\d+\.xml$/i.test(key)) {
      return { path: key, name: sheetName };
    }
  }

  return { path: '', name: sheetName };
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Za-z]/g, '').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

/**
 * Parses an OOXML `.xlsx` file buffer into a 2D string matrix compatible with
 * SubHunter's statement parsers (WeChat Pay, Alipay, global banks, and custom mapper).
 */
export function parseXlsxMatrix(bytes: Uint8Array): XlsxParseOutput {
  const warnings: string[] = [];

  if (!isXlsxBytes(bytes)) {
    return { matrix: [], sheetName: '', warnings: ['Not a valid .xlsx ZIP archive.'] };
  }

  let entries: Map<string, Uint8Array>;
  try {
    entries = readZipEntries(bytes);
  } catch (err) {
    return {
      matrix: [],
      sheetName: '',
      warnings: [`Failed to unpack .xlsx archive: ${err instanceof Error ? err.message : String(err)}`],
    };
  }

  const sheetTarget = resolveFirstWorksheetPath(entries);
  if (!sheetTarget.path) {
    return { matrix: [], sheetName: sheetTarget.name, warnings: ['No worksheet found inside .xlsx archive.'] };
  }

  const sharedStringsBytes = entries.get('xl/sharedStrings.xml');
  const sharedStrings = sharedStringsBytes ? parseSharedStrings(utf8Decoder.decode(sharedStringsBytes)) : [];

  const stylesBytes = entries.get('xl/styles.xml');
  const dateStyleIndices = stylesBytes ? parseDateStyleIndices(utf8Decoder.decode(stylesBytes)) : new Set<number>();

  const sheetXml = utf8Decoder.decode(entries.get(sheetTarget.path)!);
  const matrix: string[][] = [];
  const rawNumericDateCandidates: Array<{ rowIdx: number; colIdx: number; serial: number }> = [];

  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  const cellRe = /<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g;

  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRe.exec(sheetXml)) !== null) {
    const rowBody = rowMatch[1];
    const rowCells: string[] = [];
    let nextCol = 0;

    cellRe.lastIndex = 0;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRe.exec(rowBody)) !== null) {
      const attrs = cellMatch[1];
      const inner = cellMatch[2] ?? '';

      const refM = attrs.match(/\br="([^"]*)"/);
      const colIdx = refM ? colRefToIndex(refM[1]) : nextCol;
      nextCol = colIdx + 1;

      while (rowCells.length < colIdx) rowCells.push('');

      const typeM = attrs.match(/\bt="([^"]*)"/);
      const cellType = typeM ? typeM[1] : '';
      const styleM = attrs.match(/\bs="(\d+)"/);
      const styleIdx = styleM ? Number(styleM[1]) : -1;

      let value = '';
      if (cellType === 's') {
        const vM = inner.match(/<v[^>]*>([\s\S]*?)<\/v>/);
        const ssIdx = vM ? Number(vM[1].trim()) : -1;
        value = ssIdx >= 0 && ssIdx < sharedStrings.length ? sharedStrings[ssIdx] : '';
      } else if (cellType === 'inlineStr') {
        const tRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
        let tM: RegExpExecArray | null;
        let parts = '';
        while ((tM = tRe.exec(inner)) !== null) {
          parts += unescapeXml(tM[1]);
        }
        value = cleanXlsxCell(parts);
      } else if (cellType === 'str' || cellType === 'e') {
        // Cached formula string result or error
        const vM = inner.match(/<v[^>]*>([\s\S]*?)<\/v>/);
        value = vM ? cleanXlsxCell(unescapeXml(vM[1])) : '';
      } else if (cellType === 'b') {
        const vM = inner.match(/<v[^>]*>([\s\S]*?)<\/v>/);
        value = vM && vM[1].trim() === '1' ? 'TRUE' : 'FALSE';
      } else {
        // Numeric value or cached numeric formula value (<f>...</f><v>123.45</v>)
        const vM = inner.match(/<v[^>]*>([\s\S]*?)<\/v>/);
        const rawNumStr = vM ? vM[1].trim() : '';
        if (rawNumStr) {
          const num = Number(rawNumStr);
          if (Number.isFinite(num) && styleIdx >= 0 && dateStyleIndices.has(styleIdx) && num > 25000 && num < 80000) {
            value = excelSerialToIso(num);
          } else {
            value = cleanXlsxCell(rawNumStr);
            if (Number.isFinite(num) && num >= 36526 && num <= 73050) {
              rawNumericDateCandidates.push({ rowIdx: matrix.length, colIdx, serial: num });
            }
          }
        }
      }

      rowCells[colIdx] = value;
    }

    if (rowCells.some((c) => c.length > 0)) {
      matrix.push(rowCells);
    }
  }

  // Fallback date conversion: if styles.xml was omitted or non-standard, convert Excel serial numbers
  // sitting directly under a detected Date / 交易时间 column!
  if (rawNumericDateCandidates.length > 0 && matrix.length > 1) {
    const dateColIndices = new Set<number>();
    const scanLimit = Math.min(matrix.length, 45);
    for (let r = 0; r < scanLimit; r++) {
      for (let c = 0; c < matrix[r].length; c++) {
        const cell = matrix[r][c];
        if (/^(?:交易时间|付款时间|交易创建时间|transaction\s*date|date|completed\s*date|started\s*date|日期)$/i.test(cell)) {
          dateColIndices.add(c);
        }
      }
    }
    for (const cand of rawNumericDateCandidates) {
      if (dateColIndices.has(cand.colIdx)) {
        matrix[cand.rowIdx][cand.colIdx] = excelSerialToIso(cand.serial);
      }
    }
  }

  return { matrix, sheetName: sheetTarget.name, warnings };
}
