import { NAME_HINT, PHONE_HINT, isValidEmail, isValidName, isValidPhone, isValidShortText } from "../../shared/utilities/contactRules.js";


const ALLOWED_TYPES = new Set([
  "startup",
  "incubation",
  "development",
  "workshop",
  "course",
  "internship",
  "career",
  "general",
]);

const ALLOWED_TOP_LEVEL_KEYS = new Set([
  "enquiryType",
  "sourcePage",
  "name",
  "email",
  "phone",
  "organisation",
  "city",
  "message",
  "enquirySpecificFields",
  "attachment",
  "timestamp",
]);


const REQUIRED_SPECIFIC_FIELDS = {
  startup: ["stage", "support"],
  incubation: ["stage", "support"],
  development: ["build", "product", "budget"],
  workshop: ["topic", "format"],
  course: ["area", "level", "mode"],
  internship: ["department", "year", "area"],
  career: ["area", "level"],
  general: ["enquiry"],
};

const REQUIRED_ORGANISATION_TYPES = new Set(["workshop", "internship"]);
const REQUIRED_MULTIPLE_FIELDS = new Set(["support", "build", "topic"]);

const CONDITIONAL_OTHER_FIELDS = {
  startup: [{ trigger: "support", field: "supportOther" }],
  incubation: [{ trigger: "support", field: "supportOther" }],
  development: [{ trigger: "build", field: "buildOther" }],
  workshop: [{ trigger: "topic", field: "topicOther" }],
  course: [{ trigger: "area", field: "areaOther" }],
  internship: [{ trigger: "area", field: "areaOther" }],
  career: [
    { trigger: "area", field: "areaOther" },
    { trigger: "roleInterest", field: "roleInterestOther" },
  ],
  general: [{ trigger: "enquiry", field: "enquiryOther" }],
};

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function countWords(value) {
  return value.trim().split(/\s+/).filter(Boolean).length;
}

function requireText(value, label) {
  if (typeof value !== "string" || !value.trim()) {
    throw badRequest(`Please provide ${label}.`);
  }
}

function requireMultipleChoice(value, label) {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.some((item) => typeof item !== "string" || !item.trim())
  ) {
    throw badRequest(`Please choose at least one ${label}.`);
  }
}

function requireWordRange(value, minimum, maximum, label) {
  requireText(value, label);
  const words = countWords(value.trim());

  if (words < minimum || words > maximum) {
    throw badRequest(
      `${label[0].toUpperCase()}${label.slice(1)} must contain between ${minimum} and ${maximum} words.`
    );
  }
}

function validateRequiredFields(enquiryType, specificFields, answers) {
  if (REQUIRED_ORGANISATION_TYPES.has(enquiryType)) {
    requireText(answers.organisation, "your institution or college");
  }

  for (const field of REQUIRED_SPECIFIC_FIELDS[enquiryType]) {
    const value = specificFields[field];

    if (REQUIRED_MULTIPLE_FIELDS.has(field)) {
      requireMultipleChoice(value, field);
    } else {
      requireText(value, field);
    }
  }

  if (enquiryType === "career") {
    requireWordRange(specificFields.motivation, 20, 300, "your motivation");
  } else {
    requireWordRange(answers.message, 10, 500, "your message");
  }

  const conditionalOtherFields = CONDITIONAL_OTHER_FIELDS[enquiryType];

  for (const { trigger, field } of conditionalOtherFields) {
    const triggerValue = specificFields[trigger];
    const hasOther = Array.isArray(triggerValue)
      ? triggerValue.includes("Other")
      : triggerValue === "Other";

    if (hasOther) {
      requireWordRange(specificFields[field], 2, 100, `the ${field} details`);
    }
  }
}

function sanitizeValue(value, key = "", depth = 0) {
  if (depth > 5) {
    throw badRequest("The submission contains too many nested fields.");
  }

  if (typeof value === "string") {
    const cleaned = value.trim();

    if (cleaned.length > 10000) {
      throw badRequest("One of the fields is too long.");
    }

    if (key.toLowerCase().includes("email") && cleaned) {
      if (!isValidEmail(cleaned)) {
        throw badRequest("Please enter a valid email address.");
      }
    }

    if (
      key.toLowerCase().includes("message") &&
      countWords(cleaned) > 500
    ) {
      throw badRequest("The message cannot exceed 500 words.");
    }

    return cleaned;
  }

  if (value === null || typeof value === "boolean") {
    return value;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw badRequest("One of the fields contains an invalid number.");
    }

    return value;
  }

  if (Array.isArray(value)) {
    if (value.length > 30) {
      throw badRequest("One of the fields contains too many items.");
    }

    return value.map((item) => sanitizeValue(item, key, depth + 1));
  }

  if (value && typeof value === "object") {
    const result = {};

    for (const [childKey, childValue] of Object.entries(value)) {
      if (
        ["__proto__", "constructor", "prototype"].includes(childKey)
      ) {
        throw badRequest("The submission contains an invalid field.");
      }

      result[childKey] = sanitizeValue(
        childValue,
        childKey,
        depth + 1
      );
    }

    return result;
  }

  throw badRequest("One of the fields contains an unsupported value.");
}

export function validateEnquiryPayload(payload) {
  if (
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload)
  ) {
    throw badRequest("Invalid submission. Please try again.");
  }

  for (const key of Object.keys(payload)) {
    if (!ALLOWED_TOP_LEVEL_KEYS.has(key)) {
      throw badRequest("The form contains an unexpected field.");
    }
  }

  if (!ALLOWED_TYPES.has(payload.enquiryType)) {
    throw badRequest("Please select a valid enquiry category.");
  }

  if (
    payload.sourcePage !== undefined &&
    (typeof payload.sourcePage !== "string" ||
      payload.sourcePage.length > 100)
  ) {
    throw badRequest("Invalid source page.");
  }

  const specificFields = sanitizeValue(
    payload.enquirySpecificFields ?? {},
    "enquirySpecificFields"
  );

  if (
    !specificFields ||
    typeof specificFields !== "object" ||
    Array.isArray(specificFields)
  ) {
    throw badRequest("Invalid enquiry-specific fields.");
  }

  const name = sanitizeValue(payload.name ?? "", "name");
  const email = sanitizeValue(payload.email ?? "", "email");
  const phone = sanitizeValue(payload.phone ?? "", "phone");
  const organisation = sanitizeValue(
    payload.organisation ?? "",
    "organisation"
  );
  const city = sanitizeValue(payload.city ?? "", "city");
  const message = sanitizeValue(payload.message ?? "", "message");

  requireText(name, "your name");
  requireText(email, "your email address");
  requireText(phone, "your phone number");

  if (!isValidName(name)) throw badRequest(NAME_HINT);

  if (!isValidEmail(email)) {
    throw badRequest("Please enter a valid email address.");
  }

  if (!isValidPhone(phone)) throw badRequest(PHONE_HINT);

  if (!isValidShortText(organisation)) throw badRequest("Please enter a valid organisation name (up to 120 characters).");
  if (!isValidShortText(city, 80)) throw badRequest("Please enter a valid city (up to 80 characters).");

  // Optional answers with a fixed shape.
  if (specificFields.participants !== undefined && specificFields.participants !== "") {
    const count = Number(specificFields.participants);
    if (!Number.isInteger(count) || count < 1 || count > 10000) throw badRequest("Expected participants must be a whole number from 1 to 10,000.");
  }
  if (specificFields.date) {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(specificFields.date)) ? new Date(`${specificFields.date}T23:59:59+05:30`) : null;
    if (!day || Number.isNaN(day.getTime()) || day.getTime() < Date.now()) throw badRequest("Please choose a preferred date from today onwards.");
  }
  for (const key of ["department", "startupName", "skills"]) {
    if (!isValidShortText(specificFields[key])) throw badRequest(`Please check the ${key === "startupName" ? "startup name" : key} you entered.`);
  }

  if (payload.enquiryType !== "career" && !message) {
    throw badRequest("Please enter your message.");
  }

  // Core contact fields take precedence over similarly named custom fields.
  const answers = {
    ...specificFields,
    name,
    email,
    phone,
    organisation,
    city,
    message,
  };

  validateRequiredFields(payload.enquiryType, specificFields, answers);

  return {
    enquiryType: payload.enquiryType,
    // A page name such as "contact", "incubate-apply" or "startup" only; any
    // other text (it can come from the address bar) is saved as "contact".
    sourcePage:
      typeof payload.sourcePage === "string" && /^[a-z0-9][a-z0-9-]{0,59}$/i.test(payload.sourcePage.trim())
        ? payload.sourcePage.trim().toLowerCase()
        : "contact",
    answers,
  };
}
