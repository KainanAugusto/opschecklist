-- AlterTable
ALTER TABLE "executions" ADD COLUMN     "occurrenceLabel" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "exec_sched_occ" ON "executions"("scheduleId", "scheduledDate", "windowOpensAt");
