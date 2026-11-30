-- Warranties pulled automatically from spec sheets: dates start empty until
-- the product is installed; track manufacturer registration.
ALTER TABLE "warranties" ALTER COLUMN "startDate" DROP NOT NULL;
ALTER TABLE "warranties" ALTER COLUMN "endDate" DROP NOT NULL;
ALTER TABLE "warranties" ADD COLUMN "modelNumber" TEXT;
ALTER TABLE "warranties" ADD COLUMN "registrationUrl" TEXT;
ALTER TABLE "warranties" ADD COLUMN "registrationRequired" BOOLEAN;
ALTER TABLE "warranties" ADD COLUMN "registrationDeadline" TEXT;
ALTER TABLE "warranties" ADD COLUMN "registrationStatus" TEXT NOT NULL DEFAULT 'not_registered';
ALTER TABLE "warranties" ADD COLUMN "registeredAt" TIMESTAMP(3);
ALTER TABLE "warranties" ADD COLUMN "warrantyDocUrl" TEXT;
ALTER TABLE "warranties" ADD COLUMN "sourceDocumentId" TEXT;
ALTER TABLE "warranties" ADD COLUMN "intakeData" JSONB;
ALTER TABLE "documents" ADD COLUMN "warrantyCheckedAt" TIMESTAMP(3);
