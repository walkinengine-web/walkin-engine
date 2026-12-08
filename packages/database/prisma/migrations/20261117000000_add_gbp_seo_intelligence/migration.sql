-- AlterTable
ALTER TABLE "competitors" ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION,
ADD COLUMN     "source" VARCHAR(30),
ADD COLUMN     "sourceDetail" TEXT;

-- AlterTable
ALTER TABLE "keywords" ADD COLUMN     "lastSyncError" TEXT,
ADD COLUMN     "lastSyncStatus" VARCHAR(20),
ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION,
ADD COLUMN     "volumeSource" VARCHAR(50);

-- AlterTable
ALTER TABLE "ranking_snapshots" ADD COLUMN     "checkDepth" INTEGER,
ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION,
ADD COLUMN     "notFound" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "provider" VARCHAR(50),
ADD COLUMN     "status" VARCHAR(20) NOT NULL DEFAULT 'OBSERVED',
ALTER COLUMN "position" DROP NOT NULL;

-- AlterTable
ALTER TABLE "reviews" ADD COLUMN     "aiReplyApproved" BOOLEAN,
ADD COLUMN     "aiReplyDraft" TEXT,
ADD COLUMN     "aiReplyPublishedAt" TIMESTAMP(3),
ADD COLUMN     "sentimentSource" VARCHAR(20);

-- CreateTable
CREATE TABLE "profile_audits" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "locationId" TEXT,
    "completionScore" DOUBLE PRECISION,
    "totalApplicableFields" INTEGER,
    "completedFields" INTEGER,
    "unavailableFields" INTEGER,
    "missingFields" JSONB NOT NULL DEFAULT '[]',
    "fieldDetails" JSONB NOT NULL DEFAULT '[]',
    "status" VARCHAR(20) NOT NULL DEFAULT 'COMPLETED',
    "source" VARCHAR(30) NOT NULL DEFAULT 'GBP_BIZINFO',
    "dataAsOf" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "profile_audits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "website_audits" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "url" VARCHAR(500),
    "overallScore" DOUBLE PRECISION,
    "technicalScore" DOUBLE PRECISION,
    "onpageScore" DOUBLE PRECISION,
    "localSeoScore" DOUBLE PRECISION,
    "schemaScore" DOUBLE PRECISION,
    "checks" JSONB NOT NULL DEFAULT '[]',
    "status" VARCHAR(20) NOT NULL DEFAULT 'COMPLETED',
    "provider" VARCHAR(50),
    "dataAsOf" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "website_audits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "health_scores" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "locationId" TEXT,
    "overallScore" DOUBLE PRECISION,
    "breakdown" JSONB NOT NULL DEFAULT '{}',
    "weights" JSONB NOT NULL DEFAULT '{}',
    "status" VARCHAR(20) NOT NULL DEFAULT 'COMPUTED',
    "dataAsOf" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "health_scores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "geo_grid_points" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "syncJobId" TEXT,
    "keywordId" TEXT,
    "keywordTerm" VARCHAR(200) NOT NULL,
    "gridId" VARCHAR(50) NOT NULL,
    "row" INTEGER NOT NULL,
    "col" INTEGER NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "position" INTEGER,
    "notFound" BOOLEAN NOT NULL DEFAULT false,
    "status" VARCHAR(20) NOT NULL DEFAULT 'OBSERVED',
    "provider" VARCHAR(50),
    "checkDepth" INTEGER,
    "searchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "geo_grid_points_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recommendations" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "locationId" TEXT,
    "title" VARCHAR(200) NOT NULL,
    "problem" TEXT,
    "evidence" JSONB NOT NULL DEFAULT '{}',
    "source" VARCHAR(30),
    "recommendedAction" TEXT,
    "benefit" TEXT,
    "priority" VARCHAR(10) NOT NULL DEFAULT 'MEDIUM',
    "confidence" DOUBLE PRECISION,
    "correlationNote" TEXT,
    "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "executedAt" TIMESTAMP(3),
    "executionResult" JSONB,
    "aiGenerated" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recommendations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_jobs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "businessId" TEXT,
    "provider" VARCHAR(50) NOT NULL,
    "jobType" VARCHAR(50) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    "scheduledAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "attempt" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "nextRetryAt" TIMESTAMP(3),
    "backoffSeconds" INTEGER,
    "itemsProcessed" INTEGER,
    "itemsFailed" INTEGER,
    "lastError" TEXT,
    "idempotencyKey" VARCHAR(100),
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sync_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "profile_audits_tenantId_businessId_createdAt_idx" ON "profile_audits"("tenantId", "businessId", "createdAt");

-- CreateIndex
CREATE INDEX "website_audits_tenantId_businessId_createdAt_idx" ON "website_audits"("tenantId", "businessId", "createdAt");

-- CreateIndex
CREATE INDEX "health_scores_tenantId_businessId_createdAt_idx" ON "health_scores"("tenantId", "businessId", "createdAt");

-- CreateIndex
CREATE INDEX "geo_grid_points_tenantId_businessId_keywordTerm_gridId_sear_idx" ON "geo_grid_points"("tenantId", "businessId", "keywordTerm", "gridId", "searchedAt");

-- CreateIndex
CREATE INDEX "geo_grid_points_provider_searchedAt_idx" ON "geo_grid_points"("provider", "searchedAt");

-- CreateIndex
CREATE INDEX "geo_grid_points_tenantId_idx" ON "geo_grid_points"("tenantId");

-- CreateIndex
CREATE INDEX "recommendations_tenantId_businessId_status_idx" ON "recommendations"("tenantId", "businessId", "status");

-- CreateIndex
CREATE INDEX "recommendations_tenantId_businessId_priority_idx" ON "recommendations"("tenantId", "businessId", "priority");

-- CreateIndex
CREATE INDEX "recommendations_tenantId_idx" ON "recommendations"("tenantId");

-- CreateIndex
CREATE INDEX "sync_jobs_tenantId_status_scheduledAt_idx" ON "sync_jobs"("tenantId", "status", "scheduledAt");

-- CreateIndex
CREATE INDEX "sync_jobs_provider_status_idx" ON "sync_jobs"("provider", "status");

-- CreateIndex
CREATE UNIQUE INDEX "sync_jobs_idempotencyKey_key" ON "sync_jobs"("idempotencyKey");

-- CreateIndex
CREATE INDEX "ranking_snapshots_provider_checkedAt_idx" ON "ranking_snapshots"("provider", "checkedAt");

-- AddForeignKey
ALTER TABLE "ranking_snapshots" ADD CONSTRAINT "ranking_snapshots_keywordId_fkey" FOREIGN KEY ("keywordId") REFERENCES "keywords"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_audits" ADD CONSTRAINT "profile_audits_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "website_audits" ADD CONSTRAINT "website_audits_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "health_scores" ADD CONSTRAINT "health_scores_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "geo_grid_points" ADD CONSTRAINT "geo_grid_points_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "geo_grid_points" ADD CONSTRAINT "geo_grid_points_keywordId_fkey" FOREIGN KEY ("keywordId") REFERENCES "keywords"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "geo_grid_points" ADD CONSTRAINT "geo_grid_points_syncJobId_fkey" FOREIGN KEY ("syncJobId") REFERENCES "sync_jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recommendations" ADD CONSTRAINT "recommendations_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_jobs" ADD CONSTRAINT "sync_jobs_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

