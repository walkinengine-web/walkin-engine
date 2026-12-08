# WalkIn Engine - Environment Configuration

## Environment Files

### `.env` (Production)
Main environment configuration. Never commit this file.

### `.env.example`
Template with all required variables. Copy and modify for your environment.

### `.env.development.example`
Development-specific overrides.

## Environment Variables

### Application
```env
NODE_ENV=development|production|test
PORT=3001
APP_URL=http://localhost:3001
API_PREFIX=api
CORS_ORIGINS=http://localhost:3000
```

### Database
```env
DATABASE_URL="postgresql://user:password@localhost:5432/walkin_engine"
```

### Redis
```env
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=optional_password
```

### Authentication
```env
AUTH_SECRET=your_jwt_secret_minimum_32_characters
AUTH_EXPIRES_IN=7d
AUTH_REFRESH_EXPIRES_IN=30d
```

### AI Providers
```env
# OpenAI
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o

# Anthropic (optional)
ANTHROPIC_API_KEY=sk-ant-...
ANTHROPIC_MODEL=claude-3-5-sonnet-20241022
```

### SEO Tools
```env
DATAFORSEO_API_KEY=your_key
SEMRUSH_API_KEY=your_key
```

### Communication
```env
# WhatsApp Business
WHATSAPP_API_KEY=your_key
WHATSAPP_PHONE_NUMBER_ID=your_id

# Twilio
TWILIO_ACCOUNT_SID=your_sid
TWILIO_AUTH_TOKEN=your_token
TWILIO_PHONE_NUMBER=+1234567890

# MSG91 (SMS)
MSG91_API_KEY=your_key
MSG91_SENDER_ID=WALKIN
```

### Storage (S3)
```env
S3_ACCESS_KEY=your_key
S3_SECRET_KEY=your_secret
S3_BUCKET=walkin-engine-assets
S3_REGION=us-east-1
S3_ENDPOINT=https://s3.amazonaws.com
```

### Payments
```env
# Stripe
STRIPE_SECRET_KEY=sk_...
STRIPE_WEBHOOK_SECRET=whsec_...

# Razorpay
RAZORPAY_KEY_ID=your_key_id
RAZORPAY_KEY_SECRET=your_key_secret
```

### Monitoring
```env
SENTRY_DSN=https://...
SENTRY_ENVIRONMENT=production
```

## Security Best Practices

1. **Never commit `.env`** - Add to `.gitignore`
2. **Use strong secrets** - Minimum 32 characters for JWT
3. **Rotate keys regularly** - Especially API keys
4. **Use environment-specific configs** - Different keys for dev/prod
5. **Enable encryption** - Use encrypted secrets in production
6. **Restrict access** - Limit who can access production env files
7. **Use secret managers** - AWS Secrets Manager, Vault, etc. in production

## Validation

Run the setup script to validate your environment:
```bash
npm run setup
```

This checks:
- Database connectivity
- Redis connectivity
- Required environment variables
- External API access
- File system permissions
