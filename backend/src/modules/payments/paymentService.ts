import * as crypto from "crypto";
import { env } from "../../config/env.js";
import type { NiboStore } from "../../services/datastore/types.js";
import type { ProPayment, UserProfile } from "../../types/domain.js";
import type { TelegramUser } from "../auth/telegramAuth.js";
import { isUserProActive, type UserService } from "../users/userService.js";

export function parseIdList(raw?: string): number[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => !isNaN(n));
}

export function parsePromoCodes(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);
}

export class PaymentService {
  constructor(
    private store: NiboStore,
    private userService: UserService,
    private bot?: any
  ) {}

  setBot(bot: any) {
    this.bot = bot;
  }

  async getStatus(tgUser: TelegramUser) {
    const profile = await this.userService.getOrCreateUser(tgUser);
    const payments = await this.store.listPayments(tgUser.id);
    return {
      isPro: isUserProActive(profile),
      plan: profile.plan,
      proExpiresAt: profile.proExpiresAt ?? null,
      starsPrice: env.PRO_STARS_PRICE,
      durationDays: env.PRO_DURATION_DAYS,
      manualInstructions: env.MANUAL_PAYMENT_INSTRUCTIONS || null,
      payments,
    };
  }

  async activatePro(telegramId: number, durationDays = env.PRO_DURATION_DAYS): Promise<UserProfile> {
    const existing = await this.userService.getOrCreateUser({
      id: telegramId,
      firstName: "Athlete",
    });

    const baseTime =
      existing.proExpiresAt && new Date(existing.proExpiresAt).getTime() > Date.now()
        ? new Date(existing.proExpiresAt).getTime()
        : Date.now();
    const expiresAt = new Date(baseTime + durationDays * 86400 * 1000).toISOString();

    return this.store.upsertUser({
      ...existing,
      plan: "pro",
      proExpiresAt: expiresAt,
      updatedAt: new Date().toISOString(),
    });
  }

  async createStarsInvoiceLink(tgUser: TelegramUser): Promise<{ invoiceUrl: string; payload: string }> {
    await this.userService.getOrCreateUser(tgUser);
    const payload = `nibogym_pro:${tgUser.id}:${Date.now()}`;

    if (!this.bot?.api?.createInvoiceLink) {
      throw new Error("Telegram Bot is not configured with a valid TELEGRAM_BOT_TOKEN for Stars checkout.");
    }

    const invoiceUrl = await this.bot.api.createInvoiceLink(
      "NiboGym Pro (30 Days)",
      "Unlock Adaptive TDEE Coach, unlimited custom splits & saved meals, 90-day analytics, plate calculator & Telegram reports.",
      payload,
      "", // Empty provider_token for Telegram Stars (XTR)
      "XTR",
      [{ label: `NiboGym Pro (${env.PRO_DURATION_DAYS} days)`, amount: env.PRO_STARS_PRICE }]
    );

    return { invoiceUrl, payload };
  }

  async recordStarsSuccess(telegramId: number, chargeId: string, starsAmount: number) {
    const now = new Date().toISOString();
    const payment: ProPayment = {
      id: `pay-${crypto.randomUUID().slice(0, 8)}`,
      telegramId,
      provider: "telegram_stars",
      amount: String(starsAmount),
      currency: "XTR",
      status: "approved",
      reference: chargeId,
      proofUrl: "",
      createdAt: now,
      resolvedAt: now,
    };
    await this.store.createPayment(payment);
    const updatedUser = await this.activatePro(telegramId);
    return { payment, profile: updatedUser };
  }

  async redeemPromoCode(tgUser: TelegramUser, code: string) {
    const normalized = code.trim().toUpperCase();
    const allowed = parsePromoCodes(env.PRO_PROMO_CODES);
    if (!normalized || !allowed.includes(normalized)) {
      const err = new Error("Invalid or expired promo code.");
      (err as any).statusCode = 400;
      throw err;
    }

    const now = new Date().toISOString();
    const payment = await this.store.createPayment({
      id: `pay-${crypto.randomUUID().slice(0, 8)}`,
      telegramId: tgUser.id,
      provider: "promo_code",
      amount: "0",
      currency: "PROMO",
      status: "approved",
      reference: normalized,
      proofUrl: "",
      createdAt: now,
      resolvedAt: now,
    });

    const profile = await this.activatePro(tgUser.id);
    return { payment, profile };
  }

  async submitManualProof(
    tgUser: TelegramUser,
    input: { reference: string; proofUrl?: string | undefined; amount?: string | undefined }
  ) {
    const profile = await this.userService.getOrCreateUser(tgUser);
    const now = new Date().toISOString();
    const created = await this.store.createPayment({
      id: `pay-${crypto.randomUUID().slice(0, 8)}`,
      telegramId: tgUser.id,
      provider: "manual_proof",
      amount: input.amount || `${env.PRO_STARS_PRICE} XTR eq.`,
      currency: "MANUAL",
      status: "pending",
      reference: input.reference.trim(),
      proofUrl: input.proofUrl?.trim() || "",
      createdAt: now,
      resolvedAt: null,
    });

    // Notify Admins on Telegram with inline Approve / Reject buttons
    const adminIds = parseIdList(env.TELEGRAM_ADMIN_CHAT_IDS);
    let notified = 0;
    if (this.bot?.api?.sendMessage && adminIds.length > 0) {
      const msg =
        `💳 *NiboGym Pro Payment Proof*\n` +
        `• *User:* ${profile.firstName} (\`${tgUser.id}\`)\n` +
        `• *Reference:* \`${created.reference}\`\n` +
        (created.proofUrl ? `• *Receipt Link:* ${created.proofUrl}\n` : "") +
        `• *Amount:* ${created.amount}\n\n` +
        `_Approve to grant ${env.PRO_DURATION_DAYS} days of NiboGym Pro:_`;

      for (const adminId of adminIds) {
        try {
          await this.bot.api.sendMessage(adminId, msg, {
            parse_mode: "Markdown",
            reply_markup: {
              inline_keyboard: [
                [
                  { text: "✅ Approve Pro", callback_data: `pro_appr:${created.id}` },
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

    if (approve) {
      await this.activatePro(payment.telegramId);
    }

    if (this.bot?.api?.sendMessage) {
      const text = approve
        ? `🎉 *NiboGym Pro Activated!*\nYour payment proof was approved. Enjoy ${env.PRO_DURATION_DAYS} days of NiboGym Pro!`
        : `⚠️ Your NiboGym Pro payment proof (${payment.reference}) was declined. Please double-check your reference and try again.`;
      await this.bot.api.sendMessage(payment.telegramId, text, { parse_mode: "Markdown" }).catch(() => {});
    }

    return updated;
  }
}
