import { z } from 'zod';

export const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  APP_URL: z.string().url().default('http://localhost:3001'),
  API_PREFIX: z.string().default('api'),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),

  DATABASE_URL: z.string().url(),

  REDIS_HOST: z.string().default('localhost'),
  REDIS_PORT: z.coerce.number().int().positive().default(6379),
  REDIS_PASSWORD: z.string().optional(),

  AUTH_SECRET: z.string().min(32),
  AUTH_EXPIRES_IN: z.string().default('7d'),
  AUTH_REFRESH_EXPIRES_IN: z.string().default('30d'),

  OPENAI_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  DEEPSEEK_API_KEY: z.string().optional(),
  DEEPSEEK_DEFAULT_MODEL: z.string().default('deepseek-chat'),
  DEEPSEEK_REASONING_MODEL: z.string().default('deepseek-reasoner'),
  OMNIMESH_API_KEY: z.string().optional(),
  OMNIMESH_BASE_URL: z.string().default('https://api.omnimesh.ai/v1'),
  OMNIMESH_DEFAULT_PROVIDER: z.string().default('openai'),
  OMNIMESH_FALLBACK_PROVIDER: z.string().default('deepseek'),
  OMNIMESH_ROUTING_STRATEGY: z.string().default('balanced'),
  DATAFORSEO_API_KEY: z.string().optional(),
  SERPER_API_KEY: z.string().optional(),
  SEMRUSH_API_KEY: z.string().optional(),

  WHATSAPP_API_KEY: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_PHONE_NUMBER: z.string().optional(),
  MSG91_API_KEY: z.string().optional(),
  MSG91_SENDER_ID: z.string().optional(),

  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),
  S3_BUCKET: z.string().default('walkin-engine-assets'),
  S3_REGION: z.string().default('us-east-1'),
  S3_ENDPOINT: z.string().optional(),

  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),

  SENTRY_DSN: z.string().optional(),
  SENTRY_ENVIRONMENT: z.string().optional(),

  // First-super-admin bootstrap (env-driven; see bootstrap/super-admin-bootstrap.service.ts).
  SUPER_ADMIN_EMAIL: z.string().optional(),
  SUPER_ADMIN_PASSWORD: z.string().optional(),
});

export type EnvironmentSchema = z.infer<typeof environmentSchema>;
