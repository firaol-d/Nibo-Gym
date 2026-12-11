import { env } from "../../config/env.js";

export const VERIFY_ET_PROVIDERS = [
  "telebirr",
  "cbe",
  "cbe_birr",
  "dashen",
  "boa",
  "awash",
  "amole",
  "other",
] as const;

export type VerifyEtProvider = (typeof VERIFY_ET_PROVIDERS)[number];

export interface VerifyEtRequest {
  provider: VerifyEtProvider;
  referenceNumber: string;
  expectedAmount?: number | undefined;
}

export interface VerifyEtResult {
  verified: boolean;
  provider: VerifyEtProvider;
  referenceNumber: string;
  amount: number | null;
  currency: string;
  payerName: string | null;
  rawStatus: string;
  sandboxMode: boolean;
  error?: string | undefined;
}

export class VerifyEtService {
  private readonly baseUrl = "https://api.verify.et/api/v1";

  get isConfigured(): boolean {
    return Boolean(env.VERIFY_ET_API_KEY && env.VERIFY_ET_API_KEY.trim().length > 0);
  }

  async verifyTransaction(req: VerifyEtRequest): Promise<VerifyEtResult> {
    const cleanRef = req.referenceNumber.trim();
    if (!cleanRef || cleanRef.length < 4) {
      return {
        verified: false,
        provider: req.provider,
        referenceNumber: cleanRef,
        amount: null,
        currency: "ETB",
        payerName: null,
        rawStatus: "INVALID_FORMAT",
        sandboxMode: !this.isConfigured,
        error: "Invalid transaction reference format.",
      };
    }

    if (!this.isConfigured) {
      if (env.NODE_ENV === "production") {
        return {
          verified: false,
          provider: req.provider,
          referenceNumber: cleanRef,
          amount: null,
          currency: "ETB",
          payerName: null,
          rawStatus: "GATEWAY_UNCONFIGURED",
          sandboxMode: false,
          error: "Verify.et payment gateway is not configured on this server.",
        };
      }
      const simulatedSuccess =
        cleanRef.length >= 6 && !cleanRef.toUpperCase().startsWith("FAIL");
      return {
        verified: simulatedSuccess,
        provider: req.provider,
        referenceNumber: cleanRef,
        amount: req.expectedAmount ?? null,
        currency: "ETB",
        payerName: simulatedSuccess ? "Sandbox Payer" : null,
        rawStatus: simulatedSuccess ? "SANDBOX_VERIFIED" : "SANDBOX_FAILED",
        sandboxMode: true,
        error: simulatedSuccess ? undefined : "Sandbox simulated verification failure.",
      };
    }

    try {
      const response = await fetch(`${this.baseUrl}/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${env.VERIFY_ET_API_KEY}`,
        },
        body: JSON.stringify({
          provider: req.provider,
          reference: cleanRef,
          expectedAmount: req.expectedAmount,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as Record<string, any>;

      if (!response.ok || data.success === false) {
        return {
          verified: false,
          provider: req.provider,
          referenceNumber: cleanRef,
          amount: typeof data.amount === "number" ? data.amount : null,
          currency: (data.currency as string) || "ETB",
          payerName: (data.payerName as string) || null,
          rawStatus: (data.status as string) || `HTTP_${response.status}`,
          sandboxMode: false,
          error:
            (data.message as string) ||
            (data.error as string) ||
            "Verify.et verification failed.",
        };
      }

      const verified =
        typeof data.verified === "boolean"
          ? data.verified
          : data.status
            ? String(data.status).toUpperCase() === "VERIFIED" ||
              String(data.status).toUpperCase() === "COMPLETED"
            : true;
      const amount = typeof data.amount === "number" ? data.amount : null;

      if (verified && req.expectedAmount && amount !== null && amount < req.expectedAmount) {
        return {
          verified: false,
          provider: req.provider,
          referenceNumber: cleanRef,
          amount,
          currency: (data.currency as string) || "ETB",
          payerName: (data.payerName as string) || null,
          rawStatus: "AMOUNT_MISMATCH",
          sandboxMode: false,
          error: `Paid amount (${amount} ETB) is less than required (${req.expectedAmount} ETB).`,
        };
      }

      return {
        verified,
        provider: req.provider,
        referenceNumber: cleanRef,
        amount,
        currency: (data.currency as string) || "ETB",
        payerName: (data.payerName as string) || null,
        rawStatus: (data.status as string) || (verified ? "VERIFIED" : "FAILED"),
        sandboxMode: false,
        error: verified ? undefined : "Transaction could not be verified.",
      };
    } catch (err: any) {
      return {
        verified: false,
        provider: req.provider,
        referenceNumber: cleanRef,
        amount: null,
        currency: "ETB",
        payerName: null,
        rawStatus: "NETWORK_ERROR",
        sandboxMode: false,
        error: `Verify.et connection error: ${err?.message || "Unknown error"}`,
      };
    }
  }
}
