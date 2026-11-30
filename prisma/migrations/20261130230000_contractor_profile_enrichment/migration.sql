-- Auto-built subcontractor company profile (website + CSLB license lookup).
ALTER TABLE "contractors" ADD COLUMN "description" TEXT;
ALTER TABLE "contractors" ADD COLUMN "licenseStatus" TEXT;
ALTER TABLE "contractors" ADD COLUMN "licenseClassifications" TEXT;
ALTER TABLE "contractors" ADD COLUMN "licenseVerifiedAt" TIMESTAMP(3);
ALTER TABLE "contractors" ADD COLUMN "enrichedAt" TIMESTAMP(3);
ALTER TABLE "contractors" ADD COLUMN "profileData" JSONB;
