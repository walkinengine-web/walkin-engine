export interface BusinessHours {
  monday?: { open: string; close: string; closed?: boolean };
  tuesday?: { open: string; close: string; closed?: boolean };
  wednesday?: { open: string; close: string; closed?: boolean };
  thursday?: { open: string; close: string; closed?: boolean };
  friday?: { open: string; close: string; closed?: boolean };
  saturday?: { open: string; close: string; closed?: boolean };
  sunday?: { open: string; close: string; closed?: boolean };
}

export interface BusinessServices {
  name: string;
  description?: string;
  price?: { amount: number; currency: string };
}

export interface BusinessAttributes {
  [key: string]: unknown;
}

export interface BusinessMemory {
  category: string;
  key: string;
  value: unknown;
  confidence: number;
  source: string;
  expiresAt?: Date;
}

export interface Business {
  id: string;
  tenantId: string;
  name: string;
  slug: string;
  description: string | null;
  industry: string;
  category: string;
  phone: string | null;
  email: string | null;
  website: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  postalCode: string | null;
  latitude: number | null;
  longitude: number | null;
  timezone: string;
  currency: string;
  logoUrl: string | null;
  coverImageUrl: string | null;
  businessHours: BusinessHours | null;
  services: BusinessServices[];
  attributes: BusinessAttributes;
  gbpAccountName: string | null;
  gbpLocationId: string | null;
  gbpConnectedAt: Date | null;
  gbpSyncEnabled: boolean;
  gbpLastSyncAt: Date | null;
  status: string;
  metadata: Record<string, unknown>;
  businessMemory: BusinessMemory[];
  createdAt: Date;
  updatedAt: Date;
}
