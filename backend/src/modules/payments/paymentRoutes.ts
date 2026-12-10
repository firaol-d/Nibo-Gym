import { Router } from "express";
import { z } from "zod";
import { verifyTelegramAuth, type AuthenticatedRequest } from "../auth/telegramAuth.js";
import type { PaymentService } from "./paymentService.js";

const promoSchema = z.object({
  code: z.string().min(2).max(40),
});

const manualProofSchema = z.object({
  reference: z.string().min(2).max(120),
  proofUrl: z.string().url().optional().or(z.literal("")),
  amount: z.string().max(40).optional(),
});

export function createPaymentRouter(paymentService: PaymentService) {
  const router = Router();
  router.use(verifyTelegramAuth);

  router.get("/status", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const status = await paymentService.getStatus(req.telegramUser);
      res.json({ success: true, ...status });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post("/stars-invoice", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const result = await paymentService.createStarsInvoiceLink(req.telegramUser);
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  router.post("/redeem-promo", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const parsed = promoSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: "Enter a valid promo code" });
      }
      const result = await paymentService.redeemPromoCode(req.telegramUser, parsed.data.code);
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
        return res.status(400).json({ success: false, error: "Invalid payment proof", details: parsed.error.issues });
      }
      const result = await paymentService.submitManualProof(req.telegramUser, parsed.data);
      res.status(201).json({ success: true, ...result });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  return router;
}
