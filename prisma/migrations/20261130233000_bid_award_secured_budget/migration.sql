-- Bids are per trade; awarded bids lock in a secured price on the budget line.
ALTER TABLE "bids" ADD COLUMN "tradeId" TEXT;
ALTER TABLE "bids" ADD CONSTRAINT "bids_tradeId_fkey" FOREIGN KEY ("tradeId") REFERENCES "trades"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "budget_items" ADD COLUMN "tradeId" TEXT;
ALTER TABLE "budget_items" ADD COLUMN "securedAmount" DOUBLE PRECISION;
ALTER TABLE "budget_items" ADD COLUMN "securedBidId" TEXT;
ALTER TABLE "budget_items" ADD COLUMN "lockedAt" TIMESTAMP(3);
ALTER TABLE "budget_items" ADD CONSTRAINT "budget_items_tradeId_fkey" FOREIGN KEY ("tradeId") REFERENCES "trades"("id") ON DELETE SET NULL ON UPDATE CASCADE;
