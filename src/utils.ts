export function normalizeText(value: string) {
  return value.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, " ").trim();
}

export function daysAgo(iso?: string, now: Date = new Date()) {
  if (!iso) return 999;
  const date = new Date(iso).getTime();
  if (Number.isNaN(date)) return 999;
  return Math.floor((now.getTime() - date) / 86400000);
}

/** Whole-word or whole-phrase matches of `terms` in `text`, after normalising both. */
export function wholeWordMatches(text: string, terms: string[]) {
  const padded = ` ${normalizeText(text)} `;
  return terms.filter((term) => {
    const normalized = normalizeText(term);
    return normalized.length > 0 && padded.includes(` ${normalized} `);
  });
}

/** YYYY-MM-DD for a Date, in UTC. */
export function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

/** Adds whole days to a YYYY-MM-DD date. */
export function addDays(iso: string, days: number) {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return isoDate(date);
}

/** Parses CSV text into rows of cells. Quoted fields may hold commas, quotes and line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(cell);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  row.push(cell);
  if (row.some((value) => value.trim())) rows.push(row);
  return rows;
}

/** Reads CSV with a header row into objects keyed by the trimmed header names. */
export function readCsvObjects(text: string): Array<Record<string, string>> {
  const rows = parseCsv(text);
  const header = (rows.shift() ?? []).map((cell) => cell.trim());
  return rows.map((row) => Object.fromEntries(header.map((key, index) => [key, (row[index] ?? "").trim()])));
}

/** Writes objects as CSV, quoting cells that need it. */
export function toCsv(rows: Array<Record<string, string>>, columns: string[]) {
  const quote = (value: string) => (/[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  return `${[columns.join(","), ...rows.map((row) => columns.map((column) => quote(row[column] ?? "")).join(","))].join("\n")}\n`;
}
