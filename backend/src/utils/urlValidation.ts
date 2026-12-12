import type { Request } from "express";
import { z } from "zod";
import { env } from "../config/env.js";

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export const optionalSafeHttpUrl = z.preprocess(
  (v) => (typeof v === "string" ? v.trim() : v),
  z
    .string()
    .max(2048)
    .refine((v) => v === "" || isSafeHttpUrl(v), {
      message: "URL must use http:// or https://",
    })
    .optional()
);

export const requiredSafeHttpUrl = z.preprocess(
  (v) => (typeof v === "string" ? v.trim() : v),
  z
    .string()
    .min(1, "CTA link is required")
    .max(2048)
    .refine((v) => isSafeHttpUrl(v), {
      message: "CTA link must use http:// or https://",
    })
);

export function resolveCanonicalOrigin(req: Request): string {
  if (env.WEBAPP_URL && isSafeHttpUrl(env.WEBAPP_URL)) {
    return env.WEBAPP_URL.replace(/\/+$/, "");
  }
  const rawHost = String(req.get("host") || "");
  if (/^[a-z0-9.-]+(:\d+)?$/i.test(rawHost)) {
    const proto = req.protocol === "https" ? "https" : "http";
    return `${proto}://${rawHost}`;
  }
  return "http://localhost:3000";
}
