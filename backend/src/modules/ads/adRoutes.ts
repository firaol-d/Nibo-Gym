import { Router } from "express";
import { verifyTelegramAuth, type AuthenticatedRequest } from "../auth/telegramAuth.js";
import { isSafeHttpUrl } from "../../utils/urlValidation.js";
import { getUserAccessState, type UserService } from "../users/userService.js";
import type { AdService } from "./adService.js";

export function createAdRouter(adService: AdService, userService: UserService) {
  const router = Router();

  // Public advertiser portfolio endpoints (no user PII or contracts exposed)
  router.get("/showcase", async (_req, res) => {
    try {
      const showcase = await adService.getPublicShowcase();
      res.json({ success: true, ...showcase });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.get("/showcase/:id/image", async (req, res) => {
    try {
      const media = await adService.getShowcaseAdImage(String(req.params.id || ""));
      if (!media) {
        return res.status(404).send("Ad creative image not found");
      }
      res.setHeader("Content-Type", media.contentType);
      res.setHeader("Cache-Control", "public, max-age=300");
      res.send(media.buffer);
    } catch {
      res.status(404).send("Ad creative unavailable");
    }
  });

  // Public tracked CTA redirect (counts Telegram broadcast & showcase clicks in Notion)
  router.get("/go/:id", async (req, res) => {
    try {
      const adId = String(req.params.id || "");
      const ads = await adService.getPublicShowcase();
      const fromShowcase = ads.ads.find((a) => a.id === adId);
      let targetUrl = fromShowcase?.ctaUrl || "";

      if (!targetUrl) {
        const activeAds = await adService.getActiveBannerAds(false);
        targetUrl = activeAds.find((a) => a.id === adId)?.ctaUrl || "";
      }

      if (!targetUrl || !isSafeHttpUrl(targetUrl)) {
        return res.status(404).send("Offer link not found or expired");
      }

      const rawUid = String(req.query.uid || "").trim();
      const rawSrc = String(req.query.src || "").trim();
      const actorLabel = /^\d+$/.test(rawUid)
        ? `Telegram [#${rawUid}]`
        : rawSrc === "showcase"
          ? "Client Showcase"
          : "Offer Link";

      await adService.recordCtaClick(adId, actorLabel).catch(() => {});
      return res.redirect(302, targetUrl);
    } catch {
      return res.status(500).send("Unable to open offer link");
    }
  });

  router.use(verifyTelegramAuth);

  router.get("/active", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const profile = await userService.getOrCreateUser(req.telegramUser);
      const access = getUserAccessState(profile);
      const ads = await adService.getActiveBannerAds(!access.showAds);
      res.json({ success: true, showAds: access.showAds, ads });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  router.post("/:id/click", async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.telegramUser) return res.status(401).json({ success: false, error: "Unauthorized" });
      const adId = String(req.params.id || "");
      const actor = `${req.telegramUser.firstName}${req.telegramUser.username ? ` (@${req.telegramUser.username})` : ""} [#${req.telegramUser.id}]`;
      const updated = await adService.recordCtaClick(adId, actor);
      if (!updated) {
        return res.status(404).json({ success: false, error: "Ad campaign not found." });
      }
      res.json({ success: true, ctaClicks: updated.ctaClicks ?? 1 });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  return router;
}
