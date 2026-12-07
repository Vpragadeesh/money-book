/**
 * Pure TypeScript ZIP reader + RFC-1951 DEFLATE decompressor + OOXML `.xlsx`
 * worksheet parser. Runs across Hermes/React Native, Web, and Node without
 * native zlib or third-party dependencies.
 */

export interface ParsedXlsxRow {
  [columnLetters: string]: string;
}

export interface ParsedXlsxWorkbook {
  sheetName: string;
  headers: string[];
  rows: ParsedXlsxRow[];
}

// --- RFC-1951 DEFLATE (inflateRaw) ---

const LENGTH_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131,
  163, 195, 227, 258,
];
const LENGTH_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
];
const DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537,
  2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
const DIST_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13,
  13,
];
const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

interface HuffmanTable {
  counts: Int32Array;
  symbols: Int32Array;
  maxBits: number;
}

function buildHuffmanTable(lengths: number[]): HuffmanTable {
  const maxBits = Math.max(1, ...lengths);
  const counts = new Int32Array(maxBits + 1);
  for (const len of lengths) {
    if (len > 0) counts[len] += 1;
  }

  const offsets = new Int32Array(maxBits + 1);
  let total = 0;
  for (let bits = 1; bits <= maxBits; bits += 1) {
    offsets[bits] = total;
    total += counts[bits];
  }

  const symbols = new Int32Array(total);
  for (let sym = 0; sym < lengths.length; sym += 1) {
    const len = lengths[sym];
    if (len > 0) {
      symbols[offsets[len]] = sym;
      offsets[len] += 1;
    }
  }
  return { counts, symbols, maxBits };
}

const FIXED_LIT_TABLE = (() => {
  const lens = new Array<number>(288);
  for (let i = 0; i <= 143; i += 1) lens[i] = 8;
  for (let i = 144; i <= 255; i += 1) lens[i] = 9;
  for (let i = 256; i <= 279; i += 1) lens[i] = 7;
  for (let i = 280; i <= 287; i += 1) lens[i] = 8;
  return buildHuffmanTable(lens);
})();

const FIXED_DIST_TABLE = (() => {
  const lens = new Array<number>(32).fill(5);
  return buildHuffmanTable(lens);
})();

export function inflateRaw(src: Uint8Array): Uint8Array {
  let bytePos = 0;
  let bitBuf = 0;
  let bitCount = 0;

  const ensureBits = (n: number) => {
    while (bitCount < n) {
      if (bytePos >= src.length) {
        throw new Error('Unexpected end of DEFLATE stream');
      }
      bitBuf |= src[bytePos] << bitCount;
      bytePos += 1;
      bitCount += 8;
    }
  };

  const readBits = (n: number): number => {
    if (n === 0) return 0;
    ensureBits(n);
    const val = bitBuf & ((1 << n) - 1);
    bitBuf >>>= n;
    bitCount -= n;
    return val;
  };

  const decodeSymbol = (table: HuffmanTable): number => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len <= table.maxBits; len += 1) {
      code |= readBits(1);
      const count = table.counts[len];
      if (code - count < first) {
        return table.symbols[index + (code - first)];
      }
      index += count;
      first = (first + count) << 1;
      code <<= 1;
    }
    throw new Error('Invalid Huffman code in DEFLATE stream');
  };

  const out: number[] = [];
  let isFinal = 0;

  while (!isFinal) {
    isFinal = readBits(1);
    const blockType = readBits(2);

    if (blockType === 0) {
      // Stored (uncompressed) block
      bitBuf = 0;
      bitCount = 0;
      if (bytePos + 4 > src.length) throw new Error('Corrupt stored DEFLATE block');
      const len = src[bytePos] | (src[bytePos + 1] << 8);
      const nlen = src[bytePos + 2] | (src[bytePos + 3] << 8);
      bytePos += 4;
      if ((len ^ 0xffff) !== nlen) throw new Error('Stored block length mismatch');
      if (bytePos + len > src.length) throw new Error('Truncated stored block');
      for (let i = 0; i < len; i += 1) {
        out.push(src[bytePos + i]);
      }
      bytePos += len;
    } else if (blockType === 1 || blockType === 2) {
      let litTable: HuffmanTable;
      let distTable: HuffmanTable;

      if (blockType === 1) {
        litTable = FIXED_LIT_TABLE;
        distTable = FIXED_DIST_TABLE;
      } else {
        const hlit = readBits(5) + 257;
        const hdist = readBits(5) + 1;
        const hclen = readBits(4) + 4;

        const clLengths = new Array<number>(19).fill(0);
        for (let i = 0; i < hclen; i += 1) {
          clLengths[CL_ORDER[i]] = readBits(3);
        }
        const clTable = buildHuffmanTable(clLengths);

        const allLengths: number[] = [];
        while (allLengths.length < hlit + hdist) {
          const sym = decodeSymbol(clTable);
          if (sym < 16) {
            allLengths.push(sym);
          } else if (sym === 16) {
            const repeat = readBits(2) + 3;
            const prev = allLengths[allLengths.length - 1] ?? 0;
            for (let r = 0; r < repeat; r += 1) allLengths.push(prev);
          } else if (sym === 17) {
            const repeat = readBits(3) + 3;
            for (let r = 0; r < repeat; r += 1) allLengths.push(0);
          } else if (sym === 18) {
            const repeat = readBits(7) + 11;
            for (let r = 0; r < repeat; r += 1) allLengths.push(0);
          }
        }
        litTable = buildHuffmanTable(allLengths.slice(0, hlit));
        distTable = buildHuffmanTable(allLengths.slice(hlit, hlit + hdist));
      }

      while (true) {
        const sym = decodeSymbol(litTable);
        if (sym < 256) {
          out.push(sym);
        } else if (sym === 256) {
          break;
        } else {
          const lenIdx = sym - 257;
          const length = LENGTH_BASE[lenIdx] + readBits(LENGTH_EXTRA[lenIdx]);
          const distSym = decodeSymbol(distTable);
          const distance = DIST_BASE[distSym] + readBits(DIST_EXTRA[distSym]);
          for (let i = 0; i < length; i += 1) {
            out.push(out[out.length - distance]);
          }
        }
      }
    } else {
      throw new Error(`Unsupported DEFLATE block type ${blockType}`);
    }
  }

  return new Uint8Array(out);
}

// --- ZIP Archive Reader ---

function decodeUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder('utf-8').decode(bytes);
  }
  return Buffer.from(bytes).toString('utf8');
}

export function extractZipEntries(zipBytes: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);

  // Locate End of Central Directory (0x06054b50) scanning backwards from end
  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBytes.length - 65557);
  for (let i = zipBytes.length - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid .xlsx archive: ZIP central directory not found');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  const entries = new Map<string, Uint8Array>();
  let pos = cdOffset;

  for (let i = 0; i < totalEntries; i += 1) {
    if (view.getUint32(pos, true) !== 0x02014b50) {
      throw new Error('Corrupt ZIP central directory entry');
    }
    const method = view.getUint16(pos + 10, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localHeaderOffset = view.getUint32(pos + 42, true);

    const name = decodeUtf8(zipBytes.slice(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      throw new Error(`Corrupt local header for ${name}`);
    }
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawSlice = zipBytes.slice(dataStart, dataStart + compressedSize);

    if (method === 0) {
      entries.set(name, rawSlice);
    } else if (method === 8) {
      entries.set(name, inflateRaw(rawSlice));
    } else {
      throw new Error(`Unsupported ZIP compression method ${method} for ${name}`);
    }
  }

  return entries;
}

// --- OOXML XML Helpers ---

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const siRegex = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g;
  const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRegex.exec(xml)) !== null) {
    const inner = siMatch[1];
    let combined = '';
    tRegex.lastIndex = 0;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(inner)) !== null) {
      combined += decodeXmlEntities(tMatch[1]);
    }
    strings.push(combined);
  }
  return strings;
}

function extractAttr(attrs: string, name: string): string | undefined {
  const match = new RegExp(`\\b${name}=["']([^"']*)["']`).exec(attrs);
  return match?.[1];
}

function parseWorksheetXml(xml: string, sharedStrings: string[]): ParsedXlsxRow[] {
  const rows: ParsedXlsxRow[] = [];
  const rowRegex = /<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g;
  const cellRegex = /<c\s+([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;

  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRegex.exec(xml)) !== null) {
    const rowBody = rowMatch[1];
    const rowObj: ParsedXlsxRow = {};
    let hasAny = false;

    cellRegex.lastIndex = 0;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRegex.exec(rowBody)) !== null) {
      const attrs = cellMatch[1];
      const cellInner = cellMatch[2] ?? '';
      const ref = extractAttr(attrs, 'r') ?? '';
      const colMatch = /^([A-Z]+)/.exec(ref);
      if (!colMatch) continue;
      const col = colMatch[1];
      const cellType = extractAttr(attrs, 't') ?? '';

      let value = '';
      if (cellType === 'inlineStr') {
        const tMatches = cellInner.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g);
        for (const m of tMatches) {
          value += decodeXmlEntities(m[1]);
        }
      } else {
        const vMatch = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(cellInner);
        const rawVal = vMatch ? decodeXmlEntities(vMatch[1]) : '';
        if (cellType === 's' && rawVal !== '') {
          value = sharedStrings[Number(rawVal)] ?? '';
        } else {
          value = rawVal;
        }
      }

      rowObj[col] = value;
      if (value !== '') hasAny = true;
    }

    if (hasAny) {
      rows.push(rowObj);
    }
  }

  return rows;
}

export function parseXlsxWorkbook(xlsxBytes: Uint8Array): ParsedXlsxWorkbook {
  const entries = extractZipEntries(xlsxBytes);

  const sharedStringsBytes = entries.get('xl/sharedStrings.xml');
  const sharedStrings = sharedStringsBytes ? parseSharedStrings(decodeUtf8(sharedStringsBytes)) : [];

  let sheetName = 'Sheet1';
  let sheetPath = 'xl/worksheets/sheet1.xml';

  const workbookBytes = entries.get('xl/workbook.xml');
  const relsBytes = entries.get('xl/_rels/workbook.xml.rels');
  if (workbookBytes) {
    const wbXml = decodeUtf8(workbookBytes);
    const sheetMatch = /<sheet\s+([^>]+?)\/?>/.exec(wbXml);
    if (sheetMatch) {
      const attrs = sheetMatch[1];
      sheetName = decodeXmlEntities(extractAttr(attrs, 'name') ?? sheetName);
      const rId = extractAttr(attrs, 'r:id');
      if (rId && relsBytes) {
        const relsXml = decodeUtf8(relsBytes);
        const relRegex = /<Relationship\s+([^>]+?)\/?>/g;
        let relMatch: RegExpExecArray | null;
        while ((relMatch = relRegex.exec(relsXml)) !== null) {
          const relAttrs = relMatch[1];
          if (extractAttr(relAttrs, 'Id') === rId) {
            const target = extractAttr(relAttrs, 'Target');
            if (target) {
              sheetPath = target.startsWith('/')
                ? target.slice(1)
                : target.startsWith('xl/')
                  ? target
                  : `xl/${target}`;
            }
            break;
          }
        }
      }
    }
  }

  const sheetBytes = entries.get(sheetPath) ?? entries.get('xl/worksheets/sheet1.xml');
  if (!sheetBytes) {
    throw new Error('Invalid .xlsx archive: worksheet XML not found');
  }

  const allRows = parseWorksheetXml(decodeUtf8(sheetBytes), sharedStrings);
  if (allRows.length === 0) {
    return { sheetName, headers: [], rows: [] };
  }

  const headerRow = allRows[0];
  const headers = Object.keys(headerRow)
    .sort((a, b) => a.length - b.length || a.localeCompare(b))
    .map((col) => headerRow[col]);

  return {
    sheetName,
    headers,
    rows: allRows.slice(1),
  };
}

/**
 * Convert an Excel serial date number (1899-12-30 epoch) or date string
 * (`YYYY-MM-DD`, `dd/MM/yyyy HH:mm:ss`, ISO) into local ISO `YYYY-MM-DDTHH:mm:ss`.
 */
export function parseSpreadsheetDateToIso(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return new Date().toISOString().slice(0, 19);
  }

  // Excel serial number (e.g. 46361.87290945602 -> 2026-12-05T20:56:59)
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const serial = Number(trimmed);
    const epochMs = Date.UTC(1899, 11, 30);
    const utcMs = epochMs + Math.round(serial * 86_400_000);
    const dt = new Date(utcMs);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    const hh = String(dt.getUTCHours()).padStart(2, '0');
    const mm = String(dt.getUTCMinutes()).padStart(2, '0');
    const ss = String(dt.getUTCSeconds()).padStart(2, '0');
    return `${y}-${m}-${d}T${hh}:${mm}:${ss}`;
  }

  // dd/MM/yyyy [HH:mm[:ss]]
  const dmy = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(trimmed);
  if (dmy) {
    const [, dd, mm, yyyy, hh = '12', min = '00', ss = '00'] = dmy;
    return `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}`;
  }

  // ISO-like YYYY-MM-DD...
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.length === 10 ? `${trimmed}T12:00:00` : trimmed.slice(0, 19);
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 19);
  }

  throw new Error(`Unrecognized spreadsheet date: ${JSON.stringify(raw)}`);
}
