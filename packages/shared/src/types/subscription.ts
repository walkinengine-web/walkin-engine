export interface Subscription {
  id: string;
  tenantId: string;
  planId: string;
  planName: string;
  status: string;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  cancelAtPeriodEnd: boolean;
  canceledAt: Date | null;
  trialStart: Date | null;
  trialEnd: Date | null;
  stripeSubscriptionId: string | null;
  razorpaySubscriptionId: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface UsageRecord {
  id: string;
  tenantId: string;
  businessId: string | null;
  recordType: string;
  resourceType: string;
  resourceId: string | null;
  amount: number;
  unit: string;
  cost: number;
  metadata: Record<string, unknown>;
  recordedAt: Date;
  createdAt: Date;
}
