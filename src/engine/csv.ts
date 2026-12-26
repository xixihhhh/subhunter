/**
 * RFC-4180 compliant CSV parser tailored for financial statements.
 * Handles quoted fields, escaped quotes, embedded newlines, CRLF/LF, and trailing tabs/spaces
 * common in Alipay and WeChat Pay exports.
 */
export function parseCsvMatrix(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const len = text.length;
  for (let i = 0; i < len; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < len && text[i + 1] === '"') {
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

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cleanCell(field));
      field = '';
    } else if (ch === '\r') {
      if (i + 1 < len && text[i + 1] === '\n') {
        i++;
      }
      row.push(cleanCell(field));
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(cleanCell(field));
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(cleanCell(field));
    rows.push(row);
  }

  return rows;
}

function cleanCell(raw: string): string {
  // Alipay / WeChat Pay often pad IDs/dates with trailing \t or NBSP
  return raw.replace(/^\uFEFF/, '').replace(/[\t\u00A0]+/g, ' ').trim();
}
