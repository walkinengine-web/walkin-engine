# WalkIn Engine - Architecture

## System Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                         Next.js 14 Frontend                  │
│  (Port 3000) - React, Tailwind, Zustand, TanStack Query    │
└───────────────────────┬─────────────────────────────────────┘
                        │ HTTP/REST API
┌───────────────────────▼─────────────────────────────────────┐
│                        NestJS Backend                        │
│  (Port 3001) - Modular Architecture, TypeScript            │
├──────────────────────────────────────────────────────────────┤
│                                                              │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐     │
│  │   Auth   │ │Businesses│ │ Locations│ │Integrations│    │
│  │  Module  │ │  Module  │ │  Module  │ │  Module  │     │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘     │
│                                                              │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐     │
│  │   SEO    │ │Reputation│ │Marketing │ │ Analytics│     │
│  │  Module  │ │  Module  │ │  Module  │ │  Module  │     │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘     │
│                                                              │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐     │
│  │  Billing │ │   Tasks  │ │  Agents  │ │  Admin   │     │
│  │  Module  │ │  Module  │ │  Module  │ │  Module  │     │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘     │
│                                                              │
├──────────────────────────────────────────────────────────────┤
│                     Agent Runtime Layer                      │
│   20 AI Agents | 6 Departments | Task Queue | Memory System │
├──────────────────────────────────────────────────────────────┤
│                  Shared Package (@walkin/shared)            │
│         Types, Constants, Schemas, Enums                     │
├──────────────────────────────────────────────────────────────┤
│                Database Package (@walkin/database)          │
│              Prisma ORM | 23 Models | Migrations             │
├──────────────────────────────────────────────────────────────┤
│                        PostgreSQL                            │
└──────────────────────────────────────────────────────────────┘
                        │
┌───────────────────────▼─────────────────────────────────────┐
│                         External Services                     │
│  OpenAI | Anthropic | Google Business Profile | WhatsApp     │
│  Stripe | Razorpay | Twilio | MSG91 | S3 Storage            │
└─────────────────────────────────────────────────────────────┘
```

## Multi-Tenancy Strategy

- **Schema-Level**: All queries filter by `tenantId`
- **Row-Level**: Every table has `tenantId` foreign key
- **JWT Claims**: Tenant ID embedded in JWT token
- **Middleware**: TenantGuard enforces tenant context on all requests
- **Data Isolation**: Complete isolation between tenants

## Agent System Architecture

### Agent Departments
1. **SEO & Content** (SEO Coordinator)
   - SEO Strategist
   - Content Creator
   - Technical SEO Specialist
   - Keyword Researcher
   - Local SEO Specialist

2. **Reputation & Reviews** (Reputation Manager)
   - Review Analyst
   - Review Responder
   - Customer Experience Analyst
   - Feedback Synthesizer

3. **Marketing & Social** (Marketing Manager)
   - Social Media Manager
   - Email Marketing Specialist
   - Content Curator
   - Graphic Designer
   - Ad Campaign Manager

4. **Technical & Analytics** (Technical Lead)
   - Data Analyst
   - Integration Specialist
   - Security Auditor
   - Performance Optimizer

5. **Customer Engagement** (Customer Success Manager)
   - Lead Qualifier
   - Appointment Booker
   - Customer Support Agent
   - Follow-up Manager

6. **Administration & Operations** (Operations Manager)
   - Invoice Generator
   - Compliance Auditor
   - Report Generator
   - Task Scheduler

### Agent Execution Flow
1. Task created via API or scheduled trigger
2. Task queued in BullMQ
3. TaskProcessor picks up task
4. Agent loads system prompt + context
5. AI provider (OpenAI/Anthropic) generates response
6. Results stored in database
7. Notifications sent via configured channels
8. Business memory updated with learnings

## Database Schema

### Core Entities
- **Tenant**: Top-level organization
- **User**: Platform users with roles
- **Business**: Client businesses
- **Location**: Business physical locations
- **Integration**: Third-party service connections
- **Agent**: AI agents with skills and tools
- **Task**: Unit of work for agents
- **Workflow**: Automated multi-step processes
- **Subscription**: Billing and plan management

### Data Flow
```
Tenant → Businesses → Locations
    ↓
Users (with roles)
    ↓
Integrations (Google, WhatsApp, etc.)
    ↓
Agents (execute tasks using integrations)
    ↓
Tasks (queued, executed, monitored)
    ↓
Results → Notifications → Reports
```

## Security Architecture

### Authentication
- JWT access tokens (7-day expiry)
- Refresh tokens (30-day expiry)
- Bcrypt password hashing (10 rounds)
- HttpOnly, Secure cookies

### Authorization
- Role-Based Access Control (RBAC)
- Super Admin, Tenant Admin, Business Admin, User roles
- Permissions system with granular access
- Tenant isolation at data layer

### API Security
- Helmet.js for security headers
- CORS with origin whitelist
- Rate limiting with @nestjs/throttler
- Input validation with class-validator
- SQL injection prevention via Prisma

## Monitoring & Observability
- Sentry for error tracking
- Winston for structured logging
- OpenTelemetry for distributed tracing
- Health checks via @nestjs/terminus
- BullMQ board monitoring

## Scalability Considerations
- Stateless API servers (horizontal scaling)
- Redis for session and job queue
- Database read replicas for analytics
- CDN for static assets
- Background jobs for long-running tasks
- Webhook queues for external integrations
