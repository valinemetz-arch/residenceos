ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "subject" TEXT;
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "toType" TEXT;
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "toTradeId" TEXT;
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "toContractorIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "parentId" TEXT;
CREATE INDEX IF NOT EXISTS "messages_parentId_idx" ON "messages"("parentId");
ALTER TABLE "change_orders" ADD COLUMN IF NOT EXISTS "submittedByContractorId" TEXT;
CREATE TABLE IF NOT EXISTS "supplier_waivers" (
  "id" TEXT NOT NULL,
  "contractorId" TEXT NOT NULL,
  "payAppId" TEXT,
  "type" TEXT NOT NULL,
  "supplierName" TEXT NOT NULL,
  "supplierEmail" TEXT,
  "amount" DOUBLE PRECISION,
  "throughDate" TIMESTAMP(3),
  "envelopeId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "fileUrl" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "supplier_waivers_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "supplier_waivers_contractorId_idx" ON "supplier_waivers"("contractorId");
