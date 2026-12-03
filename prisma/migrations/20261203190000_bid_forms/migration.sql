-- Structured bid forms per trade + line items on bids
ALTER TABLE "bids" ADD COLUMN "lineItems" JSONB;

CREATE TABLE "trade_bid_forms" (
    "id" TEXT NOT NULL,
    "tradeId" TEXT NOT NULL,
    "title" TEXT,
    "items" JSONB NOT NULL,
    "sourceDoc" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "trade_bid_forms_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "trade_bid_forms_tradeId_key" ON "trade_bid_forms"("tradeId");
ALTER TABLE "trade_bid_forms" ADD CONSTRAINT "trade_bid_forms_tradeId_fkey" FOREIGN KEY ("tradeId") REFERENCES "trades"("id") ON DELETE CASCADE ON UPDATE CASCADE;
