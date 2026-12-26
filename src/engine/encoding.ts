export interface DecodedText {
  text: string;
  encoding: 'utf-8' | 'utf-8-bom' | 'utf-16le' | 'utf-16be' | 'gb18030';
}

/**
 * Decodes raw CSV bytes from WeChat Pay, Alipay (often GB18030/GBK), or global banks (UTF-8 / BOM / UTF-16).
 * Uses standard Web & Node `TextDecoder('gb18030')` with zero external libraries.
 */
export function decodeStatementBytes(input: Uint8Array | ArrayBuffer | string): DecodedText {
  if (typeof input === 'string') {
    const cleaned = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
    return {
      text: cleaned,
      encoding: input.charCodeAt(0) === 0xfeff ? 'utf-8-bom' : 'utf-8',
    };
  }

  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length === 0) {
    return { text: '', encoding: 'utf-8' };
  }

  // UTF-8 BOM: EF BB BF
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    const text = new TextDecoder('utf-8').decode(bytes.subarray(3));
    return { text, encoding: 'utf-8-bom' };
  }

  // UTF-16LE BOM: FF FE
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    const text = new TextDecoder('utf-16le').decode(bytes.subarray(2));
    return { text, encoding: 'utf-16le' };
  }

  // UTF-16BE BOM: FE FF
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    const text = new TextDecoder('utf-16be').decode(bytes.subarray(2));
    return { text, encoding: 'utf-16be' };
  }

  // Try strict UTF-8 first — if any invalid UTF-8 byte sequence exists (classic GBK/GB18030 Alipay export), fallback to GB18030.
  try {
    const strictUtf8 = new TextDecoder('utf-8', { fatal: true });
    const decoded = strictUtf8.decode(bytes);
    return { text: decoded, encoding: 'utf-8' };
  } catch {
    const gbDecoder = new TextDecoder('gb18030');
    const decoded = gbDecoder.decode(bytes);
    return { text: decoded, encoding: 'gb18030' };
  }
}
