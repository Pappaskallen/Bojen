/**
 * The yard module's settings in `tenant.settings.yard`. Off unless the firm turns it on, so
 * a travelling mechanic never sees pages for a yard they do not have.
 */
export interface YardSettings {
  enabled: boolean;
  /** Work is invoiced in steps of this many minutes, rounded up. */
  stepMinutes: number;
}

export const DEFAULT_YARD_SETTINGS: YardSettings = { enabled: false, stepMinutes: 15 };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export function yardSettings(tenantSettings: unknown): YardSettings {
  const raw = isRecord(tenantSettings) && isRecord(tenantSettings.yard) ? tenantSettings.yard : {};
  const step = raw.stepMinutes;
  return {
    enabled: raw.enabled === true,
    stepMinutes:
      typeof step === "number" && [1, 5, 6, 10, 15, 30, 60].includes(step)
        ? step
        : DEFAULT_YARD_SETTINGS.stepMinutes,
  };
}
