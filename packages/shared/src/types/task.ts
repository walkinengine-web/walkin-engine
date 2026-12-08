export interface TaskResult {
  success: boolean;
  data: unknown;
  message?: string;
  error?: {
    code: string;
    message: string;
    stack?: string;
  };
}

export interface Task {
  id: string;
  tenantId: string;
  businessId: string | null;
  agentId: string;
  departmentId: string | null;
  type: string;
  title: string;
  description: string;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  status: string;
  priority: string;
  parentTaskId: string | null;
  executionBudget: number;
  timeoutMs: number;
  maxRetries: number;
  retryCount: number;
  error: string | null;
  result: TaskResult | null;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
