/**
 * Pure stream-rate validation helpers, including salary-band guardrails.
 *
 * Salary bands are an operator-side typo guardrail stored off-chain (see
 * `lib/payroll/storage.ts`). Nothing here is enforced by the contracts, and no
 * price-oracle conversion is performed: a band in a different asset than the
 * stream is reported as a note, never compared or converted.
 */
import { formatAmount } from "./format.ts";

export type PayPeriod = "per_second" | "hourly" | "weekly" | "monthly";

/**
 * Documented period lengths. A calendar month is treated as 30 days
 * (2,592,000 seconds); the warning shows this length so the normalization is
 * visible to the operator.
 */
export const PERIOD_SECONDS: Record<PayPeriod, bigint> = {
  per_second: 1n,
  hourly: 3600n,
  weekly: 604800n,
  monthly: 2592000n,
};

export const PERIOD_LABELS: Record<PayPeriod, string> = {
  per_second: "per second",
  hourly: "hourly",
  weekly: "weekly",
  monthly: "monthly",
};

/** Human-readable period length, e.g. "monthly = 30 days (2,592,000 seconds)". */
export const PERIOD_DESCRIPTIONS: Record<PayPeriod, string> = {
  per_second: "per second = 1 second",
  hourly: "hourly = 1 hour (3,600 seconds)",
  weekly: "weekly = 7 days (604,800 seconds)",
  monthly: "monthly = 30 days (2,592,000 seconds)",
};

export const PAY_PERIODS: PayPeriod[] = [
  "per_second",
  "hourly",
  "weekly",
  "monthly",
];

export interface SalaryBand {
  id: string;
  /** Role or team label the band applies to (e.g. "Engineer"). */
  role: string;
  /** Asset code the min/max are denominated in (e.g. "XLM", "USDC"). */
  asset: string;
  /** Period the min/max values apply to. */
  period: PayPeriod;
  /** Minimum amount per period, in whole asset units, as a decimal string. */
  min: string;
  /** Maximum amount per period, in whole asset units, as a decimal string. */
  max: string;
  createdAt: number;
}

export interface Decimal {
  num: bigint;
  scale: number;
}

/** Parses a non-negative decimal string exactly (no floating point). */
export function parseDecimal(value: string): Decimal | null {
  const trimmed = value.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;
  const [whole, frac = ""] = trimmed.split(".");
  const scale = frac.length;
  const num = BigInt(whole + frac);
  return { num, scale };
}

/** Validates a salary band definition; returns an error message or null. */
export function validateSalaryBand(band: {
  role: string;
  asset: string;
  period: PayPeriod;
  min: string;
  max: string;
}): string | null {
  if (!band.role.trim()) return "Role/team label is required.";
  if (!band.asset.trim()) return "Asset is required.";
  if (!PAY_PERIODS.includes(band.period)) return "Choose a valid pay period.";
  const min = parseDecimal(band.min);
  if (!min) return "Minimum must be a positive number.";
  const max = parseDecimal(band.max);
  if (!max) return "Maximum must be a positive number.";
  if (min.num <= 0n) return "Minimum must be greater than zero.";
  if (max.num < min.num) return "Maximum must be at least the minimum.";
  return null;
}

/** Multiplies a per-second rate by the band period, in smallest units. */
export function normalizeRateToPeriod(
  ratePerSecond: bigint,
  period: PayPeriod
): bigint {
  return ratePerSecond * PERIOD_SECONDS[period];
}

const assetMatches = (a: string, b: string) =>
  a.trim().toUpperCase() === b.trim().toUpperCase();

/**
 * Deterministic precedence when several bands match the same role and asset:
 * highest `min` first, then highest `max`, then lexicographically smallest id.
 * This is documented in the salary-band settings UI.
 */
export function selectMatchingBand(
  bands: SalaryBand[],
  asset: string,
  role?: string | null
): SalaryBand | null {
  const byRole = role?.trim()
    ? bands.filter(
        (band) => band.role.trim().toLowerCase() === role.trim().toLowerCase()
      )
    : bands;
  const matching = byRole
    .filter((band) => assetMatches(band.asset, asset))
    .slice()
    .sort((a, b) => {
      const minA = parseDecimal(a.min)?.num ?? 0n;
      const minB = parseDecimal(b.min)?.num ?? 0n;
      if (minA !== minB) return minB > minA ? 1 : -1;
      const maxA = parseDecimal(a.max)?.num ?? 0n;
      const maxB = parseDecimal(b.max)?.num ?? 0n;
      if (maxA !== maxB) return maxB > maxA ? 1 : -1;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
  return matching[0] ?? null;
}

export interface BandCheckInput {
  /** Stream asset code (e.g. "XLM", "USDC"). */
  asset: string;
  /** Asset decimals used to scale `ratePerSecond`. */
  decimals: number;
  /** Stream rate in smallest asset units per second. */
  ratePerSecond: bigint;
  /** Optional role/team selector; omit to consider all bands. */
  role?: string | null;
  bands: SalaryBand[];
}

export type BandDirection = "above" | "below";

export type BandCheckResult =
  | { status: "none" }
  | { status: "in_band"; band: SalaryBand; entered: string }
  | {
      status: "out_of_band";
      band: SalaryBand;
      direction: BandDirection;
      entered: string;
      range: string;
      magnitude: string;
      periodNote: string;
    }
  | { status: "asset_mismatch"; note: string };

/** Compares entered rate (period-scaled) to a band bound. */
function compareBound(
  enteredUnits: bigint,
  decimals: number,
  bound: Decimal
): number {
  const left = enteredUnits * 10n ** BigInt(bound.scale);
  const right = bound.num * 10n ** BigInt(decimals);
  return left < right ? -1 : left > right ? 1 : 0;
}

function formatFactor(a: bigint, b: bigint): string {
  const tenths = (a * 10n) / b;
  const whole = tenths / 10n;
  const frac = tenths % 10n;
  return frac === 0n ? `${whole}×` : `${whole}.${frac}×`;
}

/**
 * Describes how far outside the band the entered value is.
 * Large factors (≥ 2×) read "10× band max" to flag likely extra-zero typos.
 */
export function describeTypoMagnitude(
  direction: BandDirection,
  enteredUnits: bigint,
  bound: Decimal,
  decimals: number
): string {
  const boundLabel = direction === "above" ? "band max" : "band min";
  if (direction === "above") {
    const a = enteredUnits * 10n ** BigInt(bound.scale);
    const b = bound.num * 10n ** BigInt(decimals);
    if (b === 0n) return "above band max";
    if (a >= b * 2n) return `${formatFactor(a, b)} ${boundLabel}`;
    const percent = ((a - b) * 100n) / b;
    return `${percent}% above band max`;
  }
  if (enteredUnits <= 0n) return "below band min";
  const a = bound.num * 10n ** BigInt(decimals);
  const b = enteredUnits * 10n ** BigInt(bound.scale);
  if (a >= b * 2n) return `${formatFactor(a, b)} below band min`;
  const percent = ((a - b) * 100n) / a;
  return `${percent}% below band min`;
}

/**
 * Checks a stream rate against the configured salary bands.
 * Boundary values (exactly min or max) are in-band.
 */
export function checkSalaryBands(input: BandCheckInput): BandCheckResult {
  const { bands, asset, decimals, ratePerSecond, role } = input;
  if (bands.length === 0) return { status: "none" };

  const candidates = role?.trim()
    ? bands.filter(
        (band) => band.role.trim().toLowerCase() === role.trim().toLowerCase()
      )
    : bands;
  if (candidates.length === 0) return { status: "none" };

  const assetCandidates = candidates.filter((band) =>
    assetMatches(band.asset, asset)
  );
  if (assetCandidates.length === 0) {
    const bandAssets = Array.from(
      new Set(candidates.map((band) => band.asset))
    ).join(", ");
    return {
      status: "asset_mismatch",
      note: `Band is in ${bandAssets} but stream is in ${asset}; no comparison made and no conversion applied.`,
    };
  }

  const band = selectMatchingBand(candidates, asset, role);
  if (!band) return { status: "none" };

  const min = parseDecimal(band.min);
  const max = parseDecimal(band.max);
  if (!min || !max) return { status: "none" };

  const enteredUnits = normalizeRateToPeriod(ratePerSecond, band.period);
  const entered = `${formatAmount(enteredUnits, decimals)} ${band.asset} ${PERIOD_LABELS[band.period]}`;
  const range = `${band.min}–${band.max} ${band.asset} ${PERIOD_LABELS[band.period]}`;

  const belowMin = compareBound(enteredUnits, decimals, min) < 0;
  const aboveMax = compareBound(enteredUnits, decimals, max) > 0;
  if (!belowMin && !aboveMax) {
    return { status: "in_band", band, entered };
  }
  const direction: BandDirection = aboveMax ? "above" : "below";
  const magnitude = describeTypoMagnitude(
    direction,
    enteredUnits,
    aboveMax ? max : min,
    decimals
  );
  return {
    status: "out_of_band",
    band,
    direction,
    entered,
    range,
    magnitude,
    periodNote: PERIOD_DESCRIPTIONS[band.period],
  };
}

/** True when an out-of-band warning must be acknowledged before submitting. */
export function isSubmitBlockedByBands(
  checks: BandCheckResult[],
  acknowledged: boolean
): boolean {
  return checks.some((check) => check.status === "out_of_band") && !acknowledged;
}

/** One-line warning text shown in the UI and tests. */
export function formatBandWarningText(
  result: Extract<BandCheckResult, { status: "out_of_band" }>
): string {
  return (
    `Entered ${result.entered} is ${result.direction === "above" ? "above" : "below"} ` +
    `salary band "${result.band.role}" (${result.range}; ${result.periodNote}). ` +
    `How far: ${result.magnitude}.`
  );
}

/** Serializable summary of an acknowledged warning (for action metadata). */
export interface BandAcknowledgementRecord {
  bandId: string;
  role: string;
  direction: BandDirection;
  entered: string;
  magnitude: string;
}

export function toBandAcknowledgement(
  result: Extract<BandCheckResult, { status: "out_of_band" }>
): BandAcknowledgementRecord {
  return {
    bandId: result.band.id,
    role: result.band.role,
    direction: result.direction,
    entered: result.entered,
    magnitude: result.magnitude,
  };
}
