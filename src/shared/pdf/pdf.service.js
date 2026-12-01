/* =========================================================
   PROJENIUS BACKEND — PDF RECEIPTS AND INVOICES
   One modern design for every PDF the backend sends:
     • generateSubmissionPdf      enquiry, incubation, career and
                                  guidance booking-details receipts
     • generatePaymentReceiptPdf  course and career guidance receipts
     • generateInvoicePdf         invoices (career guidance bills)
   Page: logo header with the document kind, reference and date
   on the right; a faint logo watermark; a navy highlight card;
   coloured section headings with shaded rows; a centred footer
   (tagline, address, projenius.in · phone · email) and a page
   number 1, 2, 3… when there is more than one page.
   Text uses the bundled Hind Madurai font (assets/fonts, SIL Open
   Font License): English, Tamil and ₹ print on any server;
   emoji and similar symbols are left out instead of showing boxes.
   No page is ever added for a heading or a closing note alone.
========================================================= */

import PDFDocument from "pdfkit";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { COMPANY } from "../../config/company.js";

const COLORS = {
  navy: "#0A2A6B",
  navySoft: "#16408F",
  cyan: "#0FB5D4",
  cyanSoft: "#9BE3F0",
  text: "#1E2A3B",
  muted: "#66758A",
  line: "#DCE5EF",
  zebra: "#F5F8FC",
  pale: "#EEF6FB",
  green: "#0B7A43",
  greenPale: "#E7F6EE",
};

const PAGE = { width: 595.28, height: 841.89, left: 48, right: 547.28, bodyTop: 136, bottomMargin: 90 };
const CONTENT_WIDTH = PAGE.right - PAGE.left;
const FOOTER = { line: 764, tagline: 771, address: 783, contact: 794, note: 806, pageNumber: 818 };

const SERVICE_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = path.resolve(SERVICE_DIRECTORY, "../../../assets");
const LOGO_PATH = path.resolve(process.env.COMPANY_LOGO_PATH || path.join(ASSETS, "projenius-logo.png"));
const WATERMARK_PATH = path.join(ASSETS, "watermark.png");
const SEAL_PATH = path.join(ASSETS, "seal-signature.png");
const FONT_FILES = {
  regular: path.join(ASSETS, "fonts", "HindMadurai-Regular.ttf"),
  semibold: path.join(ASSETS, "fonts", "HindMadurai-SemiBold.ttf"),
  bold: path.join(ASSETS, "fonts", "HindMadurai-Bold.ttf"),
};
const FONT = { regular: "PJ-Regular", semibold: "PJ-SemiBold", bold: "PJ-Bold" };
const has = (file) => fs.existsSync(file);

const CORE_FIELDS = ["name", "email", "phone", "organisation", "city"];
const PRIVATE_FIELD = /password|session|secret|token|authorization|resume|attachment|storedname|filepath/i;

/* Letters, digits, punctuation, Latin accents, Tamil and ₹ — what the font has. */
const UNSUPPORTED = /[^\t\n\r -~ -ſ‐-‧‰-⁞₹€™஀-௿‌‍]/gu;
function printable(value) {
  return String(value ?? "").replace(UNSUPPORTED, "").replace(/[ \t]{2,}/g, " ").trim();
}

function cleanText(value) {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map(cleanText).filter(Boolean).join(", ");
  if (typeof value === "object") {
    return Object.entries(value)
      .filter(([key]) => !PRIVATE_FIELD.test(key))
      .map(([key, item]) => {
        const child = cleanText(item);
        return child ? `${readableLabel(key)}: ${child}` : "";
      })
      .filter(Boolean)
      .join("; ");
  }
  return printable(value);
}

function readableLabel(value) {
  return String(value || "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatCategory(enquiryType, isJobApplication, answers = {}) {
  if (isJobApplication) return "Career application";
  if (enquiryType === "incubation" || answers.application === "Incubation") return "Incubation application";
  return readableLabel(enquiryType || "Enquiry");
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
}
function formatDay(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}

/* Indian rupees from paise, e.g. 1499900 → "₹14,999.00". */
export function formatRupees(minor) {
  return `₹${(Number(minor || 0) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/* 1499900 paise → "Rupees Fourteen Thousand Nine Hundred Ninety-Nine Only". */
const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function belowHundred(n) { return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ""); }
function belowThousand(n) { return [n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred` : "", belowHundred(n % 100)].filter(Boolean).join(" "); }
function indianWords(n) {
  if (n === 0) return "Zero";
  const parts = [];
  const crore = Math.floor(n / 1e7), lakh = Math.floor((n % 1e7) / 1e5), thousand = Math.floor((n % 1e5) / 1e3), rest = n % 1e3;
  if (crore) parts.push(`${indianWords(crore)} Crore`);
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`);
  if (rest) parts.push(belowThousand(rest));
  return parts.join(" ");
}
export function amountInWords(minor) {
  const paise = Math.round(Number(minor || 0));
  const rupees = Math.floor(paise / 100), cents = paise % 100;
  return `Rupees ${indianWords(rupees)}${cents ? ` and ${belowHundred(cents)} Paise` : ""} Only`;
}

/* ---------- document ---------- */

const bodyStyle = new WeakMap();
function useStyle(doc, font, size, color) {
  bodyStyle.set(doc, { font, size, color });
  return doc.font(font).fontSize(size).fillColor(color);
}

/* header: { kind: "RECEIPT" | "INVOICE", reference, date, subtitle } */
function createDocument({ header, infoTitle, subject, compress = true }) {
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: PAGE.bodyTop, bottom: PAGE.bottomMargin, left: PAGE.left, right: PAGE.width - PAGE.right },
    bufferPages: true,
    autoFirstPage: false,
    compress,
    info: { Title: infoTitle, Author: COMPANY.name, Subject: subject },
  });
  for (const [weight, file] of Object.entries(FONT_FILES)) doc.registerFont(FONT[weight], file);
  // Drawing the page furniture changes font and colour; text that continues
  // onto the new page gets its own style back.
  doc.on("pageAdded", () => {
    drawHeader(doc, header);
    const style = bodyStyle.get(doc);
    if (style) doc.font(style.font).fontSize(style.size).fillColor(style.color);
  });
  doc.addPage();
  return doc;
}

function finish(doc, resolve, reject, footerNote) {
  const chunks = [];
  doc.on("data", (chunk) => chunks.push(chunk));
  doc.once("error", reject);
  doc.once("end", () => resolve(Buffer.concat(chunks)));
  const range = doc.bufferedPageRange();
  for (let index = 0; index < range.count; index += 1) {
    doc.switchToPage(range.start + index);
    drawFooter(doc, index + 1, range.count, footerNote);
    // Drawn last, over the tables, so row fills never cut the PJ logo into strips.
    drawWatermark(doc);
  }
  if (doc.bufferedPageRange().count !== range.count) throw new Error("PDF footer changed the generated page count.");
  doc.end();
}

/* Text at a fixed place: never wraps, never adds a page. */
function writeFixedText(doc, text, x, y, { font = FONT.regular, size = 9, color = COLORS.text, align = "left", width, spacing = 0 } = {}) {
  const content = printable(text);
  doc.font(font).fontSize(size).fillColor(color);
  let textX = x;
  const textWidth = doc.widthOfString(content, { characterSpacing: spacing });
  if (width && align === "center") textX += Math.max(0, (width - textWidth) / 2);
  if (width && align === "right") textX += Math.max(0, width - textWidth);
  doc.text(content, textX, y, { lineBreak: false, characterSpacing: spacing });
}

function drawWatermark(doc) {
  if (!has(WATERMARK_PATH)) return;
  const width = 300;
  doc.image(WATERMARK_PATH, (PAGE.width - width) / 2, 250, { width });
}

function drawHeader(doc, { kind, reference, date, subtitle }) {
  const { x: originalX, y: originalY } = doc;
  const x = PAGE.left;
  const textX = has(LOGO_PATH) ? x + 74 : x;
  if (has(LOGO_PATH)) doc.image(LOGO_PATH, x - 4, 24, { fit: [68, 68], align: "left", valign: "center" });
  writeFixedText(doc, "ProJenius Innovation Technology", textX, 30, { font: FONT.bold, size: 13, color: COLORS.navy });
  writeFixedText(doc, "Private Limited", textX, 47, { font: FONT.bold, size: 13, color: COLORS.navy });
  writeFixedText(doc, COMPANY.tagline, textX, 67, { font: FONT.semibold, size: 8, color: COLORS.cyan, spacing: 0.6 });

  const rightWidth = 190;
  const rightX = PAGE.right - rightWidth;
  writeFixedText(doc, kind, rightX, 26, { font: FONT.bold, size: 21, color: COLORS.navy, align: "right", width: rightWidth, spacing: 2.4 });
  const rows = [["Reference", reference], ["Date", date]].filter(([, value]) => value);
  rows.forEach(([label, value], index) => {
    const y = 58 + index * 14;
    writeFixedText(doc, label, rightX, y, { size: 8, color: COLORS.muted });
    writeFixedText(doc, value, rightX, y, { font: FONT.bold, size: 8.5, color: COLORS.text, align: "right", width: rightWidth });
  });

  doc.moveTo(x, 100).lineTo(PAGE.right, 100).lineWidth(1.6).strokeColor(COLORS.navy).stroke();
  if (subtitle) writeFixedText(doc, subtitle, x, 112, { font: FONT.semibold, size: 8, color: COLORS.muted, spacing: 1.1 });
  doc.x = originalX;
  doc.y = originalY;
}

function drawFooter(doc, pageNumber, totalPages, note) {
  const { x: originalX, y: originalY } = doc;
  const centre = { align: "center", width: CONTENT_WIDTH };
  doc.moveTo(PAGE.left, FOOTER.line).lineTo(PAGE.right, FOOTER.line).lineWidth(0.6).strokeColor(COLORS.line).stroke();
  writeFixedText(doc, COMPANY.tagline, PAGE.left, FOOTER.tagline, { font: FONT.bold, size: 8, color: COLORS.navy, spacing: 1, ...centre });
  writeFixedText(doc, COMPANY.address, PAGE.left, FOOTER.address, { size: 7.3, color: COLORS.muted, ...centre });
  writeFixedText(doc, `${COMPANY.website}   •   ${COMPANY.phoneDisplay}   •   ${COMPANY.email}`, PAGE.left, FOOTER.contact, { font: FONT.semibold, size: 7.6, color: COLORS.navySoft, ...centre });
  writeFixedText(doc, note || "This is a system-generated document. No physical signature is required.", PAGE.left, FOOTER.note, { size: 6.8, color: COLORS.muted, ...centre });
  if (totalPages > 1) {
    const cx = PAGE.width / 2, cy = FOOTER.pageNumber + 5;
    doc.circle(cx, cy, 7.5).fill(COLORS.navy);
    writeFixedText(doc, String(pageNumber), cx - 10, cy - 4.6, { font: FONT.bold, size: 7.5, color: "#FFFFFF", align: "center", width: 20 });
  }
  doc.x = originalX;
  doc.y = originalY;
}

const available = (doc) => doc.page.maxY() - doc.y;
function ensureRoom(doc, height) {
  if (height <= available(doc)) return;
  if (height > doc.page.maxY() - doc.page.margins.top) return; // taller than a page: let it flow
  doc.addPage();
}

/* ---------- blocks ---------- */

function addIntro(doc, text) {
  useStyle(doc, FONT.regular, 9.5, COLORS.text)
    .text(printable(text), PAGE.left, doc.y, { width: CONTENT_WIDTH, lineGap: 1.5 });
  doc.moveDown(0.6);
}

/* Navy card: reference on the left, a second fact (date or amount) on the right. */
function addHighlightCard(doc, { leftLabel, leftValue, rightLabel, rightValue }) {
  ensureRoom(doc, 74);
  const x = PAGE.left, y = doc.y + 2, height = 60;
  doc.roundedRect(x, y, CONTENT_WIDTH, height, 9).fill(COLORS.navy);
  doc.roundedRect(x + CONTENT_WIDTH - 140, y, 140, height, 9).fill(COLORS.navySoft);
  doc.rect(x + CONTENT_WIDTH - 140, y, 12, height).fill(COLORS.navySoft);
  doc.rect(x, y + height - 4, CONTENT_WIDTH, 4).fill(COLORS.cyan);
  writeFixedText(doc, leftLabel, x + 18, y + 12, { font: FONT.semibold, size: 7.5, color: COLORS.cyanSoft, spacing: 1 });
  writeFixedText(doc, leftValue, x + 18, y + 26, { font: FONT.bold, size: 15, color: "#FFFFFF" });
  if (rightValue) {
    writeFixedText(doc, rightLabel, x + CONTENT_WIDTH - 140, y + 12, { font: FONT.semibold, size: 7.5, color: COLORS.cyanSoft, spacing: 1, align: "center", width: 140 });
    writeFixedText(doc, rightValue, x + CONTENT_WIDTH - 140, y + 26, { font: FONT.bold, size: rightValue.length > 16 ? 10.5 : 14, color: "#FFFFFF", align: "center", width: 140 });
  }
  doc.y = y + height + 14;
}

/* A heading moves to the next page unless its first row (or the first
   lines of a long text) fit under it. */
const HEADING_HEIGHT = 28;
const MIN_ROW_HEIGHT = 22;
const FLOW_MIN = 50; // about three lines: a long text may start here and continue
function addSectionHeading(doc, heading, firstRowHeight = MIN_ROW_HEIGHT) {
  ensureRoom(doc, HEADING_HEIGHT + firstRowHeight);
  doc.moveDown(0.25);
  const y = doc.y;
  doc.roundedRect(PAGE.left, y + 1.5, 3.2, 11, 1.6).fill(COLORS.cyan);
  useStyle(doc, FONT.bold, 10.5, COLORS.navy).text(printable(heading), PAGE.left + 10, y, { width: CONTENT_WIDTH - 10 });
  doc.moveDown(0.25);
  doc.moveTo(PAGE.left, doc.y).lineTo(PAGE.right, doc.y).lineWidth(0.5).strokeColor(COLORS.line).stroke();
  doc.moveDown(0.3);
  zebra.set(doc, 0);
}
const zebra = new WeakMap();

/* Breaks words longer than the column (long links, names without spaces).
   Pieces are cut a little narrower than the column so PDFKit never wraps
   them a second time (which left blank lines). */
function splitLongTokens(doc, value, columnWidth) {
  const width = columnWidth - 4;
  return String(value ?? "").split(/(\s+)/u).map((word) => {
    if (!word || /^\s+$/u.test(word) || doc.widthOfString(word) <= width) return word;
    const pieces = [];
    let piece = "";
    for (const character of Array.from(word)) {
      const candidate = piece + character;
      if (piece && doc.widthOfString(candidate) > width) { pieces.push(piece); piece = character; }
      else piece = candidate;
    }
    if (piece) pieces.push(piece);
    return pieces.join("\n");
  }).join("");
}

const LABEL_WIDTH = 140;
const ROW_PAD = 8;
const VALUE_X = PAGE.left + ROW_PAD + LABEL_WIDTH + 10;
const VALUE_WIDTH = PAGE.right - ROW_PAD - VALUE_X;
function addField(doc, label, rawValue, { strong = false, color } = {}) {
  const value = cleanText(rawValue);
  if (!value) return;
  const labelText = readableLabel(label);
  const valueFont = strong ? FONT.semibold : FONT.regular;
  doc.font(valueFont).fontSize(9.25);
  const wrappedValue = splitLongTokens(doc, value, VALUE_WIDTH);
  const valueHeight = doc.heightOfString(wrappedValue, { width: VALUE_WIDTH, lineGap: 1.5 });
  doc.font(FONT.semibold).fontSize(8);
  const labelHeight = doc.heightOfString(labelText, { width: LABEL_WIDTH });
  // A row that fits stays whole; one that does not fit moves to the next
  // page, unless it is a long text that can start here (3+ lines) and flow.
  const rowHeight = Math.max(labelHeight, valueHeight) + 10;
  if (rowHeight > available(doc) && !(rowHeight > 90 && available(doc) >= FLOW_MIN)) ensureRoom(doc, rowHeight);
  const startY = doc.y;
  const index = zebra.get(doc) || 0;
  zebra.set(doc, index + 1);
  // Shaded every other row (only when the whole row is on this page).
  if (index % 2 === 0 && rowHeight <= available(doc)) doc.rect(PAGE.left, startY - 2, CONTENT_WIDTH, rowHeight).fill(COLORS.zebra);
  doc.font(FONT.semibold).fontSize(8).fillColor(COLORS.muted).text(labelText, PAGE.left + ROW_PAD, startY + 3, { width: LABEL_WIDTH });
  const labelBottom = doc.y;
  useStyle(doc, valueFont, 9.25, color || COLORS.text).text(wrappedValue, VALUE_X, startY + 2, { width: VALUE_WIDTH, lineGap: 1.5 });
  // When the value ran onto a new page, doc.y is already on that page.
  doc.y = (doc.y < startY ? doc.y : Math.max(doc.y, labelBottom)) + 8;
}

/* Closing note: only where it fits, never on a page of its own. */
function addClosingNote(doc, text) {
  doc.font(FONT.regular).fontSize(8.5);
  const height = doc.heightOfString(text, { width: CONTENT_WIDTH, lineGap: 1.5 }) + 12;
  if (height > available(doc)) return;
  doc.moveDown(0.6);
  useStyle(doc, FONT.regular, 8.5, COLORS.muted).text(text, PAGE.left, doc.y, { width: CONTENT_WIDTH, lineGap: 1.5 });
}

function flattenFields(answers = {}) {
  const fields = [];
  const visit = (value, key) => {
    if (PRIVATE_FIELD.test(key)) return;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      for (const [childKey, childValue] of Object.entries(value)) visit(childValue, childKey);
      return;
    }
    const text = cleanText(value);
    if (text) fields.push([key, text]);
  };
  for (const [key, value] of Object.entries(answers || {})) visit(value, key);
  return fields;
}

/* ---------- submission receipt (enquiries, incubation, careers, guidance details) ---------- */

export function generateSubmissionPdf(details, { compress = true } = {}) {
  return new Promise((resolve, reject) => {
    try {
      const { referenceNumber, enquiryType, sourcePage, answers, createdAt, attachmentName } = details;
      const isJobApplication = details.isJobApplication === true;
      const documentName = isJobApplication ? "JOB APPLICATION RECEIPT"
        : enquiryType === "incubation" ? "INCUBATION APPLICATION RECEIPT"
          : enquiryType === "career guidance call" ? "CAREER GUIDANCE BOOKING DETAILS"
            : "ENQUIRY SUBMISSION RECEIPT";
      const doc = createDocument({
        header: { kind: "RECEIPT", reference: referenceNumber, date: formatDay(createdAt || Date.now()), subtitle: `${documentName}  ·  OFFICIAL SUBMISSION CONFIRMATION` },
        infoTitle: `ProJenius ${readableLabel(documentName.toLowerCase())} ${referenceNumber}`, subject: "Official submission confirmation", compress,
      });

      addIntro(doc, "This receipt confirms that ProJenius has received and recorded your submission.");
      addHighlightCard(doc, { leftLabel: "REFERENCE NUMBER", leftValue: referenceNumber, rightLabel: "SUBMITTED ON", rightValue: formatDate(createdAt) });
      addSectionHeading(doc, "Reference details");
      addField(doc, "Submission category", formatCategory(enquiryType, isJobApplication, answers), { strong: true });
      if (sourcePage) addField(doc, "Source page", sourcePage);

      const fields = flattenFields(answers);
      const coreFields = fields.filter(([key]) => CORE_FIELDS.includes(key.toLowerCase()));
      const otherFields = fields.filter(([key]) => !CORE_FIELDS.includes(key.toLowerCase()) && key.toLowerCase() !== "message");
      const message = fields.find(([key]) => key.toLowerCase() === "message")?.[1];
      if (coreFields.length) {
        addSectionHeading(doc, "Contact details");
        for (const [key, value] of coreFields) addField(doc, key, value);
      }
      if (otherFields.length) {
        addSectionHeading(doc, isJobApplication || enquiryType === "incubation" ? "Application details" : "Enquiry details");
        for (const [key, value] of otherFields) addField(doc, key, value);
      }
      if (message) {
        addSectionHeading(doc, "Message", FLOW_MIN);
        addField(doc, "Submitted message", message);
      }
      if (attachmentName) {
        addSectionHeading(doc, "Attached document");
        addField(doc, isJobApplication ? "Resume" : "Attachment", attachmentName);
      }
      addClosingNote(doc, "Please keep this receipt and quote the reference number when you contact our team about this submission.");
      finish(doc, resolve, reject);
    } catch (error) {
      reject(error);
    }
  });
}

/* ---------- payment receipt (courses, career guidance) ----------
   details: { title, reference, referenceLabel, amount, paidAt, intro,
              sections: [{ heading, fields: [[label, value, strong?]] }], note } */
export function generatePaymentReceiptPdf(details, { compress = true } = {}) {
  return new Promise((resolve, reject) => {
    try {
      const doc = createDocument({
        header: { kind: "RECEIPT", reference: details.reference, date: formatDay(details.paidAt || Date.now()), subtitle: `${details.title}  ·  PAID` },
        infoTitle: `ProJenius Receipt ${details.reference}`, subject: "Payment receipt", compress,
      });
      addIntro(doc, details.intro || "This receipt confirms a payment received and verified by ProJenius.");
      addHighlightCard(doc, { leftLabel: details.referenceLabel || "RECEIPT NUMBER", leftValue: details.reference, rightLabel: "AMOUNT PAID", rightValue: details.amount });
      for (const section of details.sections || []) {
        const rows = section.fields.filter(([, value]) => cleanText(value));
        if (!rows.length) continue;
        addSectionHeading(doc, section.heading);
        for (const [label, value, strong] of rows) addField(doc, label, value, { strong, color: /status/i.test(label) ? COLORS.green : undefined });
      }
      addClosingNote(doc, details.note || "Please keep this receipt for your records and quote the reference number when you contact us.");
      finish(doc, resolve, reject);
    } catch (error) {
      reject(error);
    }
  });
}

/* ---------- invoice (career guidance bills) ----------
   details: { invoiceNumber, date, billTo: { name, email, phone },
              items: [{ title, description, qty, amountMinor }],
              payment: [[label, value]], note } */
export function generateInvoicePdf(details, { compress = true } = {}) {
  return new Promise((resolve, reject) => {
    try {
      const doc = createDocument({
        header: { kind: "INVOICE", reference: details.invoiceNumber, date: formatDay(details.date || Date.now()), subtitle: "SERVICE INVOICE  ·  PAID IN FULL" },
        infoTitle: `ProJenius Invoice ${details.invoiceNumber}`, subject: "Invoice", compress,
      });
      const x = PAGE.left;
      // Bill to + PAID stamp
      let y = doc.y;
      writeFixedText(doc, "BILL TO", x, y, { font: FONT.semibold, size: 7.5, color: COLORS.muted, spacing: 1.2 });
      writeFixedText(doc, details.billTo.name, x, y + 12, { font: FONT.bold, size: 12, color: COLORS.navy });
      const contact = [details.billTo.email, details.billTo.phone].filter(Boolean).join("   ·   ");
      if (contact) writeFixedText(doc, contact, x, y + 30, { size: 8.5, color: COLORS.muted });
      doc.roundedRect(PAGE.right - 88, y + 6, 88, 26, 13).lineWidth(1.4).fillAndStroke(COLORS.greenPale, COLORS.green);
      writeFixedText(doc, "PAID", PAGE.right - 88, y + 12.5, { font: FONT.bold, size: 11, color: COLORS.green, align: "center", width: 88, spacing: 2 });
      y += 54;

      // Items table
      const col = { no: x + 10, desc: x + 40, qty: x + 330, amount: PAGE.right - 10 };
      doc.rect(x, y, CONTENT_WIDTH, 24).fill(COLORS.navy);
      writeFixedText(doc, "#", col.no, y + 7, { font: FONT.semibold, size: 8.5, color: "#FFFFFF" });
      writeFixedText(doc, "Description", col.desc, y + 7, { font: FONT.semibold, size: 8.5, color: "#FFFFFF" });
      writeFixedText(doc, "Qty", col.qty, y + 7, { font: FONT.semibold, size: 8.5, color: "#FFFFFF" });
      writeFixedText(doc, "Amount (₹)", col.amount - 100, y + 7, { font: FONT.semibold, size: 8.5, color: "#FFFFFF", align: "right", width: 100 });
      y += 24;
      let totalMinor = 0;
      details.items.forEach((item, index) => {
        totalMinor += Number(item.amountMinor || 0);
        doc.font(FONT.regular).fontSize(8);
        const descHeight = item.description ? doc.heightOfString(printable(item.description), { width: col.qty - col.desc - 16 }) : 0;
        const rowHeight = Math.max(40, 26 + descHeight);
        if (index % 2 === 1) doc.rect(x, y, CONTENT_WIDTH, rowHeight).fill(COLORS.zebra);
        writeFixedText(doc, String(index + 1), col.no, y + 10, { size: 9.5, color: COLORS.text });
        writeFixedText(doc, item.title, col.desc, y + 10, { font: FONT.bold, size: 9.5, color: COLORS.navy });
        if (item.description) doc.font(FONT.regular).fontSize(8).fillColor(COLORS.muted).text(printable(item.description), col.desc, y + 24, { width: col.qty - col.desc - 16, lineGap: 1 });
        writeFixedText(doc, item.qty || "1", col.qty, y + 10, { size: 9.5, color: COLORS.text });
        writeFixedText(doc, formatRupees(item.amountMinor).slice(1), col.amount - 100, y + 10, { font: FONT.bold, size: 9.5, color: COLORS.text, align: "right", width: 100 });
        y += rowHeight;
        doc.moveTo(x, y).lineTo(PAGE.right, y).lineWidth(0.5).strokeColor(COLORS.line).stroke();
      });
      // Total
      writeFixedText(doc, "Total", col.qty - 40, y + 12, { font: FONT.bold, size: 10, color: COLORS.navy });
      writeFixedText(doc, formatRupees(totalMinor).replace("₹", "₹ "), col.amount - 140, y + 9, { font: FONT.bold, size: 15, color: COLORS.navy, align: "right", width: 140 });
      y += 36;
      doc.moveTo(x, y).lineTo(PAGE.right, y).lineWidth(1.6).strokeColor(COLORS.navy).stroke();
      y += 9;
      const words = amountInWords(totalMinor);
      doc.font(FONT.bold).fontSize(8.5);
      const wordsWidth = doc.widthOfString(words);
      writeFixedText(doc, "Amount in words:", PAGE.right - wordsWidth - 82, y, { size: 8.5, color: COLORS.muted });
      writeFixedText(doc, words, PAGE.right - wordsWidth, y, { font: FONT.bold, size: 8.5, color: COLORS.text });
      y += 36;

      // Payment details (left) + seal and signatory (right)
      writeFixedText(doc, "PAYMENT DETAILS", x, y, { font: FONT.semibold, size: 7.5, color: COLORS.muted, spacing: 1.2 });
      (details.payment || []).forEach(([label, value], index) => {
        const rowY = y + 18 + index * 15;
        writeFixedText(doc, label, x, rowY, { size: 8.5, color: COLORS.muted });
        writeFixedText(doc, value, x + 88, rowY, { font: FONT.bold, size: 8.5, color: /status/i.test(label) ? COLORS.green : COLORS.text });
      });
      const sealWidth = 120;
      const signX = PAGE.right - 190;
      if (has(SEAL_PATH)) doc.image(SEAL_PATH, signX + (190 - sealWidth) / 2, y - 6, { width: sealWidth });
      const lineY = y + 104;
      doc.moveTo(signX, lineY).lineTo(PAGE.right, lineY).lineWidth(0.6).strokeColor(COLORS.line).stroke();
      writeFixedText(doc, COMPANY.signatory.name, signX, lineY + 6, { font: FONT.bold, size: 9.5, color: COLORS.navy, align: "center", width: 190 });
      writeFixedText(doc, COMPANY.signatory.role, signX, lineY + 20, { size: 7.8, color: COLORS.muted, align: "center", width: 190 });
      writeFixedText(doc, details.note || "Thank you for your business.", x, lineY + 20, { font: FONT.semibold, size: 9, color: COLORS.navySoft });
      doc.y = lineY + 40;
      finish(doc, resolve, reject, "This invoice is issued by ProJenius Innovation Technology Private Limited for a service paid in full online.");
    } catch (error) {
      reject(error);
    }
  });
}

export { formatDate as formatReceiptDate };
