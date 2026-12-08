-- §1.4 Forward plan object: the 90-day game.
-- One Plan per business (the current game), each with 3 phases
-- (Foundation / Growth / Domination). Each phase carries its own targets,
-- deadline and expected impact. The daily cycle executes the day's slice;
-- items that need owner approval are linked to existing Recommendations.
--
-- Plan is deliberately its own table rather than JSON on Business: the
-- dashboard queries "today's move", the cycle queries "this phase's items",
-- and rollups query impact — all cheap with indexes, awkward in JSON.

CREATE TABLE "plans" (
  "id"           TEXT NOT NULL,
  "tenantId"     TEXT NOT NULL,
  "businessId"   TEXT NOT NULL,
  "businessType" VARCHAR(20) NOT NULL,
  "horizonDays"  INTEGER NOT NULL DEFAULT 90,
  "startedAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endsAt"       TIMESTAMP(3) NOT NULL,
  "status"       VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  "northStar"    VARCHAR(200),
  "summary"      TEXT,
  "version"      INTEGER NOT NULL DEFAULT 1,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"    TIMESTAMP(3) NOT NULL,
  CONSTRAINT "plans_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "plan_phases" (
  "id"          TEXT NOT NULL,
  "planId"      TEXT NOT NULL,
  "tenantId"    TEXT NOT NULL,
  "businessId"  TEXT NOT NULL,
  "index"       INTEGER NOT NULL,
  "name"        VARCHAR(40) NOT NULL,
  "goal"        TEXT,
  "startDay"    INTEGER NOT NULL,
  "endDay"      INTEGER NOT NULL,
  "startsAt"    TIMESTAMP(3) NOT NULL,
  "endsAt"      TIMESTAMP(3) NOT NULL,
  "kpi"         VARCHAR(200),
  "target"      VARCHAR(200),
  "status"      VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"   TIMESTAMP(3) NOT NULL,
  CONSTRAINT "plan_phases_pkey" PRIMARY KEY ("id")
);

-- One item = one concrete move with its own deadline + impact. Not every item
-- is a Recommendation: some are cycle-executed observables ("publish 12 posts
-- this phase"). Items that DO mutate the profile link to a Recommendation so
-- the approval flow stays the single gate for high-risk actions.
CREATE TABLE "plan_items" (
  "id"                TEXT NOT NULL,
  "planId"            TEXT NOT NULL,
  "phaseId"           TEXT NOT NULL,
  "tenantId"          TEXT NOT NULL,
  "businessId"        TEXT NOT NULL,
  "recommendationId"  TEXT,
  "sequence"          INTEGER NOT NULL,
  "day"               INTEGER NOT NULL,
  "dueAt"             TIMESTAMP(3) NOT NULL,
  "lever"             VARCHAR(40) NOT NULL,
  "title"             VARCHAR(200) NOT NULL,
  "detail"            TEXT,
  "target"            VARCHAR(200),
  "impact"            VARCHAR(20) NOT NULL DEFAULT 'MEDIUM',
  "autonomy"          VARCHAR(10) NOT NULL DEFAULT 'AUTO',
  "status"            VARCHAR(20) NOT NULL DEFAULT 'PLANNED',
  "completedAt"       TIMESTAMP(3),
  "createdAt"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"         TIMESTAMP(3) NOT NULL,
  CONSTRAINT "plan_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "plans_businessId_status_key" ON "plans"("businessId", "status");
CREATE INDEX "plans_tenantId_businessId_status_idx" ON "plans"("tenantId", "businessId", "status");
CREATE INDEX "plans_tenantId_idx" ON "plans"("tenantId");

CREATE UNIQUE INDEX "plan_phases_planId_index_key" ON "plan_phases"("planId", "index");
CREATE INDEX "plan_phases_tenantId_businessId_idx" ON "plan_phases"("tenantId", "businessId");

CREATE INDEX "plan_items_planId_day_idx" ON "plan_items"("planId", "day");
CREATE INDEX "plan_items_phaseId_sequence_idx" ON "plan_items"("phaseId", "sequence");
CREATE INDEX "plan_items_tenantId_businessId_status_idx" ON "plan_items"("tenantId", "businessId", "status");
CREATE INDEX "plan_items_dueAt_status_idx" ON "plan_items"("dueAt", "status");
CREATE INDEX "plan_items_recommendationId_idx" ON "plan_items"("recommendationId");

ALTER TABLE "plans" ADD CONSTRAINT "plans_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "plans" ADD CONSTRAINT "plans_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "plan_phases" ADD CONSTRAINT "plan_phases_planId_fkey" FOREIGN KEY ("planId") REFERENCES "plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "plan_items" ADD CONSTRAINT "plan_items_planId_fkey" FOREIGN KEY ("planId") REFERENCES "plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "plan_items" ADD CONSTRAINT "plan_items_phaseId_fkey" FOREIGN KEY ("phaseId") REFERENCES "plan_phases"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "plan_items" ADD CONSTRAINT "plan_items_recommendationId_fkey" FOREIGN KEY ("recommendationId") REFERENCES "recommendations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
