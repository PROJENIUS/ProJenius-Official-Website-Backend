import mongoose from "mongoose";
import LearnerReview, { REVIEW_LIMITS } from "./learnerReview.model.js";

const MAX_PUBLIC = 50;

/* Plain text only: trims, collapses spaces, removes control characters. */
function cleanText(value, { multiline = false } = {}) {
  if (typeof value !== "string") return null;
  const noControl = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  const collapsed = multiline
    ? noControl.replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n")
    : noControl.replace(/\s+/g, " ");
  return collapsed.trim();
}

/* Validates the admin form. Returns { value } or { error } (a message safe to show). */
export function validateReviewInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "The review details are missing." };
  const allowed = new Set(["name", "role", "course", "rating", "text", "reviewDate", "published", "order"]);
  const unknown = Object.keys(body).filter((key) => !allowed.has(key));
  if (unknown.length) return { error: "The review contains fields that are not allowed." };

  const name = cleanText(body.name);
  if (!name || name.length < REVIEW_LIMITS.name.min || name.length > REVIEW_LIMITS.name.max) {
    return { error: `Name must be ${REVIEW_LIMITS.name.min}–${REVIEW_LIMITS.name.max} characters.` };
  }
  const role = body.role === undefined || body.role === null ? "" : cleanText(body.role);
  if (role === null || role.length > REVIEW_LIMITS.role.max) return { error: `Role / college must be at most ${REVIEW_LIMITS.role.max} characters.` };
  const course = body.course === undefined || body.course === null ? "" : cleanText(body.course);
  if (course === null || course.length > REVIEW_LIMITS.course.max) return { error: `Course must be at most ${REVIEW_LIMITS.course.max} characters.` };
  const text = cleanText(body.text, { multiline: true });
  if (!text || text.length < REVIEW_LIMITS.text.min || text.length > REVIEW_LIMITS.text.max) {
    return { error: `Review text must be ${REVIEW_LIMITS.text.min}–${REVIEW_LIMITS.text.max} characters.` };
  }
  const rating = Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: "Rating must be a whole number from 1 to 5." };

  let reviewDate = null;
  if (body.reviewDate !== undefined && body.reviewDate !== null && body.reviewDate !== "") {
    if (typeof body.reviewDate !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(body.reviewDate)) return { error: "Review date is not valid." };
    reviewDate = new Date(body.reviewDate);
    if (Number.isNaN(reviewDate.getTime()) || reviewDate > new Date(Date.now() + 24 * 3600 * 1000)) return { error: "Review date cannot be in the future." };
  }
  if (body.published !== undefined && typeof body.published !== "boolean") return { error: "Published must be true or false." };
  const order = body.order === undefined || body.order === "" ? 0 : Number(body.order);
  if (!Number.isInteger(order) || order < 0 || order > 9999) return { error: "Order must be a whole number from 0 to 9999." };

  return { value: { name, role, course, text, rating, reviewDate, published: body.published === true, order } };
}

function publicShape(review) {
  return {
    id: String(review._id),
    name: review.name,
    role: review.role || "",
    course: review.course || "",
    rating: review.rating,
    text: review.text,
    reviewDate: review.reviewDate || null,
  };
}

function adminShape(review) {
  return { ...publicShape(review), published: review.published, order: review.order, createdAt: review.createdAt, updatedAt: review.updatedAt };
}

const validId = (id) => typeof id === "string" && mongoose.isValidObjectId(id) && /^[a-f0-9]{24}$/i.test(id);

export async function listPublicReviews(_req, res, next) {
  try {
    const items = await LearnerReview.find({ published: true }).sort({ order: 1, createdAt: -1 }).limit(MAX_PUBLIC).lean();
    res.set("Cache-Control", "public, max-age=60");
    return res.json({ items: items.map(publicShape) });
  } catch (error) { return next(error); }
}

export async function listAdminReviews(_req, res, next) {
  try {
    const items = await LearnerReview.find({}).sort({ order: 1, createdAt: -1 }).limit(500).lean();
    res.set("Cache-Control", "no-store");
    return res.json({ items: items.map(adminShape) });
  } catch (error) { return next(error); }
}

export async function createReview(req, res, next) {
  try {
    const { value, error } = validateReviewInput(req.body);
    if (error) return res.status(400).json({ error });
    const review = await LearnerReview.create({ ...value, createdBy: req.admin?._id || null, updatedBy: req.admin?._id || null });
    return res.status(201).json({ item: adminShape(review.toObject()) });
  } catch (error) { return next(error); }
}

export async function updateReview(req, res, next) {
  try {
    if (!validId(req.params.id)) return res.status(404).json({ error: "Review not found." });
    const { value, error } = validateReviewInput(req.body);
    if (error) return res.status(400).json({ error });
    const review = await LearnerReview.findByIdAndUpdate(req.params.id, { $set: { ...value, updatedBy: req.admin?._id || null } }, { new: true, runValidators: true }).lean();
    if (!review) return res.status(404).json({ error: "Review not found." });
    return res.json({ item: adminShape(review) });
  } catch (error) { return next(error); }
}

export async function deleteReview(req, res, next) {
  try {
    if (!validId(req.params.id)) return res.status(404).json({ error: "Review not found." });
    const result = await LearnerReview.deleteOne({ _id: req.params.id });
    if (!result.deletedCount) return res.status(404).json({ error: "Review not found." });
    return res.json({ ok: true });
  } catch (error) { return next(error); }
}
