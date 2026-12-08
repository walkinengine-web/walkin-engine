export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ToolResult {
  callId: string;
  name: string;
  success: boolean;
  output: unknown;
  error?: string;
}

export interface AgentExecutionContext {
  agentId: string;
  agentCode: string;
  taskId: string;
  input: Record<string, unknown>;
  tenantId: string;
  businessId?: string;
  conversationHistory: Message[];
  availableTools: ToolDefinition[];
  availableIntegrations: Record<string, unknown>[];
  /** P1.6 — execution-time skill instructions, injected into the system prompt. */
  skillBlock?: string;
  /** P1.7 — tenant-scoped business-memory block, injected into the system prompt. */
  memoryBlock?: string;
}

export interface Message {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content?: string;
  toolCalls?: ToolCall[];
  toolCallId?: string;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, ToolParameter>;
    required?: string[];
  };
}

export interface ToolParameter {
  type: string;
  description: string;
  enum?: string[];
  items?: { type: string; enum?: string[] };
}

export interface ExecutionResult {
  success: boolean;
  output: unknown;
  toolResults: ToolResult[];
  tokensUsed: number;
  inputTokens?: number;
  outputTokens?: number;
  durationMs: number;
  error?: string;
}
