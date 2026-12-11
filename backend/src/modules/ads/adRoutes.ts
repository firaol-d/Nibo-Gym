import { Router } from "express";
import { verifyTelegramAuth, type AuthenticatedRequest } from "../auth/telegramAuth.js";
import { getUserAccessState, type UserService } from "../users/userService.js";
import type { AdService } from "./adService.js";

export function createAdRouter(adService: AdService, userService: UserService) {
  const router = Router();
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
