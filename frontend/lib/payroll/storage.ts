/**
 * Local, off-chain persistence for salary bands, following the localStorage
 * conventions in `lib/storage.ts`: keys are scoped by network so testnet bands
 * never leak into publicnet. Bands are an operator guardrail only; contracts
 * never read them.
 */
import { NETWORK_LABEL } from "../stellar.ts";
import type { SalaryBand } from "../stream-validation.ts";

const keyFor = () => `streampay:${NETWORK_LABEL}:salaryBands`;

export function loadSalaryBands(): SalaryBand[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(keyFor());
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SalaryBand[]) : [];
  } catch {
    return [];
  }
}

export function saveSalaryBands(bands: SalaryBand[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(keyFor(), JSON.stringify(bands));
  } catch {
    // Storage may be unavailable (private mode); bands stay in memory.
  }
}
