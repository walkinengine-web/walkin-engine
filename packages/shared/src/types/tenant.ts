export interface TenantLimits {
  maxBusinesses: number;
  maxLocationsPerBusiness: number;
  maxAgents: number;
  maxTasksPerDay: number;
  maxApiCallsPerDay: number;
  maxStorageGB: number;
  maxTeamMembers: number;
  features: string[];
}

export type TenantPlanT = 'FREE_TRIAL' | 'STARTER' | 'GROWTH' | 'SCALE' | 'ENTERPRISE';
export type TenantStatusT = 'ACTIVE' | 'SUSPENDED' | 'CANCELLED' | 'TRIAL';

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  plan: string;
  status: string;
  limits: TenantLimits;
  onboardedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
