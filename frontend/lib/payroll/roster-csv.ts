export const ROSTER_CSV_COLUMNS = [
  "employee_id",
  "name",
  "department",
  "stellar_address",
  "monthly_amount_usdc",
  "deposit_units",
  "duration_seconds",
  "rate_per_sec",
  "cancelable",
] as const;

export interface RosterRow {
  employee_id: string;
  name: string;
  department: string;
  stellar_address: string;
  monthly_amount_usdc: string;
  deposit_units: string;
  duration_seconds: string;
  rate_per_sec: string;
  cancelable: boolean;
}

export interface FieldChange {
  field: keyof RosterRow;
  oldValue: string;
  newValue: string;
}

export interface ChangedRosterRow {
  employee_id: string;
  before: RosterRow;
  after: RosterRow;
  changes: FieldChange[];
}

export interface RosterDiff {
  added: RosterRow[];
  removed: RosterRow[];
  changed: ChangedRosterRow[];
  unchangedCount: number;
  duplicateKeys: string[];
  warnings: string[];
}

const FORMULA_PREFIX_RE = /^[=+\-@]/;

export function neutralizeFormulaInjection(value: string): string {
  return FORMULA_PREFIX_RE.test(value) ? `'${value}` : value;
}

export function escapeCsvCell(value: string, neutralizeFormula = true): string {
  const safe = neutralizeFormula ? neutralizeFormulaInjection(value) : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportRosterCsv(rows: readonly RosterRow[]): string {
  const header = ROSTER_CSV_COLUMNS.join(",");
  const lines = rows.map((row) =>
    [
      escapeCsvCell(row.employee_id),
      escapeCsvCell(row.name),
      escapeCsvCell(row.department),
      escapeCsvCell(row.stellar_address),
      escapeCsvCell(normalizeDecimal(row.monthly_amount_usdc), false),
      escapeCsvCell(normalizeInteger(row.deposit_units), false),
      escapeCsvCell(normalizeInteger(row.duration_seconds), false),
      escapeCsvCell(normalizeInteger(row.rate_per_sec), false),
      row.cancelable ? "true" : "false",
    ].join(","),
  );
  return [header, ...lines].join("\n");
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      cells.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells;
}

export function parseRosterCsv(csv: string): {
  rows: RosterRow[];
  duplicateKeys: string[];
  errors: string[];
} {
  const lines = csv
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((l) => l.trim().length > 0);

  if (lines.length === 0) {
    return { rows: [], duplicateKeys: [], errors: ["Empty CSV input"] };
  }

  const header = parseCsvLine(lines[0]).map((h) => h.trim());
  const expected = [...ROSTER_CSV_COLUMNS];
  if (
    header.length !== expected.length ||
    header.some((col, idx) => col !== expected[idx])
  ) {
    return {
      rows: [],
      duplicateKeys: [],
      errors: [`Invalid CSV header; expected ${expected.join(",")}`],
    };
  }

  const rows: RosterRow[] = [];
  const seen = new Set<string>();
  const duplicateKeys: string[] = [];
  const errors: string[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cells = parseCsvLine(lines[i]);
    if (cells.length !== expected.length) {
      errors.push(`Row ${i + 1}: expected ${expected.length} columns, got ${cells.length}`);
      continue;
    }
    const employee_id = cells[0].trim();
    if (seen.has(employee_id)) {
      if (!duplicateKeys.includes(employee_id)) duplicateKeys.push(employee_id);
    } else {
      seen.add(employee_id);
    }

    rows.push({
      employee_id,
      name: cells[1],
      department: cells[2].trim(),
      stellar_address: cells[3].trim(),
      monthly_amount_usdc: cells[4].trim(),
      deposit_units: cells[5].trim(),
      duration_seconds: cells[6].trim(),
      rate_per_sec: cells[7].trim(),
      cancelable: cells[8].trim().toLowerCase() === "true",
    });
  }

  return { rows, duplicateKeys, errors };
}

function normalizeDecimal(value: string): string {
  const trimmed = value.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return trimmed;
  const [intPart, fracPart = ""] = trimmed.split(".");
  const normInt = intPart.replace(/^0+(?=\d)/, "");
  const normFrac = fracPart.replace(/0+$/, "");
  return normFrac.length > 0 ? `${normInt}.${normFrac}` : normInt;
}

function normalizeInteger(value: string): string {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return trimmed;
  return trimmed.replace(/^0+(?=\d)/, "");
}

function normalizeField(field: keyof RosterRow, value: RosterRow[keyof RosterRow]): string {
  if (field === "cancelable") return value ? "true" : "false";
  const str = String(value);
  if (field === "monthly_amount_usdc") return normalizeDecimal(str);
  if (
    field === "deposit_units" ||
    field === "duration_seconds" ||
    field === "rate_per_sec"
  ) {
    return normalizeInteger(str);
  }
  return str.trim();
}

export function diffRoster(
  current: readonly RosterRow[],
  staged: readonly RosterRow[],
  duplicateKeys: readonly string[] = [],
): RosterDiff {
  const currentMap = new Map<string, RosterRow>();
  for (const row of current) {
    currentMap.set(row.employee_id.trim(), row);
  }

  const stagedMap = new Map<string, RosterRow>();
  for (const row of staged) {
    const key = row.employee_id.trim();
    if (!stagedMap.has(key)) {
      stagedMap.set(key, row);
    }
  }

  const added: RosterRow[] = [];
  const removed: RosterRow[] = [];
  const changed: ChangedRosterRow[] = [];
  let unchangedCount = 0;

  for (const [key, nextRow] of stagedMap.entries()) {
    const prevRow = currentMap.get(key);
    if (!prevRow) {
      added.push(nextRow);
      continue;
    }
    const changes: FieldChange[] = [];
    for (const field of ROSTER_CSV_COLUMNS) {
      if (field === "employee_id") continue;
      const oldValue = normalizeField(field, prevRow[field]);
      const newValue = normalizeField(field, nextRow[field]);
      if (oldValue !== newValue) {
        changes.push({ field, oldValue, newValue });
      }
    }
    if (changes.length > 0) {
      changed.push({ employee_id: key, before: prevRow, after: nextRow, changes });
    } else {
      unchangedCount += 1;
    }
  }

  for (const [key, prevRow] of currentMap.entries()) {
    if (!stagedMap.has(key)) {
      removed.push(prevRow);
    }
  }

  const warnings: string[] = [];
  if (current.length > 0 && staged.length === 0) {
    warnings.push(
      `Staged CSV contains 0 rows and would remove all ${current.length} existing roster entries.`,
    );
  }
  if (duplicateKeys.length > 0) {
    warnings.push(`Duplicate employee_id keys detected: ${duplicateKeys.join(", ")}`);
  }

  return {
    added,
    removed,
    changed,
    unchangedCount,
    duplicateKeys: [...duplicateKeys],
    warnings,
  };
}
