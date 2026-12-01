/* =========================================================
   PROJENIUS BACKEND — CAREER GUIDANCE RECEIPT + EMAILS
   Student: Meet link, date & time, details, receipt PDF.
   Admin: student details and message, booking PDF, receipt
   PDF, admin panel link and the Meet link.
========================================================= */

import { formatReceiptDate, formatRupees, generateInvoicePdf, generatePaymentReceiptPdf, generateSubmissionPdf } from "../../shared/pdf/index.js";
import { sendGuidanceEmails } from "../../shared/email/email.service.js";
import { GuidanceBooking } from "./guidance.models.js";


let testRuntime;
export function setGuidanceRuntimeForTests(runtime) {
  if (process.env.NODE_ENV !== "test") throw new Error("Test runtime is only available in test mode.");
  const previous = testRuntime;
  testRuntime = runtime;
  return () => { testRuntime = previous; };
}

export const slotText = (booking) => new Date(booking.slotStart).toLocaleString("en-IN", {
  weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata",
});
export const rupees = (minor) => formatRupees(minor);

/* Invoice number from the booking reference, e.g. PJ-CG-20261128-AF8AEC81 →
   PRJ/Nov/AF8AEC81/2026 (same style as ProJenius invoices; unique and the
   same every time the invoice is made again). */
export function guidanceInvoiceNumber(booking) {
  const paid = new Date(booking.paidAt || booking.createdAt || Date.now());
  const month = paid.toLocaleString("en-IN", { month: "short", timeZone: "Asia/Kolkata" });
  const year = paid.toLocaleString("en-IN", { year: "numeric", timeZone: "Asia/Kolkata" });
  const code = String(booking.reference || "").split("-").pop() || String(booking._id || "").slice(-8).toUpperCase();
  return `PRJ/${month}/${code}/${year}`;
}

/* Career guidance bill (invoice), with the company seal and signatory. */
export function generateGuidanceInvoice(booking, options) {
  const student = booking.student || {};
  return generateInvoicePdf({
    invoiceNumber: guidanceInvoiceNumber(booking),
    date: booking.paidAt || Date.now(),
    billTo: { name: student.name, email: student.email, phone: student.phone },
    items: [{
      title: "1:1 Career Guidance Call",
      description: `${booking.callMinutes} minutes on Google Meet · ${slotText(booking)} (IST) · Booking ${booking.reference}`,
      qty: "1 Call",
      amountMinor: booking.amountMinor,
    }],
    payment: [
      ["Status", "Paid in full"],
      ["Paid via", "Razorpay (online)"],
      ["Payment ID", booking.paymentId],
      ["Paid on", formatReceiptDate(booking.paidAt || Date.now())],
    ],
  }, options);
}

/* Career guidance payment receipt, in the shared ProJenius PDF design. */
export function generateGuidanceReceipt(booking, options) {
  const student = booking.student || {};
  return generatePaymentReceiptPdf({
    title: "CAREER GUIDANCE PAYMENT RECEIPT",
    referenceLabel: "BOOKING REFERENCE",
    reference: booking.reference,
    amount: formatRupees(booking.amountMinor),
    intro: "Thank you for booking a 1:1 career guidance call with ProJenius. This receipt confirms your payment.",
    sections: [
      { heading: "Your call", fields: [
        ["Service", `1:1 Career Guidance Call (${booking.callMinutes} minutes)`, true],
        ["Date & time", `${slotText(booking)} (IST)`, true],
      ] },
      { heading: "Payment", fields: [
        ["Status", "Paid · verified", true],
        ["Amount paid", formatRupees(booking.amountMinor), true],
        ["Paid on", formatReceiptDate(booking.paidAt || Date.now())],
        ["Payment reference", booking.paymentId],
      ] },
      { heading: "Student", fields: [["Name", student.name], ["Email", student.email], ["Phone", student.phone]] },
    ],
  }, options);
}

function bookingDetailsPdf(booking) {
  return generateSubmissionPdf({
    referenceNumber: booking.reference,
    enquiryType: "career guidance call",
    sourcePage: "career-guidance",
    createdAt: booking.createdAt,
    isJobApplication: false,
    answers: {
      name: booking.student.name, email: booking.student.email, phone: booking.student.phone,
      preparingFor: booking.targetRole || "—", messageForMentor: booking.notes || "—",
      callDateTime: `${slotText(booking)} (IST)`, slotType: booking.slotType === "custom" ? "Convenient (custom) slot" : "Fixed slot",
      amountPaid: rupees(booking.amountMinor), paymentId: booking.paymentId,
    },
  });
}

/* Sends the failed or not-yet-sent emails for a confirmed booking. */
export async function sendBookingEmails(bookingId, { only } = {}) {
  const booking = await GuidanceBooking.findById(bookingId).lean();
  if (!booking || !["confirmed", "completed"].includes(booking.status)) return null;
  const channels = only || { customer: booking.customerEmailStatus !== "sent", admin: booking.adminEmailStatus !== "sent" };
  if (!channels.customer && !channels.admin) return booking;
  let receiptPdf, detailsPdf, invoicePdf;
  try {
    receiptPdf = await (testRuntime?.generateReceipt || generateGuidanceReceipt)(booking);
    detailsPdf = await (testRuntime?.generateDetails || bookingDetailsPdf)(booking);
    invoicePdf = await (testRuntime?.generateInvoice || generateGuidanceInvoice)(booking);
  } catch {
    await GuidanceBooking.updateOne({ _id: booking._id }, { $set: { emailError: "The receipt PDF could not be created." } });
  }
  const result = await (testRuntime?.sendEmails || sendGuidanceEmails)({ booking, slot: slotText(booking), receiptPdf, detailsPdf, invoicePdf }, channels);
  const set = { emailError: "" };
  if (channels.customer) set.customerEmailStatus = result.customer?.status === "sent" ? "sent" : result.customer?.status === "not_configured" ? "not_configured" : "failed";
  if (channels.admin) set.adminEmailStatus = result.admin?.status === "sent" ? "sent" : result.admin?.status === "not_configured" ? "not_configured" : "failed";
  const errors = [result.customer?.error, result.admin?.error].filter(Boolean);
  if (errors.length) set.emailError = errors.join(" ").slice(0, 300);
  await GuidanceBooking.updateOne({ _id: booking._id }, { $set: set });
  return GuidanceBooking.findById(bookingId).lean();
}
