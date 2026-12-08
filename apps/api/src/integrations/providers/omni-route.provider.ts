import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';

export interface OmniRouteConfig {
  apiKey: string;
  baseURL?: string;
  defaultProvider?: 'openai' | 'anthropic' | 'deepseek';
  fallbackProvider?: 'openai' | 'anthropic' | 'deepseek';
  routingStrategy?: 'cost' | 'speed' | 'quality' | 'balanced';
}

export interface LLMRequest {
  prompt: string;
  systemPrompt?: string;
  model?: string;
  provider?: string;
  maxTokens?: number;
  temperature?: number;
  responseFormat?: 'text' | 'json';
  taskType?: 'chat' | 'reasoning' | 'creative' | 'analysis' | 'coding';
}

export interface LLMResponse {
  content: string;
  provider: string;
  model: string;
  usage: { promptTokens: number; completionTokens: number; totalTokens: number };
  latencyMs: number;
}

@Injectable()
export class OmniRouteProvider {
  private readonly logger = new Logger(OmniRouteProvider.name);
  private providers: Map<string, OpenAI> = new Map();
  private routingConfig: OmniRouteConfig;

  constructor(private readonly configService: ConfigService) {
    this.routingConfig = {
      apiKey: this.configService.get('OMNIROUTE_API_KEY', ''),
      baseURL: this.configService.get('OMNIROUTE_BASE_URL', 'https://api.omnimesh.ai/v1'),
      defaultProvider: (this.configService.get('OMNIROUTE_DEFAULT_PROVIDER') as any) || 'openai',
      fallbackProvider: (this.configService.get('OMNIROUTE_FALLBACK_PROVIDER') as any) || 'deepseek',
      routingStrategy: (this.configService.get('OMNIROUTE_ROUTING_STRATEGY') as any) || 'balanced',
    };

    this.initializeProviders();
  }

  private initializeProviders() {
    const openaiKey = this.configService.get('OPENAI_API_KEY');
    const anthropicKey = this.configService.get('ANTHROPIC_API_KEY');
    const deepseekKey = this.configService.get('DEEPSEEK_API_KEY');

    if (openaiKey) {
      this.providers.set('openai', new OpenAI({ apiKey: openaiKey }));
    }
    if (anthropicKey) {
      this.providers.set('anthropic', new OpenAI({ apiKey: anthropicKey, baseURL: 'https://api.anthropic.com/v1' }));
    }
    if (deepseekKey) {
      this.providers.set('deepseek', new OpenAI({ apiKey: deepseekKey, baseURL: 'https://api.deepseek.com/v1' }));
    }
  }

  async generateResponse(request: LLMRequest): Promise<LLMResponse> {
    const startTime = Date.now();
    const provider = this.selectProvider(request);
    const model = this.selectModel(request, provider);

    this.logger.debug(`Routing to ${provider}/${model} for task: ${request.taskType || 'general'}`);

    try {
      const client = this.providers.get(provider);
      if (!client) {
        throw new BadRequestException(`Provider ${provider} not configured`);
      }

      const messages: any[] = [];
      if (request.systemPrompt) {
        messages.push({ role: 'system', content: request.systemPrompt });
      }
      messages.push({ role: 'user', content: request.prompt });

      const completion = await client.chat.completions.create({
        model,
        max_tokens: request.maxTokens || 2048,
        temperature: request.temperature ?? 0.7,
        messages,
        response_format: request.responseFormat === 'json' ? { type: 'json_object' } : undefined,
      });

      const latencyMs = Date.now() - startTime;
      const choice = completion.choices[0];

      return {
        content: choice?.message?.content || '',
        provider,
        model,
        usage: {
          promptTokens: completion.usage?.prompt_tokens || 0,
          completionTokens: completion.usage?.completion_tokens || 0,
          totalTokens: completion.usage?.total_tokens || 0,
        },
        latencyMs,
      };
    } catch (error: any) {
      this.logger.error(`OmniRoute ${provider} error: ${error.message}`);
      const fallbackProvider = this.routingConfig.fallbackProvider;
      if (fallbackProvider && fallbackProvider !== provider) {
        this.logger.warn(`Falling back to ${fallbackProvider}`);
        return this.generateWithProvider(request, fallbackProvider, startTime);
      }
      throw new BadRequestException('All LLM providers failed');
    }
  }

  private async generateWithProvider(request: LLMRequest, provider: string, startTime: number): Promise<LLMResponse> {
    const client = this.providers.get(provider);
    if (!client) {
      throw new BadRequestException(`Fallback provider ${provider} not configured`);
    }

    const model = provider === 'openai' ? 'gpt-4o' : provider === 'anthropic' ? 'claude-sonnet-4-20250514' : 'deepseek-chat';
    const messages: any[] = [];
    if (request.systemPrompt) {
      messages.push({ role: 'system', content: request.systemPrompt });
    }
    messages.push({ role: 'user', content: request.prompt });

    const completion = await client.chat.completions.create({
      model,
      max_tokens: request.maxTokens || 2048,
      temperature: request.temperature ?? 0.7,
      messages,
    });

    const latencyMs = Date.now() - startTime;
    const choice = completion.choices[0];

    return {
      content: choice?.message?.content || '',
      provider,
      model,
      usage: {
        promptTokens: completion.usage?.prompt_tokens || 0,
        completionTokens: completion.usage?.completion_tokens || 0,
        totalTokens: completion.usage?.total_tokens || 0,
      },
      latencyMs,
    };
  }

  private selectProvider(request: LLMRequest): string {
    const explicit = request.provider;
    if (explicit && this.providers.has(explicit)) return explicit;

    const taskType = request.taskType || 'chat';
    const strategy = this.routingConfig.routingStrategy || 'balanced';

    if (strategy === 'cost') {
      return this.providers.has('deepseek') ? 'deepseek' : this.routingConfig.defaultProvider || 'openai';
    }

    if (strategy === 'quality') {
      if (taskType === 'reasoning' && this.providers.has('openai')) return 'openai';
      if (taskType === 'coding' && this.providers.has('anthropic')) return 'anthropic';
    }

    if (strategy === 'speed') {
      if (taskType === 'chat' && this.providers.has('deepseek')) return 'deepseek';
    }

    return this.routingConfig.defaultProvider || 'openai';
  }

  private selectModel(request: LLMRequest, provider: string): string {
    const explicit = request.model;
    if (explicit) return explicit;

    const taskType = request.taskType || 'chat';
    if (provider === 'openai') {
      if (taskType === 'reasoning') return 'o1-preview';
      if (taskType === 'creative') return 'gpt-4o';
      return 'gpt-4o';
    }
    if (provider === 'anthropic') return 'claude-sonnet-4-20250514';
    if (provider === 'deepseek') {
      if (taskType === 'reasoning') return 'deepseek-reasoner';
      return 'deepseek-chat';
    }
    return 'gpt-4o';
  }

  getAvailableProviders(): string[] {
    return Array.from(this.providers.keys());
  }

  getRoutingStats() {
    return {
      providers: this.getAvailableProviders(),
      defaultProvider: this.routingConfig.defaultProvider,
      fallbackProvider: this.routingConfig.fallbackProvider,
      strategy: this.routingConfig.routingStrategy,
    };
  }
}
