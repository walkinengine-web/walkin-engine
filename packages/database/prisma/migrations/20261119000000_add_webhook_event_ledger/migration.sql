-- P0.4 — verified-payment-event ledger (webhook idempotency + replay protection).
CREATE TABLE "webhook_events" (
    "id" VARCHAR(191) NOT NULL,
    "gateway" VARCHAR(20) NOT NULL,
    "eventKey" VARCHAR(200) NOT NULL,
    "eventType" VARCHAR(100) NOT NULL,
    "tenantId" VARCHAR(191),
    "paymentId" VARCHAR(191),
    "orderId" VARCHAR(191),
    "status" VARCHAR(20) NOT NULL DEFAULT 'PROCESSED',
    "rawHash" VARCHAR(80),
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webhook_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "webhook_events_gateway_event_key_key" ON "webhook_events"("gateway", "eventKey");
CREATE INDEX "webhook_events_tenant_id_type_idx" ON "webhook_events"("tenantId", "eventType");
CREATE INDEX "webhook_events_payment_id_idx" ON "webhook_events"("paymentId");
