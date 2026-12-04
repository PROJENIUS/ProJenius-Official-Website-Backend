
/* =========================================================
   PROJENIUS BACKEND — AUTH ROUTES
   Responsibility: Register admin authentication endpoints
========================================================= */

import { Router } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";

import {
  getCsrfToken,
  getCurrentAdmin,
  loginAdmin,
  logoutAdmin,
  inviteAdmin,
  acceptAdminInvitation,
  requestPasswordReset,
  resetAdminPassword,
} from "./auth.controller.js";

import { authenticateAdmin } from "../../../middleware/authenticateAdmin.js";
import { csrfProtection } from "../../../middleware/csrfProtection.js";

const router = Router();

// SECTION: LOGIN RATE LIMIT
// Counted per network address AND email: behind the Vercel proxy many admins
// share one address, so an address-only limit would lock everyone out.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  // Only failed attempts count: guessing is stopped, normal sign-ins never lock anyone out.
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip || "")}|${String(req.body?.email || "").trim().toLowerCase().slice(0, 254)}`,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    error: "Too many login attempts. Please try again later.",
  },
});

// Per account, whatever the address: the visitor address seen behind
// Render/Cloudflare can change between requests, so this caps password
// guessing on one admin account at 20 wrong tries per 15 minutes.
const loginAccountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `account|${String(req.body?.email || "").trim().toLowerCase().slice(0, 254)}`,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many login attempts for this account. Please wait 15 minutes or reset your password." },
});

const invitationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many invitation attempts. Please try again later." },
});

const recoveryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many account recovery attempts. Please try again later." },
});

// SECTION: ISSUE CSRF TOKEN
router.get("/csrf", getCsrfToken);

// SECTION: ADMIN LOGIN
router.post("/login", loginLimiter, loginAccountLimiter, csrfProtection, loginAdmin);
router.post("/invitations/accept", invitationLimiter, csrfProtection, acceptAdminInvitation);
router.post("/password/forgot", recoveryLimiter, csrfProtection, requestPasswordReset);
router.post("/password/reset", recoveryLimiter, csrfProtection, resetAdminPassword);

// SECTION: CURRENT ADMIN SESSION
router.get("/me", authenticateAdmin, getCurrentAdmin);

// SECTION: ADMIN LOGOUT
router.post(
  "/logout",
  authenticateAdmin,
  csrfProtection,
  logoutAdmin
);

router.post("/invitations", authenticateAdmin, csrfProtection, inviteAdmin);

export default router;
