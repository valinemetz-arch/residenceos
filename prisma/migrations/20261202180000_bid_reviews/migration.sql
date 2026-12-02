-- CreateTable
CREATE TABLE "bid_reviews" (
    "id" TEXT NOT NULL,
    "bidId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "verdict" TEXT,
    "summary" TEXT,
    "includedScope" JSONB,
    "flags" JSONB,
    "priceNote" TEXT,
    "emailSubject" TEXT,
    "emailBody" TEXT,
    "sourcesUsed" JSONB,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "bid_reviews_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "bid_reviews_bidId_idx" ON "bid_reviews"("bidId");
ALTER TABLE "bid_reviews" ADD CONSTRAINT "bid_reviews_bidId_fkey" FOREIGN KEY ("bidId") REFERENCES "bids"("id") ON DELETE CASCADE ON UPDATE CASCADE;
