#!/usr/bin/env tsx
/**
 * WalkIn Engine Setup Script
 * Checks environment, initializes database, verifies integrations.
 */

import { existsSync } from 'fs';
import { execSync } from 'child_process';
import { resolve } from 'path';

interface CheckResult {
  name: string;
  status: 'PASS' | 'FAIL' | 'WARN';
  message: string;
}

const checks: CheckResult[] = [];

function addCheck(name: string, fn: () => CheckResult | Promise<CheckResult>) {
  const result = Promise.resolve(fn()).then(r => {
    checks.push(r);
    return r;
  });
  return result;
}

async function checkNodeVersion(): Promise<CheckResult> {
  const version = process.version;
  const major = parseInt(version.split('.')[0].replace('v', ''));
  return {
    name: 'Node.js Version',
    status: major >= 18 ? 'PASS' : 'FAIL',
    message: `Node.js ${version} (>= 18.0.0 required)`,
  };
}

async function checkNpmVersion(): Promise<CheckResult> {
  const version = execSync('npm --version', { encoding: 'utf8' }).trim();
  return {
    name: 'npm Version',
    status: parseFloat(version) >= 9 ? 'PASS' : 'WARN',
    message: `npm ${version} (>= 9.0.0 recommended)`,
  };
}

async function checkEnvFile(): Promise<CheckResult> {
  const envPath = resolve(process.cwd(), '.env');
  if (!existsSync(envPath)) {
    return {
      name: 'Environment File',
      status: 'WARN',
      message: '.env not found',
    };
  }
  return {
    name: 'Environment File',
    status: 'PASS',
    message: '.env file exists',
  };
}

async function checkDatabaseUrl(): Promise<CheckResult> {
  const envPath = resolve(process.cwd(), '.env');
  if (!existsSync(envPath)) {
    return {
      name: 'Database URL',
      status: 'WARN',
      message: 'Cannot check DATABASE_URL without .env',
    };
  }
  const content = require('fs').readFileSync(envPath, 'utf8');
  const hasDbUrl = /DATABASE_URL=/.test(content) && !/DATABASE_URL=your-/.test(content);
  return {
    name: 'Database URL',
    status: hasDbUrl ? 'PASS' : 'FAIL',
    message: hasDbUrl ? 'DATABASE_URL is configured' : 'DATABASE_URL is missing or using placeholder',
  };
}

async function checkRedisUrl(): Promise<CheckResult> {
  const envPath = resolve(process.cwd(), '.env');
  if (!existsSync(envPath)) {
    return {
      name: 'Redis URL',
      status: 'WARN',
      message: 'Cannot check REDIS_URL without .env',
    };
  }
  const content = require('fs').readFileSync(envPath, 'utf8');
  const hasRedisUrl = /REDIS_URL=/.test(content) && !/REDIS_URL=your-/.test(content);
  return {
    name: 'Redis URL',
    status: hasRedisUrl ? 'PASS' : 'WARN',
    message: hasRedisUrl ? 'REDIS_URL is configured' : 'REDIS_URL is missing (optional for local dev)',
  };
}

async function checkDependencies(): Promise<CheckResult> {
  try {
    const nodeModules = resolve(process.cwd(), 'node_modules');
    if (!existsSync(nodeModules)) {
      return {
        name: 'Dependencies',
        status: 'FAIL',
        message: 'node_modules not found. Run: npm install',
      };
    }
    const { execSync } = await import('child_process');
    execSync('npm run db:generate', { cwd: resolve(process.cwd(), 'apps/api'), stdio: 'pipe' });
    return {
      name: 'Dependencies',
      status: 'PASS',
      message: 'Dependencies installed and Prisma client generated',
    };
  } catch (error) {
    return {
      name: 'Dependencies',
      status: 'FAIL',
      message: error instanceof Error ? error.message : 'Unknown error checking dependencies',
    };
  }
}

async function checkMigrations(): Promise<CheckResult> {
  const migrationDir = resolve(process.cwd(), 'packages/database/prisma/migrations');
  if (!existsSync(migrationDir)) {
    return {
      name: 'Migrations',
      status: 'WARN',
      message: 'Migrations directory not found. Run: npm run db:migrate',
    };
  }
  const { readdirSync } = await import('fs');
  const migrations = readdirSync(migrationDir).filter(f => f !== 'README.md' && !f.startsWith('.'));
  return {
    name: 'Migrations',
    status: migrations.length > 0 ? 'PASS' : 'WARN',
    message: migrations.length > 0 ? `${migrations.length} migrations found` : 'No migrations found',
  };
}

async function runChecks() {
  console.log('\n🚀 WalkIn Engine Setup\n');
  console.log('='.repeat(60));

  await addCheck('Node.js', checkNodeVersion);
  await addCheck('npm', checkNpmVersion);
  await addCheck('Environment', checkEnvFile);
  await addCheck('Database', checkDatabaseUrl);
  await addCheck('Redis', checkRedisUrl);
  await addCheck('Dependencies', checkDependencies);
  await addCheck('Migrations', checkMigrations);

  let passCount = 0;
  let failCount = 0;
  let warnCount = 0;

  for (const result of checks) {
    const icon = result.status === 'PASS' ? '✅' : result.status === 'FAIL' ? '❌' : '⚠️';
    console.log(`\n${icon} ${result.name}`);
    console.log(`   ${result.message}`);
    if (result.status === 'PASS') passCount++;
    else if (result.status === 'FAIL') failCount++;
    else warnCount++;
  }

  console.log('\n' + '='.repeat(60));
  console.log(`\n📊 ${passCount} passed, ${failCount} failed, ${warnCount} warnings\n`);

  if (failCount > 0) {
    console.log('❌ Setup incomplete. Fix failed checks before proceeding.\n');
    process.exit(1);
  } else if (warnCount > 0) {
    console.log('⚠️  Setup complete with warnings.\n');
    process.exit(0);
  } else {
    console.log('✅ All checks passed! Ready to start.\n');
    console.log('   Run: npm run dev\n');
    process.exit(0);
  }
}

runChecks().catch(error => {
  console.error('Setup failed:', error);
  process.exit(1);
});
