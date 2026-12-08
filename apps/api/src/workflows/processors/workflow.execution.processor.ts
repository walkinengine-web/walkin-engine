import { Processor, Process, OnQueueActive, OnQueueError, OnQueueCompleted } from '@nestjs/bull';
import { Job } from 'bullmq';
import { Injectable, Logger } from '@nestjs/common';

interface WorkflowJobData {
  workflowId: string;
  agentIds: string[];
  context?: Record<string, any>;
}

@Processor('workflows')
@Injectable()
export class WorkflowProcessor {
  private readonly logger = new Logger(WorkflowProcessor.name);

  @Process('execute')
  async handleExecute(job: Job<WorkflowJobData>) {
    this.logger.log(`Executing workflow: ${job.data.workflowId}`);
    await job.updateProgress(10);

    const { workflowId, agentIds, context } = job.data;
    const results = [];

    for (let i = 0; i < agentIds.length; i++) {
      await job.updateProgress(10 + (80 / agentIds.length) * i);

      results.push({
        agentId: agentIds[i],
        status: 'success',
        output: { message: 'Agent executed successfully in workflow' },
      });
    }

    await job.updateProgress(100);
    return { workflowId, results, context };
  }

  @OnQueueActive()
  onActive(job: Job) {
    this.logger.debug(`Processing job ${job.id} of type ${job.name}`);
  }

  @OnQueueCompleted()
  onCompleted(job: Job, returnvalue: any) {
    this.logger.debug(`Job ${job.id} completed with result: ${JSON.stringify(returnvalue)}`);
  }

  @OnQueueError()
  onError(error: Error) {
    this.logger.error(`Workflow processor error: ${error.message}`, error.stack);
  }
}
