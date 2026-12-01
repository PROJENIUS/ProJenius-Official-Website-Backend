import assert from "node:assert/strict";
import test from "node:test";

import { createSubmissionEmailMessages } from "../src/shared/email/index.js";

test("renders customer confirmation and administrator summary without sending email", () => {
  const { customerMessage, adminMessage } = createSubmissionEmailMessages({
    customerEmail: "synthetic@example.invalid",
    customerName: "Synthetic Applicant",
    referenceNumber: "PJ-ENQ-20261014-ABCDEF12",
    enquiryType: "general",
    answers: {
      name: "Synthetic <b>Applicant</b>",
      email: "synthetic@example.invalid",
      phone: "+91 98765 43210",
      message: "Synthetic <script>content</script> for a safe template test.",
      password: "must-not-appear",
    },
    createdAt: new Date("2026-10-14T10:00:00.000Z"),
    pdfBuffer: Buffer.from("synthetic PDF"),
    adminEmail: "admin@example.invalid",
    fromEmail: "sender@example.invalid",
  });

  assert.match(customerMessage.text, /^Hello SYNTHETIC APPLICANT,/, "greeting is the name in capitals only");
  assert.match(customerMessage.text, /submitted successfully/);
  assert.match(customerMessage.html, /PJ-ENQ-20261014-ABCDEF12/);
  assert.match(customerMessage.html, /Your enquiry has been submitted successfully/);
  assert.doesNotMatch(customerMessage.html, /Synthetic &lt;script&gt;/);
  assert.equal(customerMessage.to, "synthetic@example.invalid");
  assert.equal(customerMessage.attachments[0].filename, "ProJenius-PJ-ENQ-20261014-ABCDEF12.pdf");

  assert.equal(adminMessage.to, "admin@example.invalid");
  assert.match(adminMessage.subject, /New General submission/);
  // Admin email: name and phone only (every detail is in the attached PDF), escaped.
  assert.doesNotMatch(adminMessage.html, /Submission summary/);
  assert.match(adminMessage.html, /Synthetic &lt;b&gt;Applicant&lt;\/b&gt;/);
  assert.match(adminMessage.html, /\+91 98765 43210/);
  assert.doesNotMatch(adminMessage.html, /safe template test|synthetic@example\.invalid<\/td>/);
  assert.doesNotMatch(adminMessage.text, /safe template test/);
  // Company footer: centred, projenius.in, the 625016 address.
  assert.match(customerMessage.html, /projenius\.in/);
  assert.match(customerMessage.html, /Tamil Nadu 625016/);
  assert.doesNotMatch(adminMessage.text, /must-not-appear/);
  assert.equal(adminMessage.attachments[0].content.toString(), "synthetic PDF");

  const unconfiguredAdminMessage = createSubmissionEmailMessages({
    customerEmail: "synthetic@example.invalid",
    customerName: "Synthetic Applicant",
    referenceNumber: "PJ-ENQ-20261014-ABCDEF12",
    enquiryType: "general",
    answers: {},
    pdfBuffer: Buffer.from("synthetic PDF"),
  }).adminMessage;
  assert.equal(unconfiguredAdminMessage.to, undefined);
});

test("incubation emails include the application reference, filled PDF and admin link", () => {
  const referenceNumber = "PJ-INC-20261128-ABCDEF12";
  const { customerMessage, adminMessage } = createSubmissionEmailMessages({
    customerEmail: "applicant@example.invalid",
    customerName: "Asha Example",
    referenceNumber,
    enquiryType: "incubation",
    answers: {
      name: "Asha Example",
      email: "applicant@example.invalid",
      startupName: "Example Robotics",
      application: "Incubation",
    },
    createdAt: new Date("2026-11-28T10:00:00.000Z"),
    pdfBuffer: Buffer.from("filled application PDF"),
    adminEmail: "admin@example.invalid",
    fromEmail: "sender@example.invalid",
  });

  assert.match(customerMessage.text, /Your incubation application has been submitted successfully/);
  assert.match(customerMessage.text, /team will contact you soon/);
  assert.match(customerMessage.text, new RegExp(referenceNumber));
  assert.equal(customerMessage.attachments[0].content.toString(), "filled application PDF");
  assert.match(adminMessage.subject, /New Incubation Application submission/);
  assert.match(adminMessage.text, new RegExp(`/enquiries\\?search=${referenceNumber}`));
  assert.match(adminMessage.html, new RegExp(`/enquiries\\?search=${referenceNumber}`));
  assert.equal(adminMessage.attachments[0].content.toString(), "filled application PDF");
});
