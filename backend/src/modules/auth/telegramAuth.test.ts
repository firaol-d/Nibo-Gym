import { describe, it, expect } from "vitest";
import * as crypto from "crypto";
import { verifyTelegramInitData } from "./telegramAuth.js";

function signInitData(userId: number, firstName: string, botToken: string) {
  const authDate = Math.floor(Date.now() / 1000);
  const rawPairs: Array<[string, string]> = [
    ["auth_date", String(authDate)],
    ["user", JSON.stringify({ id: userId, first_name: firstName })],
  ];
  const pairs = rawPairs.sort(([a], [b]) => a.localeCompare(b));

  const dataCheckString = pairs.map(([k, v]) => `${k}=${v}`).join("\n");
  const secretKey = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest("hex");

  const params = new URLSearchParams();
  for (const [k, v] of pairs) params.set(k, v);
  params.set("hash", hash);
  return params.toString();
}

describe("Telegram HMAC-SHA256 Auth Verification", () => {
  const token = "123456:TEST_BOT_TOKEN";

  it("verifies valid initData and extracts user", () => {
    const raw = signInitData(998877, "Daniel", token);
    const result = verifyTelegramInitData(raw, token);
    expect(result.valid).toBe(true);
    expect(result.user?.id).toBe(998877);
    expect(result.user?.firstName).toBe("Daniel");
  });

  it("rejects tampered initData", () => {
    const raw = signInitData(998877, "Daniel", token).replace("Daniel", "Hacker");
    const result = verifyTelegramInitData(raw, token);
    expect(result.valid).toBe(false);
    expect(result.error).toMatch(/HMAC mismatch/i);
  });
});
