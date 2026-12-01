import { Router } from "express";
import rateLimit from "express-rate-limit";
import { authenticateAdmin } from "../../middleware/authenticateAdmin.js";
import { csrfProtection } from "../../middleware/csrfProtection.js";
import { requirePermission } from "../admin/management/permissions.js";
import { createReview, deleteReview, listAdminReviews, listPublicReviews, updateReview } from "./learnerReviews.controller.js";

/* /api/learner-reviews          public: published reviews only
   /api/learner-reviews/admin    Admin → Learner Reviews (signed in, permission, CSRF) */

const router = Router();
const writeLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 60, standardHeaders: "draft-8", legacyHeaders: false });
const publicLimit = rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false });

router.get("/admin", authenticateAdmin, requirePermission("reviews:learner:view"), listAdminReviews);
router.post("/admin", authenticateAdmin, requirePermission("reviews:learner:edit"), writeLimit, csrfProtection, createReview);
router.put("/admin/:id", authenticateAdmin, requirePermission("reviews:learner:edit"), writeLimit, csrfProtection, updateReview);
router.delete("/admin/:id", authenticateAdmin, requirePermission("reviews:learner:edit"), writeLimit, csrfProtection, deleteReview);
router.get("/", publicLimit, listPublicReviews);

export default router;
