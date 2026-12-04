/* =============================================================================
   CONTACT RULES — one set of checks for every public form
   (enquiries and applications, career guidance bookings, course enrolments).
   The website applies the same rules (src/utils/validation.js) so people see
   the problem before sending; these are the ones that actually decide.
   ============================================================================= */

/* Phone: an Indian mobile is exactly 10 digits starting 6–9, optionally
   written with +91 in front. Numbers outside India need + and their country
   code (8–15 digits in all). A leading 0 or a bare 91 prefix is refused, so
   an 11- or 12-digit "Indian" number is never accepted. */
export const PHONE_HINT = "Enter a 10-digit mobile number, or + and the country code if you are outside India.";

export function normalisePhone(value) {
  return String(value ?? "").replace(/[\s().-]/g, "");
}

export function isValidPhone(value) {
  const phone = normalisePhone(value);
  if (/^[6-9]\d{9}$/.test(phone)) return true;
  if (/^\+91[6-9]\d{9}$/.test(phone)) return true;
  return /^\+(?!91)[1-9]\d{7,14}$/.test(phone);
}

/* Name: 2–60 characters of letters (any script, so Tamil names work),
   spaces, dots, apostrophes and hyphens. No digits or other symbols. */
export const NAME_HINT = "Enter your name using letters only (2–60 characters).";

export function isValidName(value) {
  const name = String(value ?? "").trim();
  if (name.length < 2 || name.length > 60) return false;
  if (!/^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u.test(name)) return false;
  return (name.match(/\p{L}/gu) || []).length >= 2;
}

/* Email: name@domain.tld, at most 254 characters. Only the characters real
   addresses use, so "<script>…@x.com" or quotes/brackets are refused. */
const EMAIL_RE = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/;
export function isValidEmail(value) {
  const email = String(value ?? "").trim();
  return email.length <= 254 && email.indexOf("@") <= 64 && EMAIL_RE.test(email);
}

/* Short free-text answers (organisation, city, department, startup name…):
   at most `max` characters and at least one letter, so "-----" or "1234"
   is not accepted as a real answer. Empty is allowed (required-ness is
   checked separately). */
export function isValidShortText(value, max = 120) {
  const text = String(value ?? "").trim();
  if (!text) return true;
  return text.length <= max && /\p{L}/u.test(text);
}
