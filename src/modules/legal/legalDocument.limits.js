/* =============================================================================
   LEGAL DOCUMENT LIMITS — one place for every size rule
   Used by the model (database), the controller (save validation) and the
   admin editor (projenius-admin LegalManagement.jsx keeps the same numbers).
   Generous on purpose: these pages protect ProJenius and grow with every new
   service, so they must hold long, detailed documents.
   ============================================================================= */

export const LEGAL_LIMITS = Object.freeze({
  title: 200,
  introduction: 20000,
  heading: 300,
  body: 30000,
  maxSections: 100,
  totalCharacters: 1000000,
});

/* Request size for the admin save only (Tamil text is up to 3 bytes a
   character, plus JSON overhead). Every other endpoint keeps 100 KB. */
export const LEGAL_SAVE_BODY_LIMIT = "4mb";
