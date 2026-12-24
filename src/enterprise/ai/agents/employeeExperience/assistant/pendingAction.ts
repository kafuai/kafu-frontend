import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export type PendingPayload = {
  userId: string;
  organizationId: string;
  exp: number;
} & (
  | { action: "leave"; type: "annual" | "emergency" | "unpaid" | "maternity"; startDate: number; endDate: number; reason: string }
  | { action: "letter"; reason: string }
  | { action: "permission"; date: string; kind: "during_shift" | "late_arrival" | "early_leave"; startTime: string; endTime: string; reason: string }
);

function sign(body: string): string {
  const secret = process.env.ASSISTANT_ACTION_SECRET;
  if (!secret || secret.length < 32) throw new Error("ASSISTANT_ACTION_SECRET is missing or too short.");
  return createHmac("sha256", secret).update(body).digest("base64url");
}

export function createToken(payload: PendingPayload): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function readToken(token: string, userId: string, organizationId: string): PendingPayload | null {
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const p = JSON.parse(Buffer.from(body, "base64url").toString()) as PendingPayload;
  return p.userId === userId && p.organizationId === organizationId && p.exp > Date.now() ? p : null;
}