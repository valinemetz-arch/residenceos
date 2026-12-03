-- Trade sequencing + construction-loan draws, payment applications, lien waivers
ALTER TABLE "trades" ADD COLUMN "sequence" INTEGER;
ALTER TABLE "trades" ADD COLUMN "drawStage" INTEGER;

CREATE TABLE "loan_draws" (
    "id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "percent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "amount" DOUBLE PRECISION,
    "criteria" TEXT,
    "status" TEXT NOT NULL DEFAULT 'upcoming',
    "inspectionDate" TIMESTAMP(3),
    "requestedAt" TIMESTAMP(3),
    "fundedAt" TIMESTAMP(3),
    "fundedAmount" DOUBLE PRECISION,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "loan_draws_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "loan_draws_number_key" ON "loan_draws"("number");

CREATE TABLE "payment_applications" (
    "id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "bidId" TEXT NOT NULL,
    "contractorId" TEXT NOT NULL,
    "tradeId" TEXT,
    "drawId" TEXT,
    "isRetention" BOOLEAN NOT NULL DEFAULT false,
    "isFinal" BOOLEAN NOT NULL DEFAULT false,
    "invoiceNumber" TEXT,
    "invoiceUrl" TEXT,
    "invoiceName" TEXT,
    "description" TEXT,
    "periodEnd" TIMESTAMP(3),
    "claimedPercent" DOUBLE PRECISION,
    "verifiedPercent" DOUBLE PRECISION,
    "verifyNote" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "workValue" DOUBLE PRECISION NOT NULL,
    "retentionPct" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "retentionAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "netAmount" DOUBLE PRECISION NOT NULL,
    "payableTo" TEXT,
    "status" TEXT NOT NULL DEFAULT 'submitted',
    "approvedAt" TIMESTAMP(3),
    "approveNote" TEXT,
    "scheduledPayDate" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "paidAmount" DOUBLE PRECISION,
    "paymentRef" TEXT,
    "rejectNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "payment_applications_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "payment_applications_bidId_idx" ON "payment_applications"("bidId");
CREATE INDEX "payment_applications_contractorId_idx" ON "payment_applications"("contractorId");
ALTER TABLE "payment_applications" ADD CONSTRAINT "payment_applications_bidId_fkey" FOREIGN KEY ("bidId") REFERENCES "bids"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "payment_applications" ADD CONSTRAINT "payment_applications_contractorId_fkey" FOREIGN KEY ("contractorId") REFERENCES "contractors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "payment_applications" ADD CONSTRAINT "payment_applications_tradeId_fkey" FOREIGN KEY ("tradeId") REFERENCES "trades"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "payment_applications" ADD CONSTRAINT "payment_applications_drawId_fkey" FOREIGN KEY ("drawId") REFERENCES "loan_draws"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "lien_waivers" (
    "id" TEXT NOT NULL,
    "payAppId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "throughDate" TIMESTAMP(3),
    "fileUrl" TEXT,
    "fileName" TEXT,
    "status" TEXT NOT NULL DEFAULT 'requested',
    "submittedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "lien_waivers_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "lien_waivers_payAppId_idx" ON "lien_waivers"("payAppId");
ALTER TABLE "lien_waivers" ADD CONSTRAINT "lien_waivers_payAppId_fkey" FOREIGN KEY ("payAppId") REFERENCES "payment_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;
