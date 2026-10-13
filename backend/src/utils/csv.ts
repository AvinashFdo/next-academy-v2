// CSV helpers for admin/finance exports.
//
// Cells starting with = + - @ (or a tab/CR) are run as formulas by Excel and
// Sheets, so a learner whose name is "=HYPERLINK(...)" could attack whoever
// opens the export. Those cells get a leading apostrophe, which spreadsheets
// show as plain text.
const FORMULA_START = /^[=+\-@\t\r]/;

export const csvCell = (value: unknown): string => {
  let text = value === null || value === undefined ? '' : String(value);
  // A plain number (e.g. a negative net figure) is not a formula; leave it numeric.
  if (FORMULA_START.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

export const toCsv = (header: string[], rows: unknown[][]): string =>
  [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
