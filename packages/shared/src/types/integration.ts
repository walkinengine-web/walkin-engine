export interface Integration {
  id: string;
  tenantId: string;
  businessId: string | null;
  provider: string;
  name: string;
  status: string;
  credentials: Record<string, unknown>;
  config: Record<string, unknown>;
  lastSyncAt: Date | null;
  lastError: string | null;
  connectedAt: Date | null;
  disconnectedAt: Date | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface OAuthCredential {
  id: string;
  tenantId: string;
  businessId: string | null;
  provider: string;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date | null;
  scope: string;
  tokenType: string;
  createdAt: Date;
  updatedAt: Date;
}
