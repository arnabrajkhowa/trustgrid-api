-- Single-slot document types (GST, PAN, MCA, EPFO, IEC, FINANCIAL_STATEMENT,
-- GST_RETURNS) may only ever have one row per company: POST /company/documents
-- replaces the existing row rather than inserting a second one. This partial
-- unique index makes that a database invariant, so two racing uploads can no
-- longer both insert. EXTRA and PORTFOLIO_PHOTO are intentionally multi-row and
-- are excluded. Prisma has no native partial-unique-index support, so this is
-- hand-written SQL.
CREATE UNIQUE INDEX "Document_companyId_type_single_slot_key"
  ON "Document" ("companyId", "type")
  WHERE "type" NOT IN ('EXTRA', 'PORTFOLIO_PHOTO');
