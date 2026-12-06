import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import CourseReceipt from "./courseReceipt.model.js";
import { formatReceiptDate, formatRupees, generateInvoicePdf, generatePaymentReceiptPdf } from "../../shared/pdf/index.js";

const PRIVATE_UPLOAD_ROOT = path.resolve(process.env.PRIVATE_UPLOAD_DIR || "./private_uploads");
const RECEIPT_ROOT = path.resolve(process.env.COURSE_RECEIPT_STORAGE_DIR || path.join(PRIVATE_UPLOAD_ROOT, "course_receipts"));
const LEGACY_RECEIPT_ROOT = path.resolve(process.cwd(), "private_uploads", "course_receipts");

async function readReceipt(filename) {
  if (!/^[a-f\d-]{36}\.pdf$/i.test(filename)) throw new Error("Receipt file not found.");
  for (const root of [RECEIPT_ROOT, LEGACY_RECEIPT_ROOT]) {
    try { return await fs.readFile(path.join(root, filename)); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  throw new Error("The stored receipt file is unavailable.");
}

/* Course payment receipt, in the same design as every other ProJenius PDF. */
export function generateCourseReceipt(details, options) {
  const student = details.student || {};
  return generatePaymentReceiptPdf({
    title: "COURSE PAYMENT RECEIPT",
    referenceLabel: "ENROLLMENT REFERENCE",
    reference: details.reference,
    amount: formatRupees(details.amountMinor),
    intro: "Thank you for enrolling with ProJenius. This receipt confirms your course payment.",
    sections: [
      { heading: "Payment", fields: [
        ["Status", "Paid · verified", true],
        ["Amount paid", formatRupees(details.amountMinor), true],
        ["Paid on", formatReceiptDate(details.paidAt || Date.now())],
        ["Payment reference", details.paymentId],
      ] },
      { heading: "Course", fields: [["Course", details.courseTitle, true], ["Class mode", { online: "Online", offline: "Offline" }[student.preferredMode] || ""]] },
      { heading: "Student", fields: [["Name", student.name], ["Email", student.email], ["Phone", student.phone]] },
    ],
  }, options);
}

/* Course invoice (bill) with the company seal and signatory — same design as
   the career guidance invoice. Sent with the receipt in ONE email. */
export function courseInvoiceNumber(details) {
  const paid = new Date(details.paidAt || Date.now());
  const month = paid.toLocaleString("en-IN", { month: "short", timeZone: "Asia/Kolkata" });
  const year = paid.toLocaleString("en-IN", { year: "numeric", timeZone: "Asia/Kolkata" });
  const code = String(details.reference || "").split("-").pop().slice(0, 12) || "COURSE";
  return `PRJ/${month}/${code}/${year}`;
}

export function generateCourseInvoice(details, options) {
  const student = details.student || {};
  return generateInvoicePdf({
    invoiceNumber: courseInvoiceNumber(details),
    date: details.paidAt || Date.now(),
    billTo: { name: student.name, email: student.email, phone: student.phone },
    items: [{
      title: details.courseTitle,
      description: `Course enrollment · Enrollment ${details.reference}`,
      qty: "1 Seat",
      amountMinor: details.amountMinor,
    }],
    payment: [
      ["Status", "Paid in full"],
      ["Paid via", "Razorpay (online)"],
      ["Payment ID", details.paymentId],
      ["Paid on", formatReceiptDate(details.paidAt || Date.now())],
    ],
  }, options);
}

/* Stored PDF: MongoDB copy first, then the old disk file. Null when neither exists. */
export async function readStoredReceipt(record) {
  const withPdf = await CourseReceipt.findById(record._id).select("+pdf").lean();
  if (withPdf?.pdf?.buffer || Buffer.isBuffer(withPdf?.pdf)) return Buffer.from(withPdf.pdf.buffer || withPdf.pdf);
  try { return await readReceipt(record.filename); } catch { return null; }
}

export async function getOrCreateCourseReceipt({ enrollment, payment, details, generate = generateCourseReceipt }) {
  const existing = await CourseReceipt.findOne({ enrollmentId: enrollment._id }).lean();
  if (existing) {
    const stored = await readStoredReceipt(existing);
    if (stored) return { record: existing, buffer: stored };
    // Lost with a host restart: rebuild the same receipt from the saved payment and keep it in MongoDB.
    const rebuilt = await generate(details);
    const sha256 = crypto.createHash("sha256").update(rebuilt).digest("hex");
    await CourseReceipt.updateOne({ _id: existing._id }, { $set: { pdf: rebuilt, sha256 } });
    return { record: { ...existing, sha256 }, buffer: rebuilt };
  }
  const buffer = await generate(details);
  await fs.mkdir(RECEIPT_ROOT, { recursive: true });
  const filename = `${crypto.randomUUID()}.pdf`;
  const absolutePath = path.join(RECEIPT_ROOT, filename);
  await fs.writeFile(absolutePath, buffer, { flag: "wx", mode: 0o600 });
  const record = {
    enrollmentId: enrollment._id, paymentId: payment._id,
    receiptNumber: `PJ-RCP-${enrollment.reference}`, filename,
    sha256: crypto.createHash("sha256").update(buffer).digest("hex"),
    amountMinor: payment.amountMinor, currency: payment.currency, generatedAt: new Date(), pdf: buffer,
  };
  try {
    const saved = await CourseReceipt.create(record);
    return { record: saved.toObject(), buffer };
  } catch (error) {
    await fs.unlink(absolutePath).catch(() => {});
    if (error.code !== 11000) throw error;
    const raced = await CourseReceipt.findOne({ enrollmentId: enrollment._id }).lean();
    if (!raced) throw error;
    return { record: raced, buffer: (await readStoredReceipt(raced)) || buffer };
  }
}

export async function readCourseReceiptFile(filename) {
  return readReceipt(filename);
}
