import { registerAs } from '@nestjs/config';

export default registerAs('app', () => ({
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3001', 10),
  appUrl: process.env.APP_URL || 'http://localhost:3001',
  apiPrefix: process.env.API_PREFIX || 'api',
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:3000').split(','),

  // Database
  databaseUrl: process.env.DATABASE_URL,

  // Redis
  redisHost: process.env.REDIS_HOST || 'localhost',
  redisPort: parseInt(process.env.REDIS_PORT || '6379', 10),
  redisPassword: process.env.REDIS_PASSWORD,

  // Auth
  authSecret: process.env.AUTH_SECRET || 'walkin-secret-key-change-in-production',
  authExpiresIn: process.env.AUTH_EXPIRES_IN || '7d',
  authRefreshExpiresIn: process.env.AUTH_REFRESH_EXPIRES_IN || '30d',

  // External APIs
  openaiApiKey: process.env.OPENAI_API_KEY,
  anthropicApiKey: process.env.ANTHROPIC_API_KEY,
  dataforseoApiKey: process.env.DATAFORSEO_API_KEY,
  serperApiKey: process.env.SERPER_API_KEY,
  semrushApiKey: process.env.SEMRUSH_API_KEY,

  // Communications
  whatsappApiKey: process.env.WHATSAPP_API_KEY,
  whatsappPhoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
  twilioAccountSid: process.env.TWILIO_ACCOUNT_SID,
  twilioAuthToken: process.env.TWILIO_AUTH_TOKEN,
  twilioPhoneNumber: process.env.TWILIO_PHONE_NUMBER,
  msg91ApiKey: process.env.MSG91_API_KEY,
  msg91SenderId: process.env.MSG91_SENDER_ID,

  // Storage
  s3AccessKey: process.env.S3_ACCESS_KEY,
  s3SecretKey: process.env.S3_SECRET_KEY,
  s3Bucket: process.env.S3_BUCKET || 'walkin-engine-assets',
  s3Region: process.env.S3_REGION || 'us-east-1',
  s3Endpoint: process.env.S3_ENDPOINT,

  // Payments
  stripeSecretKey: process.env.STRIPE_SECRET_KEY,
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
  razorpayKeyId: process.env.RAZORPAY_KEY_ID,
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET,

  // Monitoring
  sentryDsn: process.env.SENTRY_DSN,
  sentryEnvironment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV,
}));
