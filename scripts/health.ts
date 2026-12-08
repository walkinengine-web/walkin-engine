#!/usr/bin/env tsx
/**
 * WalkIn Engine Health Check
 * Verifies database, Redis, and API connectivity.
 */

import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';

interface HealthCheck {
  service: string;
  status: 'healthy' | 'degraded' | 'unhealthy';
  latency?: number;
  message: string;
}

async function checkDatabase(): Promise<HealthCheck> {
  const start = Date.now();
  const prisma = new PrismaClient();
  try {
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;
    const latency = Date.now() - start;
    await prisma.$disconnect();
    return {
      service: 'database',
      status: 'healthy',
      latency,
      message: 'PostgreSQL connection successful',
    };
  } catch (error) {
    return {
      service: 'database',
      status: 'unhealthy',
      message: error instanceof Error ? error.message : 'Unknown database error',
    };
  }
}

async function checkRedis(): Promise<HealthCheck> {
  const start = Date.now();
  const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');
  try {
    await redis.ping();
    const latency = Date.now() - start;
    redis.disconnect();
    return {
      service: 'redis',
      status: 'healthy',
      latency,
      message: 'Redis connection successful',
    };
  } catch (error) {
    return {
      service: 'redis',
      status: 'unhealthy',
      message: error instanceof Error ? error.message : 'Unknown Redis error',
    };
  }
}

async function checkAPI(): Promise<HealthCheck> {
  try {
    const response = await fetch('http://localhost:3001/health', {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) {
      return {
        service: 'api',
        status: 'healthy',
        message: 'API is responding',
      };
    }
    return {
      service: 'api',
      status: 'degraded',
      message: `API returned status ${response.status}`,
    };
  } catch {
    return {
      service: 'api',
      status: 'unhealthy',
      message: 'API is not responding (is the server running?)',
    };
  }
}

async function runHealthChecks() {
  console.log('\n🏥 WalkIn Engine Health Check\n');
  console.log('='.repeat(60));

  const checks: HealthCheck[] = [];
  checks.push(await checkDatabase());
  checks.push(await checkRedis());
  checks.push(await checkAPI());

  for (const check of checks) {
    const icon =
      check.status === 'healthy' ? '✅' : check.status === 'degraded' ? '⚠️' : '❌';
    console.log(`\n${icon} ${check.service.toUpperCase()}`);
    console.log(`   Status: ${check.status}`);
    console.log(`   ${check.message}`);
    if (check.latency) {
      console.log(`   Latency: ${check.latency}ms`);
    }
  }

  console.log('\n' + '='.repeat(60));

  const unhealthy = checks.filter(c => c.status === 'unhealthy');
  const degraded = checks.filter(c => c.status === 'degraded');
  const healthy = checks.filter(c => c.status === 'healthy');

  console.log(`\n📊 ${healthy.length} healthy, ${degraded.length} degraded, ${unhealthy.length} unhealthy\n`);

  if (unhealthy.length > 0) {
    console.log('❌ Some services are unhealthy.\n');
    process.exit(1);
  } else if (degraded.length > 0) {
    console.log('⚠️  Some services are degraded.\n');
    process.exit(0);
  } else {
    console.log('✅ All services healthy!\n');
    process.exit(0);
  }
}

runHealthChecks().catch(error => {
  console.error('Health check failed:', error);
  process.exit(1);
});
