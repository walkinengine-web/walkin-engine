#!/usr/bin/env tsx

import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';

interface CheckResult {
  name: string;
  status: 'PASS' | 'FAIL' | 'WARN';
  message: string;
  details?: Record<string, string>;
}

const results: CheckResult[] = [];

function check(name: string, fn: () => Promise<CheckResult>) {
  return fn().then(r => { results.push(r); return r; });
}

async function checkNodeVersion() {
  const version = process.version;
  const major = parseInt(version.split('.')[0].replace('v', ''));
  return {
    name: 'Node.js Version',
    status: major >= 20 ? 'PASS' : 'FAIL' as const,
    message: `Node.js ${version} detected (>= 20.0.0 required)`,
  };
}

async function checkNpmVersion() {
  const { execSync } = await import('child_process');
  const version = execSync('npm --version', { encoding: 'utf8' }).trim();
  return {
    name: 'npm Version',
    status: parseFloat(version) >= 10 ? 'PASS' : 'WARN' as const,
    message: `npm ${version} detected (>= 10.0.0 recommended)`,
  };
}

async function checkEnvironmentFiles() {
  const envPaths = [
    '.env.example',
    '.env.development.example',
  ];

  for (const path of envPaths) {
    const fullPath = resolve(process.cwd(), path);
    if (!existsSync(fullPath)) {
      return {
        name: 'Environment Files',
        status: 'WARN' as const,
        message: `${path} not found`,
        details: { instruction: 'Copy .env.example to .env and fill in values' },
      };
    }
  }

  return {
    name: 'Environment Files',
    status: 'PASS' as const,
    message: 'All environment file templates exist',
  };
}

async function checkRequiredEnvVars() {
  const requiredVars = [
    'DATABASE_URL',
    'REDIS_URL',
    'AUTH_SECRET',
    'APP_SECRET',
    'OPENAI_API_KEY',
  ];

  const envPath = resolve(process.cwd(), '.env');
  const missing: string[] = [];

  if (existsSync(envPath)) {
    const content = readFileSync(envPath, 'utf8');
    for (const varName of requiredVars) {
      const regex = new RegExp(`^${varName}=(.+)`, 'm');
      const match = content.match(regex);
      if (!match || !match[1] || match[1].includes('your-') || match[1].includes('change_this')) {
        missing.push(varName);
      }
    }
  } else {
    missing.push(...requiredVars);
  }

  return {
    name: 'Required Environment Variables',
    status: missing.length === 0 ? 'PASS' : 'WARN' as const,
    message: missing.length === 0 ? 'All required variables configured' : `${missing.length} variables need configuration`,
    details: missing.length > 0 ? { missing: missing.join(', ') } : undefined,
  };
}

async function checkDatabaseConnectivity() {
  try {
    const { PrismaClient } = await import('@prisma/client');
    const prisma = new PrismaClient();
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;
    await prisma.$disconnect();
    return { name: 'Database Connection', status: 'PASS' as const, message: 'Database is reachable' };
  } catch (error) {
    return {
      name: 'Database Connection',
      status: 'FAIL' as const,
      message: error instanceof Error ? error.message : 'Unknown error',
      details: { instruction: 'Start PostgreSQL with: docker compose -f docker-compose.dev.yml up -d' },
    };
  }
}

async function checkRedisConnectivity() {
  try {
    const Redis = (await import('ioredis')).default;
    const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');
    await redis.ping();
    redis.disconnect();
    return { name: 'Redis Connection', status: 'PASS' as const, message: 'Redis is reachable' };
  } catch (error) {
    return {
      name: 'Redis Connection',
      status: 'FAIL' as const,
      message: error instanceof Error ? error.message : 'Unknown error',
      details: { instruction: 'Start Redis with: docker compose -f docker-compose.dev.yml up -d' },
    };
  }
}

async function checkMigrations() {
  const migrationDir = resolve(process.cwd(), 'packages/database/prisma/migrations');
  const { existsSync, readdirSync } = await import('fs');

  if (!existsSync(migrationDir)) {
    return {
      name: 'Database Migrations',
      status: 'WARN' as const,
      message: 'Migrations directory not found',
      details: { instruction: 'Run: npx prisma migrate dev --name init' },
    };
  }

  const migrations = readdirSync(migrationDir).filter(f => f !== 'README.md' && !f.startsWith('.'));
  return {
    name: 'Database Migrations',
    status: migrations.length > 0 ? 'PASS' : 'WARN' as const,
    message: migrations.length > 0 ? `${migrations.length} migrations found` : 'No migrations found',
    details: migrations.length > 0 ? { count: String(migrations.length) } : { instruction: 'Run: npx prisma migrate dev --name init' },
  };
}

async function checkAIProviders() {
  const checks: { name: string; status: 'PASS' | 'FAIL' | 'WARN'; message: string }[] = [];

  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey) {
    checks.push({ name: 'OpenAI', status: 'PASS', message: 'API key configured' });
  } else {
    checks.push({ name: 'OpenAI', status: 'WARN', message: 'API key not configured (optional)' });
  }

  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (anthropicKey) {
    checks.push({ name: 'Anthropic', status: 'PASS', message: 'API key configured' });
  } else {
    checks.push({ name: 'Anthropic', status: 'WARN', message: 'API key not configured (optional)' });
  }

  return {
    name: 'AI Providers',
    status: 'PASS' as const,
    message: checks.filter(c => c.status === 'PASS').length > 0 ? 'At least one AI provider configured' : 'No AI providers configured',
    details: Object.fromEntries(checks.map(c => [c.name, c.message])),
  };
}

async function checkGoogleIntegrations() {
  const checks: { name: string; status: 'PASS' | 'FAIL' | 'WARN'; message: string }[] = [];

  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (clientId) {
    checks.push({ name: 'Google OAuth', status: 'PASS', message: 'OAuth configured' });
  } else {
    checks.push({ name: 'Google OAuth', status: 'WARN', message: 'OAuth not configured (optional)' });
  }

  const placesKey = process.env.GOOGLE_PLACES_API_KEY;
  if (placesKey) {
    checks.push({ name: 'Google Places', status: 'PASS', message: 'API key configured' });
  } else {
    checks.push({ name: 'Google Places', status: 'WARN', message: 'API key not configured (optional)' });
  }

  return {
    name: 'Google Integrations',
    status: 'PASS' as const,
    message: checks.some(c => c.status === 'PASS') ? 'Google integrations configured' : 'No Google integrations configured',
    details: Object.fromEntries(checks.map(c => [c.name, c.message])),
  };
}

async function runChecks() {
  console.log('\n🔍 WalkIn Engine Setup Diagnostics\n');
  console.log('='.repeat(60));

  await checkNodeVersion();
  await checkNpmVersion();
  await checkEnvironmentFiles();
  await checkRequiredEnvVars();
  await checkDatabaseConnectivity();
  await checkRedisConnectivity();
  await checkMigrations();
  await checkAIProviders();
  await checkGoogleIntegrations();

  let passCount = 0;
  let failCount = 0;
  let warnCount = 0;

  for (const result of results) {
    const icon = result.status === 'PASS' ? '✅' : result.status === 'FAIL' ? '❌' : '⚠️';
    console.log(`\n${icon} ${result.name}`);
    console.log(`   Status: ${result.status}`);
    console.log(`   ${result.message}`);
    if (result.details) {
      console.log(`   Details: ${JSON.stringify(result.details, null, 2)}`);
    }

    if (result.status === 'PASS') passCount++;
    else if (result.status === 'FAIL') failCount++;
    else warnCount++;
  }

  console.log('\n' + '='.repeat(60));
  console.log(`\n📊 Summary: ${passCount} passed, ${failCount} failed, ${warnCount} warnings\n`);

  if (failCount > 0) {
    console.log('❌ Setup incomplete. Fix failed checks before proceeding.\n');
    process.exit(1);
  } else if (warnCount > 0) {
    console.log('⚠️  Setup complete with warnings. Review optional integrations.\n');
    process.exit(0);
  } else {
    console.log('✅ All checks passed! WalkIn Engine is ready.\n');
    process.exit(0);
  }
}

runChecks().catch(error => {
  console.error('Setup check failed:', error);
  process.exit(1);
});
