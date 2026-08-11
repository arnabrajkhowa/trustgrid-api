-- CreateIndex
CREATE INDEX "Company_ownerUserId_idx" ON "Company"("ownerUserId");

-- CreateIndex
CREATE INDEX "CompanyLink_companyId_idx" ON "CompanyLink"("companyId");

-- CreateIndex
CREATE INDEX "Director_companyId_idx" ON "Director"("companyId");

-- CreateIndex
CREATE INDEX "Document_companyId_idx" ON "Document"("companyId");

-- CreateIndex
CREATE INDEX "Document_companyId_type_idx" ON "Document"("companyId", "type");

-- CreateIndex
CREATE INDEX "PortfolioLink_companyId_idx" ON "PortfolioLink"("companyId");

-- CreateIndex
CREATE INDEX "TrustScoreEvent_companyId_idx" ON "TrustScoreEvent"("companyId");
