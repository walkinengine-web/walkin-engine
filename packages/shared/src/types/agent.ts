export interface AgentCapability {
  name: string;
  description: string;
  available: boolean;
}

export interface Agent {
  id: string;
  tenantId: string;
  businessId: string | null;
  departmentId: string | null;
  name: string;
  code: string;
  description: string;
  systemPrompt: string;
  role: string;
  responsibilities: string[];
  skills: string[];
  tools: string[];
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  permissionLevel: string;
  status: string;
  isActive: boolean;
  config: Record<string, unknown>;
  metadata: Record<string, unknown>;
  lastExecutedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface Department {
  id: string;
  tenantId: string;
  name: string;
  code: string;
  description: string;
  coordinatorAgentId: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AgentSkill {
  id: string;
  agentId: string;
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  isActive: boolean;
  createdAt: Date;
}

export interface AgentTool {
  id: string;
  agentId: string;
  name: string;
  description: string;
  provider: string;
  config: Record<string, unknown>;
  permissions: string[];
  isActive: boolean;
  createdAt: Date;
}
