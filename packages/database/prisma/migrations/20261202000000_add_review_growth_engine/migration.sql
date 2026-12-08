-- GBP Review Growth Engine: QR campaigns + scan/click events + weekly
-- review insights + AI-request metering.
-- Honesty invariants (see schema comments):
--   * `code` is a random public short code (cuids never appear in URLs).
--   * `destinationStatus` labels how the Google destination was obtained
--     (RESOLVED placeId write-review URL / FALLBACK maps search / CUSTOM
--     owner-supplied Google-host URL / GATED) — never a fabricated placeId.
--   * events are anonymous (ipHash only), and a Google redirect is never
--     counted as a published review.
CREATE TABLE "review_campaigns" (
  "id"                TEXT NOT NULL,
  "tenantId"          TEXT NOT NULL,
  "businessId"        TEXT NOT NULL,
  "locationId"        TEXT,
  "name"              VARCHAR(200) NOT NULL,
  "code"              VARCHAR(16) NOT NULL,
  "status"            VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  "qrFormat"          VARCHAR(10) NOT NULL DEFAULT 'DYNAMIC',
  "destinationMode"   VARCHAR(20) NOT NULL DEFAULT 'AUTO',
  "placeId"           VARCHAR(255),
  "reviewUrl"         VARCHAR(500),
  "customUrl"         VARCHAR(500),
  "destinationStatus" VARCHAR(20),
  "destinationNote"   VARCHAR(300),
  "branding"          JSONB NOT NULL DEFAULT '{}',
  "createdAt"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"         TIMESTAMP(3) NOT NULL,

  CONSTRAINT "review_campaigns_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "review_qr_events" (
  "id"         TEXT NOT NULL,
  "tenantId"   TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "campaignId" TEXT NOT NULL,
  "type"       VARCHAR(20) NOT NULL,
  "deviceType" VARCHAR(20),
  "source"     VARCHAR(50),
  "ipHash"     VARCHAR(64),
  "metadata"   JSONB NOT NULL DEFAULT '{}',
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "review_qr_events_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "review_insights" (
  "id"                    TEXT NOT NULL,
  "tenantId"              TEXT NOT NULL,
  "businessId"            TEXT NOT NULL,
  "periodWeek"            VARCHAR(10) NOT NULL,
  "metrics"               JSONB NOT NULL DEFAULT '{}',
  "sentimentDistribution" JSONB NOT NULL DEFAULT '{}',
  "topics"                JSONB NOT NULL DEFAULT '[]',
  "summary"               TEXT,
  "aiGenerated"           BOOLEAN NOT NULL DEFAULT false,
  "generatedAt"           TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "review_insights_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "review_ai_requests" (
  "id"           TEXT NOT NULL,
  "tenantId"     TEXT NOT NULL,
  "businessId"   TEXT,
  "campaignId"   TEXT,
  "purpose"      VARCHAR(20) NOT NULL,
  "model"        VARCHAR(50),
  "inputTokens"  INTEGER,
  "outputTokens" INTEGER,
  "cost"         DOUBLE PRECISION,
  "status"       VARCHAR(20) NOT NULL DEFAULT 'OK',
  "metadata"     JSONB NOT NULL DEFAULT '{}',
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "review_ai_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "review_campaigns_tenantId_businessId_status_idx" ON "review_campaigns"("tenantId", "businessId", "status");
CREATE INDEX "review_campaigns_tenantId_locationId_idx" ON "review_campaigns"("tenantId", "locationId");
CREATE UNIQUE INDEX "review_campaigns_code_key" ON "review_campaigns"("code");
CREATE INDEX "review_qr_events_campaignId_type_createdAt_idx" ON "review_qr_events"("campaignId", "type", "createdAt");
CREATE INDEX "review_qr_events_tenantId_businessId_type_createdAt_idx" ON "review_qr_events"("tenantId", "businessId", "type", "createdAt");
CREATE UNIQUE INDEX "review_insights_businessId_periodWeek_key" ON "review_insights"("businessId", "periodWeek");
CREATE INDEX "review_insights_tenantId_businessId_periodWeek_idx" ON "review_insights"("tenantId", "businessId", "periodWeek");
CREATE INDEX "review_ai_requests_tenantId_purpose_createdAt_idx" ON "review_ai_requests"("tenantId", "purpose", "createdAt");
CREATE INDEX "review_ai_requests_campaignId_idx" ON "review_ai_requests"("campaignId");

ALTER TABLE "review_campaigns" ADD CONSTRAINT "review_campaigns_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "review_campaigns" ADD CONSTRAINT "review_campaigns_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "review_qr_events" ADD CONSTRAINT "review_qr_events_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "review_qr_events" ADD CONSTRAINT "review_qr_events_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "review_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "review_insights" ADD CONSTRAINT "review_insights_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "review_ai_requests" ADD CONSTRAINT "review_ai_requests_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "review_ai_requests" ADD CONSTRAINT "review_ai_requests_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "review_campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE;
