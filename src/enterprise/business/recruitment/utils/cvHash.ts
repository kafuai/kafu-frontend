import { createHash } from "node:crypto";

export const sha256Buffer = (buffer: Buffer): string =>
  createHash("sha256").update(buffer).digest("hex");