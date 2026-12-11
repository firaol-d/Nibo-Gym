import type { NextFunction, Request, Response } from "express";
import type { AuthenticatedRequest } from "./telegramAuth.js";

interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyBy?: "ip" | "userOrIp";
  message?: string;
}

export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, Bucket>();
  const {
    windowMs,
    max,
    keyBy = "userOrIp",
    message = "Too many requests. Please wait a moment and try again.",
  } = options;

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    // Periodically clean expired buckets to keep map bounded
    if (buckets.size > 5000) {
      for (const [k, b] of buckets.entries()) {
        if (b.resetAt <= now) buckets.delete(k);
      }
    }

    const authReq = req as AuthenticatedRequest;
    const key =
      keyBy === "userOrIp" && authReq.telegramUser?.id
        ? `u:${authReq.telegramUser.id}`
        : `ip:${req.ip || req.socket.remoteAddress || "unknown"}`;

    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (existing.count >= max) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({
        success: false,
        code: "RATE_LIMITED",
        error: message,
      });
    }

    existing.count++;
    return next();
  };
}
