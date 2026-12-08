-- §1 Strategy brain: deterministic business-type classification + playbook fields.
-- All columns nullable: pre-existing businesses keep working and get classified
-- lazily on their next onboarding re-run or autopilot cycle.
ALTER TABLE "businesses" ADD COLUMN "businessType" VARCHAR(20);
ALTER TABLE "businesses" ADD COLUMN "serviceArea" VARCHAR(200);
ALTER TABLE "businesses" ADD COLUMN "primaryGoal" VARCHAR(30);
ALTER TABLE "businesses" ADD COLUMN "brandVoice" JSONB;
ALTER TABLE "businesses" ADD COLUMN "strategy" JSONB;
