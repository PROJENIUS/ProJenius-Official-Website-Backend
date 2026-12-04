import test from "node:test";
import assert from "node:assert/strict";

import { isValidEmail, isValidName, isValidPhone, isValidShortText } from "../src/shared/utilities/contactRules.js";
import { validateEnquiryPayload } from "../src/modules/contacts/enquiry.validation.js";
import { validateStudentInput } from "../src/modules/courses/courses.validation.js";

test("phone: only real 10-digit Indian mobiles or +country numbers", () => {
  for (const ok of ["9876543210", "98765 43210", "+91 98765 43210", "+919876543210", "6123456789", "+14155550123", "+447911123456"]) {
    assert.equal(isValidPhone(ok), true, ok);
  }
  for (const bad of [
    "98765432101", // 11 digits
    "09876543210", // leading 0 (11 digits)
    "919876543210", // bare 91 (12 digits)
    "987654321", // 9 digits
    "5876543210", // Indian mobiles start 6-9
    "+9198765432101", // +91 with 11 digits
    "+91 0987654321",
    "1234567",
    "abcdefghij",
    "+1",
    "",
  ]) {
    assert.equal(isValidPhone(bad), false, bad);
  }
});

test("name: letters only, 2-60 characters, any script", () => {
  for (const ok of ["Karthick", "Harshini M", "S. Ravi-Kumar", "O'Neil", "கார்த்திக்", "Ab"]) assert.equal(isValidName(ok), true, ok);
  for (const bad of ["A", "test@harshini", "Ravi123", "12345", "---", "<script>", "a".repeat(61), " ", ""]) assert.equal(isValidName(bad), false, bad);
});

test("email and short text", () => {
  assert.equal(isValidEmail("someone@example.com"), true);
  assert.equal(isValidEmail("a.b+c@mail.co.in"), true);
  for (const bad of ["someone@", "someone@example", "some one@example.com", "x@y.c", `${"a".repeat(250)}@b.com`, "<script>alert(1)</script>@x.com", "a\"b@x.com", "a..b@x.com", ".a@x.com", "a@-x.com", "a@x..com"]) assert.equal(isValidEmail(bad), false, bad);
  assert.equal(isValidShortText("PSNA College"), true);
  assert.equal(isValidShortText(""), true);
  assert.equal(isValidShortText("12345"), false);
  assert.equal(isValidShortText("x".repeat(121)), false);
});

const base = {
  enquiryType: "workshop",
  sourcePage: "contact",
  name: "Karthick",
  email: "someone@example.com",
  phone: "9876543210",
  organisation: "PSNA College",
  city: "Madurai",
  message: "We would like a two day IoT workshop for our final year students please.",
  enquirySpecificFields: { topic: ["IoT"], format: "Offline" },
};

test("enquiry API refuses 11-digit phones, bad names and bad optional answers", () => {
  assert.doesNotThrow(() => validateEnquiryPayload(base));
  assert.throws(() => validateEnquiryPayload({ ...base, phone: "98765432101" }), /10-digit/);
  assert.throws(() => validateEnquiryPayload({ ...base, phone: "09876543210" }), /10-digit/);
  assert.throws(() => validateEnquiryPayload({ ...base, name: "test@harshini" }), /letters only/);
  assert.throws(() => validateEnquiryPayload({ ...base, city: "12345" }), /city/);
  assert.throws(() => validateEnquiryPayload({ ...base, enquirySpecificFields: { ...base.enquirySpecificFields, participants: "-5" } }), /1 to 10,000/);
  assert.throws(() => validateEnquiryPayload({ ...base, enquirySpecificFields: { ...base.enquirySpecificFields, participants: "2.5" } }), /1 to 10,000/);
  assert.throws(() => validateEnquiryPayload({ ...base, enquirySpecificFields: { ...base.enquirySpecificFields, date: "2020-01-01" } }), /today/);
  assert.doesNotThrow(() => validateEnquiryPayload({ ...base, enquirySpecificFields: { ...base.enquirySpecificFields, participants: "60" } }));
});

test("course enrolment uses the same phone and name rules", () => {
  const student = { name: "Harshini", email: "someone@example.com", phone: "9876543210" };
  assert.doesNotThrow(() => validateStudentInput(student));
  assert.throws(() => validateStudentInput({ ...student, phone: "98765432101" }), /10-digit/);
  assert.throws(() => validateStudentInput({ ...student, phone: "1234567" }), /10-digit/);
  assert.throws(() => validateStudentInput({ ...student, name: "R2D2" }), /letters only/);
});
