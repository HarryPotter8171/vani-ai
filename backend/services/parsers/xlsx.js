import AdmZip from "adm-zip";
import { ParseFailedError, normalizePlainText } from "./shared.js";

export const format = "xlsx";
export const extensions = [".xlsx", ".xls"];
export const mimeTypes = [
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
];

// OLE2 Compound File header used by legacy binary `.xls` (BIFF) spreadsheets.
const OLE_MAGIC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

// Zip-bomb / resource limits for OOXML inspection.
const MAX_ZIP_ENTRIES = 500;
const MAX_ENTRY_UNCOMPRESSED_BYTES = 20 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
const MAX_ROWS_PER_SHEET = 50_000;
const MAX_COLS_PER_ROW = 512;

function decodeXmlEntities(str) {
  return String(str || "")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function getAttr(attrString, name) {
  const re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`);
  const m = re.exec(attrString || "");
  return m ? decodeXmlEntities(m[1] ?? m[2] ?? "") : "";
}

function extractTextRuns(xmlFragment) {
  // Drop phonetic guide runs (<rPh>...</rPh>) so CJK furigana isn't duplicated.
  const withoutPhonetic = String(xmlFragment || "").replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  const parts = [];
  const tRe = /<(?:[a-zA-Z0-9_-]+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?t>/g;
  let m;
  while ((m = tRe.exec(withoutPhonetic)) !== null) {
    parts.push(decodeXmlEntities(m[1]));
  }
  return parts.join("");
}

function colRefToIndex(ref) {
  const letters = String(ref || "").match(/^([A-Za-z]+)/)?.[1]?.toUpperCase();
  if (!letters) return -1;
  let idx = 0;
  for (let i = 0; i < letters.length; i += 1) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

function escapeCsvCell(text) {
  const s = String(text ?? "");
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function normalizeZipPath(target) {
  const cleaned = String(target || "").replace(/\\/g, "/").replace(/^\/+/, "");
  const segments = [];
  for (const seg of cleaned.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") segments.pop();
    else segments.push(seg);
  }
  return segments.join("/");
}

function createSafeEntryReader(zip) {
  const entries = zip.getEntries();
  if (entries.length > MAX_ZIP_ENTRIES) {
    throw new Error(`Spreadsheet archive has too many entries (${entries.length}).`);
  }

  const byPath = new Map();
  for (const entry of entries) {
    const key = normalizeZipPath(entry.entryName);
    if (!key) continue;
    byPath.set(key, entry);
  }

  let totalRead = 0;

  return {
    listWorksheetPaths() {
      return [...byPath.keys()]
        .filter((k) => /^xl\/worksheets\/[^/]+\.xml$/i.test(k))
        .sort();
    },
    readXml(targetPath) {
      const key = normalizeZipPath(targetPath);
      const entry = byPath.get(key);
      if (!entry || entry.isDirectory) return null;

      const declaredSize = Number(entry.header?.size || 0);
      if (declaredSize > MAX_ENTRY_UNCOMPRESSED_BYTES) {
        throw new Error(`Spreadsheet entry exceeds size limit: ${key}`);
      }
      if (totalRead + declaredSize > MAX_TOTAL_UNCOMPRESSED_BYTES) {
        throw new Error("Spreadsheet archive exceeds total uncompressed size limit.");
      }

      const data = entry.getData();
      if (data.length > MAX_ENTRY_UNCOMPRESSED_BYTES) {
        throw new Error(`Spreadsheet entry exceeds size limit: ${key}`);
      }
      totalRead += data.length;
      if (totalRead > MAX_TOTAL_UNCOMPRESSED_BYTES) {
        throw new Error("Spreadsheet archive exceeds total uncompressed size limit.");
      }
      return data.toString("utf8");
    },
  };
}

function parseSharedStrings(xml) {
  if (!xml) return [];
  const strings = [];
  const siRe = /<(?:[a-zA-Z0-9_-]+:)?si(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?si>/g;
  let m;
  while ((m = siRe.exec(xml)) !== null) {
    strings.push(extractTextRuns(m[1]));
  }
  return strings;
}

function parseWorkbookRels(xml) {
  const map = new Map();
  if (!xml) return map;
  const relRe = /<(?:[a-zA-Z0-9_-]+:)?Relationship\b([^>]*?)\/?>/g;
  let m;
  while ((m = relRe.exec(xml)) !== null) {
    const id = getAttr(m[1], "Id");
    const target = getAttr(m[1], "Target");
    if (!id || !target) continue;
    const resolved = target.startsWith("/")
      ? normalizeZipPath(target)
      : normalizeZipPath(`xl/${target}`);
    map.set(id, resolved);
  }
  return map;
}

function resolveSheets(reader) {
  const workbookXml = reader.readXml("xl/workbook.xml");
  const rels = parseWorkbookRels(reader.readXml("xl/_rels/workbook.xml.rels"));
  const sheets = [];

  if (workbookXml) {
    const sheetRe = /<(?:[a-zA-Z0-9_-]+:)?sheet\b([^>]*?)\/?>/g;
    let m;
    while ((m = sheetRe.exec(workbookXml)) !== null) {
      const attrs = m[1];
      const name = getAttr(attrs, "name") || `Sheet ${sheets.length + 1}`;
      const rId = getAttr(attrs, "r:id") || getAttr(attrs, "id");
      const target = rId ? rels.get(rId) : null;
      if (target) sheets.push({ name, path: target });
    }
  }

  if (sheets.length) return sheets;

  return reader.listWorksheetPaths().map((p, i) => ({
    name: p.replace(/^xl\/worksheets\/|\.xml$/gi, "") || `Sheet ${i + 1}`,
    path: p,
  }));
}

function parseWorksheetCsv(xml, sharedStrings) {
  if (!xml) return "";
  const lines = [];
  const rowRe = /<(?:[a-zA-Z0-9_-]+:)?row\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?row>/g;
  const cellRe = /<(?:[a-zA-Z0-9_-]+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?c>)/g;
  const valueRe = /<(?:[a-zA-Z0-9_-]+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?v>/;
  const inlineRe = /<(?:[a-zA-Z0-9_-]+:)?is(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?is>/;

  let rowMatch;
  let rowCount = 0;
  while ((rowMatch = rowRe.exec(xml)) !== null) {
    rowCount += 1;
    if (rowCount > MAX_ROWS_PER_SHEET) break;

    const cells = [];
    let nextCol = 0;
    let cellMatch;
    cellRe.lastIndex = 0;
    while ((cellMatch = cellRe.exec(rowMatch[1])) !== null) {
      const attrs = cellMatch[1];
      const inner = cellMatch[2] || "";
      const ref = getAttr(attrs, "r");
      const type = getAttr(attrs, "t");
      const colIdx = ref ? colRefToIndex(ref) : nextCol;
      if (colIdx < 0 || colIdx >= MAX_COLS_PER_ROW) continue;
      nextCol = colIdx + 1;

      let value = "";
      if (type === "inlineStr") {
        const isMatch = inlineRe.exec(inner);
        value = isMatch ? extractTextRuns(isMatch[1]) : "";
      } else {
        const vMatch = valueRe.exec(inner);
        const raw = vMatch ? decodeXmlEntities(vMatch[1]) : "";
        if (type === "s") {
          const idx = Number.parseInt(raw, 10);
          value = Number.isInteger(idx) && idx >= 0 && idx < sharedStrings.length
            ? sharedStrings[idx]
            : "";
        } else if (type === "b") {
          value = raw === "1" ? "TRUE" : raw === "0" ? "FALSE" : raw;
        } else {
          value = raw;
        }
      }

      while (cells.length < colIdx) cells.push("");
      cells[colIdx] = escapeCsvCell(value);
    }

    const line = cells.join(",");
    if (line.replace(/,/g, "").trim()) {
      lines.push(line);
    }
  }

  return lines.join("\n").trim();
}

/**
 * Flatten every OOXML worksheet to CSV-like plain text using adm-zip.
 * Legacy binary `.xls` (BIFF/OLE2) files are rejected with a clear message.
 */
export async function parse(buffer) {
  try {
    if (buffer.length >= OLE_MAGIC.length && buffer.subarray(0, OLE_MAGIC.length).equals(OLE_MAGIC)) {
      throw new Error("Legacy binary .xls files are not supported. Please convert to .xlsx or .csv.");
    }

    const zip = new AdmZip(buffer);
    const reader = createSafeEntryReader(zip);
    const sharedStrings = parseSharedStrings(reader.readXml("xl/sharedStrings.xml"));
    const sheets = resolveSheets(reader);
    const sections = [];

    for (const sheet of sheets) {
      const sheetXml = reader.readXml(sheet.path);
      const csv = parseWorksheetCsv(sheetXml, sharedStrings);
      if (csv) {
        sections.push(`### Sheet: ${sheet.name}\n${csv}`);
      }
    }

    return { text: normalizePlainText(sections.join("\n\n")) };
  } catch (err) {
    throw new ParseFailedError(`Failed to parse spreadsheet: ${err.message}`, err);
  }
}
