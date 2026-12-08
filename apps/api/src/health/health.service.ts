import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  async checkDatabase() {
    try {
      await this.prisma.client.$queryRaw`SELECT 1`;
      return { database: { status: 'up' } };
    } catch (error) {
      return { database: { status: 'down', error: (error as Error).message } };
    }
  }

  async getHealthStatus() {
    const dbCheck = await this.checkDatabase();
    const isHealthy = dbCheck.database.status === 'up';

    return {
      status: isHealthy ? 'ok' : 'error',
      timestamp: new Date().toISOString(),
      checks: {
        database: dbCheck.database,
      },
    };
  }
}
