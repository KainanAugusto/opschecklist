-- CreateTable
CREATE TABLE "public_generations" (
    "deviceId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "public_generations_pkey" PRIMARY KEY ("deviceId","day")
);
