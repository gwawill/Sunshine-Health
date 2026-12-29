-- T27: proof that a doctor is a real licensed provider.
-- All new columns are optional, so doctors from before T27 still load.

-- AlterTable
ALTER TABLE "Doctor" ADD COLUMN     "licenseExpiresAt" DATE,
ADD COLUMN     "licenseNumber" TEXT,
ADD COLUMN     "licenseState" TEXT,
ADD COLUMN     "licenseType" TEXT,
ADD COLUMN     "licenseWarnedFor" DATE,
ADD COLUMN     "npi" TEXT,
ADD COLUMN     "npiCheck" TEXT,
ADD COLUMN     "npiCheckNote" TEXT,
ADD COLUMN     "npiCheckedAt" TIMESTAMPTZ;

-- CreateIndex
CREATE UNIQUE INDEX "Doctor_npi_key" ON "Doctor"("npi");

-- An NPI is always exactly 10 digits.
ALTER TABLE "Doctor" ADD CONSTRAINT "Doctor_npi_10_digits"
  CHECK ("npi" IS NULL OR "npi" ~ '^[0-9]{10}$');

-- Only the known license types.
ALTER TABLE "Doctor" ADD CONSTRAINT "Doctor_license_type_known"
  CHECK ("licenseType" IS NULL OR "licenseType" IN ('psychiatrist', 'psychologist', 'lcsw', 'lpc', 'lmft', 'pmhnp'));

-- A state is two capital letters.
ALTER TABLE "Doctor" ADD CONSTRAINT "Doctor_license_state_two_letters"
  CHECK ("licenseState" IS NULL OR "licenseState" ~ '^[A-Z]{2}$');

-- Only the known check results.
ALTER TABLE "Doctor" ADD CONSTRAINT "Doctor_npi_check_known"
  CHECK ("npiCheck" IS NULL OR "npiCheck" IN ('match', 'mismatch', 'not-found', 'error'));
