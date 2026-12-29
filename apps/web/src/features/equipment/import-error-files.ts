import { workbookSourceRow, type SheetRow } from './spreadsheet';

export type ImportErrorSource = { workbook: Record<string, SheetRow[]>; rowNumbers: number[] };
const inputSheets = ['Thiết bị bàn giao', 'Khách hàng và cơ sở'];

export function importErrorSource(workbook: Record<string, SheetRow[]>): ImportErrorSource {
  return { workbook: Object.fromEntries(Object.entries(workbook).filter(([name]) => inputSheets.includes(name))), rowNumbers: (workbook['Thiết bị bàn giao'] ?? []).map(workbookSourceRow) };
}

export function conflictingWorkbookDocuments(rows: SheetRow[]) {
  const dates = new Map<string, Set<string>>();
  const keyOf = (row: SheetRow) => JSON.stringify(['batchCode', 'customerCode', 'documentNo'].map(field => (row[field] ?? '').trim().normalize('NFC').toUpperCase()));
  for (const row of rows) {
    if (!row.documentNo?.trim() || !row.documentDate?.trim()) continue;
    const key = keyOf(row), values = dates.get(key) ?? new Set<string>();
    values.add(row.documentDate.trim()); dates.set(key, values);
  }
  return new Set(rows.flatMap((row, index) => (dates.get(keyOf(row))?.size ?? 0) > 1 ? [workbookSourceRow(row, index)] : []));
}
