import React, { useEffect, useMemo, useState } from "react";
import {
  checkSalaryBands,
  isSubmitBlockedByBands,
  type SalaryBand,
} from "../lib/stream-validation";
import { loadSalaryBands } from "../lib/payroll/storage";
import SalaryBandWarnings, { type BandCheckRow } from "./SalaryBandWarnings";

export interface AmendmentPanelProps {
  streamId: string;
  currentRate: string;
  currentEndTime: string;
  /** Asset code and decimals for salary-band comparison (stream-native rate). */
  assetCode?: string;
  decimals?: number;
  onApplyAmendment: (newRate: string, newEndTime: string) => void;
  onPartialCancel: (newEndTime: string) => void;
}

export const AmendmentPanel: React.FC<AmendmentPanelProps> = ({
  streamId,
  currentRate,
  currentEndTime,
  assetCode = "XLM",
  decimals = 7,
  onApplyAmendment,
  onPartialCancel,
}) => {
  const [newRate, setNewRate] = useState(currentRate);
  const [newEndTime, setNewEndTime] = useState(currentEndTime);
  const [bands, setBands] = useState<SalaryBand[]>([]);
  const [bandRole, setBandRole] = useState("");
  const [bandAck, setBandAck] = useState(false);
  const [bandError, setBandError] = useState("");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBands(loadSalaryBands());
  }, []);

  const roleOptions = useMemo(() => {
    const roles: string[] = [];
    for (const band of bands) {
      if (band.asset.trim().toUpperCase() !== assetCode.toUpperCase()) continue;
      if (!roles.includes(band.role)) roles.push(band.role);
    }
    return roles;
  }, [bands, assetCode]);
  const activeBandRole = roleOptions.includes(bandRole)
    ? bandRole
    : (roleOptions[0] ?? "");

  const bandChecks = useMemo<BandCheckRow[]>(() => {
    const trimmed = newRate.trim();
    if (bands.length === 0 || !/^\d+$/.test(trimmed)) return [];
    const ratePerSecond = BigInt(trimmed);
    if (ratePerSecond <= 0n) return [];
    return [
      {
        check: checkSalaryBands({
          asset: assetCode,
          decimals,
          ratePerSecond,
          role: activeBandRole || undefined,
          bands,
        }),
      },
    ];
  }, [bands, newRate, assetCode, decimals, activeBandRole]);

  function applyAmendment() {
    if (isSubmitBlockedByBands(bandChecks.map((row) => row.check), bandAck)) {
      setBandError("Acknowledge the salary-band warning to continue.");
      return;
    }
    setBandError("");
    onApplyAmendment(newRate, newEndTime);
  }

  return (
    <div className="bg-[var(--surface-raised)] shadow-[var(--shadow-card)] rounded-lg p-6 max-w-lg mx-auto">
      <h3 className="text-lg font-medium text-[var(--foreground-default)] mb-4">Stream Amendment & Partial Cancel (Stream #{streamId})</h3>
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-[var(--foreground-default)]">New Rate (per second)</label>
          <input
            type="text"
            value={newRate}
            onChange={(e) => {
              setNewRate(e.target.value);
              setBandAck(false);
              setBandError("");
            }}
            className="mt-1 block w-full border rounded-md shadow-sm p-2 text-sm font-mono"
            onChange={(e) => setNewRate(e.target.value)}
            className="mt-1 block w-full border rounded-md shadow-[var(--shadow-card)] p-2 text-sm font-mono"
          />
        </div>
        {bands.length > 0 && roleOptions.length > 0 && (
          <div>
            <label className="block text-sm font-medium text-gray-700">Salary band role / team</label>
            <select
              value={activeBandRole}
              onChange={(e) => {
                setBandRole(e.target.value);
                setBandAck(false);
                setBandError("");
              }}
              className="mt-1 block w-full border rounded-md shadow-sm p-2 text-sm"
            >
              {roleOptions.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </div>
        )}
        <SalaryBandWarnings
          rows={bandChecks}
          acknowledged={bandAck}
          onAcknowledgeChange={(next) => {
            setBandAck(next);
            setBandError("");
          }}
        />
        {bandError && (
          <p role="alert" className="text-sm text-red-600">
            {bandError}
          </p>
        )}
        <div>
          <label className="block text-sm font-medium text-[var(--foreground-default)]">New End Time (Timestamp)</label>
          <input
            type="text"
            value={newEndTime}
            onChange={(e) => setNewEndTime(e.target.value)}
            className="mt-1 block w-full border rounded-md shadow-[var(--shadow-card)] p-2 text-sm font-mono"
          />
        </div>
        <div className="flex gap-4">
          <button
            onClick={applyAmendment}
            className="flex-1 bg-indigo-600 text-white px-4 py-2 rounded-md text-sm hover:bg-indigo-700"
            onClick={() => onApplyAmendment(newRate, newEndTime)}
            className="flex-1 bg-[var(--accent-strong)] text-[var(--foreground-on-accent)] px-4 py-2 rounded-md text-sm hover:bg-[var(--accent-strong-hover)]"
          >
            Apply Rate & End Amendment
          </button>
          <button
            onClick={() => onPartialCancel(newEndTime)}
            className="flex-1 bg-[var(--status-danger-button)] text-[var(--foreground-on-danger)] px-4 py-2 rounded-md text-sm hover:bg-[var(--status-danger-button-end)]"
          >
            Partial Cancel & Refund Surplus
          </button>
        </div>
      </div>
    </div>
  );
};
