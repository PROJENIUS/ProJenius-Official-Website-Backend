/* =========================================================
   HOME HIGHLIGHTS ORDER
   One document: the order an admin chose for the home page
   "Highlights & Updates" row. Keys are "article:<id>" or
   "builtin:<card id>". Empty order = newest articles first,
   then the built-in cards.
========================================================= */

import mongoose from "mongoose";

const homeHighlightsOrderSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, default: "home" },
  order: { type: [String], default: [] },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "AdminUser", default: null },
}, { timestamps: true, collection: "home_highlights_order" });

export default mongoose.models.HomeHighlightsOrder || mongoose.model("HomeHighlightsOrder", homeHighlightsOrderSchema);
