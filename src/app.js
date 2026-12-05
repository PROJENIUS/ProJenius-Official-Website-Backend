/*
 * =========================================================
 * PROJENIUS BACKEND — EXPRESS APPLICATION
 * Responsibility: Security, sessions and API registration
 * =========================================================
 */

import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import session from "express-session";
import MongoStore from "connect-mongo";
import multer from "multer";
import mongoose from "mongoose";
import { DATABASE_NAME } from "./config/database.js";
import { getAllowedOrigins, getPublicApiOrigin } from "./config/siteOrigins.js";
import { razorpayWebhook } from "./modules/courses/courses.controller.js";

import { registerApiRoutes } from "./routes/index.js";
import { adminActivityLog } from "./middleware/adminActivityLog.js";

const app = express();

// SECTION: TRUST PROXY
// Render sits in front of the app. Trusting that one proxy hop lets Express
// see the original HTTPS request, which is required to send the Secure admin
// login cookie (without it the cookie is silently not set and every admin
// sign-in fails with "Invalid security token") and gives per-visitor rate
// limits. Production trusts 1 hop by default; TRUST_PROXY=0..3 overrides.
const trustProxy = /^[0-3]$/.test(process.env.TRUST_PROXY || "")
  ? Number(process.env.TRUST_PROXY)
  : (process.env.NODE_ENV === "production" ? 1 : 0);
if (trustProxy > 0) app.set("trust proxy", trustProxy);

// SECTION: HTTPS ONLY IN PRODUCTION (behind Render's proxy; needs TRUST_PROXY=1)
if (process.env.NODE_ENV === "production") {
  app.use((req, res, next) => {
    if (req.secure || req.get("x-forwarded-proto") !== "http") return next();
    // The configured address, never the request's Host header (no host-header redirects).
    return res.redirect(308, `${getPublicApiOrigin()}${req.originalUrl}`);
  });
}

// SECTION: SECURITY HEADERS
app.disable("x-powered-by");
app.use(helmet());

// SECTION: ENVIRONMENT VALIDATION
const isProduction = process.env.NODE_ENV === "production";

if (!process.env.MONGODB_URI) {
  throw new Error("MONGODB_URI is not configured.");
}

if (
  !process.env.SESSION_SECRET ||
  Buffer.byteLength(process.env.SESSION_SECRET, "utf8") < 32
) {
  throw new Error(
    "SESSION_SECRET must be configured with at least 32 bytes."
  );
}

// SECTION: CORS CONFIGURATION
const allowedOrigins = getAllowedOrigins();

app.use(
  cors({
    origin(origin, callback) {
      // Requests without an Origin header (such as server-to-server
      // requests) are allowed, but receive no CORS permission header.
      if (!origin) {
        return callback(null, false);
      }

      const normalizedOrigin = origin.replace(/\/+$/, "");

      if (allowedOrigins.includes(normalizedOrigin)) {
        return callback(null, true);
      }

      if (process.env.AUTH_DIAGNOSTICS === "1") {
        console.warn("Admin authentication diagnostic", {
          event: "cors_rejected",
          reason: "origin_not_allowlisted",
          hasOrigin: true,
          adminOriginMatch: normalizedOrigin === allowedOrigins[0],
          publicOriginMatch: normalizedOrigin === allowedOrigins[1],
        });
      }

      return callback(new Error("Origin not allowed"));
    },

    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "X-CSRF-Token", "Idempotency-Key"],
    maxAge: 600,
  })
);

// Razorpay signs the exact request bytes. Keep this endpoint ahead of the
// JSON parser so signature verification uses the untouched raw body.
app.post(
  "/api/courses/payments/webhook",
  rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false }),
  express.raw({ type: "application/json", limit: "256kb" }),
  razorpayWebhook
);

// SECTION: REQUEST BODY LIMIT
// 100 KB everywhere, except the admin legal-document save, which reads its
// own larger body after login and permission checks (legalDocuments.routes.js).
const defaultJsonParser = express.json({ limit: "100kb" });
app.use((req, res, next) => (
  req.method === "PUT" && /^\/api\/legal\/admin\/[^/]+$/.test(req.path)
    ? next()
    : defaultJsonParser(req, res, next)
));

// SECTION: SESSION CONFIGURATION
const sessionStore = process.env.NODE_ENV === "test"
  ? new session.MemoryStore()
  : MongoStore.create({
      mongoUrl: process.env.MONGODB_URI,
      dbName: DATABASE_NAME,
      collectionName: "sessions",
      ttl: 7 * 24 * 60 * 60,
      autoRemove: "native",
    });

app.use(
  session({
    name: isProduction ? "__Host-pj.sid" : "pj.sid",
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    rolling: true,

    store: sessionStore,

    cookie: {
      httpOnly: true,
      secure: isProduction,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 1000,
    },
  })
);

// SECTION: GENERAL API RATE LIMIT
// Runs after the session is read: a signed-in admin (a session the server
// itself issued, so it cannot be faked) is not counted here. One admin page
// makes several calls plus a check every minute, and an office shares one IP;
// counting them locked staff out mid-work. Sign-in has its own limits.
app.use(
  "/api",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    skip: (req) => Boolean(req.session?.adminId),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      error: "Too many requests. Please try again later.",
    },
  })
);

export async function initializeSessionStore() {
  if (sessionStore.collectionP) await sessionStore.collectionP;
}

export async function closeSessionStore() {
  if (typeof sessionStore.close === "function") await sessionStore.close();
}

// SECTION: HEALTH CHECK
app.get("/api/health", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    if (!mongoose.connection.db) throw new Error("Database is not connected.");
    await mongoose.connection.db.admin().ping();
    return res.status(200).json({ status: "ok", database: "available" });
  } catch {
    return res.status(503).json({ status: "unavailable" });
  }
});

// SECTION: API ROUTE GROUPS
app.use(adminActivityLog);
registerApiRoutes(app);

// SECTION: NOT FOUND
app.use((_req, res) => {
  return res.status(404).json({
    error: "Resource not found.",
  });
});

// SECTION: CENTRAL ERROR HANDLER
app.use((error, _req, res, _next) => {
  if (res.headersSent) {
    return;
  }

  if (process.env.NODE_ENV !== "production") {
    console.error("API request failed.");
  }

  if (error.message === "Origin not allowed") {
    return res.status(403).json({
      error: "Request origin not allowed.",
    });
  }

  if (error instanceof multer.MulterError) {
    const isTooLarge = error.code === "LIMIT_FILE_SIZE";

    return res.status(isTooLarge ? 413 : 400).json({
      error: isTooLarge
        ? "The uploaded file must not exceed 5 MB."
        : "The uploaded file or form submission is invalid.",
    });
  }

  /* Body-parser errors: a plain message, never the parser's internals. */
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({ error: "The request body is not valid JSON." });
  }
  if (error.type === "entity.too.large" || error.status === 413) {
    return res.status(413).json({ error: "The request is too large." });
  }

  if (error.status === 400) {
    return res.status(400).json({
      error: error.expose === false ? "The request is invalid." : error.message,
    });
  }

  return res.status(500).json({
    error: "An unexpected server error occurred.",
  });
});

export default app;
