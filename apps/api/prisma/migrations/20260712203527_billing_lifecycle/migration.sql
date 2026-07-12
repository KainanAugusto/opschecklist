-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('active', 'read_only', 'archived');

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "accountStatus" "AccountStatus" NOT NULL DEFAULT 'active';

-- AlterTable
ALTER TABLE "subscriptions" ADD COLUMN     "pastDueSince" TIMESTAMPTZ(6),
ADD COLUMN     "readOnlySince" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "processed_webhooks" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "processedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "processed_webhooks_pkey" PRIMARY KEY ("id")
);
