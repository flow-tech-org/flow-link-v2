-- AlterTable
ALTER TABLE "Project" ADD COLUMN "managementNumber" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Project_companyId_managementNumber_key" ON "Project"("companyId", "managementNumber");
