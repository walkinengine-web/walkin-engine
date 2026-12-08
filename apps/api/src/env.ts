import * as dotenv from 'dotenv';

// Load .env as early as possible, before any other module is imported.
// Eager module config (e.g. BullModule.forRoot reading REDIS_PASSWORD) runs at
// import time, so the env vars must already be present on process.env.
dotenv.config({ path: '../../.env' });
dotenv.config({ path: process.cwd() + '/.env' });

export {};
