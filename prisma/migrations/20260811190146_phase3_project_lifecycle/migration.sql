-- CreateEnum
CREATE TYPE "ProjectOrigin" AS ENUM ('TARGETED', 'OPEN_POST');

-- CreateEnum
CREATE TYPE "ProjectStage" AS ENUM ('REQUESTED', 'DECLINED', 'NEGOTIATING', 'CONTRACT');

-- CreateTable
CREATE TABLE "Project" (
    "id" TEXT NOT NULL,
    "buyerCompanyId" TEXT NOT NULL,
    "vendorCompanyId" TEXT,
    "origin" "ProjectOrigin" NOT NULL,
    "stage" "ProjectStage" NOT NULL DEFAULT 'REQUESTED',
    "category" TEXT NOT NULL,
    "quantity" TEXT NOT NULL,
    "budgetRange" TEXT NOT NULL,
    "timeline" TEXT NOT NULL,
    "notes" TEXT,
    "declineReason" TEXT,
    "agreedAmount" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectMessage" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "senderCompanyId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "isOffer" BOOLEAN NOT NULL DEFAULT false,
    "amount" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedVendor" (
    "id" TEXT NOT NULL,
    "buyerCompanyId" TEXT NOT NULL,
    "vendorCompanyId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedVendor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Project_buyerCompanyId_idx" ON "Project"("buyerCompanyId");

-- CreateIndex
CREATE INDEX "Project_vendorCompanyId_idx" ON "Project"("vendorCompanyId");

-- CreateIndex
CREATE INDEX "ProjectMessage_projectId_idx" ON "ProjectMessage"("projectId");

-- CreateIndex
CREATE INDEX "SavedVendor_buyerCompanyId_idx" ON "SavedVendor"("buyerCompanyId");

-- CreateIndex
CREATE UNIQUE INDEX "SavedVendor_buyerCompanyId_vendorCompanyId_key" ON "SavedVendor"("buyerCompanyId", "vendorCompanyId");

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_buyerCompanyId_fkey" FOREIGN KEY ("buyerCompanyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_vendorCompanyId_fkey" FOREIGN KEY ("vendorCompanyId") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectMessage" ADD CONSTRAINT "ProjectMessage_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedVendor" ADD CONSTRAINT "SavedVendor_buyerCompanyId_fkey" FOREIGN KEY ("buyerCompanyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
