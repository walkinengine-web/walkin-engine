import { Processor, Process, OnQueueActive, OnQueueError } from '@nestjs/bull';
import { Job } from 'bullmq';
import { Injectable, Logger } from '@nestjs/common';

interface WebhookJobData {
  url: string;
  payload: Record<string, any>;
  headers?: Record<string, string>;
  retryCount?: number;
}

@Processor('webhooks')
@Injectable()
export class WebhookProcessor {
  private readonly logger = new Logger(WebhookProcessor.name);

  @Process('send')
  async handleSend(job: Job<WebhookJobData>) {
    this.logger.log(`Sending webhook to: ${job.data.url}`);

    const { url, payload, headers } = job.data;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error(`Webhook failed with status ${response.status}`);
      }

      return { success: true, status: response.status };
    } catch (error) {
      this.logger.error(`Webhook delivery failed: ${error.message}`);
      throw error;
    }
  }

  @OnQueueActive()
  onActive(job: Job) {
    this.logger.debug(`Processing webhook job ${job.id}`);
  }

  @OnQueueError()
  onError(error: Error) {
    this.logger.error(`Webhook processor error: ${error.message}`, error.stack);
  }
}
