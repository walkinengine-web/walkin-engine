-- §5.4 / §2 item 4 — NAP citation tracking per targeted directory.
-- PLANNED rows are baselines only; LISTED/MISMATCH/NOT_LISTED require a real
-- observation (observedNap + observedSource + observedAt).
CREATE TABLE "citations" (
  "id"             TEXT NOT NULL,
  "tenantId"       TEXT NOT NULL,
  "businessId"     TEXT NOT NULL,
  "directoryId"    VARCHAR(50) NOT NULL,
  "directoryName"  VARCHAR(100) NOT NULL,
  "region"         VARCHAR(10) NOT NULL DEFAULT 'IN',
  "tier"           INTEGER NOT NULL DEFAULT 1,
  "status"         VARCHAR(20) NOT NULL DEFAULT 'PLANNED',
  "expectedNap"    JSONB NOT NULL DEFAULT '{}',
  "observedNap"    JSONB,
  "observedSource" VARCHAR(50),
  "observedAt"     TIMESTAMP(3),
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"      TIMESTAMP(3) NOT NULL,

  CONSTRAINT "citations_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "citations_tenantId_businessId_status_idx" ON "citations"("tenantId", "businessId", "status");
CREATE UNIQUE INDEX "citations_tenantId_businessId_directoryId_key" ON "citations"("tenantId", "businessId", "directoryId");

ALTER TABLE "citations" ADD CONSTRAINT "citations_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
