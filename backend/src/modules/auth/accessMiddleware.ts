import type { NextFunction, Response } from "express";
import { getUserAccessState, type UserService } from "../users/userService.js";
import type { AuthenticatedRequest } from "./telegramAuth.js";

/**
 * Middleware that runs after verifyTelegramAuth and blocks app routes
 * once the user's 3-day free trial expires without an active Pro or Premium plan.
 */
export function createRequireActiveAccess(userService: UserService) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.telegramUser) {
      return res.status(401).json({ success: false, error: "Unauthorized" });
    }
    try {
      const profile = await userService.getOrCreateUser(req.telegramUser);
      const access = getUserAccessState(profile);
      if (!access.hasAccess) {
        return res.status(402).json({
          success: false,
          code: "TRIAL_EXPIRED",
          error:
            "Your 3-day free trial has ended. Upgrade to NiboGym Pro or Premium to continue using NiboGym.",
          access,
        });
      }
      next();
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  };
}
