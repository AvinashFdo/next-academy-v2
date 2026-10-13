// Client-side CSV for reports built from data already on the page.
//
// Cells starting with = + - @ (or a tab/CR) are run as formulas by Excel and
// Sheets, so they get a leading apostrophe, which spreadsheets show as plain
// text. Real negative numbers are passed as numbers and left alone.
const FORMULA_START = /^[=+\-@\t\r]/;

const cell = (value: string | number | null | undefined): string => {
  if (typeof value === 'number') return String(value);
  const text = value ?? '';
  const safe = FORMULA_START.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

export const toCsv = (rows: (string | number | null | undefined)[][]): string =>
  rows.map((row) => row.map(cell).join(',')).join('\r\n');

export function downloadCsv(filename: string, csv: string): void {
  // The BOM makes Excel read the file as UTF-8 (names with accents, "£" etc.).
  const blob = new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}
