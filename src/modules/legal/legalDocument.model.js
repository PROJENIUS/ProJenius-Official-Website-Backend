import mongoose from "mongoose";
import { LEGAL_LIMITS } from "./legalDocument.limits.js";

const legalSectionSchema = new mongoose.Schema(
  {
    heading: {
      type: String,
      required: true,
      trim: true,
      maxlength: LEGAL_LIMITS.heading,
    },
    body: {
      type: String,
      required: true,
      trim: true,
      maxlength: LEGAL_LIMITS.body,
    },
    order: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: false },
);

const legalDocumentSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      enum: ["terms", "privacy-policy", "cookie-policy", "course-terms"],
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: LEGAL_LIMITS.title,
    },
    introduction: {
      type: String,
      required: true,
      trim: true,
      maxlength: LEGAL_LIMITS.introduction,
    },
    sections: {
      type: [legalSectionSchema],
      required: true,
    },
    revision: {
      type: Number,
      required: true,
      min: 1,
      default: 1,
    },
    version: {
      type: String,
      trim: true,
      maxlength: 80,
      default: "",
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      required: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      required: true,
    },
  },
  {
    timestamps: true,
    strict: "throw",
    collection: "website_legal_documents",
  },
);

legalDocumentSchema.index({ key: 1 }, { unique: true });

export default mongoose.models.LegalDocument
  || mongoose.model("LegalDocument", legalDocumentSchema);
