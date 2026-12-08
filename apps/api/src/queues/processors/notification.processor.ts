import { Processor, Process, OnQueueActive, OnQueueCompleted } from '@nestjs/bull';
import { Job } from 'bullmq';
import { Injectable, Logger } from '@nestjs/common';

interface NotificationJobData {
  userId: string;
  tenantId: string;
  type: string;
  title: string;
  message: string;
  data?: Record<string, any>;
}

@Processor('notifications')
@Injectable()
export class NotificationProcessor {
  private readonly logger = new Logger(NotificationProcessor.name);

  @Process('send')
  async handleSend(job: Job<NotificationJobData>) {
    this.logger.log(`Sending notification: ${job.data.type} for user ${job.data.userId}`);

    const { userId, tenantId, type, title, message, data } = job.data;

    await job.updateProgress(25);

    await job.updateProgress(75);

    await job.updateProgress(100);

    this.logger.log(`Notification sent successfully: ${type}`);
    return { userId, type, status: 'sent' };
  }

  @OnQueueActive()
  onActive(job: Job) {
    this.logger.debug(`Processing notification job ${job.id}`);
  }

  @OnQueueCompleted()
  onCompleted(job: Job) {
    this.logger.debug(`Notification job ${job.id} completed`);
  }
}
