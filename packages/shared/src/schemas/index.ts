import { z } from 'zod';

export const CreateTenantSchema = z.object({
  name: z.string().min(2).max(100),
  slug: z.string().min(2).max(50).regex(/^[a-z0-9-]+$/),
  plan: z.enum(['FREE_TRIAL', 'STARTER', 'GROWTH', 'SCALE', 'ENTERPRISE']).default('FREE_TRIAL'),
});

export const CreateUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(100),
  firstName: z.string().min(1).max(50),
  lastName: z.string().min(1).max(50),
  role: z.enum(['SUPER_ADMIN', 'TENANT_ADMIN', 'BUSINESS_ADMIN', 'MEMBER']).default('MEMBER'),
});

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const CreateBusinessSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  industry: z.string().min(1).max(50),
  category: z.string().min(1).max(100),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  website: z.string().url().optional(),
  address: z.string().max(500).optional(),
  city: z.string().max(100).optional(),
  state: z.string().max(100).optional(),
  country: z.string().max(100).optional(),
  postalCode: z.string().max(20).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  timezone: z.string().default('UTC'),
  currency: z.string().length(3).default('USD'),
  services: z.array(z.object({
    name: z.string(),
    description: z.string().optional(),
  })).optional(),
});

export const CreateTaskSchema = z.object({
  agentId: z.string().uuid(),
  type: z.string().min(1).max(100),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  input: z.record(z.unknown()).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
  timeoutMs: z.number().positive().max(3600000).default(120000),
  maxRetries: z.number().int().min(0).max(5).default(3),
  executionBudget: z.number().positive().default(10),
  parentTaskId: z.string().uuid().optional(),
});

export const ConnectIntegrationSchema = z.object({
  provider: z.string().min(1).max(50),
  name: z.string().min(1).max(100),
  credentials: z.record(z.unknown()),
  config: z.record(z.unknown()).optional(),
});

export const CreateWorkflowSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  type: z.string().min(1).max(50),
  trigger: z.object({
    type: z.enum(['SCHEDULE', 'EVENT', 'MANUAL', 'WEBHOOK']),
    cron: z.string().optional(),
    eventType: z.string().optional(),
  }),
  steps: z.array(z.object({
    name: z.string(),
    type: z.string(),
    agentId: z.string().uuid(),
    input: z.record(z.unknown()),
    outputMapping: z.record(z.string()),
    onError: z.enum(['CONTINUE', 'STOP', 'RETRY']).default('STOP'),
  })),
  schedule: z.string().optional(),
});

export const CreateSubscriptionSchema = z.object({
  planId: z.enum(['FREE_TRIAL', 'STARTER', 'GROWTH', 'SCALE', 'ENTERPRISE']),
  billingCycle: z.enum(['MONTHLY', 'YEARLY']).default('MONTHLY'),
});

export type CreateTenantInput = z.infer<typeof CreateTenantSchema>;
export type CreateUserInput = z.infer<typeof CreateUserSchema>;
export type LoginInput = z.infer<typeof LoginSchema>;
export type CreateBusinessInput = z.infer<typeof CreateBusinessSchema>;
export type CreateTaskInput = z.infer<typeof CreateTaskSchema>;
export type ConnectIntegrationInput = z.infer<typeof ConnectIntegrationSchema>;
export type CreateWorkflowInput = z.infer<typeof CreateWorkflowSchema>;
export type CreateSubscriptionInput = z.infer<typeof CreateSubscriptionSchema>;
