import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { ToolDefinition, AGENT_DEFINITIONS } from '@walkin/shared';

// Prisma returns integration rows with JsonValue fields, not the shared
// Integration shape; the registry only needs provider/status.
type IntegrationLike = { provider: string; status: string };

@Injectable()
export class ToolRegistry {
  private readonly logger = new Logger(ToolRegistry.name);

  constructor(private readonly prisma: PrismaService) {}

  async getToolsForAgent(
    agentId: string,
    tenantId: string,
    businessId?: string,
  ): Promise<ToolDefinition[]> {
    const agentTools = await this.prisma.client.agentTool.findMany({
      where: { agentId, isActive: true },
    });

    const integrations = await this.prisma.client.integration.findMany({
      where: { tenantId, businessId: businessId || null, status: 'CONNECTED' },
    });

    const definitions: ToolDefinition[] = [];

    for (const at of agentTools) {
      const def = await this.resolveToolDefinition(at, integrations);
      if (def) definitions.push(def);
    }

    return definitions;
  }

  async resolveToolDefinition(
    agentTool: { name: string; description: string | null; provider: string; config: unknown; permissions?: unknown; isActive: boolean },
    integrations: IntegrationLike[],
  ): Promise<ToolDefinition | null> {
    const name = agentTool.name;
    const provider = agentTool.provider;

    if (
      provider === 'gbp' ||
      name === 'get_reviews' ||
      name === 'reply_to_review' ||
      name === 'get_business_info' ||
      name === 'publish_post'
    ) {
      const gbp = integrations.find(i => i.provider === 'GOOGLE_BUSINESS_PROFILE');
      if (!gbp) return null;
      return {
        name,
        description: agentTool.description || 'Google Business Profile tool',
        parameters: {
          type: 'object',
          properties: {
            reviewId: { type: 'string', description: 'Review ID' },
            replyText: { type: 'string', description: 'Reply text for the review' },
            postText: { type: 'string', description: 'Post content' },
            topicType: { type: 'string', description: 'Post topic type' },
          },
        },
      };
    }

    if (
      provider === 'seo' ||
      name === 'analyze_keywords' ||
      name === 'track_rankings' ||
      name === 'audit_website'
    ) {
      return {
        name,
        description: agentTool.description || 'SEO tool',
        parameters: {
          type: 'object',
          properties: {
            keyword: { type: 'string', description: 'Keyword to analyze' },
            url: { type: 'string', description: 'Website URL' },
            location: { type: 'string', description: 'Location for tracking' },
          },
        },
      };
    }

    if (provider === 'web_search' || name === 'web_search' || name === 'search') {
      return {
        name,
        description: agentTool.description || 'Search the web for information',
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Search query string' },
          },
          required: ['query'],
        },
      };
    }

    if (
      provider === 'analytics' ||
      name === 'get_analytics' ||
      name === 'generate_report'
    ) {
      return {
        name,
        description: agentTool.description || 'Analytics tool',
        parameters: {
          type: 'object',
          properties: {
            metric: { type: 'string', description: 'Metric to retrieve' },
            period: { type: 'string', description: 'Time period (e.g. 7d, 30d)' },
          },
        },
      };
    }

    if (
      provider === 'crm' ||
      name === 'create_lead' ||
      name === 'update_crm'
    ) {
      return {
        name,
        description: agentTool.description || 'CRM tool',
        parameters: {
          type: 'object',
          properties: {
            customerName: { type: 'string', description: 'Customer name' },
            email: { type: 'string', description: 'Customer email' },
            phone: { type: 'string', description: 'Customer phone' },
            notes: { type: 'string', description: 'Lead notes' },
          },
        },
      };
    }

    if (
      provider === 'content' ||
      name === 'generate_content' ||
      name === 'generate_image'
    ) {
      return {
        name,
        description: agentTool.description || 'Content generation tool',
        parameters: {
          type: 'object',
          properties: {
            prompt: { type: 'string', description: 'Content prompt' },
            tone: { type: 'string', description: 'Content tone' },
            length: { type: 'string', description: 'Content length' },
          },
          required: ['prompt'],
        },
      };
    }

    if (
      provider === 'communication' ||
      name === 'send_notification' ||
      name === 'send_whatsapp'
    ) {
      return {
        name,
        description: agentTool.description || 'Communication tool',
        parameters: {
          type: 'object',
          properties: {
            recipient: { type: 'string', description: 'Recipient phone or email' },
            message: { type: 'string', description: 'Message content' },
          },
          required: ['recipient', 'message'],
        },
      };
    }

    if (provider === 'orchestrator' || name === 'dispatch_agent' || name === 'collect_results') {
      if (name === 'collect_results') {
        return {
          name,
          description:
            agentTool.description ||
            'Read the LIVE status of the worker tasks you dispatched for this run. Returns completed results, failures (with their real errors) and still-running work — it never claims work is done that has not finished.',
          parameters: {
            type: 'object',
            properties: {},
          },
        };
      }
      return {
        name,
        description:
          agentTool.description ||
          'Delegate a specific task to one or more specialist agents in your team. Pass agent codes and a clear task brief.',
        parameters: {
          type: 'object',
          properties: {
            agentCodes: {
              type: 'array',
              items: { type: 'string', enum: Object.keys(AGENT_DEFINITIONS).filter((c) => c !== 'WALKIN_AI') },
              description:
                'Agent code(s) to delegate to, e.g. ["REVIEW_MANAGEMENT", "LOCAL_SEO"]. Use the exact codes of agents that exist in your team.',
            },
            task: { type: 'string', description: 'Clear task brief for the delegated agent(s)' },
          },
          required: ['agentCodes', 'task'],
        },
      };
    }

    return {
      name,
      description: agentTool.description || name,
      parameters: { type: 'object', properties: {} },
    };
  }
}
