import { randomBytes } from "node:crypto";

/**
 * URL slug for a job: readable ASCII part + 8 random hex chars (unique per organization).
 * Arabic-only titles have no ASCII part and become "job-xxxxxxxx".
 */
export function buildJobSlug(title: string): string {
  const base = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");

  return `${base || "job"}-${randomBytes(4).toString("hex")}`;
}