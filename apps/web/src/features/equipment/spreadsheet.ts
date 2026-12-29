export type SheetRow = Record<string, string>;
const sourceRows = new WeakMap<SheetRow, number>();
export const workbookSourceRow = (row: SheetRow, index: number) => sourceRows.get(row) ?? index + 2;

export async function parseCsvFile(file: File): Promise<SheetRow[]> {
  const source = (await file.text()).replace(/^\uFEFF/, "");
  const records: { row: string[]; line: number }[] = [];
  let row: string[] = [], cell = "", quoted = false;
  let line = 1, firstLine = 1;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') quoted = false;
      else {
        cell += char;
        if (char === "\n" || (char === "\r" && source[i + 1] !== "\n")) line++;
      }
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === "," || char === "\r" || char === "\n") {
      row.push(cell.trim()); cell = "";
      if (char !== ",") {
        if (row.some(Boolean)) records.push({ row, line: firstLine });
        row = [];
        if (char === "\r" && source[i + 1] === "\n") i++;
        firstLine = ++line;
      }
    } else cell += char;
  }
  if (quoted) throw new Error("Tệp CSV có dấu ngoặc kép chưa đóng.");
  row.push(cell.trim());
  if (row.some(Boolean)) records.push({ row, line: firstLine });
  const headers = records.shift()?.row ?? [];
  if (!headers.length || new Set(headers).size !== headers.length) throw new Error("Dòng tiêu đề CSV trống hoặc có cột trùng.");
  return records.map(({ row: values, line }) => {
    if (values.length > headers.length) throw new Error(`Dòng ${line} có nhiều ô hơn tiêu đề.`);
    const parsed = Object.fromEntries(headers.map((header, i) => {
      const value = values[i] ?? "";
      return [header, /^'[\s]*[=+@-]/.test(value) ? value.slice(1) : value];
    }));
    sourceRows.set(parsed, line);
    return parsed;
  });
}

export function withWorkbookSourceRow(row: SheetRow, line: number): SheetRow {
  sourceRows.set(row, line);
  return row;
}

export function protectCsvCell(value: unknown) {
  const text = value == null ? "" : String(value);
  return /^[\s]*[=+@-]/.test(text) ? `'${text}` : text;
}

export function makeCsv(headers: string[], rows: SheetRow[]) {
  const quote = (value: unknown) => `"${protectCsvCell(value).replaceAll('"', '""')}"`;
  return `\uFEFF${[headers, ...rows.map(row => headers.map(key => row[key] ?? ""))]
    .map(line => line.map(quote).join(",")).join("\r\n")}`;
}

async function findEntry(bytes: Uint8Array, filename: string, limit?: number) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error("Tệp XLSX không có chỉ mục ZIP hợp lệ.");
  const count = view.getUint16(end + 10, true), directory = view.getUint32(end + 16, true), decoder = new TextDecoder();
  let cursor = directory;
  for (let i = 0; i < count; i++) {
    if (view.getUint32(cursor, true) !== 0x02014b50) throw new Error("Chỉ mục XLSX bị lỗi.");
    const method = view.getUint16(cursor + 10, true), compressed = view.getUint32(cursor + 20, true);
    const nameLength = view.getUint16(cursor + 28, true), extra = view.getUint16(cursor + 30, true), comment = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true), name = decoder.decode(bytes.slice(cursor + 46, cursor + 46 + nameLength));
    if (name === filename) {
      if (view.getUint32(localOffset, true) !== 0x04034b50) throw new Error("Dữ liệu XLSX bị lỗi.");
      const localName = view.getUint16(localOffset + 26, true), localExtra = view.getUint16(localOffset + 28, true);
      const start = localOffset + 30 + localName + localExtra, part = bytes.slice(start, start + compressed);
      if (limit !== undefined && (view.getUint32(cursor + 24, true) > limit || part.byteLength > limit))
        throw new Error("Dữ liệu sau khi giải nén XLSX quá lớn.");
      if (method === 0) return part;
      if (method !== 8 || typeof DecompressionStream === "undefined") throw new Error("Trình duyệt không hỗ trợ giải nén XLSX này.");
      const content = new Blob([part]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      let decompressed = 0;
      const bounded = limit === undefined ? content : content.pipeThrough(new TransformStream({
        transform(chunk: Uint8Array, controller) {
          decompressed += chunk.byteLength;
          if (decompressed > limit) throw new Error("Dữ liệu sau khi giải nén XLSX quá lớn.");
          controller.enqueue(chunk);
        },
      }));
      return new Uint8Array(await new Response(bounded).arrayBuffer());
    }
    cursor += 46 + nameLength + extra + comment;
  }
  return null;
}

export function excelDate(value: string) {
  if (!/^\d+(?:\.\d+)?$/.test(value)) return value;
  const date = new Date(Date.UTC(1899, 11, 30) + Number(value) * 86400000);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : value;
}

export function mapImportRows(rows: SheetRow[], mapping: Record<string, string>, excelDates = false): SheetRow[] {
  const dates = new Set(['purchaseDate', 'handoverDate', 'installationDate']);
  return rows.map(row => Object.fromEntries(Object.entries(mapping).map(([field, header]) => {
    const value = header ? row[header] ?? '' : '';
    return [field, excelDates && dates.has(field) ? excelDate(value) : value];
  })));
}

const xmlElements = (node: Document | Element, name: string) =>
  Array.from(node.getElementsByTagNameNS("*", name));

function parseWorksheet(bytes: Uint8Array, shared: string[]) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(new TextDecoder().decode(bytes), "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("Không đọc được nội dung trang tính XLSX.");
  const matrix = xmlElements(doc, "row").map((row, rowIndex) => {
    const cells = new Map<number, string>();
    for (const cell of xmlElements(row, "c")) {
      const ref = cell.getAttribute("r") ?? "A1", col = ref.match(/^[A-Z]+/)?.[0] ?? "A";
      const index = [...col].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
      const type = cell.getAttribute("t"), value = xmlElements(cell, "v")[0]?.textContent ?? "";
      const text = type === "s" ? shared[Number(value)] ?? "" : type === "inlineStr" ? xmlElements(cell, "t").map(t => t.textContent ?? "").join("") : value;
      cells.set(index, text.trim());
    }
    return { sourceRow: Number(row.getAttribute("r")) || rowIndex + 1, values: Array.from({ length: Math.max(-1, ...cells.keys()) + 1 }, (_, i) => cells.get(i) ?? "") };
  }).filter(row => row.values.some(Boolean));
  const headers = (matrix.shift()?.values ?? []).map(value => value.trim());
  if (!headers.length || new Set(headers).size !== headers.length) throw new Error("Dòng tiêu đề XLSX trống hoặc có cột trùng.");
  const dateFields = new Set(["purchaseDate", "handoverDate", "installationDate", "commissionedDate", "effectiveDate", "signedDate", "documentDate", "actualHandoverDate", "endDate"]);
  return matrix.map(({ values, sourceRow }) => {
    if (values.length > headers.length) throw new Error("Một dòng XLSX có nhiều ô hơn tiêu đề.");
    const result = Object.fromEntries(headers.map((header, i) => {
      const value = values[i] ?? "";
      return [header, dateFields.has(header) ? excelDate(value) : value];
    }));
    sourceRows.set(result, sourceRow);
    return result;
  });
}

export async function parseXlsxWorkbook(file: File, maxEntryBytes = 5000000): Promise<Record<string, SheetRow[]>> {
  if (file.size > 5000000) throw new Error("Tệp XLSX vượt quá 5 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sharedBytes = await findEntry(bytes, "xl/sharedStrings.xml", maxEntryBytes);
  const parser = new DOMParser();
  const sharedDoc = sharedBytes ? parser.parseFromString(new TextDecoder().decode(sharedBytes), "application/xml") : null;
  const shared = sharedDoc ? xmlElements(sharedDoc, "si").map(si => xmlElements(si, "t").map(t => t.textContent ?? "").join("")) : [];
  const workbookBytes = await findEntry(bytes, "xl/workbook.xml", maxEntryBytes);
  const relsBytes = await findEntry(bytes, "xl/_rels/workbook.xml.rels", maxEntryBytes);
  if (!workbookBytes || !relsBytes) throw new Error("Tệp XLSX thiếu danh sách trang tính.");
  const workbook = parser.parseFromString(new TextDecoder().decode(workbookBytes), "application/xml");
  const rels = parser.parseFromString(new TextDecoder().decode(relsBytes), "application/xml");
  if (workbook.querySelector("parsererror") || rels.querySelector("parsererror")) throw new Error("Danh sách trang tính XLSX không hợp lệ.");
  const relationById = new Map(xmlElements(rels, "Relationship").map(rel => [rel.getAttribute("Id") ?? "", rel.getAttribute("Target") ?? ""]));
  const result: Record<string, SheetRow[]> = {};
  for (const sheet of xmlElements(workbook, "sheet")) {
    const name = sheet.getAttribute("name") ?? "";
    const relationId = sheet.getAttribute("r:id") ?? sheet.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") ?? "";
    const target = relationById.get(relationId);
    if (!name || !target || Object.hasOwn(result, name)) throw new Error("Tệp XLSX có tên hoặc liên kết trang tính không hợp lệ.");
    const path = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
    const sheetBytes = await findEntry(bytes, path, maxEntryBytes);
    if (!sheetBytes) throw new Error(`Không tìm thấy nội dung trang tính “${name}”.`);
    result[name] = parseWorksheet(sheetBytes, shared);
  }
  if (!Object.keys(result).length) throw new Error("Tệp XLSX không có trang tính.");
  return result;
}

export async function parseXlsx(file: File, maxEntryBytes?: number): Promise<SheetRow[]> {
  const workbook = await parseXlsxWorkbook(file, maxEntryBytes);
  return Object.values(workbook)[0] ?? [];
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob), anchor = document.createElement("a");
  anchor.href = url; anchor.download = filename; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
