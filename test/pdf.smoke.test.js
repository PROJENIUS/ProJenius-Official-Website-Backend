import assert from "node:assert/strict";
import test from "node:test";

import { amountInWords, generatePaymentReceiptPdf, generateSubmissionPdf } from "../src/shared/pdf/index.js";
import { generateCourseReceipt } from "../src/modules/courses/courseReceipt.service.js";
import { generateGuidanceInvoice, generateGuidanceReceipt, guidanceInvoiceNumber } from "../src/modules/guidance/guidance.notifications.js";

const REFERENCE = "PJ-ENQ-20261014-ABCDEF12";
const FOOTER_NOTE = "This is a system-generated document. No physical signature is required.";
const FOOTER_CONTACT = "projenius.in";

/* Reads the text of an uncompressed PDFKit file. Text in the embedded font
   is stored as glyph numbers, so each font's ToUnicode map turns it back
   into characters. */
function readToUnicode(stream) {
  const map = new Map();
  const hex = (value) => String.fromCodePoint(...(value.match(/.{4}/g) || []).map((unit) => parseInt(unit, 16)))
    .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, (pair) => pair);
  for (const block of stream.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const [, src, dst] of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) map.set(parseInt(src, 16), hex(dst));
  }
  for (const block of stream.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const [, lo, hi, rest] of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(\[[^\]]*\]|<[0-9a-fA-F]+>)/g)) {
      const from = parseInt(lo, 16), to = parseInt(hi, 16);
      if (rest.startsWith("[")) [...rest.matchAll(/<([0-9a-fA-F]+)>/g)].forEach((m, i) => map.set(from + i, hex(m[1])));
      else { const base = parseInt(rest.slice(1, -1), 16); for (let code = from; code <= to; code += 1) map.set(code, String.fromCodePoint(base + code - from)); }
    }
  }
  return map;
}

function extractPageData(pdf) {
  const source = pdf.toString("latin1");
  const objects = new Map();
  for (const match of source.matchAll(/(?:^|\n)(\d+) 0 obj\s*([\s\S]*?)endobj/g)) objects.set(Number(match[1]), match[2]);
  const streamOf = (object) => object?.match(/stream\r?\n([\s\S]*?)\r?\nendstream/)?.[1];
  const deref = (text) => { const ref = text?.match(/^\s*(\d+) 0 R/); return ref ? objects.get(Number(ref[1])) : text; };
  const fontMaps = new Map();
  const fontMap = (fontObjectId) => {
    if (!fontMaps.has(fontObjectId)) {
      const ref = objects.get(fontObjectId)?.match(/\/ToUnicode (\d+) 0 R/)?.[1];
      fontMaps.set(fontObjectId, ref ? readToUnicode(Buffer.from(streamOf(objects.get(Number(ref))) || "", "latin1").toString("latin1")) : null);
    }
    return fontMaps.get(fontObjectId);
  };
  const pages = [];
  for (const [id, object] of objects) {
    if (!/\/Type \/Page\b/.test(object)) continue;
    const mediaBox = object.match(/\/MediaBox\s*\[([^\]]+)\]/)?.[1];
    const contentsId = Number(object.match(/\/Contents (\d+) 0 R/)?.[1]);
    const stream = objects.get(contentsId);
    assert.ok(stream?.includes("stream"), `page object ${id} should have a content stream`);
    assert.equal(stream.includes("/FlateDecode"), false, "test PDF must remain uncompressed for structural inspection");
    const resources = deref(object.match(/\/Resources (\d+ 0 R|<<[\s\S]*?>>\s*>>)/)?.[1]) || "";
    const fontDictionary = deref(resources.match(/\/Font (\d+ 0 R|<<[^>]*>>)/)?.[1]) || "";
    const fonts = new Map([...fontDictionary.matchAll(/\/(\w+) (\d+) 0 R/g)].map((m) => [m[1], Number(m[2])]));
    const text = [...streamOf(stream).matchAll(/BT([\s\S]*?)ET/g)].map((block) => {
      let map = null;
      let out = "";
      for (const token of block[1].matchAll(/\/(\w+)\s+[\d.]+\s+Tf|<([0-9a-fA-F]*)>/g)) {
        if (token[1]) { map = fontMap(fonts.get(token[1])); continue; }
        const codes = map ? token[2].match(/.{4}/g) || [] : token[2].match(/.{2}/g) || [];
        out += codes.map((code) => (map ? map.get(parseInt(code, 16)) ?? "" : String.fromCharCode(parseInt(code, 16)))).join("");
      }
      return out;
    }).join("\n");
    pages.push({ mediaBox, text });
  }
  return pages;
}

function baseDetails(overrides = {}) {
  return {
    referenceNumber: REFERENCE,
    enquiryType: "general",
    sourcePage: "contact",
    createdAt: new Date("2026-10-14T10:00:00.000Z"),
    answers: {
      name: "Synthetic PDF Applicant",
      email: "pdf-test@example.invalid",
      phone: "+91 98765 43210",
      city: "Test City",
      enquirySpecificFields: { enquiry: "General Enquiry" },
      message: "Please contact me about the service and explain the next steps for this enquiry.",
    },
    ...overrides,
  };
}

test("normal receipt is one-page A4 and includes the actual reference and footer", async () => {
  const pdf = await generateSubmissionPdf(baseDetails(), { compress: false });
  assert.equal(pdf.subarray(0, 5).toString("ascii"), "%PDF-");
  const pages = extractPageData(pdf);
  assert.equal(pages.length, 1);
  assert.match(pages[0].mediaBox, /595\.28\s+841\.89/);
  for (const expected of [REFERENCE, "ENQUIRY SUBMISSION RECEIPT", "Synthetic PDF Applicant", FOOTER_NOTE, FOOTER_CONTACT, "+91 89254 50473", "Madurai, Tamil Nadu 625016"]) {
    assert.ok(pages[0].text.includes(expected), `one-page receipt should include ${expected}`);
  }
  assert.equal(pages[0].text.includes("must-not-appear"), false);
  assert.ok(pages[0].text.indexOf(FOOTER_NOTE) > pages[0].text.indexOf("Please keep this receipt"));
  // Centred footer: tagline, address, website · phone · email, then the note.
  assert.ok(pages[0].text.lastIndexOf(FOOTER_CONTACT) < pages[0].text.lastIndexOf(FOOTER_NOTE));
});

test("renders Indian rupee values with an embedded Unicode font and stays on one A4 page", async () => {
  const budget = "\u20b915,000\u2013\u20b950,000";
  const pdf = await generateSubmissionPdf(baseDetails({
    enquiryType: "development",
    answers: { ...baseDetails().answers, enquirySpecificFields: { budget } },
  }), { compress: false });
  const source = pdf.toString("latin1");
  const pages = extractPageData(pdf);
  assert.equal(pages.length, 1);
  assert.match(pages[0].mediaBox, /595\.28\s+841\.89/);
  assert.ok(source.includes("/ToUnicode"), "the Unicode font should include a character map");
  assert.ok(source.toLowerCase().includes("20b9"), "the font map should include U+20B9 rupee");
  assert.ok(source.includes("/BaseFont /") && source.includes("/Encoding /Identity-H"));
  assert.ok(pages[0].text.includes(FOOTER_NOTE) && pages[0].text.includes(FOOTER_CONTACT));
});

test("all enquiry types and career receipt render actual saved details", async () => {
  const cases = [
    ["startup", { stage: "Prototype", support: "IoT" }],
    ["incubation", { stage: "Prototype", support: "Workspace / seat" }],
    ["development", { build: "Website", product: "Synthetic product", budget: "Flexible" }],
    ["workshop", { topic: "Embedded systems", format: "One day" }],
    ["course", { area: "IoT", level: "Beginner", mode: "Online" }],
    ["internship", { department: "Computer science", year: "Third year", area: "Software" }],
    ["career", { area: "Robotics", level: "Beginner", motivation: "I want to learn and contribute to practical projects with a collaborative team." }],
    ["general", { enquiry: "General enquiry" }],
  ];
  for (const [enquiryType, enquirySpecificFields] of cases) {
    const isJobApplication = enquiryType === "career";
    const pages = extractPageData(await generateSubmissionPdf(baseDetails({
      referenceNumber: `PJ-${isJobApplication ? "JOB" : enquiryType === "incubation" ? "INC" : "ENQ"}-20261014-ABCDEF12`,
      enquiryType,
      isJobApplication,
      attachmentName: isJobApplication ? "synthetic-resume.pdf" : undefined,
      answers: { ...baseDetails().answers, enquirySpecificFields },
    }), { compress: false }));
    assert.equal(pages.length, 1, `${enquiryType} should fit on one page with short synthetic values`);
    assert.ok(pages[0].text.includes(isJobApplication ? "JOB APPLICATION RECEIPT" : enquiryType === "incubation" ? "INCUBATION APPLICATION RECEIPT" : "ENQUIRY SUBMISSION RECEIPT"));
    assert.ok(pages[0].text.includes(enquiryType === "career" ? "PJ-JOB-" : enquiryType === "incubation" ? "PJ-INC-" : "PJ-ENQ-"));
    assert.ok(pages[0].text.includes(enquirySpecificFields[Object.keys(enquirySpecificFields)[0]]));
    if (isJobApplication) assert.ok(pages[0].text.includes("synthetic-resume.pdf"));
  }
});

test("optional fields are omitted and special or long values are preserved", async () => {
  const special = "Café — € & 50% ™";
  const longEmail = `${"long-segment".repeat(12)}@example.invalid`;
  const pages = extractPageData(await generateSubmissionPdf(baseDetails({
    answers: {
      name: special,
      email: longEmail,
      phone: "+91 98765 43210",
      organisation: "",
      city: "",
      message: "A synthetic message with special symbols: " + special,
      password: "must-not-appear",
      sessionToken: "must-not-appear",
    },
  }), { compress: false }));
  assert.equal(pages.length, 1);
  assert.ok(pages[0].text.includes(special));
  assert.ok(pages[0].text.replace(/\s+/gu, "").includes(longEmail));
  assert.equal(pages[0].text.includes("must-not-appear"), false);
  assert.equal(pages[0].text.includes("Organisation"), false);
});

test("long content flows across pages with a header and footer on every page", async () => {
  const repeated = "This synthetic paragraph checks readable wrapping, complete body flow, and consistent page furniture. ".repeat(230);
  const pdf = await generateSubmissionPdf(baseDetails({
    answers: { ...baseDetails().answers, message: repeated },
  }), { compress: false });
  const pages = extractPageData(pdf);
  assert.ok(pages.length > 1, "long synthetic content should span multiple pages");
  const allText = pages.map((page) => page.text).join("\n");
  assert.ok(allText.includes(REFERENCE));
  assert.ok(allText.includes("This synthetic paragraph checks"));
  for (const [index, page] of pages.entries()) {
    assert.ok(page.text.includes("ENQUIRY SUBMISSION RECEIPT"), `page ${index + 1} should repeat the header`);
    assert.ok(page.text.includes(FOOTER_NOTE), `page ${index + 1} should repeat the footer note`);
    assert.ok(page.text.includes(FOOTER_CONTACT), `page ${index + 1} should repeat the company footer`);
    assert.ok(/Innovate\s*\|\s*Build\s*\|\s*Deliver/.test(page.text), `page ${index + 1} should repeat the footer tagline`);
    assert.ok(page.text.replaceAll(FOOTER_NOTE, "").trim().length > 80, `page ${index + 1} must not be footer-only`);
  }
  assert.equal((allText.match(/ENQUIRY SUBMISSION RECEIPT/g) || []).length, pages.length);
});

test("Tamil text prints with the bundled font; emoji are left out, not drawn as boxes", async () => {
  const pdf = await generateSubmissionPdf(baseDetails({
    answers: { ...baseDetails().answers, name: "கார்த்திக் 🚀", city: "மதுரை" },
  }), { compress: false });
  const pages = extractPageData(pdf);
  const source = pdf.toString("latin1").toLowerCase();
  assert.equal(pages.length, 1);
  // Tamil is shaped, so check the embedded font's character map rather than
  // reading it back: க U+0B95, ர U+0BB0 (name) and ம U+0BAE, த U+0BA4 (city).
  for (const code of ["0b95", "0bb0", "0bae", "0ba4"]) assert.ok(source.includes(code), `Tamil letter U+${code.toUpperCase()} should be embedded`);
  assert.equal(source.includes("d83d") || source.includes("1f680"), false, "the emoji should not be embedded");
  assert.ok(source.includes("hindmadurai"), "the bundled Tamil + English font should be embedded");
});

test("course and career guidance payment receipts are one branded A4 page each", async () => {
  const course = extractPageData(await generateCourseReceipt({
    reference: "PJ-CRS-20261128-ABCDEF1234567890", courseTitle: "Full Stack Web Development",
    student: { name: "Asha Kumar", email: "asha@example.invalid", phone: "+91 98765 43210", preferredMode: "online" },
    amountMinor: 1499900, paymentId: "pay_synthetic", paidAt: new Date("2026-11-28T10:00:00Z"),
  }, { compress: false }));
  const guidance = extractPageData(await generateGuidanceReceipt({
    reference: "PJ-CG-20261128-ABCDEF12", callMinutes: 30, slotStart: new Date("2026-11-30T04:30:00Z"),
    student: { name: "Priya Lakshmi", email: "priya@example.invalid", phone: "+91 98765 43210" },
    amountMinor: 49900, paymentId: "pay_synthetic_g", paidAt: new Date("2026-11-28T10:00:00Z"),
  }, { compress: false }));
  for (const [name, pages, expected] of [["course", course, ["COURSE PAYMENT RECEIPT", "₹14,999.00", "Full Stack Web Development"]], ["guidance", guidance, ["CAREER GUIDANCE PAYMENT RECEIPT", "₹499.00", "30 minutes"]]]) {
    assert.equal(pages.length, 1, `${name} receipt must be exactly one page (no empty trailing pages)`);
    for (const text of [...expected, FOOTER_NOTE, "Madurai, Tamil Nadu 625016", "+91 89254 50473"]) assert.ok(pages[0].text.includes(text), `${name} receipt should include ${text}`);
  }
});

test("no page is footer-only, whatever the content length", async () => {
  for (const words of [40, 160, 320, 480, 700]) {
    const pages = extractPageData(await generatePaymentReceiptPdf({
      title: "TEST RECEIPT", reference: "PJ-TEST-1", amount: "₹1.00",
      sections: [{ heading: "Notes", fields: [["Note", "word ".repeat(words)]] }],
    }, { compress: false }));
    for (const [index, page] of pages.entries()) {
      const body = page.text.replaceAll(FOOTER_NOTE, "").replace(/TEST RECEIPT|OFFICIAL PAYMENT RECEIPT|ProJenius[^\n]*|Plot No[^\n]*|Page \d+ of \d+/g, "").trim();
      assert.ok(body.length > 20, `${words} words: page ${index + 1} must have body text`);
    }
  }
});

test("amounts in words use the Indian system", () => {
  assert.equal(amountInWords(49900), "Rupees Four Hundred Ninety-Nine Only");
  assert.equal(amountInWords(460000), "Rupees Four Thousand Six Hundred Only");
  assert.equal(amountInWords(1499950), "Rupees Fourteen Thousand Nine Hundred Ninety-Nine and Fifty Paise Only");
  assert.equal(amountInWords(25_00_000_00), "Rupees Twenty-Five Lakh Only");
  assert.equal(amountInWords(1_02_00_000_00), "Rupees One Crore Two Lakh Only");
});

test("career guidance invoice is one page with the bill, total in words and signatory", async () => {
  const booking = {
    reference: "PJ-CG-20261128-AF8AEC81", callMinutes: 30, slotStart: new Date("2026-11-30T04:30:00Z"),
    student: { name: "Priya Lakshmi", email: "priya@example.invalid", phone: "+91 98765 43210" },
    amountMinor: 49900, paymentId: "pay_synthetic_inv", paidAt: new Date("2026-11-28T10:00:00Z"),
  };
  assert.equal(guidanceInvoiceNumber(booking), "PRJ/Nov/AF8AEC81/2026");
  const pages = extractPageData(await generateGuidanceInvoice(booking, { compress: false }));
  assert.equal(pages.length, 1);
  for (const text of ["INVOICE", "PRJ/Nov/AF8AEC81/2026", "Priya Lakshmi", "1:1 Career Guidance Call", "PAID", "₹ 499.00", "Rupees Four Hundred Ninety-Nine Only", "pay_synthetic_inv", "Karthick Ganesh M", "Madurai, Tamil Nadu 625016"]) {
    assert.ok(pages[0].text.includes(text), `invoice should include ${text}`);
  }
});
