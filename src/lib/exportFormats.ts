export interface ExportTransactionRow {
  date: string;
  account: string;
  category: string;
  subcategory: string;
  note: string;
  memo?: string;
  amountCents: number;
  baseAmountCents?: number;
  baseCurrency?: string;
  type: 'income' | 'expense' | 'transfer';
  currency: string;
  tags: string;
}

const CSV_HEADERS = [
  'Date',
  'Account',
  'Category',
  'Subcategory',
  'Note',
  'Amount',
  'Type',
  'Currency',
  'Tags',
  'Description',
] as const;

function centsToPlainDecimal(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}${whole}.${frac}`;
}

function csvEscape(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** Generate RFC-4180 CSV for transactions by date range. */
export function generateTransactionsCsv(rows: ExportTransactionRow[]): string {
  const lines: string[] = [CSV_HEADERS.join(',')];
  for (const row of rows) {
    lines.push(
      [
        csvEscape(row.date),
        csvEscape(row.account),
        csvEscape(row.category),
        csvEscape(row.subcategory),
        csvEscape(row.note),
        centsToPlainDecimal(row.amountCents),
        csvEscape(row.type),
        csvEscape(row.currency),
        csvEscape(row.tags),
        csvEscape(row.memo ?? ''),
      ].join(','),
    );
  }
  return `${lines.join('\r\n')}\r\n`;
}

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetters(colIndex: number): string {
  let n = colIndex + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function encodeUtf8(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const out: number[] = [];
  for (let i = 0; i < str.length; i += 1) {
    const c = str.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (codePointHigh(c) >> 6), 0x80 | (c & 0x3f));
    else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
  }
  return new Uint8Array(out);
}

function codePointHigh(c: number): number {
  return c;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildStoredZip(entries: { name: string; data: Uint8Array }[]): Uint8Array {
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encodeUtf8(entry.name);
    const crc = crc32(entry.data);
    const size = entry.data.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localChunks.push(localHeader, entry.data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralChunks.push(centralHeader);
    offset += localHeader.length + size;
  }

  const centralSize = centralChunks.reduce((s, c) => s + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLength = offset + centralSize + eocd.length;
  const result = new Uint8Array(totalLength);
  let pos = 0;
  for (const chunk of [...localChunks, ...centralChunks, eocd]) {
    result.set(chunk, pos);
    pos += chunk.length;
  }
  return result;
}

function formatXlsxTypeLabel(type: ExportTransactionRow['type']): string {
  if (type === 'income') return 'Income';
  if (type === 'transfer') return 'Transfer-Out';
  return 'Expense';
}

function buildWorksheetXml(rows: ExportTransactionRow[]): string {
  const baseCurrencyHeader = rows[0]?.baseCurrency ?? 'INR';
  const xlsxHeaders = [
    'Date',
    'Account',
    'Category',
    'Subcategory',
    'Note',
    baseCurrencyHeader,
    'Income/Expense',
    'Tag',
    'Description',
    'Amount',
    'Currency',
    'Account',
  ];

  const xmlRows: string[] = [];

  const headerCells = xlsxHeaders
    .map(
      (h, idx) =>
        `<c r="${colLetters(idx)}1" t="inlineStr"><is><t>${xmlEscape(h)}</t></is></c>`,
    )
    .join('');
  xmlRows.push(`<row r="1">${headerCells}</row>`);

  rows.forEach((row, rIdx) => {
    const excelRowNum = rIdx + 2;
    const accountAmount = centsToPlainDecimal(row.amountCents);
    const baseAmount = centsToPlainDecimal(row.baseAmountCents ?? row.amountCents);
    const values: { kind: 'str' | 'num'; val: string }[] = [
      { kind: 'str', val: row.date },
      { kind: 'str', val: row.account },
      { kind: 'str', val: row.category },
      { kind: 'str', val: row.subcategory },
      { kind: 'str', val: row.note },
      { kind: 'num', val: baseAmount },
      { kind: 'str', val: formatXlsxTypeLabel(row.type) },
      { kind: 'str', val: row.tags },
      { kind: 'str', val: row.memo ?? '' },
      { kind: 'num', val: accountAmount },
      { kind: 'str', val: row.currency },
      { kind: 'num', val: accountAmount },
    ];
    const cells = values
      .map((cell, cIdx) => {
        const ref = `${colLetters(cIdx)}${excelRowNum}`;
        if (cell.kind === 'num') {
          return `<c r="${ref}" t="n"><v>${cell.val}</v></c>`;
        }
        return `<c r="${ref}" t="inlineStr"><is><t>${xmlEscape(cell.val)}</t></is></c>`;
      })
      .join('');
    xmlRows.push(`<row r="${excelRowNum}">${cells}</row>`);
  });

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetData>${xmlRows.join('')}</sheetData>` +
    '</worksheet>'
  );
}

/**
 * Generate a Realbyte Money Manager-compatible OOXML `.xlsx` spreadsheet archive
 * (PKZIP STORE) containing the exported transactions worksheet.
 */
export function generateTransactionsXlsx(rows: ExportTransactionRow[]): Uint8Array {
  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '</Types>';

  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const workbook =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheets><sheet name="Money Manager" sheetId="1" r:id="rId1"/></sheets>' +
    '</workbook>';

  const workbookRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    '</Relationships>';

  return buildStoredZip([
    { name: '[Content_Types].xml', data: encodeUtf8(contentTypes) },
    { name: '_rels/.rels', data: encodeUtf8(rootRels) },
    { name: 'xl/workbook.xml', data: encodeUtf8(workbook) },
    { name: 'xl/_rels/workbook.xml.rels', data: encodeUtf8(workbookRels) },
    { name: 'xl/worksheets/sheet1.xml', data: encodeUtf8(buildWorksheetXml(rows)) },
  ]);
}
