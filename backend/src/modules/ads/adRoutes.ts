import { Router } from "express";
import { verifyTelegramAuth, type AuthenticatedRequest } from "../auth/telegramAuth.js";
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

  return router;
}
