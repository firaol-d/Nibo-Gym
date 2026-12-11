import * as crypto from "crypto";
import { env } from "../../config/env.js";
import type { NiboStore } from "../../services/datastore/types.js";
import type { PaidPlanTier, PromoCode, ProPayment, UserProfile } from "../../types/domain.js";
import type { TelegramUser } from "../auth/telegramAuth.js";
import {
  getUserAccessState,
  isUserPremiumActive,
  isUserProActive,
  parseAdminIds,
  type UserService,
} from "../users/userService.js";
import { VerifyEtService, type VerifyEtProvider } from "./verifyEtService.js";

export function parseIdList(raw?: string): number[] {
  return parseAdminIds(raw);
}

export function parsePromoCodes(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);
}

export function computeDiscountedPrice(basePrice: number, discountPct?: number | null): number {
  if (!discountPct || discountPct <= 0) return basePrice;
  if (discountPct >= 100) return 0;
  return Math.max(1, Math.round(basePrice * (1 - discountPct / 100)));
}

export class PaymentService {
  readonly verifyEt: VerifyEtService;
  private refLocks = new Map<string, Promise<unknown>>();
  private promoLocks = new Map<string, Promise<unknown>>();

  constructor(
    private store: NiboStore,
    private userService: UserService,
    private bot?: any
  ) {
    this.verifyEt = new VerifyEtService();
  }

  private async withKeyLock<T>(
    map: Map<string, Promise<unknown>>,
    key: string,
    fn: () => Promise<T>
  ): Promise<T> {
    const prev = map.get(key) ?? Promise.resolve();
    const run = prev.catch(() => {}).then(fn);
    map.set(key, run);
    try {
      return await run;
    } finally {
      if (map.get(key) === run) {
        map.delete(key);
      }
    }
  }

  setBot(bot: any) {
    this.bot = bot;
  }

  private async recordPromoConversion(promoCode?: string | null): Promise<void> {
    const normalized = promoCode?.trim().toUpperCase();
    if (!normalized) return;
    await this.withKeyLock(this.promoLocks, normalized, async () => {
      const promo = await this.store.getPromoByCode(normalized);
      if (!promo) return;
      await this.store.upsertPromo({
        ...promo,
        paidConversions: (promo.paidConversions ?? 0) + 1,
      });
    });
  }

  private formatUsedByEntry(existingSummary: string | undefined, tgUser: TelegramUser): string {
    const tag = `#${tgUser.id}`;
    const label = `${tgUser.firstName}${tgUser.username ? ` (@${tgUser.username})` : ""} [${tag}]`;
    const parts = (existingSummary || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.some((p) => p.includes(tag))) {
      return parts.join(", ");
    }
    const next = [label, ...parts];
    let joined = next.join(", ");
    while (joined.length > 1800 && next.length > 1) {
      next.pop();
      joined = `${next.join(", ")} (+more)`;
    }
    return joined;
  }

  getPlanPricing(profile: UserProfile) {
    const pct = profile.activeDiscountPct ?? 0;
    return {
      proPriceEtb: computeDiscountedPrice(env.PRO_PRICE_ETB, pct),
      premiumPriceEtb: computeDiscountedPrice(env.PREMIUM_PRICE_ETB, pct),
      baseProPriceEtb: env.PRO_PRICE_ETB,
      basePremiumPriceEtb: env.PREMIUM_PRICE_ETB,
      proStarsPrice: computeDiscountedPrice(env.PRO_STARS_PRICE, pct),
      premiumStarsPrice: computeDiscountedPrice(env.PREMIUM_STARS_PRICE, pct),
      activeDiscountPct: pct > 0 ? pct : null,
      activePromoCode: profile.activePromoCode ?? null,
      referredByPromoCode: profile.referredByPromoCode ?? null,
    };
  }

  async getStatus(tgUser: TelegramUser) {
    // Always fetch fresh on payment status check so instant approvals reflect immediately
    this.store.clearUserCache?.(tgUser.id);
    const profile = await this.userService.getOrCreateUser(tgUser);
    const payments = await this.store.listPayments(tgUser.id);
    const access = getUserAccessState(profile);
    return {
      isPro: isUserProActive(profile),
      isPremium: isUserPremiumActive(profile),
      plan: profile.plan,
      proExpiresAt: profile.proExpiresAt ?? null,
      access,
      pricing: this.getPlanPricing(profile),
      starsPrice: env.PRO_STARS_PRICE,
      durationDays: env.PRO_DURATION_DAYS,
      trialDays: env.TRIAL_DAYS,
      verifyEtConfigured: this.verifyEt.isConfigured,
      manualInstructions: env.MANUAL_PAYMENT_INSTRUCTIONS || null,
      payments,
    };
  }

  async activatePlan(
    telegramId: number,
    plan: PaidPlanTier = "pro",
    durationDays = env.PRO_DURATION_DAYS,
    consumeDiscount = false,
    extraRedeemedPromo?: string
  ): Promise<UserProfile> {
    this.store.clearUserCache?.(telegramId);
    const existing = await this.userService.getOrCreateUser({
      id: telegramId,
      firstName: "Athlete",
    });

    const isUpgradingFromProToPremium = existing.plan === "pro" && plan === "premium";
    const baseTime =
      !isUpgradingFromProToPremium &&
      existing.proExpiresAt &&
      new Date(existing.proExpiresAt).getTime() > Date.now()
        ? new Date(existing.proExpiresAt).getTime()
        : Date.now();
    const expiresAt = new Date(baseTime + durationDays * 86400 * 1000).toISOString();

    const redeemedPromos = extraRedeemedPromo
      ? Array.from(new Set([...(existing.redeemedPromos || []), extraRedeemedPromo]))
      : existing.redeemedPromos;

    const updated = await this.store.upsertUser({
      ...existing,
      plan,
      proExpiresAt: expiresAt,
      activeDiscountPct: consumeDiscount ? undefined : existing.activeDiscountPct,
      activePromoCode: consumeDiscount ? undefined : existing.activePromoCode,
      referredByPromoCode: existing.referredByPromoCode || extraRedeemedPromo,
      redeemedPromos,
      updatedAt: new Date().toISOString(),
    });
    return updated;
  }

  // Legacy alias kept for compatibility
  async activatePro(telegramId: number, durationDays = env.PRO_DURATION_DAYS): Promise<UserProfile> {
    return this.activatePlan(telegramId, "pro", durationDays);
  }

  async verifyWithVerifyEt(
    tgUser: TelegramUser,
    input: { plan: PaidPlanTier; provider: VerifyEtProvider; referenceNumber: string }
  ) {
    const cleanRef = input.referenceNumber.trim().toUpperCase();
    return this.withKeyLock(this.refLocks, cleanRef, async () => {
      const existingRef = await this.store.findPaymentByReference(cleanRef);
      if (existingRef) {
        const err = new Error("This transaction reference has already been used.");
        (err as any).statusCode = 409;
        throw err;
      }

      const profile = await this.userService.getOrCreateUser(tgUser);
      const pricing = this.getPlanPricing(profile);
      const expectedAmount =
        input.plan === "premium" ? pricing.premiumPriceEtb : pricing.proPriceEtb;

      const verification = await this.verifyEt.verifyTransaction({
        provider: input.provider,
        referenceNumber: cleanRef,
        expectedAmount,
      });

      if (!verification.verified) {
        const err = new Error(verification.error || "Verify.et could not confirm this transaction.");
        (err as any).statusCode = 400;
        throw err;
      }

      const usedPromoCode = profile.activePromoCode || profile.referredByPromoCode || undefined;
      const now = new Date().toISOString();
      const payment: ProPayment = {
        id: `pay-${crypto.randomUUID().slice(0, 8)}`,
        telegramId: tgUser.id,
        plan: input.plan,
        provider: "verify_et",
        amount: String(verification.amount ?? expectedAmount),
        currency: verification.currency || "ETB",
        status: "approved",
        reference: cleanRef,
        promoCode: usedPromoCode,
        proofUrl: "",
        createdAt: now,
        resolvedAt: now,
      };

      await this.store.createPayment(payment);
      const updatedProfile = await this.activatePlan(tgUser.id, input.plan, env.PRO_DURATION_DAYS, true);
      await this.recordPromoConversion(usedPromoCode).catch(() => {});

      if (this.bot?.api?.sendMessage) {
        const label = input.plan === "premium" ? "Premium (Ad-Free)" : "Pro";
        await this.bot.api
          .sendMessage(
            tgUser.id,
            `🎉 *NiboGym ${label} Activated!*\nYour Verify.et reference \`${cleanRef}\` (${payment.amount} ETB) was confirmed immediately. Your account is now *${input.plan.toUpperCase()}* for ${env.PRO_DURATION_DAYS} days!`,
            { parse_mode: "Markdown" }
          )
          .catch(() => {});
      }

      return {
        payment,
        profile: updatedProfile,
        access: getUserAccessState(updatedProfile),
        pricing: this.getPlanPricing(updatedProfile),
        verification,
      };
    });
  }

  async createStarsInvoiceLink(
    tgUser: TelegramUser,
    plan: PaidPlanTier = "pro"
  ): Promise<{ invoiceUrl: string; payload: string }> {
    const profile = await this.userService.getOrCreateUser(tgUser);
    const pricing = this.getPlanPricing(profile);
    const starsAmount = Math.max(
      1,
      plan === "premium" ? pricing.premiumStarsPrice : pricing.proStarsPrice
    );
    const payload = `nibogym:${plan}:${tgUser.id}:${Date.now()}`;

    if (!this.bot?.api?.createInvoiceLink) {
      throw new Error(
        "Telegram Bot is not configured with a valid TELEGRAM_BOT_TOKEN for Stars checkout."
      );
    }

    const title =
      plan === "premium"
        ? "NiboGym Premium · Ad-Free (30 Days)"
        : "NiboGym Pro (30 Days)";
    const desc =
      plan === "premium"
        ? "Full NiboGym Pro access plus zero ads across the app and Telegram broadcasts."
        : "Unlock Adaptive TDEE Coach, unlimited custom splits, saved meals, PDF reports & full access.";

    const invoiceUrl = await this.bot.api.createInvoiceLink(
      title,
      desc,
      payload,
      "", // Empty provider_token for Telegram Stars (XTR)
      "XTR",
      [{ label: `${title}`, amount: starsAmount }]
    );

    return { invoiceUrl, payload };
  }

  async recordStarsSuccess(
    telegramId: number,
    chargeId: string,
    starsAmount: number,
    payload = ""
  ) {
    const existingProfile = await this.userService.getOrCreateUser({
      id: telegramId,
      firstName: "Athlete",
    });
    const usedPromoCode = existingProfile.activePromoCode || existingProfile.referredByPromoCode || undefined;
    const plan: PaidPlanTier = payload.includes(":premium:") ? "premium" : "pro";
    const now = new Date().toISOString();
    const payment: ProPayment = {
      id: `pay-${crypto.randomUUID().slice(0, 8)}`,
      telegramId,
      plan,
      provider: "telegram_stars",
      amount: String(starsAmount),
      currency: "XTR",
      status: "approved",
      reference: chargeId,
      promoCode: usedPromoCode,
      proofUrl: "",
      createdAt: now,
      resolvedAt: now,
    };
    await this.store.createPayment(payment);
    const updatedUser = await this.activatePlan(telegramId, plan, env.PRO_DURATION_DAYS, true);
    await this.recordPromoConversion(usedPromoCode).catch(() => {});
    return { payment, profile: updatedUser };
  }

  async redeemPromoCode(
    tgUser: TelegramUser,
    code: string,
    desiredPlan?: PaidPlanTier
  ) {
    const normalized = code.trim().toUpperCase();
    if (!normalized) {
      const err = new Error("Enter a promo code.");
      (err as any).statusCode = 400;
      throw err;
    }

    return this.withKeyLock(this.promoLocks, normalized, async () => {
      this.store.clearUserCache?.(tgUser.id);
      const profile = await this.userService.getOrCreateUser(tgUser);
      if (
        (profile.redeemedPromos || []).includes(normalized) ||
        profile.referredByPromoCode === normalized
      ) {
        const err = new Error("You have already redeemed this promo code.");
        (err as any).statusCode = 400;
        throw err;
      }

      const dbPromo: PromoCode | null = await this.store.getPromoByCode(normalized);

      if (dbPromo) {
        if (!dbPromo.active) {
          const err = new Error("This promo code has been deactivated.");
          (err as any).statusCode = 400;
          throw err;
        }
        if (dbPromo.expiresAt && new Date(dbPromo.expiresAt).getTime() < Date.now()) {
          const err = new Error("This promo code has expired.");
          (err as any).statusCode = 400;
          throw err;
        }
        if (dbPromo.currentUses >= dbPromo.maxUses) {
          const err = new Error(
            `Promo code limit reached (${dbPromo.maxUses}/${dbPromo.maxUses} people already claimed it).`
          );
          (err as any).statusCode = 400;
          throw err;
        }
        if (
          desiredPlan &&
          dbPromo.targetPlan !== "both" &&
          dbPromo.targetPlan !== desiredPlan
        ) {
          const err = new Error(
            `This promo code only applies to the ${dbPromo.targetPlan.toUpperCase()} plan.`
          );
          (err as any).statusCode = 400;
          throw err;
        }

        // Reserve a slot atomically under promo lock & compute promoter payout owed
        const nextUses = dbPromo.currentUses + 1;
        const payoutRate = Math.max(0, dbPromo.payoutPerUseEtb ?? 0);
        const nextTotalOwed = Math.round(nextUses * payoutRate * 100) / 100;
        await this.store.upsertPromo({
          ...dbPromo,
          currentUses: nextUses,
          totalOwedEtb: nextTotalOwed,
          usedBySummary: this.formatUsedByEntry(dbPromo.usedBySummary, tgUser),
        });

        if (dbPromo.effect === "free_days" || dbPromo.value >= 100) {
          const days =
            dbPromo.effect === "free_days"
              ? Math.max(1, Math.round(dbPromo.value))
              : env.PRO_DURATION_DAYS;
          const activatedPlan: PaidPlanTier =
            dbPromo.targetPlan === "premium" ||
            (dbPromo.targetPlan === "both" && desiredPlan === "premium")
              ? "premium"
              : "pro";

          const now = new Date().toISOString();
          const payment = await this.store.createPayment({
            id: `pay-${crypto.randomUUID().slice(0, 8)}`,
            telegramId: tgUser.id,
            plan: activatedPlan,
            provider: "promo_code",
            amount: "0",
            currency: "PROMO",
            status: "approved",
            reference: normalized,
            promoCode: normalized,
            proofUrl: "",
            createdAt: now,
            resolvedAt: now,
          });

          const updatedProfile = await this.activatePlan(
            tgUser.id,
            activatedPlan,
            days,
            false,
            normalized
          );

          return {
            mode: "activated" as const,
            payment,
            profile: updatedProfile,
            access: getUserAccessState(updatedProfile),
            pricing: this.getPlanPricing(updatedProfile),
            message: `Promo ${normalized} unlocked ${days} days of NiboGym ${activatedPlan.toUpperCase()}!`,
          };
        }

        // Percentage discount saved on user profile for Verify.et / Stars checkout
        const pct = Math.min(99, Math.max(1, Math.round(dbPromo.value)));
        const updatedProfile = await this.store.upsertUser({
          ...profile,
          activeDiscountPct: pct,
          activePromoCode: normalized,
          referredByPromoCode: profile.referredByPromoCode || normalized,
          redeemedPromos: [...(profile.redeemedPromos || []), normalized],
          updatedAt: new Date().toISOString(),
        });

        return {
          mode: "discount" as const,
          profile: updatedProfile,
          access: getUserAccessState(updatedProfile),
          pricing: this.getPlanPricing(updatedProfile),
          discountPct: pct,
          message: `${pct}% OFF applied (${normalized})! Your discounted checkout prices are ready below.`,
        };
      }

      // Legacy env fallback (PRO_PROMO_CODES)
      const allowed = parsePromoCodes(env.PRO_PROMO_CODES);
      if (!allowed.includes(normalized)) {
        const err = new Error("Invalid or expired promo code.");
        (err as any).statusCode = 400;
        throw err;
      }

      const now = new Date().toISOString();
      const targetPlan: PaidPlanTier = desiredPlan === "premium" ? "premium" : "pro";
      const payment = await this.store.createPayment({
        id: `pay-${crypto.randomUUID().slice(0, 8)}`,
        telegramId: tgUser.id,
        plan: targetPlan,
        provider: "promo_code",
        amount: "0",
        currency: "PROMO",
        status: "approved",
        reference: normalized,
        proofUrl: "",
        createdAt: now,
        resolvedAt: now,
      });

      const updatedProfile = await this.activatePlan(
        tgUser.id,
        targetPlan,
        env.PRO_DURATION_DAYS,
        false,
        normalized
      );

      return {
        mode: "activated" as const,
        payment,
        profile: updatedProfile,
        access: getUserAccessState(updatedProfile),
        pricing: this.getPlanPricing(updatedProfile),
        message: `Promo ${normalized} activated ${targetPlan.toUpperCase()} for ${env.PRO_DURATION_DAYS} days!`,
      };
    });
  }

  async submitManualProof(
    tgUser: TelegramUser,
    input: { plan?: PaidPlanTier | undefined; reference: string; proofUrl?: string | undefined; amount?: string | undefined }
  ) {
    const profile = await this.userService.getOrCreateUser(tgUser);
    const plan: PaidPlanTier = input.plan === "premium" ? "premium" : "pro";
    const pricing = this.getPlanPricing(profile);
    const defaultAmt =
      plan === "premium" ? `${pricing.premiumPriceEtb} ETB` : `${pricing.proPriceEtb} ETB`;

    const usedPromoCode = profile.activePromoCode || profile.referredByPromoCode || undefined;
    const now = new Date().toISOString();
    const created = await this.store.createPayment({
      id: `pay-${crypto.randomUUID().slice(0, 8)}`,
      telegramId: tgUser.id,
      plan,
      provider: "manual_proof",
      amount: input.amount || defaultAmt,
      currency: "ETB",
      status: "pending",
      reference: input.reference.trim(),
      promoCode: usedPromoCode,
      proofUrl: input.proofUrl?.trim() || "",
      createdAt: now,
      resolvedAt: null,
    });

    // Notify Admins on Telegram with inline Approve / Reject buttons
    const adminIds = parseIdList(env.TELEGRAM_ADMIN_CHAT_IDS);
    let notified = 0;
    if (this.bot?.api?.sendMessage && adminIds.length > 0) {
      const msg =
        `💳 *NiboGym ${plan.toUpperCase()} Payment Proof*\n` +
        `• *User:* ${profile.firstName} (\`${tgUser.id}\`)\n` +
        `• *Plan:* ${plan.toUpperCase()}\n` +
        `• *Reference:* \`${created.reference}\`\n` +
        (created.proofUrl ? `• *Receipt Link:* ${created.proofUrl}\n` : "") +
        `• *Amount:* ${created.amount}\n\n` +
        `_Approve to immediately set user to ${plan.toUpperCase()} (${env.PRO_DURATION_DAYS} days):_`;

      for (const adminId of adminIds) {
        try {
          await this.bot.api.sendMessage(adminId, msg, {
            parse_mode: "Markdown",
            reply_markup: {
              inline_keyboard: [
                [
                  { text: `✅ Approve ${plan.toUpperCase()}`, callback_data: `pro_appr:${created.id}` },
                  { text: "❌ Reject", callback_data: `pro_rej:${created.id}` },
                ],
              ],
            },
          });
          notified++;
        } catch {
          // ignore individual admin delivery error
        }
      }
    }

    return { payment: created, adminsNotified: notified };
  }

  async resolveManualProof(paymentId: string, approve: boolean): Promise<ProPayment | null> {
    const payment = await this.store.getPayment(paymentId);
    if (!payment || payment.status !== "pending") return payment;

    const updated: ProPayment = {
      ...payment,
      status: approve ? "approved" : "rejected",
      resolvedAt: new Date().toISOString(),
    };
    await this.store.updatePayment(updated);

    const plan: PaidPlanTier = payment.plan === "premium" ? "premium" : "pro";
    if (approve) {
      const updatedUser = await this.activatePlan(payment.telegramId, plan, env.PRO_DURATION_DAYS, true);
      await this.recordPromoConversion(
        payment.promoCode || updatedUser.referredByPromoCode
      ).catch(() => {});
    } else {
      this.store.clearUserCache?.(payment.telegramId);
    }

    if (this.bot?.api?.sendMessage) {
      const text = approve
        ? `🎉 *NiboGym ${plan.toUpperCase()} Activated!*\nYour payment proof was approved. Your account is now *${plan.toUpperCase()}* for ${env.PRO_DURATION_DAYS} days!`
        : `⚠️ Your NiboGym payment proof (${payment.reference}) was declined. Please double-check your reference and try again.`;
      await this.bot.api.sendMessage(payment.telegramId, text, { parse_mode: "Markdown" }).catch(() => {});
    }

    return updated;
  }
}
