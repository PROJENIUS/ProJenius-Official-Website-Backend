/* =========================================================
   PROJENIUS BACKEND — LEARNER REVIEWS
   Student / learner reviews written in Admin → Learner Reviews
   and shown on the website's Courses page (Reviews carousel).
   Only published reviews are ever sent to the website.
========================================================= */

import mongoose from "mongoose";

export const REVIEW_LIMITS = Object.freeze({
  name: { min: 2, max: 80 },
  role: { max: 100 },
  course: { max: 120 },
  text: { min: 20, max: 600 },
});

const learnerReviewSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: REVIEW_LIMITS.name.min, maxlength: REVIEW_LIMITS.name.max },
    role: { type: String, trim: true, default: "", maxlength: REVIEW_LIMITS.role.max },
    course: { type: String, trim: true, default: "", maxlength: REVIEW_LIMITS.course.max },
    rating: { type: Number, required: true, min: 1, max: 5, validate: Number.isInteger },
    text: { type: String, required: true, trim: true, minlength: REVIEW_LIMITS.text.min, maxlength: REVIEW_LIMITS.text.max },
    reviewDate: { type: Date, default: null },
    published: { type: Boolean, default: false },
    order: { type: Number, default: 0, min: 0, max: 9999 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", default: null },
  },
  { timestamps: true, strict: "throw" },
);

learnerReviewSchema.index({ published: 1, order: 1, createdAt: -1 });

const LearnerReview = mongoose.models.LearnerReview
  || mongoose.model("LearnerReview", learnerReviewSchema, "website_learner_reviews");

export default LearnerReview;
