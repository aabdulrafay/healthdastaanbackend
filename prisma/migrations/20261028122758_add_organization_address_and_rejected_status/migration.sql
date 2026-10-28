-- AlterEnum
ALTER TYPE "OrganizationStatus" ADD VALUE 'rejected';

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "address" TEXT;
