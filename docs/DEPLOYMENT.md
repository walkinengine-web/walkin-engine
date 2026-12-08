# WalkIn Engine - Deployment Guide

## Production Deployment

### Prerequisites
- Docker & Docker Compose
- PostgreSQL database (AWS RDS, GCP Cloud SQL, etc.)
- Redis instance (AWS ElastiCache, etc.)
- SSL certificates (Let's Encrypt, etc.)
- Domain name with DNS configured

### Environment Variables

Production `.env`:
```env
NODE_ENV=production
PORT=3001
DATABASE_URL=postgresql://...
REDIS_HOST=your-redis-host
AUTH_SECRET=your-strong-secret
OPENAI_API_KEY=sk-...
# ... all other production keys
```

### Docker Deployment

#### Using Docker Compose
```bash
# Production deployment
docker-compose -f docker-compose.yml up -d

# Check logs
docker-compose logs -f api
docker-compose logs -f web
```

#### Using Kubernetes
```bash
# Apply configurations
kubectl apply -f k8s/

# Check deployment
kubectl get pods -l app=walkin-api
kubectl get pods -l app=walkin-web
```

### Manual Deployment

#### Build
```bash
# Install dependencies
npm install

# Build all packages
npm run build

# Generate Prisma client
npm run db:generate

# Run migrations
npm run db:migrate
```

#### Start
```bash
# Start API
cd apps/api
npm run start:prod

# Start Web (in separate terminal)
cd apps/web
npm run start
```

### Process Management

Use PM2 for process management:
```bash
npm install -g pm2

# Start API
pm2 start dist/main.js --name walkin-api

# Start Web
pm2 start npm --name walkin-web -- start

# Save configuration
pm2 save
pm2 startup
```

### Nginx Configuration

```nginx
server {
  listen 80;
  server_name your-domain.com;
  return 301 https://$server_name$request_uri;
}

server {
  listen 443 ssl http2;
  server_name your-domain.com;

  ssl_certificate /etc/letsencrypt/live/your-domain.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/your-domain.com/privkey.pem;

  # Frontend
  location / {
    proxy_pass http://localhost:3000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection 'upgrade';
    proxy_set_header Host $host;
    proxy_cache_bypass $http_upgrade;
  }

  # API
  location /api/ {
    proxy_pass http://localhost:3001/api/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }

  # Health checks
  location /health {
    proxy_pass http://localhost:3001/health;
  }
}
```

### SSL Certificates

Using Let's Encrypt:
```bash
# Install certbot
sudo apt install certbot

# Get certificate
sudo certbot --nginx -d your-domain.com

# Auto-renewal
sudo certbot renew --dry-run
```

### Monitoring

- **Sentry**: Error tracking
- **Prometheus + Grafana**: Metrics
- **ELK Stack**: Log aggregation
- **Uptime Robot**: Uptime monitoring

### Scaling

#### Horizontal Scaling
```bash
# Scale API instances
pm2 scale walkin-api 4

# Or with Docker
docker-compose up -d --scale api=4
```

#### Database Scaling
- Read replicas for analytics
- Connection pooling (PgBouncer)
- Query optimization with indexes

#### Redis Scaling
- Redis Cluster for high availability
- Redis Sentinel for failover

### Backup Strategy

```bash
# Database backup
pg_dump -U postgres walkin_engine > backup.sql

# Automated backups (cron)
0 2 * * * /usr/local/bin/backup-database.sh
```

### Health Checks

Application health endpoints:
- `GET /health` - Overall system health
- `GET /health/live` - Liveness probe
- `GET /health/ready` - Readiness probe

### Rollback Procedure

```bash
# Docker Compose
docker-compose down
docker-compose up -d --force-recreate --no-deps api@previous

# Kubernetes
kubectl rollout undo deployment/api
```

## Performance Optimization

### Frontend
- Next.js Image Optimization
- Static generation where possible
- CDN for static assets
- Code splitting

### Backend
- Database query optimization
- Redis caching layer
- Connection pooling
- Gzip compression

### Database
- Query optimization
- Index optimization
- Read replicas
- Partitioning for large tables
