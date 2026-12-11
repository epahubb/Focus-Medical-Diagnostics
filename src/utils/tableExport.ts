export interface ExportableTableData {
  headers: string[];
  rows: string[][];
}

export interface ExportableTableSummary extends ExportableTableData {
  id: string;
  label: string;
  element: HTMLTableElement;
}

const IGNORED_CELL_CONTENT = 'button, svg, input, select, textarea, table, [data-export-ignore]';

function normalizeText(value: string | null | undefined): string {
  return (value || '').replace(/\s+/g, ' ').trim();
}

function cellText(cell: HTMLTableCellElement): string {
  const clone = cell.cloneNode(true) as HTMLTableCellElement;
  clone.querySelectorAll(IGNORED_CELL_CONTENT).forEach((node) => node.remove());
  return normalizeText(clone.textContent);
}

function isDataRow(row: HTMLTableRowElement): boolean {
  if (row.closest('[data-export-ignore]')) return false;
  const cells = Array.from(row.cells);
  if (cells.length === 0) return false;
  if (cells.length === 1 && cells[0].colSpan > 1) return false;
  return cells.some((cell) => cellText(cell).length > 0);
}

/**
 * Reads the table exactly as it is currently rendered (active search, filters,
 * pagination and sorting included) and returns a rectangular CSV-ready dataset.
 */
export function extractTableData(table: HTMLTableElement): ExportableTableData {
  const allRows = Array.from(table.rows);
  const headerRows = Array.from(table.tHead?.rows || []);
  const headerRow =
    headerRows.find((row) => row.querySelector('th')) ||
    allRows.find((row) => row.querySelector('th')) ||
    null;
  const dataRows = allRows.filter(
    (row) => row !== headerRow && !headerRows.includes(row) && isDataRow(row)
  );

  const rawHeaders = headerRow ? Array.from(headerRow.cells).map(cellText) : [];
  const width = Math.max(
    rawHeaders.length,
    ...dataRows.map((row) => row.cells.length),
    0
  );

  return {
    headers: Array.from({ length: width }, (_, index) => rawHeaders[index] || `Column ${index + 1}`),
    rows: dataRows.map((row) =>
      Array.from({ length: width }, (_, index) =>
        row.cells[index] ? cellText(row.cells[index]) : ''
      )
    )
  };
}

function nearestHeading(table: HTMLTableElement): string {
  let node: Element | null = table;
  for (let depth = 0; depth < 5 && node; depth += 1) {
    let sibling = node.previousElementSibling;
    while (sibling) {
      if (/^H[1-6]$/.test(sibling.tagName)) {
        return normalizeText(sibling.textContent);
      }
      const nested = sibling.querySelector('h1, h2, h3, h4, h5, h6');
      if (nested) return normalizeText(nested.textContent);
      sibling = sibling.previousElementSibling;
    }
    node = node.parentElement;
  }
  return '';
}

export function tableLabel(table: HTMLTableElement, index: number): string {
  const explicit =
    normalizeText(table.dataset.exportLabel) ||
    normalizeText(table.getAttribute('aria-label')) ||
    nearestHeading(table);
  if (explicit) return explicit;

  const { headers } = extractTableData(table);
  const summary = headers
    .filter((header) => !/^column \d+$/i.test(header))
    .slice(0, 2)
    .join(' / ');
  return summary || `Table ${index + 1}`;
}

function isVisible(element: HTMLElement): boolean {
  if (element.closest('#printable-area, [data-table-export="off"]')) return false;
  if (element.getClientRects().length === 0) return false;
  const style = window.getComputedStyle(element);
  return style.display !== 'none' && style.visibility !== 'hidden';
}

/**
 * Finds every visible data table in the current view. Action buttons, icons and
 * filter controls inside cells are ignored so the export contains table content
 * rather than interface chrome.
 */
export function findExportableTables(): ExportableTableSummary[] {
  if (typeof document === 'undefined') return [];
  const labelCounts = new Map<string, number>();
  const tables: ExportableTableSummary[] = [];

  Array.from(document.querySelectorAll<HTMLTableElement>('table')).forEach((element, index) => {
    if (!isVisible(element)) return;
    const data = extractTableData(element);
    if (data.rows.length === 0) return;

    const baseLabel = tableLabel(element, index);
    const occurrence = (labelCounts.get(baseLabel) || 0) + 1;
    labelCounts.set(baseLabel, occurrence);

    tables.push({
      id: `export-table-${index}`,
      label: occurrence > 1 ? `${baseLabel} (${occurrence})` : baseLabel,
      element,
      ...data
    });
  });

  return tables;
}

export function csvEscape(value: string | number | null | undefined): string {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function rowsToCsv(rows: Array<Array<string | number | null | undefined>>): string {
  return rows.map((row) => row.map(csvEscape).join(',')).join('\r\n');
}

export function tableToCsv(table: ExportableTableData): string {
  return rowsToCsv([table.headers, ...table.rows]);
}

export function tablesToCsv(
  tables: Array<ExportableTableData & { label?: string }>
): string {
  return tables
    .map((table, index) => {
      const title = table.label || `Table ${index + 1}`;
      return `${rowsToCsv([[title]])}\r\n${tableToCsv(table)}`;
    })
    .join('\r\n\r\n');
}

export function sanitizeExportFilename(value: string): string {
  const cleaned = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'table';
}

export function downloadCsv(filename: string, content: string): void {
  const blob = new Blob([`\ufeff${content}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
