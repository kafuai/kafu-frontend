import type { ApplicationStatus } from "../types/recruitmentTypes";

export const APPLICATION_STATUSES: readonly ApplicationStatus[] = [
  "new",
  "reviewed",
  "shortlisted",
  "accepted",
  "rejected",
];

/** Allowed pipeline moves. The server is the authority; the UI imports this to show only valid options. */
export const ALLOWED_TRANSITIONS: Record<ApplicationStatus, readonly ApplicationStatus[]> = {
  new: ["reviewed", "shortlisted", "rejected"],
  reviewed: ["shortlisted", "rejected"],
  shortlisted: ["reviewed", "accepted", "rejected"],
  accepted: ["shortlisted"], // undo
  rejected: ["reviewed"], // reconsider
};

export const isApplicationStatus = (v: unknown): v is ApplicationStatus =>
  typeof v === "string" && (APPLICATION_STATUSES as readonly string[]).includes(v);

export const canMove = (from: ApplicationStatus, to: ApplicationStatus): boolean =>
  ALLOWED_TRANSITIONS[from].includes(to);

export type ScoreBand = "high" | "good" | "fair" | "low" | "none";

/** min inclusive, max exclusive. "none" = not analyzed yet. */
export const SCORE_BANDS: Record<ScoreBand, { min: number | null; max: number | null }> = {
  high: { min: 80, max: null },
  good: { min: 60, max: 80 },
  fair: { min: 40, max: 60 },
  low: { min: 0, max: 40 },
  none: { min: null, max: null },
};

export const isScoreBand = (v: unknown): v is ScoreBand =>
  typeof v === "string" && Object.prototype.hasOwnProperty.call(SCORE_BANDS, v);