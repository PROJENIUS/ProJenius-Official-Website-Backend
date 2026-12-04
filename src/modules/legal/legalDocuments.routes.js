import express from "express";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { authenticateAdmin } from "../../middleware/authenticateAdmin.js";
import { csrfProtection } from "../../middleware/csrfProtection.js";
import { requirePermission } from "../admin/management/permissions.js";
import {
  getAdminLegalDocument,
  getPublicLegalDocument,
  saveAdminLegalDocument,
} from "./legalDocuments.controller.js";
import { LEGAL_SAVE_BODY_LIMIT } from "./legalDocument.limits.js";

const router = Router();
const legalWriteLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});

router.get(
  "/admin/:key",
  authenticateAdmin,
  requirePermission("legal:documents:view"),
  getAdminLegalDocument,
);
router.put(
  "/admin/:key",
  authenticateAdmin,
  requirePermission("legal:documents:edit"),
  legalWriteLimit,
  // Long documents: a larger body, read only after login and permission.
  express.json({ limit: LEGAL_SAVE_BODY_LIMIT }),
  csrfProtection,
  saveAdminLegalDocument,
);
router.get("/:key", getPublicLegalDocument);

export default router;
