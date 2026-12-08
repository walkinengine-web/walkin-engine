import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';

export interface AIProviderConfig {
  apiKey: string;
  model?: string;
  maxTokens?: number;
  temperature?: number;
}

@Injectable()
export class OpenAIProvider {
  private readonly logger = new Logger(OpenAIProvider.name);
  private readonly client: OpenAI;
  private readonly defaultModel: string;

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get('OPENAI_API_KEY', '');
    this.defaultModel = 'gpt-4o';
    this.client = new OpenAI({ apiKey });
  }

  async generateResponse(prompt: string, config: Partial<AIProviderConfig> = {}): Promise<string> {
    try {
      const completion = await this.client.chat.completions.create({
        model: config.model || this.defaultModel,
        max_tokens: config.maxTokens || 2048,
        temperature: config.temperature ?? 0.7,
        messages: [{ role: 'user', content: prompt }],
      });

      return completion.choices[0]?.message?.content || '';
    } catch (error: any) {
      this.logger.error(`OpenAI API error: ${error.message}`);
      throw new BadRequestException('AI provider error');
    }
  }

  async generateStructuredResponse<T>(prompt: string, schema: any, config: Partial<AIProviderConfig> = {}): Promise<T> {
    try {
      const completion = await this.client.chat.completions.create({
        model: config.model || this.defaultModel,
        max_tokens: config.maxTokens || 2048,
        temperature: config.temperature ?? 0.3,
        messages: [{ role: 'system', content: `Respond with valid JSON matching this schema: ${JSON.stringify(schema)}` }, { role: 'user', content: prompt }],
        response_format: { type: 'json_object' },
      });

      const content = completion.choices[0]?.message?.content || '{}';
      return JSON.parse(content) as T;
    } catch (error: any) {
      this.logger.error(`OpenAI structured response error: ${error.message}`);
      throw new BadRequestException('AI provider error');
    }
  }

  async embedText(text: string): Promise<number[]> {
    try {
      const response = await this.client.embeddings.create({
        model: 'text-embedding-3-small',
        input: text,
      });

      return response.data[0]?.embedding || [];
    } catch (error: any) {
      this.logger.error(`OpenAI embedding error: ${error.message}`);
      throw new BadRequestException('AI embedding error');
    }
  }
}
