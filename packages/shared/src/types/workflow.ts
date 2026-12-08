export interface WorkflowStep {
  id: string;
  name: string;
  type: string;
  agentId: string;
  input: Record<string, unknown>;
  outputMapping: Record<string, string>;
  condition?: {
    field: string;
    operator: string;
    value: unknown;
  };
  onError: 'CONTINUE' | 'STOP' | 'RETRY';
  retryCount?: number;
}

export interface WorkflowTrigger {
  type: string;
  cron?: string;
  eventType?: string;
  webhookPath?: string;
}

export interface WorkflowDefinition {
  id: string;
  tenantId: string;
  businessId: string | null;
  name: string;
  description: string;
  type: string;
  trigger: WorkflowTrigger;
  steps: WorkflowStep[];
  schedule: string | null;
  isActive: boolean;
  isSystem: boolean;
  lastRunAt: Date | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}
