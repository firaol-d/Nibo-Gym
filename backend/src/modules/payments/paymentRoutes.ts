import { Router } from "express";
import { z } from "zod";
import { createRateLimiter } from "../auth/rateLimitMiddleware.js";
import { verifyTelegramAuth, type AuthenticatedRequest } from "../auth/telegramAuth.js";
import { optionalSafeHttpUrl } from "../../utils/urlValidation.js";
import type { PaymentService } from "./paymentService.js";
import { VERIFY_ET_PROVIDERS } from "./verifyEtService.js";

const planSchema = z.enum(["pro", "premium"]).optional();

const promoSchema = z.object({
  code: z.string().min(2).max(40),
  plan: planSchema,
});

const verifyEtSchema = z.object({
  plan: z.enum(["pro", "premium"]),
  provider: z.enum(VERIFY_ET_PROVIDERS),
  referenceNumber: z.string().min(4).max(120),
});

const starsSchema = z.object({
  plan: planSchema,
});

const manualProofSchema = z.object({
  plan: planSchema,
  reference: z.string().min(2).max(120),
  proofUrl: optionalSafeHttpUrl,
  amount: z.string().max(40).optional(),
});

export function createPaymentRouter(paymentService: PaymentService) {
  const router = Router();
  router.use(verifyTelegramAuth);
  const sensitivePayLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 15,
    keyBy: "userOrIp",
    message: "Too many payment verification attempts. Please wait a minute.",
  });

  router.get("/status", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const status = await paymentService.getStatus(req.telegramUser);
      res.json({ success: true, ...status });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post("/verify-et", sensitivePayLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const parsed = verifyEtSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: "Invalid Verify.et details",
          details: parsed.error.issues,
        });
      }
      const result = await paymentService.verifyWithVerifyEt(req.telegramUser, parsed.data);
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({ success: false, error: err.message });
    }
  });

  router.post("/stars-invoice", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const parsed = starsSchema.safeParse(req.body || {});
      const plan = parsed.success ? parsed.data.plan ?? "pro" : "pro";
      const result = await paymentService.createStarsInvoiceLink(req.telegramUser, plan);
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  router.post("/redeem-promo", sensitivePayLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const parsed = promoSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: "Enter a valid promo code" });
      }
      const result = await paymentService.redeemPromoCode(
        req.telegramUser,
        parsed.data.code,
        parsed.data.plan
      );
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(err.statusCode || 500).json({ success: false, error: err.message });
    }
  });

  router.post("/manual-proof", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const parsed = manualProofSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: "Invalid payment proof",
          details: parsed.error.issues,
        });
      }
      const result = await paymentService.submitManualProof(req.telegramUser, parsed.data);
      res.status(201).json({ success: true, ...result });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  return router;
}
