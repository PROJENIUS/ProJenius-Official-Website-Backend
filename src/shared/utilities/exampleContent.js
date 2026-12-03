/* =============================================================================
   EXAMPLE CONTENT GUARD
   The admin panel's "Fill with example" button loads practice content whose
   title starts with "EXAMPLE –". It may be saved as a draft so the team can
   try things out, but it must never reach the public site.
   ============================================================================= */

export const EXAMPLE_PREFIX = "EXAMPLE –";

export function isExampleText(value) {
  return /^\s*example\s*[–—-]/i.test(String(value ?? ""));
}

export const EXAMPLE_BLOCKED_MESSAGE =
  "This is example content. Replace the “EXAMPLE –” title and the example text with your real content before publishing.";
