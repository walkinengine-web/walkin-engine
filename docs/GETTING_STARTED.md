# WalkIn Engine - Complete Setup Guide

## Prerequisites
- Node.js >= 20.0.0
- npm >= 10.0.0
- PostgreSQL >= 14
- Redis >= 7.0
- Git

## Installation Steps

### 1. Clone the Repository
```bash
git clone <your-repo-url>
cd walkin-engine
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Setup Environment Variables
```bash
cp .env.example .env
```

Edit `.env` and fill in:
- `DATABASE_URL` - PostgreSQL connection string
- `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` - Redis configuration
- `AUTH_SECRET` - JWT secret (minimum 32 characters)
- `OPENAI_API_KEY` - OpenAI API key
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` - Google OAuth
- `STRIPE_SECRET_KEY` - Stripe secret key
- Optional: Anthropic, WhatsApp, Razorpay keys

### 4. Setup Database
```bash
# Generate Prisma client
npm run db:generate

# Run migrations
npm run db:migrate

# Seed database (optional)
npm run db:seed
```

### 5. Start Development Server
```bash
# Start both API and Web
npm run dev

# Or start individually
npm run dev:api  # API on port 3001
npm run dev:web  # Web on port 3000
```

### 6. Access Application
- Web App: http://localhost:3000
- API: http://localhost:3001
- API Documentation: http://localhost:3001/api/docs
- Health Check: http://localhost:3001/health

## Docker Setup (Alternative)
```bash
# Start all services
docker-compose up -d

# View logs
docker-compose logs -f
```

## Default Super Admin
- Email: admin@walkin.engine
- Password: WalkIn2024!Secure

## Troubleshooting

### Port Already in Use
```bash
# Change ports in .env
PORT=3002  # for API
```

### Database Connection Issues
```bash
# Check PostgreSQL is running
psql -U postgres -c "SELECT 1"

# Verify DATABASE_URL in .env
```

### Redis Connection Issues
```bash
# Check Redis is running
redis-cli ping
```

## Next Steps
1. Create your first tenant via /api/tenants
2. Connect integrations via Settings > Integrations
3. Configure business profile
4. Explore Agent Center to see available AI agents
5. Monitor performance in Dashboard

## Documentation
- [Architecture](./docs/ARCHITECTURE.md)
- [API Reference](./docs/API.md)
- [Agents Guide](./docs/AGENTS.md)
- [Deployment](./docs/DEPLOYMENT.md)
