/* =========================================================
   HOME PAGE "HIGHLIGHTS & UPDATES" — ORDER

   GET  /api/home-highlights          public: the row, in order
   PUT  /api/admin/home-highlights    save an order ([] = reset)

   The row holds the newest published articles (up to 10) and
   the website's four built-in cards. An admin may set any order.
   A newly published article is not in the saved order yet, so it
   opens the row (newest first); everything else keeps its place.
========================================================= */

import ContentArticle from "./contentArticle.model.js";
import HomeHighlightsOrder from "./homeHighlights.model.js";
import AdminAuditEvent from "../admin/management/adminAudit.model.js";
import { serializePublicArticle } from "./publishing.service.js";

export const HOME_ARTICLE_LIMIT = 10;
export const BUILT_IN_KEYS = Object.freeze([
  "builtin:explore-news",
  "builtin:explore-courses",
  "builtin:explore-workshops",
  "builtin:explore-startup",
]);
const KEY_PATTERN = /^(?:article:[a-f\d]{24}|builtin:explore-(?:news|courses|workshops|startup))$/;
const MAX_KEYS = 40;

const articleKey = (article) => `article:${String(article._id)}`;

/**
 * The row's final order, as keys.
 * articles: newest first. saved: the admin's order (may name cards that
 * are gone; those are skipped).
 */
export function arrangeHomeRow(articles, saved = []) {
  const present = new Set([...articles.map(articleKey), ...BUILT_IN_KEYS]);
  const savedSet = new Set(saved);
  const fresh = articles.map(articleKey).filter((key) => !savedSet.has(key));
  const kept = saved.filter((key) => present.has(key));
  const keptSet = new Set(kept);
  const missingBuiltIns = BUILT_IN_KEYS.filter((key) => !keptSet.has(key));
  return [...new Set([...fresh, ...kept, ...missingBuiltIns])];
}

export function validateHomeOrder(order) {
  if (!Array.isArray(order)) return "Order must be a list.";
  if (order.length > MAX_KEYS) return "Too many cards in the order.";
  if (order.some((key) => typeof key !== "string" || !KEY_PATTERN.test(key))) return "The order names a card that does not exist.";
  if (new Set(order).size !== order.length) return "Each card may appear only once.";
  return null;
}

async function homeArticles() {
  return ContentArticle.find({ status: "published", publishedAt: { $lte: new Date() }, contentType: { $in: ["news", "blog"] } })
    .select("contentType title slug summary category ctaLabel author thumbnailFilename images.filename images.mediaId images.alt images.width images.height publishedAt seo")
    .sort({ publishedAt: -1, _id: -1 })
    .limit(HOME_ARTICLE_LIMIT)
    .lean();
}

async function savedOrder() {
  const doc = await HomeHighlightsOrder.findOne({ key: "home" }).lean();
  return { order: doc?.order || [], updatedAt: doc?.updatedAt || null };
}

export async function publicHomeHighlights(_req, res, next) {
  try {
    const [articles, saved] = await Promise.all([homeArticles(), savedOrder()]);
    res.set("Cache-Control", "public, max-age=60");
    return res.json({
      layout: arrangeHomeRow(articles, saved.order),
      items: articles.map((article) => ({ ...serializePublicArticle(article), key: articleKey(article) })),
      custom: saved.order.length > 0,
      updatedAt: saved.updatedAt,
    });
  } catch (error) { return next(error); }
}

export async function saveHomeHighlightsOrder(req, res, next) {
  try {
    const order = req.body?.order;
    const problem = validateHomeOrder(order);
    if (problem) return res.status(400).json({ error: problem });
    const doc = await HomeHighlightsOrder.findOneAndUpdate(
      { key: "home" },
      { $set: { order, updatedBy: req.admin.id } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).lean();
    await AdminAuditEvent.create({ actorId: req.admin.id, targetAdminId: null, action: order.length ? "publishing.home.reordered" : "publishing.home.order_reset", metadata: { order } });
    const articles = await homeArticles();
    return res.json({ layout: arrangeHomeRow(articles, doc.order), custom: doc.order.length > 0, updatedAt: doc.updatedAt, message: order.length ? "Home page order saved." : "Home page order reset to newest first." });
  } catch (error) { return next(error); }
}
