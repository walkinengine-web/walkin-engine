import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import {
  AgentExecutionContext,
  Message,
  ToolCall,
  ToolDefinition,
  ToolResult,
  ExecutionResult,
} from '@walkin/shared';

@Injectable()
export class LLMProviderService {
  private readonly logger = new Logger(LLMProviderService.name);
  private readonly deepseekClient: OpenAI;
  private readonly openaiClient: OpenAI;

  constructor(private readonly configService: ConfigService) {
    const deepseekKey = this.configService.get('DEEPSEEK_API_KEY', '');
    this.deepseekClient = new OpenAI({
      apiKey: deepseekKey,
      baseURL: 'https://api.deepseek.com/v1',
    });

    const openaiKey = this.configService.get('OPENAI_API_KEY', '');
    this.openaiClient = new OpenAI({ apiKey: openaiKey });
  }

  async executeAgentRun(
    context: AgentExecutionContext,
    toolExecutor: {
      execute: (
        name: string,
        args: Record<string, unknown>,
        context: { tenantId: string; businessId?: string; taskId?: string; agentId?: string; integrations: Array<{ provider: string; credentials: Record<string, unknown>; config: Record<string, unknown> }> },
      ) => Promise<ToolResult>;
    },
    integrationLookup: () => Promise<Array<{ provider: string; credentials: Record<string, unknown>; config: Record<string, unknown> }>>,
  ): Promise<ExecutionResult> {
    const startTime = Date.now();
    const systemPrompt = this.buildSystemPrompt(context);
    const messages: Message[] = [
      { role: 'system', content: systemPrompt },
      ...context.conversationHistory,
      { role: 'user', content: this.formatInput(context.input) },
    ];

    const tools = this.formatToolsForLLM(context.availableTools);
    const toolResults: ToolResult[] = [];
    let totalTokens = 0;
    let inputTokens = 0;
    let outputTokens = 0;
    let finalOutput: unknown = null;
    let hasError = false;
    let errorMessage: string | undefined;

    const maxIterations = 10;
    for (let iteration = 0; iteration < maxIterations; iteration++) {
      try {
        const client = this.selectClient();
        const completion = await client.chat.completions.create({
          model: this.selectModel(context.agentCode),
          messages: messages as any[],
          tools: tools.length > 0 ? (tools as any) : undefined,
          tool_choice: tools.length > 0 ? 'auto' : undefined,
          max_tokens: 4096,
          temperature: 0.3,
        });

        totalTokens += completion.usage?.total_tokens || 0;
        inputTokens += completion.usage?.prompt_tokens || 0;
        outputTokens += completion.usage?.completion_tokens || 0;
        const assistantMessage = completion.choices[0]?.message;

        if (assistantMessage?.content) {
          finalOutput = assistantMessage.content;
        }

        const toolCalls = assistantMessage?.tool_calls;
        if (!toolCalls || toolCalls.length === 0) {
          break;
        }

        messages.push(assistantMessage as Message);

        const integrations = await integrationLookup();
        for (const tc of (toolCalls as any[])) {
          const toolName = tc.function?.name || tc.name;
          const toolArgs = JSON.parse(tc.function?.arguments || tc.arguments || '{}');

          this.logger.log(`Agent ${context.agentCode} calling tool: ${toolName}`);

          const result = await toolExecutor.execute(toolName, toolArgs, {
            tenantId: context.tenantId,
            businessId: context.businessId,
            taskId: context.taskId,
            agentId: context.agentId,
            integrations,
          });

          toolResults.push(result);

          // The OpenAI/DeepSeek wire format expects snake_case `tool_call_id`
          // on tool messages (the Message type is camelCase; cast through raw).
          messages.push({
            role: 'tool',
            content: JSON.stringify(result.output),
            tool_call_id: tc.id,
          } as unknown as Message);
        }
      } catch (error: any) {
        this.logger.error(`LLM execution error (iteration ${iteration}): ${error.message}`);
        hasError = true;
        errorMessage = error.message;
        break;
      }
    }

    return {
      success: !hasError,
      output: finalOutput,
      toolResults,
      tokensUsed: totalTokens,
      inputTokens,
      outputTokens,
      durationMs: Date.now() - startTime,
      error: errorMessage,
    };
  }

  private buildSystemPrompt(context: AgentExecutionContext): string {
    const lines: string[] = [
      `You are ${context.agentCode}, an AI agent in the WalkIn Engine system.`,
      `Your role: ${this.getAgentDescription(context.agentCode)}`,
      '',
      'IMPORTANT RULES:',
      '- You have access to tools. Use them when needed to accomplish the user\'s request.',
      '- Always use tools for real data - do not make up information.',
      '- If a tool returns an error or unavailable status, explain it to the user honestly.',
      '- Be concise, actionable, and professional.',
      '- Provide structured, organized responses.',
      '',
    ];

    // P1.6 — execution-time skill instructions (the agent works by its documented
    // methods, not an unstated default). Injected only when loaded.
    if (context.skillBlock) {
      lines.push(context.skillBlock, '');
    }

    // P1.7 — tenant-scoped business memory (facts labelled by source tier).
    if (context.memoryBlock) {
      lines.push(context.memoryBlock, '');
    }

    if (context.availableTools.length > 0) {
      lines.push('Available tools you can use:');
      for (const tool of context.availableTools) {
        lines.push(`- ${tool.name}: ${tool.description}`);
      }
      lines.push('');
    } else {
      lines.push('You have NO tools in this run (e.g. Google Business Profile is not connected). Do not say you will fetch, check or publish anything — state what is missing and what the owner must connect.');
      lines.push('');
    }

    if (context.businessId) {
      lines.push(`You are operating for business ID: ${context.businessId}`);
    }

    return lines.join('\n');
  }

  private getAgentDescription(code: string): string {
    const defs: Record<string, string> = {
      WALKIN_AI: 'Chief Growth Officer - coordinates all departments',
      INTELLIGENCE_LEAD: 'Coordinates business intelligence operations',
      SEO_LEAD: 'Coordinates SEO operations',
      REPUTATION_LEAD: 'Coordinates reputation management',
      MARKETING_LEAD: 'Coordinates marketing operations',
      OPERATIONS_LEAD: 'Coordinates operations',
      GROWTH_LEAD: 'Coordinates growth strategy',
      BUSINESS_AUDIT: 'Performs comprehensive business profile audits',
      MARKET_RESEARCH: 'Researches local market conditions and trends',
      COMPETITOR_INTEL: 'Analyzes competitor strategies and positioning',
      KEYWORD_RESEARCH: 'Researches and analyzes keywords',
      LOCAL_SEO: 'Optimizes local SEO signals',
      RANK_TRACKING: 'Tracks keyword rankings',
      WEBSITE_SEO: 'Performs website SEO audits',
      REVIEW_MANAGEMENT: 'Manages and responds to reviews',
      CUSTOMER_QA: 'Manages customer Q&A',
      CRM_LEAD: 'Manages CRM and lead nurturing',
      CONTENT_STRATEGY: 'Develops content strategies',
      GBP_POSTS: 'Creates and publishes GBP posts',
      CREATIVE_MEDIA: 'Generates creative media content',
      GBP_OPERATIONS: 'Manages GBP operations',
      LOCATION_MANAGEMENT: 'Manages business location data',
      AUTOMATION: 'Manages automation workflows',
      ANALYTICS: 'Analyzes business performance',
      GROWTH_STRATEGY: 'Develops growth strategies',
      REPORTING: 'Generates business reports',
      CONVERSION_OPTIMIZATION: 'Optimizes conversion rates',
    };
    return defs[code] || code;
  }

  private formatInput(input: Record<string, unknown>): string {
    if (typeof input === 'string') return input;
    if (input.message) return String(input.message);
    return JSON.stringify(input, null, 2);
  }

  private formatToolsForLLM(tools: ToolDefinition[]): any[] {
    return tools.map(t => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      },
    }));
  }

  /** Which provider's client to use. LLM_PROVIDER=deepseek|openai|auto (default). */
  getProviderKind(): 'deepseek' | 'openai' {
    const choice = (this.configService.get('LLM_PROVIDER', 'auto') || 'auto').toLowerCase();
    const deepseekKey = this.configService.get('DEEPSEEK_API_KEY', '');
    const openaiKey = this.configService.get('OPENAI_API_KEY', '');
    if (choice === 'openai' || (choice === 'auto' && !deepseekKey && openaiKey)) return 'openai';
    if (choice === 'deepseek') return 'deepseek';
    return openaiKey && !deepseekKey ? 'openai' : 'deepseek';
  }

  /** The client for the configured provider — shared by agent runs and content tools. */
  selectClient(): OpenAI {
    return this.getProviderKind() === 'openai' ? this.openaiClient : this.deepseekClient;
  }

  /** Model names must match the provider actually in use — DeepSeek model ids
   *  404 on the OpenAI API and vice versa. */
  selectModel(agentCode: string): string {
    const reasoningAgents = ['WALKIN_AI', 'CONTENT_STRATEGY', 'GROWTH_STRATEGY'];
    if (this.getProviderKind() === 'openai') {
      const fallback = this.configService.get('OPENAI_DEFAULT_MODEL', 'gpt-4o');
      return reasoningAgents.includes(agentCode)
        ? this.configService.get('OPENAI_REASONING_MODEL', fallback)
        : fallback;
    }
    return reasoningAgents.includes(agentCode) ? 'deepseek-reasoner' : 'deepseek-chat';
  }

  /**
   * Plain single-turn text generation (no tools) — used by content/review
   * loops that need a draft. Honesty rules: returns { ok: false } when no
   * provider key is configured or the call fails; callers MUST treat that as
   * "no content" and never substitute invented text. Token + cost metadata is
   * returned so the caller can meter real spend (UsageService).
   */
  async generateText(input: {
    system: string;
    user: string;
    agentCode?: string;
    temperature?: number;
    maxTokens?: number;
  }): Promise<{
    ok: boolean;
    text?: string;
    model?: string;
    inputTokens?: number;
    outputTokens?: number;
    error?: string;
  }> {
    const key = this.getProviderKind() === 'openai'
      ? this.configService.get('OPENAI_API_KEY', '')
      : this.configService.get('DEEPSEEK_API_KEY', '');
    if (!key) {
      return { ok: false, error: 'LLM provider not configured — no content generated' };
    }
    const model = this.selectModel(input.agentCode || 'GBP_POSTS');
    try {
      const completion = await this.selectClient().chat.completions.create({
        model,
        temperature: input.temperature ?? 0.4,
        max_tokens: input.maxTokens ?? 500,
        messages: [
          { role: 'system', content: input.system },
          { role: 'user', content: input.user },
        ],
      });
      const text = completion.choices[0]?.message?.content?.trim() || '';
      if (!text) return { ok: false, model, error: 'LLM returned empty content' };
      return {
        ok: true,
        text,
        model,
        inputTokens: completion.usage?.prompt_tokens ?? 0,
        outputTokens: completion.usage?.completion_tokens ?? 0,
      };
    } catch (e: any) {
      this.logger.warn(`generateText failed (${model}): ${e?.message}`);
      return { ok: false, model, error: e?.message ?? 'LLM error' };
    }
  }
}
