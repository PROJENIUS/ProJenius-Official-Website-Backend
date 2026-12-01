/* =========================================================
   PROJENIUS — COMPANY DETAILS
   One place for the name, address, phone, email and website
   printed on every PDF (receipts, invoices) and email.
   The printed website is always projenius.in (the company's
   domain), whatever address the site is served from today.
========================================================= */

export const COMPANY = Object.freeze({
  name: "ProJenius Innovation Technology Private Limited",
  shortName: "ProJenius",
  tagline: "Innovate  |  Build  |  Deliver",
  address: "Plot No 3, Erikarai Street, Velmurugan Nagar, Namachivaya Nagar, Madurai, Tamil Nadu 625016",
  phoneDisplay: "+91 89254 50473",
  phoneTel: "+918925450473",
  email: "teamprojenius@gmail.com",
  website: "projenius.in",
  websiteUrl: "https://projenius.in",
  signatory: { name: "Karthick Ganesh M", role: "Founder & CEO  ·  Authorised Signatory" },
});

/* The website as printed on PDFs and in email footers. */
export function companyWebsite() {
  return COMPANY.website;
}
