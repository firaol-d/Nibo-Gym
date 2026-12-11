import { afterEach, describe, expect, it, vi } from "vitest";
import { env } from "../../config/env.js";
import { VerifyEtService } from "./verifyEtService.js";

describe("VerifyEtService", () => {
  const originalKey = env.VERIFY_ET_API_KEY;
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    env.VERIFY_ET_API_KEY = originalKey;
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("verifies valid references in sandbox mode when VERIFY_ET_API_KEY is unset", async () => {
    env.VERIFY_ET_API_KEY = "";
    const svc = new VerifyEtService();
    const res = await svc.verifyTransaction({
      provider: "telebirr",
      referenceNumber: "TB998877",
      expectedAmount: 295,
    });
    expect(res.verified).toBe(true);
    expect(res.sandboxMode).toBe(true);
    expect(res.amount).toBe(295);
    expect(res.rawStatus).toBe("SANDBOX_VERIFIED");
  });

  it("rejects FAIL prefix in sandbox mode and short references", async () => {
    env.VERIFY_ET_API_KEY = "";
    const svc = new VerifyEtService();
    const failRes = await svc.verifyTransaction({
      provider: "cbe",
      referenceNumber: "FAIL999",
      expectedAmount: 295,
    });
    expect(failRes.verified).toBe(false);

    const shortRes = await svc.verifyTransaction({
      provider: "cbe",
      referenceNumber: "123",
    });
    expect(shortRes.verified).toBe(false);
    expect(shortRes.rawStatus).toBe("INVALID_FORMAT");
  });

  it("rejects underpaid transactions from live Verify.et API", async () => {
    env.VERIFY_ET_API_KEY = "live_test_key";
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        verified: true,
        amount: 200,
        currency: "ETB",
        status: "VERIFIED",
      }),
    }) as any;

    const svc = new VerifyEtService();
    const res = await svc.verifyTransaction({
      provider: "cbe",
      referenceNumber: "FT26000123",
      expectedAmount: 350,
    });
    expect(res.verified).toBe(false);
    expect(res.rawStatus).toBe("AMOUNT_MISMATCH");
    expect(res.error).toContain("350 ETB");
  });
});
